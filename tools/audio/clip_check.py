"""
The automatic check of recorded clips (decision 0042): every clip is measured and transcribed back, and compared
with the words it should say, so a person only listens to the few that look wrong.

Measured, standard library only: length, silence before, after and inside the speech, clipping, loudness, and
speaking pace against the other clips of the same kind and language.
Transcribed with Whisper on the machine (mlx-whisper on Apple silicon, faster-whisper elsewhere), free and offline.

Each clip gets a status:
  pass    nothing to do
  review  probably fine; listed on the review page for a person to listen to
  fail    recorded again by `generate --retake`, up to three takes; after that, listed for listening
"""

from __future__ import annotations

import re
import statistics
import sys
import unicodedata
import wave
from array import array
from difflib import SequenceMatcher
from pathlib import Path

WHISPER_LANGUAGES = {"en": "en", "pt-BR": "pt", "es": "es", "fr": "fr"}
AND_WORDS = {"en": "and", "pt-BR": "e", "es": "y", "fr": "et"}
PERCENT_WORDS = {"en": "percent", "pt-BR": "por cento", "es": "por ciento", "fr": "pour cent"}

FRAME_MS = 20
SILENCE_DBFS = -45.0  # a 20 ms frame whose peak stays below this is silence
FULL_SCALE = 32767

# Limits. A clip outside a "review" limit is listed for listening; outside a "fail" limit it is recorded again.
MIN_SECONDS = 0.3
LEAD_REVIEW_MS, TRAIL_REVIEW_MS, GAP_REVIEW_MS = 1000, 1500, 1200
CLIPPED_SAMPLES_REVIEW = 3
QUIET_PEAK_DBFS = -30.0
PACE_REVIEW = (0.5, 1.9)  # characters a second, as a share of the median for the same kind and language
PACE_FAIL = (0.33, 2.6)
TERM_SIMILARITY = (0.8, 0.55)  # pass at or above the first, fail below the second
SENTENCE_WER = (0.12, 0.3)  # pass at or below the first, fail above the second


def dbfs(peak: float) -> float:
    import math

    return 20 * math.log10(max(peak, 1) / 32768)


def measure(path: Path) -> dict:
    """Length, silences, clipping and level of a 16-bit WAV clip"""
    with wave.open(str(path), "rb") as w:
        rate, width, channels, frames = w.getframerate(), w.getsampwidth(), w.getnchannels(), w.getnframes()
        raw = w.readframes(frames)
    if width != 2:
        return {"seconds": frames / max(rate, 1), "error": f"{8 * width}-bit audio, expected 16-bit"}
    samples = array("h")
    samples.frombytes(raw)
    if sys.byteorder == "big":
        samples.byteswap()
    if channels > 1:
        samples = samples[::channels]
    step = max(1, rate * FRAME_MS // 1000)
    peaks = []
    for i in range(0, len(samples), step):
        seg = samples[i:i + step]
        peaks.append(max(max(seg), -min(seg)) if len(seg) else 0)
    threshold = 32768 * 10 ** (SILENCE_DBFS / 20)
    voiced = [p > threshold for p in peaks]
    seconds = len(samples) / rate
    if not any(voiced):
        return {"seconds": seconds, "speech_seconds": 0.0, "lead_ms": 0, "trail_ms": 0, "gap_ms": 0,
                "clipped": 0, "peak_dbfs": dbfs(max(peaks, default=0))}
    first = voiced.index(True)
    last = len(voiced) - 1 - voiced[::-1].index(True)
    gap = run = 0
    for v in voiced[first:last + 1]:
        run = 0 if v else run + 1
        gap = max(gap, run)
    return {
        "seconds": round(seconds, 3),
        "speech_seconds": round((last - first + 1) * FRAME_MS / 1000, 3),
        "lead_ms": first * FRAME_MS,
        "trail_ms": (len(voiced) - 1 - last) * FRAME_MS,
        "gap_ms": gap * FRAME_MS,
        "clipped": samples.count(FULL_SCALE) + samples.count(-FULL_SCALE - 1),
        "peak_dbfs": round(dbfs(max(peaks)), 1),
    }


def words(text: str, lang: str) -> list[str]:
    """Lower-case words with punctuation, dashes and quotes removed, so a transcript compares with its text"""
    t = unicodedata.normalize("NFKC", text).lower()
    t = t.replace("’", "'").replace("‘", "'").replace("&", f" {AND_WORDS[lang]} ")
    t = t.replace("%", f" {PERCENT_WORDS[lang]} ")
    t = re.sub(r"(?<=\d)[,.](?=\d{3}\b)", "", t)
    t = re.sub(r"[-‐‑–—/]", " ", t)
    t = re.sub(r"[^\w\s']", " ", t)
    t = re.sub(r"(?<!\w)'|'(?!\w)", " ", t)
    return t.split()


def edit_distance(a, b) -> int:
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        cur = [i]
        for j, y in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x != y)))
        prev = cur
    return prev[-1]


def word_error_rate(expected: str, heard: str, lang: str) -> float:
    ref, hyp = words(expected, lang), words(heard, lang)
    return edit_distance(ref, hyp) / max(1, len(ref))


def term_similarity(expected: str, heard: str, lang: str) -> float:
    """How alike two short phrases are, letter by letter, ignoring spaces (so I-C-Q-A matches ICQA)"""
    a, b = "".join(words(expected, lang)), "".join(words(heard, lang))
    return SequenceMatcher(None, a, b).ratio() if a or b else 1.0


