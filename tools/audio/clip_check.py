"""
The automatic check of recorded clips (decision 0046): every clip is measured and transcribed back, and compared
with the words it should say, so a person only listens to the few that look wrong.

Measured, standard library only: length, silence before, after and inside the speech, clipping, loudness, and
speaking pace against the other clips of the same kind and language.
Transcribed with Whisper on the machine (mlx-whisper on Apple silicon, faster-whisper elsewhere), free and offline.
For choosing a voice from the sample, also the voice's pitch, how much it moves and how statements end (numpy, which
Whisper brings).

Each clip gets a status:
  pass    nothing to do
  review  probably fine; listed on the review page for a person to listen to
  fail    recorded again by `generate --retake`, up to three takes; after that, listed for listening
A person who listened has the last word on the take they heard (`generate_audio.py verdict`).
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
# Whisper writes a number it hears as digits, and picks one of two spellings that sound the same ("à" or "a").
# Both the text and the transcript get one spelling, so neither counts as a word said wrong.
NUMBER_WORDS = {  # 0 to 19
    "en": "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen"
          " seventeen eighteen nineteen",
    "pt-BR": "zero um dois três quatro cinco seis sete oito nove dez onze doze treze catorze quinze dezesseis"
             " dezessete dezoito dezenove",
    "es": "cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis"
          " diecisiete dieciocho diecinueve",
    "fr": "zéro un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize dix-sept"
          " dix-huit dix-neuf",
}
TENS_WORDS = {  # 20, 30 and on; French says 70, 80 and 90 as sums, which are left as they are
    "en": "twenty thirty forty fifty sixty seventy eighty ninety",
    "pt-BR": "vinte trinta quarenta cinquenta sessenta setenta oitenta noventa",
    "es": "veinte treinta cuarenta cincuenta sesenta setenta ochenta noventa",
    "fr": "vingt trente quarante cinquante soixante",
}
TENS_JOIN = {"en": "-", "pt-BR": " e ", "es": " y ", "fr": "-"}  # twenty-five, vinte e cinco, treinta y cinco
# Numbers that tens and units joined as above do not make: Spanish writes 21 to 29 as one word, and French joins
# one to the tens with "et" (vingt et un, or vingt-et-un since 1990)
JOINED_NUMBERS = {
    "es": {"veintiuno": 21, "veintiún": 21, "veintiuna": 21, "veintidós": 22, "veintitrés": 23, "veinticuatro": 24,
           "veinticinco": 25, "veintiséis": 26, "veintisiete": 27, "veintiocho": 28, "veintinueve": 29},
    "fr": {f"{tens}{join}{one}": n + 1
           for n, tens in zip(range(20, 70, 10), TENS_WORDS["fr"].split())
           for join in (" et ", "-et-") for one in ("un", "une")},
}
SAME_SOUND = {
    "en": {"chute": "shoot"},
    "pt-BR": {"uma": "1", "duas": "2", "quatorze": "14", "à": "a", "às": "as"},
    "es": {"una": "1", "un": "1",
           "ee. uu.": "estados unidos", "ee.uu.": "estados unidos", "eeuu": "estados unidos"},
    "fr": {"une": "1", "à": "a", "où": "ou"},
}


def _one_spelling(lang: str):
    """Rewrites a lower-case text with numbers up to 99 as digits and one spelling for words that sound the same"""
    small = {word: n for n, word in enumerate(NUMBER_WORDS[lang].split())}
    small |= {word: int(v) for word, v in SAME_SOUND.get(lang, {}).items() if v.isdigit()}
    tens = {word: 20 + 10 * n for n, word in enumerate(TENS_WORDS[lang].split())}
    forms = {word: str(n) for word, n in (small | tens).items()}
    forms |= {f"{t}{TENS_JOIN[lang]}{u}": str(tn + un) for t, tn in tens.items() for u, un in small.items() if un < 10}
    forms |= {word: str(n) for word, n in JOINED_NUMBERS.get(lang, {}).items()}
    forms |= {word: v for word, v in SAME_SOUND.get(lang, {}).items() if not v.isdigit()}
    alternatives = "|".join(sorted(map(re.escape, forms), key=len, reverse=True))
    pattern = re.compile(rf"(?<!\w)({alternatives})(?!\w)")
    return lambda text: pattern.sub(lambda m: forms[m.group(1)], text)


ONE_SPELLING = {lang: _one_spelling(lang) for lang in NUMBER_WORDS}

FRAME_MS = 20
SILENCE_DBFS = -45.0  # a 20 ms frame whose peak stays below this is silence
FULL_SCALE = 32767

# Limits. A clip outside a "review" limit is listed for listening; outside a "fail" limit it is recorded again.
MIN_SECONDS = 0.3
LEAD_REVIEW_MS, TRAIL_REVIEW_MS, GAP_REVIEW_MS = 1000, 1500, 1200
# A sample at full scale now and then is a peak touching the ceiling, and is not heard. A run of them flattens the
# wave (heard as a click or a crackle), and so do many of them.
CLIPPED_RUN_REVIEW = 4
CLIPPED_SAMPLES_REVIEW = 100
QUIET_PEAK_DBFS = -30.0
PACE_REVIEW = (0.5, 1.9)  # characters a second, as a share of the median for the same kind and language
PACE_FAIL = (0.33, 2.6)
TERM_SIMILARITY = (0.8, 0.55)  # pass at or above the first, fail below the second
SENTENCE_WER = (0.12, 0.3)  # pass at or below the first, fail above the second


def dbfs(peak: float) -> float:
    import math

    return 20 * math.log10(max(peak, 1) / 32768)


MEASURE_VERSION = 2  # 2: clipping also measured as its longest run


def clipping(samples: array) -> tuple[int, int]:
    """How many samples sit at full scale, and the longest run of them in a row"""
    at = sorted(i for value in (FULL_SCALE, -FULL_SCALE - 1) for i in _positions(samples, value))
    longest = run = 0
    for k, i in enumerate(at):
        run = run + 1 if k and i == at[k - 1] + 1 else 1
        longest = max(longest, run)
    return len(at), longest


def _positions(samples: array, value: int):
    data, needle = samples.tobytes(), array("h", [value]).tobytes()
    i = data.find(needle)
    while i != -1:
        if i % 2 == 0:
            yield i // 2
        i = data.find(needle, i + 1)


def measure_of(old: dict, digest: str, path: Path) -> dict:
    """A clip's measurements: kept from an earlier check of the same take while they are current, else measured"""
    m = old.get("measure") if old.get("hash") == digest else None
    return m if m and m.get("version") == MEASURE_VERSION else measure(path)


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
    clipped, clipped_run = clipping(samples)
    if not any(voiced):
        return {"version": MEASURE_VERSION, "seconds": seconds, "speech_seconds": 0.0, "lead_ms": 0, "trail_ms": 0,
                "gap_ms": 0, "clipped": clipped, "clipped_run": clipped_run, "peak_dbfs": dbfs(max(peaks, default=0))}
    first = voiced.index(True)
    last = len(voiced) - 1 - voiced[::-1].index(True)
    gap = run = 0
    for v in voiced[first:last + 1]:
        run = 0 if v else run + 1
        gap = max(gap, run)
    return {
        "version": MEASURE_VERSION,
        "seconds": round(seconds, 3),
        "speech_seconds": round((last - first + 1) * FRAME_MS / 1000, 3),
        "lead_ms": first * FRAME_MS,
        "trail_ms": (len(voiced) - 1 - last) * FRAME_MS,
        "gap_ms": gap * FRAME_MS,
        "clipped": clipped,
        "clipped_run": clipped_run,
        "peak_dbfs": round(dbfs(max(peaks)), 1),
    }


