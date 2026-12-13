"""
The voices that can record Fluent's lines, behind one small interface, so every line can be recorded again with
another voice by changing one argument (decision 0043).

  google      Google Cloud Text-to-Speech, Chirp 3 HD. The default: 1 million characters free each month.
              One voice name (for example Charon) speaks all four languages.
  elevenlabs  ElevenLabs, voice Max on Multilingual v2. Paid; kept for a later re-recording of everything.

A voice takes a line from spoken_lines.py and returns 16-bit mono WAV bytes. Keys come from the environment or a
file outside the repository, never from the command line.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

from spoken_lines import respelled


class QuotaExhausted(Exception):
    """The account has no characters left this period"""


class KeyRefused(Exception):
    """The provider refused the key, or the API is not switched on for it"""


class LineRefused(Exception):
    """The provider refused this one line as written"""


class RateLimiter:
    """At most `per_minute` requests a minute across every worker thread"""

    def __init__(self, per_minute: int):
        self.gap = 60.0 / per_minute
        self.lock = threading.Lock()
        self.next_at = 0.0

    def wait(self):
        with self.lock:
            now = time.monotonic()
            at = max(now, self.next_at)
            self.next_at = at + self.gap
        if at > now:
            time.sleep(at - now)


def http_json(url: str, body: dict | None, headers: dict, timeout: int = 90):
    """POST (or GET when body is None) and return (status, parsed JSON or raw bytes)"""
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if body is not None else "GET")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read()
        kind = resp.headers.get("Content-Type", "")
        return resp.status, (json.loads(raw.decode("utf-8")) if "json" in kind else raw), resp.headers


RETRY_BASE_SECONDS = 2.0


def with_retries(call, retries: int = 6):
    """Retry rate limits, server errors and network drops with backoff (2, 4, 8, ... s); anything else is raised"""
    for attempt in range(1, retries + 1):
        try:
            return call()
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or attempt == retries:
                raise
        except urllib.error.URLError:
            if attempt == retries:
                raise
        time.sleep(min(RETRY_BASE_SECONDS * 2 ** (attempt - 1), 60))
    raise RuntimeError("unreachable")


def error_text(e: urllib.error.HTTPError) -> str:
    try:
        return e.read().decode("utf-8", errors="replace")[:500]
    except Exception:  # noqa: BLE001 - only for the message
        return ""


# ------------------------------------------------------------------------------------------------
# Google Cloud Text-to-Speech, Chirp 3 HD
# ------------------------------------------------------------------------------------------------

GOOGLE_ENDPOINT = "https://texttospeech.googleapis.com/v1"
GOOGLE_KEY_FILE = Path.home() / ".config/fluent/google-tts-key"
# The locale each language is recorded in. Spanish is Latin American (es-US), as most learners who read Spanish are.
GOOGLE_LOCALES = {"en": "en-US", "pt-BR": "pt-BR", "es": "es-US", "fr": "fr-FR"}
GOOGLE_DEFAULT_VOICE = "Charon"  # chosen by the sample measures (decision 0043)
GOOGLE_SAMPLE_RATE = 24000  # Chirp 3 HD's own rate; asking for more only resamples
# One preset per kind of line (decision 0043): the expression a little slower, so each sound is clear.
GOOGLE_PRESETS = {
    "term": {"speakingRate": 0.9},
    "meaning": {"speakingRate": 1.0},
    "example": {"speakingRate": 1.0},
    "prompt": {"speakingRate": 1.0},
}


def google_key() -> str:
    key = os.environ.get("GOOGLE_TTS_API_KEY", "").strip()
    if not key and GOOGLE_KEY_FILE.exists():
        key = GOOGLE_KEY_FILE.read_text("utf-8").strip()
    return key


class GoogleVoice:
    provider = "google"
    model = "chirp3-hd"
    free_characters_per_month = 1_000_000
    usd_per_million = 30.0
    requests_per_minute = 180  # the project's quota is 200 a minute for Chirp 3 HD

    def __init__(self, name: str = GOOGLE_DEFAULT_VOICE, key: str | None = None):
        self.name = name
        self.key = key if key is not None else google_key()
        self.limiter = RateLimiter(self.requests_per_minute)

    @property
    def label(self) -> str:
        return f"google-{self.name}"

    @property
    def slug(self) -> str:
        """The voice's id in the app's manifests: lower case, so it can name a folder or a setting anywhere"""
        return self.label.lower()

    def voice_name(self, lang: str) -> str:
        return f"{GOOGLE_LOCALES[lang]}-Chirp3-HD-{self.name}"

    def request(self, x: dict, with_hints: bool = True) -> dict:
        """The request body for one line. Everything that shapes the take is in it, so its hash names the take."""
        body = {
            "input": {"text": x["text"]},
            "voice": {"languageCode": GOOGLE_LOCALES[x["lang"]], "name": self.voice_name(x["lang"])},
            "audioConfig": {"audioEncoding": "LINEAR16", "sampleRateHertz": GOOGLE_SAMPLE_RATE,
                            "speakingRate": round(GOOGLE_PRESETS[x["kind"]]["speakingRate"] * x.get("pace", 1.0), 3)},
        }
        if with_hints and x.get("hints"):
            body["input"]["customPronunciations"] = {"pronunciations": [
                {"phrase": phrase, "phoneticEncoding": "PHONETIC_ENCODING_IPA", "pronunciation": ipa}
                for phrase, ipa in x["hints"]
            ]}
        return body

    def fingerprint(self, x: dict) -> dict:
        return {"provider": self.provider, "model": self.model, "request": self.request(x)}

    def headers(self) -> dict:
        return {"x-goog-api-key": self.key, "Content-Type": "application/json; charset=utf-8"}

    def synthesize(self, x: dict) -> tuple[bytes, dict]:
        """One take of one line as WAV bytes, and notes about it. A line whose pronunciation hints are refused is
        recorded without them, and the note says so, so the check lists it for listening."""
        try:
            return self._synthesize(self.request(x)), {}
        except LineRefused as e:
            if not x.get("hints"):
                raise
            return self._synthesize(self.request(x, with_hints=False)), {"hints_refused": str(e)[:200]}

    def _synthesize(self, body: dict) -> bytes:
        def call():
            self.limiter.wait()
            return http_json(f"{GOOGLE_ENDPOINT}/text:synthesize", body, self.headers())

        try:
            _, payload, _ = with_retries(call)
        except urllib.error.HTTPError as e:
            detail = error_text(e)
            if e.code == 400 and ("API key not valid" in detail or "API_KEY_INVALID" in detail):
                raise KeyRefused(detail) from e
            if e.code == 400:
                raise LineRefused(detail) from e
            if e.code in (401, 403):
                raise KeyRefused(detail) from e
            if e.code == 429:
                raise QuotaExhausted(detail) from e
            raise RuntimeError(f"HTTP {e.code}: {detail}") from e
        audio = base64.b64decode(payload["audioContent"])
        if not audio.startswith(b"RIFF"):
            raise RuntimeError("Google returned audio that is not WAV")
        return audio

    def voices_available(self, langs) -> dict[str, bool]:
        """Whether this voice exists in each language (free: lists voices, records nothing)"""
        out = {}
        for lang in langs:
            url = f"{GOOGLE_ENDPOINT}/voices?languageCode={GOOGLE_LOCALES[lang]}"
            _, payload, _ = with_retries(lambda: http_json(url, None, self.headers(), timeout=30))
            names = {v.get("name") for v in payload.get("voices", [])}
            out[lang] = self.voice_name(lang) in names
        return out

    def account_status(self) -> str | None:
        """Google does not report the free characters left; the run keeps its own count (see the ledger)"""
        return None


# ------------------------------------------------------------------------------------------------
# ElevenLabs, Multilingual v2 (for a later re-recording; paid)
# ------------------------------------------------------------------------------------------------

ELEVENLABS_ENDPOINT = "https://api.elevenlabs.io/v1"
ELEVENLABS_MODEL = "eleven_multilingual_v2"
ELEVENLABS_DEFAULT_VOICE = "Gfpl8Yo74Is0W6cPUWWT"  # Max, from the ElevenLabs voice library
ELEVENLABS_NAMES = {ELEVENLABS_DEFAULT_VOICE: "Max"}
ELEVENLABS_FORMAT = "wav_32000"  # 44.1 kHz WAV needs the Pro plan
_MEANING = {"stability": 0.55, "similarity_boost": 0.8, "style": 0.1, "use_speaker_boost": True, "speed": 1.0}
ELEVENLABS_PRESETS = {
    "term": {"stability": 0.7, "similarity_boost": 0.8, "style": 0.0, "use_speaker_boost": True, "speed": 0.9},
    "meaning": _MEANING,
    "example": {"stability": 0.45, "similarity_boost": 0.8, "style": 0.2, "use_speaker_boost": True, "speed": 1.0},
    "prompt": _MEANING,
}


def seed_of(name: str, take: int = 1) -> int:
    """A fixed seed per file and take, so a re-run of the same line samples the same way"""
    return int(hashlib.sha256(f"{name}#{take}".encode("utf-8")).hexdigest()[:8], 16)


class ElevenLabsVoice:
    provider = "elevenlabs"
    model = ELEVENLABS_MODEL
    free_characters_per_month = None  # the plan decides; the run stops when ElevenLabs says it is used up
    usd_per_million = 80.0  # API price of Multilingual v2, December 2026
    requests_per_minute = 120

    def __init__(self, name: str = ELEVENLABS_DEFAULT_VOICE, key: str | None = None):
        self.name = name
        self.key = key if key is not None else os.environ.get("ELEVENLABS_API_KEY", "").strip()
        self.limiter = RateLimiter(self.requests_per_minute)

    @property
    def label(self) -> str:
        return f"elevenlabs-{ELEVENLABS_NAMES.get(self.name, self.name)}"

    @property
    def slug(self) -> str:
        return self.label.lower()

    def request(self, x: dict) -> dict:
        # Multilingual v2 reads the language from the text and takes no language_code, nor phonetic hints:
        # hinted words with a respelling are respelled instead.
        preset = ELEVENLABS_PRESETS[x["kind"]]
        settings = {**preset, "speed": round(preset["speed"] * x.get("pace", 1.0), 3)}
        return {"text": respelled(x["text"], x.get("hints", [])), "model_id": self.model,
                "seed": seed_of(x["name"], x.get("take", 1)), "voice_settings": settings}

    def fingerprint(self, x: dict) -> dict:
        return {"provider": self.provider, "voice": self.name, "format": ELEVENLABS_FORMAT, "request": self.request(x)}

    def headers(self) -> dict:
        return {"xi-api-key": self.key, "Content-Type": "application/json", "Accept": "audio/wav"}

    def synthesize(self, x: dict) -> tuple[bytes, dict]:
        url = f"{ELEVENLABS_ENDPOINT}/text-to-speech/{self.name}?output_format={ELEVENLABS_FORMAT}"

        def call():
            self.limiter.wait()
            return http_json(url, self.request(x), self.headers())

        try:
            _, audio, headers = with_retries(call)
        except urllib.error.HTTPError as e:
            detail = error_text(e)
            if "quota_exceeded" in detail:
                raise QuotaExhausted(detail) from e
            if e.code == 401:
                raise KeyRefused(detail) from e
            if e.code in (400, 422):
                raise LineRefused(detail) from e
            raise RuntimeError(f"HTTP {e.code}: {detail}") from e
        if not audio.startswith(b"RIFF"):
            raise RuntimeError("ElevenLabs returned audio that is not WAV")
        return audio, {"credits": headers.get("character-cost")}

    def voices_available(self, langs) -> dict[str, bool]:
        return {lang: True for lang in langs}  # one multilingual voice

    def account_status(self) -> str | None:
        """The plan's credits this period (free: reads the subscription, records nothing)"""
        _, s, _ = with_retries(lambda: http_json(f"{ELEVENLABS_ENDPOINT}/user/subscription", None, self.headers(), 30))
        used, limit = s.get("character_count", 0), s.get("character_limit", 0)
        return f"plan {s.get('tier', '?')}: {used:,} of {limit:,} credits used this period, {max(0, limit - used):,} left"


PROVIDERS = {"google": GoogleVoice, "elevenlabs": ElevenLabsVoice}


def make_voice(provider: str, name: str | None = None):
    cls = PROVIDERS[provider]
    return cls(name) if name else cls()