def compare(x: dict, heard: str) -> tuple[str, list[str], float]:
    """Status, reasons and score of a transcript against the line it should say"""
    if not heard.strip():
        return "fail", ["nothing was transcribed"], 0.0
    forms = [x["text"], *x.get("accept", [])]
    if x["kind"] == "term":
        score = max(term_similarity(f, heard, x["lang"]) for f in forms)
        ok, bad = TERM_SIMILARITY
        status = "pass" if score >= ok else "review" if score >= bad else "fail"
        return status, ([] if status == "pass" else [f"heard {heard!r} ({score:.0%} alike)"]), round(score, 3)
    score = min(word_error_rate(f, heard, x["lang"]) for f in forms)
    ok, bad = SENTENCE_WER
    status = "pass" if score <= ok else "review" if score <= bad else "fail"
    return status, ([] if status == "pass" else [f"{score:.0%} of words differ"]), round(score, 3)


def judge_signal(m: dict, kind: str, pace_ratio: float | None) -> tuple[str, list[str]]:
    """Status and reasons from the measurements alone"""
    if m.get("error"):
        return "fail", [m["error"]]
    if m["speech_seconds"] < MIN_SECONDS:
        return "fail", ["no speech, or almost none"]
    fails, reviews = [], []
    if m["lead_ms"] > LEAD_REVIEW_MS:
        reviews.append(f"{m['lead_ms']} ms of silence before the speech")
    if m["trail_ms"] > TRAIL_REVIEW_MS:
        reviews.append(f"{m['trail_ms']} ms of silence after the speech")
    if m["gap_ms"] > GAP_REVIEW_MS:
        reviews.append(f"a pause of {m['gap_ms']} ms inside the speech")
    if m["clipped"] >= CLIPPED_SAMPLES_REVIEW:
        reviews.append(f"{m['clipped']} clipped samples")
    if m["peak_dbfs"] < QUIET_PEAK_DBFS:
        reviews.append(f"very quiet (peak {m['peak_dbfs']} dBFS)")
    if pace_ratio is not None and kind != "term":
        lo, hi = PACE_FAIL
        if pace_ratio < lo or pace_ratio > hi:
            fails.append(f"pace {pace_ratio:.2f}× the usual for this kind of line")
        elif pace_ratio < PACE_REVIEW[0] or pace_ratio > PACE_REVIEW[1]:
            reviews.append(f"pace {pace_ratio:.2f}× the usual for this kind of line")
    return ("fail" if fails else "review" if reviews else "pass"), fails + reviews


def pace_of(x: dict, m: dict) -> float | None:
    return len(x["text"]) / m["speech_seconds"] if m.get("speech_seconds") else None


def median_paces(items) -> dict:
    """Median characters a second per (language, kind), from (line, measurement) pairs"""
    groups: dict = {}
    for x, m in items:
        p = pace_of(x, m)
        if p:
            groups.setdefault((x["lang"], x["kind"]), []).append(p)
    return {k: statistics.median(v) for k, v in groups.items() if len(v) >= 5}


def worst(*statuses: str) -> str:
    order = ("pass", "review", "fail")
    return max(statuses, key=order.index)


# ------------------------------------------------------------------------------------------------
# Transcribers
# ------------------------------------------------------------------------------------------------

class MlxTranscriber:
    """Whisper on Apple silicon (pip install mlx-whisper)"""

    default_model = "mlx-community/whisper-large-v3-turbo"

    def __init__(self, model: str | None = None):
        import mlx_whisper

        self.mlx_whisper = mlx_whisper
        self.model = model or self.default_model

    def __call__(self, path: Path, lang: str) -> str:
        r = self.mlx_whisper.transcribe(str(path), path_or_hf_repo=self.model, language=WHISPER_LANGUAGES[lang],
                                        temperature=0.0, condition_on_previous_text=False, verbose=None)
        return r.get("text", "").strip()


class FasterTranscriber:
    """Whisper on any CPU (pip install faster-whisper)"""

    default_model = "small"

    def __init__(self, model: str | None = None):
        from faster_whisper import WhisperModel

        self.whisper = WhisperModel(model or self.default_model, device="cpu", compute_type="int8")

    def __call__(self, path: Path, lang: str) -> str:
        segments, _ = self.whisper.transcribe(str(path), language=WHISPER_LANGUAGES[lang], beam_size=5,
                                              temperature=0.0, condition_on_previous_text=False)
        return " ".join(s.text.strip() for s in segments).strip()


TRANSCRIBERS = {"mlx": MlxTranscriber, "faster": FasterTranscriber}


def make_transcriber(choice: str = "auto", model: str | None = None):
    """The first Whisper library that loads, or None when the check runs on measurements alone"""
    if choice == "none":
        return None
    names = list(TRANSCRIBERS) if choice == "auto" else [choice]
    errors = []
    for name in names:
        try:
            return TRANSCRIBERS[name](model)
        except ImportError as e:
            errors.append(f"{name}: {e}")
    if choice == "auto":
        return None
    sys.exit(f"Could not load the {choice} transcriber ({'; '.join(errors)}). "
             "Install it in the Python that runs this script: pip install mlx-whisper (Apple silicon) "
             "or pip install faster-whisper.")