def words(text: str, lang: str) -> list[str]:
    """Lower-case words with punctuation, dashes and quotes removed and one spelling for words that sound the same,
    so a transcript compares with its text"""
    t = unicodedata.normalize("NFKC", text).lower()
    t = t.replace("’", "'").replace("‘", "'").replace("&", f" {AND_WORDS[lang]} ")
    t = t.replace("%", f" {PERCENT_WORDS[lang]} ")
    t = re.sub(r"(?<=\d)[,.](?=\d{3}\b)", "", t)
    t = re.sub(r"\b(?:\w\.){2,}", lambda m: m.group(0).replace(".", ""), t)  # U.S. is US
    t = ONE_SPELLING[lang](t)
    t = re.sub(r"[-‐‑–—/]", " ", t)
    t = re.sub(r"[^\w\s']", " ", t)
    t = re.sub(r"(?<!\w)'|'(?!\w)", " ", t)
    return _letters_joined(t.split())


def _letters_joined(tokens: list[str]) -> list[str]:
    """Letters said one by one are one word, as Whisper may write an acronym (S o P for SOP)"""
    out: list[str] = []
    run: list[str] = []
    for token in [*tokens, ""]:
        if len(token) == 1 and token.isalpha():
            run.append(token)
            continue
        out.extend(["".join(run)] if len(run) > 1 else run)
        run = []
        if token:
            out.append(token)
    return out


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
    if m["clipped_run"] >= CLIPPED_RUN_REVIEW or m["clipped"] >= CLIPPED_SAMPLES_REVIEW:
        reviews.append(f"{m['clipped']} clipped samples, {m['clipped_run']} in a row")
    if m["peak_dbfs"] < QUIET_PEAK_DBFS:
        reviews.append(f"very quiet (peak {m['peak_dbfs']} dBFS)")
    if pace_ratio is not None and kind != "term":
        lo, hi = PACE_FAIL
        if pace_ratio < lo or pace_ratio > hi:
            fails.append(f"pace {pace_ratio:.2f}× the usual for this kind of line")
        elif pace_ratio < PACE_REVIEW[0] or pace_ratio > PACE_REVIEW[1]:
            reviews.append(f"pace {pace_ratio:.2f}× the usual for this kind of line")
    return ("fail" if fails else "review" if reviews else "pass"), fails + reviews


# What a person who listened to a clip decided, with the status and the reason it gives the clip
VERDICTS = {"ok": ("pass", "a person listened: it sounds right"), "redo": ("fail", "a person listened: it sounds wrong")}


def with_verdict(result: dict, verdict: dict | None) -> dict:
    """A check result with a person's verdict applied. The verdict holds only for the take that person heard; on any
    other take the automatic check stands."""
    if not verdict or verdict.get("hash") != result.get("hash") or verdict.get("verdict") not in VERDICTS:
        return result
    status, reason = VERDICTS[verdict["verdict"]]
    earlier = {why for _, why in VERDICTS.values()}
    reasons = [r for r in result.get("reasons", []) if r not in earlier]
    return {**result, "status": status, "reasons": [*reasons, reason], "verdict": verdict["verdict"]}


# ------------------------------------------------------------------------------------------------
# Voice character, for choosing a voice from the sample
# ------------------------------------------------------------------------------------------------

PITCH_RANGE_HZ = (60, 400)
PITCH_FRAME_S, PITCH_HOP_S = 0.05, 0.01  # 50 ms holds three periods of the lowest pitch
VOICED_CORRELATION = 0.5  # a frame is voiced when it repeats itself at least this strongly
LOUD_DB = -30.0  # frames quieter than this, against the loudest frame, are left out
END_SHARE = 0.2  # how a line ends: its last fifth of voiced speech


def read_mono(path: Path):
    """A 16-bit WAV as floats between -1 and 1 (numpy), and its sample rate"""
    import numpy as np

    with wave.open(str(path), "rb") as w:
        rate, width, channels, frames = w.getframerate(), w.getsampwidth(), w.getnchannels(), w.getnframes()
        raw = w.readframes(frames)
    if width != 2:
        raise ValueError(f"{8 * width}-bit audio, expected 16-bit")
    x = np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32768.0
    return (x.reshape(-1, channels).mean(axis=1) if channels > 1 else x), rate


def period(r, lo: int, hi: int) -> float | None:
    """One frame's period in samples, from its normalised autocorrelation r (lags lo to hi, with one more on each
    side), or None when the frame is not voiced"""
    region = r[lo:hi + 1]
    peak = region.max()
    if peak < VOICED_CORRELATION:
        return None
    # The shortest period that repeats almost as strongly as the best, so a pitch is never read an octave low
    tops = [k for k in range(1, len(region) - 1)
            if region[k] >= region[k - 1] and region[k] >= region[k + 1] and region[k] >= 0.9 * peak]
    lag = lo + (tops[0] if tops else int(region.argmax()))
    a, b, c = r[lag - 1], r[lag], r[lag + 1]
    bend = a - 2 * b + c
    # A parabola through a true peak moves it by half a sample at most. Through the edge of the range, where the
    # curve still rises beyond it, it can move it anywhere, even below zero.
    return lag + (0.5 * (a - c) / bend if bend < 0 and b >= a and b >= c else 0.0)


def pitch(path: Path) -> dict | None:
    """The voice's median pitch (Hz), how much it moves (standard deviation in semitones), and how the line ends
    (its last fifth of voiced speech against its median, in semitones: below zero falls, as a settled statement
    does; above zero rises, as a question or an unsure statement does). Autocorrelation of 50 ms frames, normalised
    by the window's own (Boersma, 1993). None without numpy, or when the clip has too little voiced speech."""
    try:
        import numpy as np
    except ImportError:
        return None
    x, rate = read_mono(path)
    frame, hop = int(PITCH_FRAME_S * rate), int(PITCH_HOP_S * rate)
    lo, hi = int(rate / PITCH_RANGE_HZ[1]), int(rate / PITCH_RANGE_HZ[0])
    if len(x) < frame:
        return None
    starts = np.arange(0, len(x) - frame + 1, hop)
    frames = x[starts[:, None] + np.arange(frame)[None, :]]
    frames = frames - frames.mean(axis=1, keepdims=True)
    rms = np.sqrt(np.mean(frames ** 2, axis=1))
    loud = rms > rms.max() * 10 ** (LOUD_DB / 20) if rms.max() > 0 else np.zeros(len(rms), bool)
    window = np.hanning(frame)
    nfft = 1 << int(np.ceil(np.log2(2 * frame)))
    ac = np.fft.irfft(np.abs(np.fft.rfft(frames * window, nfft, axis=1)) ** 2, nfft, axis=1)[:, :hi + 2]
    wac = np.fft.irfft(np.abs(np.fft.rfft(window, nfft)) ** 2, nfft)[:hi + 2]
    ac = ac / np.maximum(ac[:, :1], 1e-12) / (wac / wac[0])
    f0 = []
    for i in np.flatnonzero(loud):
        lag = period(ac[i], lo, hi)
        if lag is not None and PITCH_RANGE_HZ[0] <= rate / lag <= PITCH_RANGE_HZ[1]:
            f0.append(rate / lag)
    if len(f0) < 10:
        return None
    f0 = np.array(f0)
    median = float(np.median(f0))
    f0 = np.where(f0 > 1.7 * median, f0 / 2, np.where(f0 < 0.6 * median, f0 * 2, f0))
    median = float(np.median(f0))
    semis = 12 * np.log2(f0 / median)
    semis = semis[np.abs(semis) <= 12]
    tail = semis[-max(3, int(len(semis) * END_SHARE)):]
    return {"f0_hz": round(median, 1), "spread_st": round(float(semis.std()), 2),
            "end_st": round(float(np.median(tail)), 2), "voiced_share": round(len(f0) / max(1, int(loud.sum())), 2)}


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

        self.model = model or self.default_model
        self.whisper = WhisperModel(self.model, device="cpu", compute_type="int8")

    def __call__(self, path: Path, lang: str) -> str:
        segments, _ = self.whisper.transcribe(str(path), language=WHISPER_LANGUAGES[lang], beam_size=5,
                                              temperature=0.0, condition_on_previous_text=False)
        return " ".join(s.text.strip() for s in segments).strip()


TRANSCRIBERS = {"mlx": MlxTranscriber, "faster": FasterTranscriber}
# The large model's transcript is final for a take: kept from before the check recorded models, and never replaced
# by a smaller model's
LARGE_MODEL = MlxTranscriber.default_model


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
