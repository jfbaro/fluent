#!/usr/bin/env python3
"""
Fluent audio: record every line with one voice, check every clip, then master the app's MP3s.
Specification: docs/audio/audio-pipeline-spec.md. Voice, presets and free tier: docs/decisions/0042-recorded-voice.md.

What is recorded, per language (--languages, default en,pt-BR,es,fr):
  en              each card's expression, English meaning and English example (Study and Listen), and Listen's
                  narration in English
  pt-BR, es, fr   each card's meaning in that language, and Listen's narration in that language (Listen)
One voice for every language: Google Chirp 3 HD "Charon" by default (--provider, --voice). Lines are recorded in the
order a learner meets them: the narration, then card by card, so a run that stops part way leaves whole cards.

Commands, each safe to re-run:

  plan      Count lines and characters, how many are recorded, and the months of free tier they need. No key.
  sample    Record a few cards and narration lines with one or more voices into audio/samples/, and write
            audio/samples/index.html to compare them by ear before the full run. --dry-run records nothing.
  generate  Record into audio/seed/ (16-bit WAV). Resumable: a line whose words, voice and settings did not change is
            skipped. Keeps a count of characters per provider and month in audio/characters.json and stops before
            the free tier runs out (--monthly-cap). --dry-run checks the key and voice and records nothing.
            --retake records again, with a small change, the clips the check failed (three takes at most).
  check     Measure every recorded clip and transcribe it back with Whisper; write audio/seed/check.json and
            audio/review.html with the clips a person should listen to.
  master    From the seed only: trim silence, two-pass loudness normalisation to -16 LUFS, a 60 ms tail, mono MP3,
            named by the SHA-256 of its bytes (audio/app/<sha>.mp3). Study's English clips go into
            content/audio/audio-manifest.json. Clips that failed the check are left out.

On the Mac (Python 3.9+, ffmpeg; Whisper in ~/.venvs/fluent-audio for the check):
  npm run audio:plan
  python3 tools/audio/generate_audio.py sample --voices Charon,Iapetus,Achird,Erinome   # then open the page
  python3 tools/audio/generate_audio.py generate --languages en,pt-BR --dry-run
  python3 tools/audio/generate_audio.py generate --languages en,pt-BR
  ~/.venvs/fluent-audio/bin/python tools/audio/generate_audio.py check
  python3 tools/audio/generate_audio.py generate --languages en,pt-BR --retake && (check again)
  python3 tools/audio/generate_audio.py master --archive-flac
  npm run deploy                                                       # uploads only new clips
The Google key is read from GOOGLE_TTS_API_KEY or ~/.config/fluent/google-tts-key; ElevenLabs from
ELEVENLABS_API_KEY. Never put a key in this repository or on the command line.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import hashlib
import json
import os
import shutil
import subprocess
import sys
import threading
import time
import wave
from collections import OrderedDict
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import clip_check  # noqa: E402
import listening_pages  # noqa: E402
from spoken_lines import (  # noqa: E402
    CATALOG, KINDS, LANGUAGES, LISTEN_PROMPTS, ROOT, accepted_forms, build_lines, card_lines, load_cards,
    load_prompts, prompt_lines, sample_cards, sample_prompts,
)
from voices import PROVIDERS, KeyRefused, LineRefused, QuotaExhausted, make_voice  # noqa: E402

AUDIO_DIR = Path(os.environ.get("FLUENT_AUDIO_DIR") or ROOT / "audio")
SEED_DIR = AUDIO_DIR / "seed"
SAMPLES_DIR = AUDIO_DIR / "samples"
FLAC_DIR = AUDIO_DIR / "seed-flac"
APP_DIR = AUDIO_DIR / "app"
LEDGER = AUDIO_DIR / "characters.json"
SEED_MANIFEST = SEED_DIR / "seed_manifest.json"
CHECK_RESULTS = SEED_DIR / "check.json"
REVIEW_PAGE = AUDIO_DIR / "review.html"
AUDIO_MANIFEST = ROOT / "content/audio/audio-manifest.json"

# Stop this many characters short of the free tier, for anything else the account sends in the same month
FREE_TIER_MARGIN = 50_000
MAX_TAKES = 3
SAMPLE_VOICES = {"google": "Charon,Iapetus,Achird,Erinome", "elevenlabs": None}


# ------------------------------------------------------------------------------------------------
# Small stores: JSON files written atomically
# ------------------------------------------------------------------------------------------------

def read_json(path: Path, default):
    return json.loads(path.read_text("utf-8")) if path.exists() else default


def write_json(path: Path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=1, sort_keys=True), "utf-8")
    tmp.replace(path)


def shown(path: Path) -> str:
    """A path as short as it can be shown: inside the repository, relative to it"""
    try:
        return str(path.relative_to(ROOT))
    except ValueError:
        return str(path)


def billing_month(now: datetime | None = None) -> str:
    """The month Google bills in: Pacific time"""
    now = now or datetime.now(timezone.utc)
    try:
        from zoneinfo import ZoneInfo

        tz = ZoneInfo("America/Los_Angeles")
    except Exception:  # noqa: BLE001 - no time zone data: standard time is close enough with the margin
        tz = timezone(timedelta(hours=-8))
    return now.astimezone(tz).strftime("%Y-%m")


class Ledger:
    """Characters sent per provider and billing month, by every command of this tool on this machine"""

    def __init__(self, path: Path | None = None):
        self.path = path or LEDGER
        self.lock = threading.Lock()
        self.data = read_json(self.path, {})

    def used(self, provider: str, month: str | None = None) -> int:
        return self.data.get(provider, {}).get(month or billing_month(), 0)

    def add(self, provider: str, characters: int):
        with self.lock:
            months = self.data.setdefault(provider, {})
            month = billing_month()
            months[month] = months.get(month, 0) + characters
            write_json(self.path, self.data)


def monthly_cap(voice, override: int | None) -> int | None:
    if override is not None:
        return override or None
    free = voice.free_characters_per_month
    return free - FREE_TIER_MARGIN if free else None


def languages_of(arg: str) -> list[str]:
    langs = [s.strip() for s in arg.split(",") if s.strip()]
    unknown = [s for s in langs if s not in LANGUAGES]
    if unknown or not langs:
        sys.exit(f"--languages takes any of {','.join(LANGUAGES)}; got {arg!r}")
    return langs


# ------------------------------------------------------------------------------------------------
# Takes: what was recorded, and whether it is still current
# ------------------------------------------------------------------------------------------------

def take_of(x: dict, take: int) -> dict:
    """A line for its nth take. Later takes change the pace a little, so a voice that always reads the same input
    the same way still gives a different take (ElevenLabs also changes its seed)."""
    if take <= 1:
        return x
    return {**x, "take": take, "pace": {2: 0.95, 3: 1.05}.get(take, 1.0)}


def line_hash(x: dict, voice) -> str:
    payload = json.dumps([voice.fingerprint(x), x.get("take", 1), x.get("pace", 1.0)], ensure_ascii=False,
                         sort_keys=True)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def is_recorded(x: dict, manifest: dict, voice, folder: Path) -> bool:
    out = folder / x["name"]
    entry = manifest.get(x["name"], {})
    return entry.get("hash") == line_hash(x, voice) and out.exists() and out.stat().st_size > 44


def current_takes(lines: list[dict], manifest: dict, checks: dict, retake: bool) -> list[dict]:
    """Each line at the take it is on; with retake, the next take for a clip whose current take failed the check"""
    out = []
    for x in lines:
        entry = manifest.get(x["name"], {})
        take = entry.get("take", 1)
        if retake and checks.get(x["name"], {}).get("status") == "fail" and take < MAX_TAKES and \
                checks[x["name"]].get("hash") == entry.get("hash"):
            take += 1
        out.append(take_of(x, take))
    return out


# ------------------------------------------------------------------------------------------------
# Recording
# ------------------------------------------------------------------------------------------------

def report(lines: list[dict], voice, folder: Path, manifest: dict, title: str) -> int:
    """A table of what these lines need, and the characters still to record"""
    groups = OrderedDict()
    for x in lines:
        g = groups.setdefault((x["lang"], x["kind"]), {"lines": 0, "chars": 0, "done": 0, "todo": 0})
        g["lines"] += 1
        g["chars"] += len(x["text"])
        if is_recorded(x, manifest, voice, folder):
            g["done"] += 1
        else:
            g["todo"] += len(x["text"])
    print(title)
    print(f"  Voice {voice.label} ({voice.model}). Catalog {shown(CATALOG)}, narration {shown(LISTEN_PROMPTS)}.")
    print(f"  {'language':9s} {'kind':8s} {'lines':>7s} {'characters':>11s} {'recorded':>9s} {'to record':>10s}")
    order = sorted(groups.items(), key=lambda kv: (LANGUAGES.index(kv[0][0]), KINDS.index(kv[0][1])))
    for (lang, kind), g in order:
        print(f"  {lang:9s} {kind:8s} {g['lines']:7,} {g['chars']:11,} {g['done']:9,} {g['todo']:10,}")
    todo = sum(g["todo"] for g in groups.values())
    total = sum(g["chars"] for g in groups.values())
    print(f"  All: {len(lines):,} lines, {total:,} characters; {todo:,} characters still to record.")
    return todo


def report_budget(voice, ledger: Ledger, cap: int | None, todo: int):
    used = ledger.used(voice.provider)
    if cap:
        left = max(0, cap - used)
        print(f"  This month ({billing_month()}, Pacific time): {used:,} characters sent with {voice.provider};"
              f" this tool stops at {cap:,}, so {left:,} are left.")
        if todo > left:
            print(f"  This run needs {todo:,}: it records in order and stops at the cap. Run the same command"
                  " again next month to carry on.")
    price = voice.usd_per_million
    free = voice.free_characters_per_month or 0
    print(f"  Price beyond any free tier: ${price:,.0f} per million characters"
          f" ({'free up to ' + format(free, ',') + ' a month' if free else 'no free tier'}).")


def check_account(voice, langs) -> None:
    """Free calls only: the key works and the voice exists in every language"""
    if not voice.key:
        print("  No key found, so the key and voice were not checked.")
        return
    try:
        found = voice.voices_available(langs)
        status = voice.account_status()
    except Exception as e:  # noqa: BLE001 - shown to the person running the tool
        sys.exit(f"  The key check failed: {e}")
    missing = [lang for lang, ok in found.items() if not ok]
    print(f"  Key works. Voice {voice.label}: {'missing in ' + ', '.join(missing) if missing else 'in every language'}.")
    if status:
        print(f"  {status}")
    if missing:
        sys.exit("Pick a voice that exists in every language (--voice).")


def record(lines: list[dict], voice, folder: Path, manifest_path: Path, ledger: Ledger, cap: int | None,
           workers: int) -> dict:
    """Record every line not yet recorded. Stops cleanly at the monthly cap, when the account runs out or the key is
    refused; everything recorded so far is kept, and the same command carries on."""
    folder.mkdir(parents=True, exist_ok=True)
    manifest = read_json(manifest_path, {})
    lock = threading.Lock()
    stop = threading.Event()
    stats = {"recorded": 0, "skipped": 0, "errors": 0, "characters": 0, "reason": None, "refused": []}
    reserved = [0]
    started = time.time()
    todo = [x for x in lines if not is_recorded(x, manifest, voice, folder)]
    stats["skipped"] = len(lines) - len(todo)

    def work(x):
        if stop.is_set():
            return
        n = len(x["text"])
        with lock:
            if cap and ledger.used(voice.provider) + reserved[0] + n > cap:
                stats["reason"] = stats["reason"] or f"the monthly cap of {cap:,} characters is reached"
                stop.set()
                return
            reserved[0] += n
        try:
            data, notes = voice.synthesize(x)
        except (QuotaExhausted, KeyRefused) as e:
            with lock:
                reserved[0] -= n
                stats["reason"] = stats["reason"] or (
                    f"{voice.provider} says a quota is used up ({str(e)[:200]})" if isinstance(e, QuotaExhausted)
                    else f"{voice.provider} refused the key, or the API is off for it ({str(e)[:200]})")
                stop.set()
            return
        except LineRefused as e:
            with lock:
                reserved[0] -= n
                stats["refused"].append(f"{x['name']}: {str(e)[:160]}")
            return
        except Exception:
            with lock:
                reserved[0] -= n
            raise
        out = folder / x["name"]
        tmp = out.with_name(f".{out.name}.part")
        tmp.write_bytes(data)
        tmp.replace(out)
        ledger.add(voice.provider, n)
        keep = ("text", "kind", "lang", "id", "slot", "accent", "cue", "hints", "take", "pace")
        with lock:
            reserved[0] -= n
            manifest[x["name"]] = {"hash": line_hash(x, voice), "bytes": len(data), "voice": voice.label,
                                   **{k: x[k] for k in keep if k in x}, **{k: v for k, v in notes.items() if v}}
            stats["recorded"] += 1
            stats["characters"] += n
            if stats["recorded"] % 25 == 0:
                write_json(manifest_path, manifest)
                done = stats["recorded"]
                rate = done / max(1.0, time.time() - started)
                print(f"  {done:,}/{len(todo):,} recorded, {stats['characters']:,} characters,"
                      f" about {(len(todo) - done) / max(rate, 0.01) / 60:.0f} min left", flush=True)

    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        for fut in concurrent.futures.as_completed([pool.submit(work, x) for x in todo]):
            try:
                fut.result()
            except Exception as e:  # noqa: BLE001 - reported; a re-run retries the line
                with lock:
                    stats["errors"] += 1
                print(f"  ERROR {e}", file=sys.stderr)
    write_json(manifest_path, manifest)
    return stats


def finish(stats: dict, what: str):
    print(f"{what}: {stats['recorded']:,} recorded ({stats['characters']:,} characters),"
          f" {stats['skipped']:,} already there, {stats['errors']} errors, {len(stats['refused'])} refused.")
    for r in stats["refused"]:
        print(f"  REFUSED {r}")
    if stats["reason"]:
        sys.exit(f"Stopped: {stats['reason']}. Everything recorded so far is kept; run the same command to go on.")
    if stats["errors"] or stats["refused"]:
        sys.exit("Run the same command again to retry the lines that failed.")


# ------------------------------------------------------------------------------------------------
# Commands
# ------------------------------------------------------------------------------------------------

def cmd_plan(args):
    voice = make_voice(args.provider, args.voice)
    lines = build_lines(load_cards(), load_prompts(), args.languages)
    manifest = read_json(SEED_MANIFEST, {})
    if args.json:
        summary = {}
        for x in lines:
            g = summary.setdefault(x["lang"], {}).setdefault(x["kind"], {"lines": 0, "characters": 0})
            g["lines"] += 1
            g["characters"] += len(x["text"])
        print(json.dumps({"voice": voice.label, "lines": summary,
                          "names": [x["name"] for x in lines] if args.names else None}, ensure_ascii=False))
        return
    todo = report(lines, voice, SEED_DIR, manifest, "Plan (no API call, no cost)")
    report_budget(voice, Ledger(), monthly_cap(voice, args.monthly_cap), todo)


def cmd_sample(args):
    lines = []
    for card in sample_cards(load_cards(), args.cards):
        lines.extend(card_lines(card, args.languages))
    lines.extend(prompt_lines(sample_prompts(load_prompts(), args.prompts), args.languages))
    names = [v.strip() for v in (args.voices or SAMPLE_VOICES.get(args.provider) or "").split(",") if v.strip()]
    voices = [make_voice(args.provider, n) for n in names] or [make_voice(args.provider)]
    ledger = Ledger()
    total = 0
    for i, voice in enumerate(voices):
        folder = SAMPLES_DIR / voice.label
        manifest = read_json(folder / "manifest.json", {})
        if i == 0:
            todo = report(lines, voice, folder, manifest, f"Sample, the same lines for each of {len(voices)} voices"
                          f" ({'dry run, records nothing' if args.dry_run else 'recording'})")
        else:
            todo = sum(len(x["text"]) for x in lines if not is_recorded(x, manifest, voice, folder))
        print(f"  {voice.label}: {todo:,} characters to record")
        total += todo
    report_budget(voices[0], ledger, monthly_cap(voices[0], args.monthly_cap), total)
    for voice in voices:
        check_account(voice, args.languages)
    if args.dry_run:
        return
    for voice in voices:
        if not voice.key:
            sys.exit(f"No {voice.provider} key: set it in the environment or the key file (see --help).")
        folder = SAMPLES_DIR / voice.label
        stats = record(lines, voice, folder, folder / "manifest.json", ledger,
                       monthly_cap(voice, args.monthly_cap), args.workers)
        if stats["reason"] or stats["errors"]:
            finish(stats, f"Sample {voice.label}")
    page = SAMPLES_DIR / "index.html"
    page.write_text(listening_pages.sample_page(lines, [v.label for v in voices], SAMPLES_DIR), "utf-8")
    print(f"Listen: open {page}")


def cmd_generate(args):
    voice = make_voice(args.provider, args.voice)
    manifest = read_json(SEED_MANIFEST, {})
    checks = read_json(CHECK_RESULTS, {})
    lines = current_takes(build_lines(load_cards(), load_prompts(), args.languages), manifest, checks, args.retake)
    if args.retake:
        lines = [x for x in lines if x.get("take", 1) > manifest.get(x["name"], {}).get("take", 1)]
    title = "Retakes of clips that failed the check" if args.retake else "This run"
    todo = report(lines, voice, SEED_DIR, manifest, f"{title} ({'dry run, records nothing' if args.dry_run else 'recording'})")
    cap = monthly_cap(voice, args.monthly_cap)
    ledger = Ledger()
    report_budget(voice, ledger, cap, todo)
    check_account(voice, args.languages)
    if args.dry_run or not todo:
        return
    if not voice.key:
        sys.exit(f"No {voice.provider} key: set it in the environment or the key file (see --help).")
    finish(record(lines, voice, SEED_DIR, SEED_MANIFEST, ledger, cap, args.workers), "Recording")


def cmd_check(args):
    manifest = read_json(SEED_MANIFEST, {})
    if not manifest:
        sys.exit("Nothing recorded yet. Run the generate command first.")
    results = read_json(CHECK_RESULTS, {})
    wanted = set(args.languages)
    items = []
    for name, entry in sorted(manifest.items()):
        path = SEED_DIR / name
        if entry.get("lang") in wanted and path.exists():
            hints = entry.get("hints") or []
            x = {"name": name, "text": entry["text"], "kind": entry["kind"], "lang": entry["lang"], "hints": hints,
                 "accept": accepted_forms(entry["text"], hints)}
            items.append((x, entry, path))
    transcriber = clip_check.make_transcriber(args.transcriber, args.model)
    if transcriber is None:
        print("No Whisper library found: checking measurements only. For the full check run this command with"
              " ~/.venvs/fluent-audio/bin/python (pip install mlx-whisper, or faster-whisper).")
    measured = []
    for x, entry, path in items:
        old = results.get(x["name"])
        if old and old.get("hash") == entry["hash"] and "measure" in old:
            measured.append((x, old["measure"]))
        else:
            measured.append((x, clip_check.measure(path)))
    paces = clip_check.median_paces(measured)
    done = 0
    started = time.time()
    for (x, m), (_, entry, path) in zip(measured, items):
        old = results.get(x["name"], {})
        heard_before = old.get("hash") == entry["hash"] and "heard" in old
        median = paces.get((x["lang"], x["kind"]))
        pace = clip_check.pace_of(x, m)
        status, reasons = clip_check.judge_signal(m, x["kind"], pace / median if pace and median else None)
        result = {"hash": entry["hash"], "measure": m}
        if transcriber is not None:
            heard = old["heard"] if heard_before else transcriber(path, x["lang"])
            said, why, score = clip_check.compare(x, heard)
            status, reasons = clip_check.worst(status, said), reasons + why
            result.update({"heard": heard, "score": score})
            if not heard_before:
                done += 1
                if done % 100 == 0:
                    write_json(CHECK_RESULTS, results)
                    print(f"  {done:,} transcribed, {(time.time() - started) / done:.2f} s each", flush=True)
        if entry.get("hints_refused"):
            status = clip_check.worst(status, "review")
            reasons.append("pronunciation hint refused; recorded without it")
        result.update({"status": status, "reasons": reasons, "take": entry.get("take", 1)})
        results[x["name"]] = result
    write_json(CHECK_RESULTS, results)
    counts = {s: sum(1 for x, _, _ in items if results[x["name"]]["status"] == s) for s in ("pass", "review", "fail")}
    flagged = sorted(((x, results[x["name"]]) for x, _, _ in items if results[x["name"]]["status"] != "pass"),
                     key=lambda xr: (xr[1]["status"] != "fail", xr[0]["lang"], xr[0]["name"]))
    REVIEW_PAGE.write_text(listening_pages.review_page(flagged, SEED_DIR, AUDIO_DIR), "utf-8")
    print(f"Check: {counts['pass']:,} pass, {counts['review']:,} to listen to, {counts['fail']:,} fail."
          f" Page: {REVIEW_PAGE}")
    retakeable = sum(1 for x, entry, _ in items if results[x["name"]]["status"] == "fail" and entry.get("take", 1) < MAX_TAKES)
    if retakeable:
        print(f"  {retakeable:,} failed clips can be recorded again: generate --retake, then check again.")


def ffmpeg(*args, capture=False):
    cmd = ["ffmpeg", "-hide_banner", "-nostdin", "-y", *args]
    res = subprocess.run(cmd, check=True, capture_output=True, text=True)
    return res.stderr if capture else None


TRIM = ("silenceremove=start_periods=1:start_duration=0:start_threshold=-55dB,areverse,"
        "silenceremove=start_periods=1:start_duration=0:start_threshold=-55dB,areverse")


def loudness(src: Path) -> dict:
    """First loudnorm pass: integrated loudness, true peak, range and threshold of the trimmed clip"""
    log = ffmpeg("-i", str(src), "-af", f"{TRIM},loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json",
                 "-f", "null", "-", capture=True)
    return json.loads(log[log.rfind("{"): log.rfind("}") + 1])


def master_one(src: Path, bitrate: int) -> tuple[str, int, int]:
    with wave.open(str(src), "rb") as w:
        rate = w.getframerate()
    m = loudness(src)
    chain = (
        f"{TRIM},loudnorm=I=-16:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
        f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true,"
        "apad=pad_dur=0.06"
    )
    tmp = APP_DIR / f".{src.stem}.mp3"
    # Mono at the seed's own rate (24 kHz from Google, 32 kHz from ElevenLabs): no resampling.
    ffmpeg("-i", str(src), "-af", chain, "-ac", "1", "-ar", str(rate), "-c:a", "libmp3lame", "-b:a", f"{bitrate}k",
           "-map_metadata", "-1", "-id3v2_version", "0", "-write_xing", "1", str(tmp))
    data = tmp.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    final = APP_DIR / f"{digest}.mp3"
    if final.exists():
        tmp.unlink()
    else:
        tmp.replace(final)
    return digest, len(data), rate


def is_study_clip(meta: dict) -> bool:
    """Study's English clips: the expression, meaning and example in US English"""
    return meta.get("accent") == "us" and meta.get("slot") in ("term", "meaning", "example")


def cmd_master(args):
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg not found. On macOS: brew install ffmpeg")
    seed = read_json(SEED_MANIFEST, {})
    if not seed:
        sys.exit("Nothing recorded yet. Run the generate command first.")
    checks = read_json(CHECK_RESULTS, {})
    APP_DIR.mkdir(parents=True, exist_ok=True)
    cache_path = APP_DIR / "master_cache.json"
    cache = read_json(cache_path, {})
    if args.archive_flac:
        FLAC_DIR.mkdir(parents=True, exist_ok=True)
    study = {n: m for n, m in seed.items() if is_study_clip(m) and (SEED_DIR / n).exists()}
    failed = sorted(n for n, m in study.items() if checks.get(n, {}).get("hash") == m["hash"]
                    and checks[n]["status"] == "fail")
    unchecked = sum(1 for n, m in study.items() if checks.get(n, {}).get("hash") != m["hash"])
    clips, rates = [], set()
    lock = threading.Lock()

    def work(item):
        name, meta = item
        src = SEED_DIR / name
        key = f"{meta['hash']}:{args.bitrate}"
        hit = cache.get(name)
        if hit and hit["key"] == key and (APP_DIR / f"{hit['sha256']}.mp3").exists():
            digest, size, rate = hit["sha256"], hit["bytes"], hit.get("rate", 0)
        else:
            digest, size, rate = master_one(src, args.bitrate)
        if args.archive_flac:
            flac = FLAC_DIR / f"{src.stem}.flac"
            if not flac.exists():
                ffmpeg("-i", str(src), "-c:a", "flac", "-compression_level", "8", str(flac))
        with lock:
            cache[name] = {"key": key, "sha256": digest, "bytes": size, "rate": rate}
            rates.add(rate)
            clips.append({"id": meta["id"], "slot": meta["slot"], "sha256": digest, "bytes": size, "text": meta["text"]})

    keep = sorted((n, m) for n, m in study.items() if n not in failed)
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        list(pool.map(work, keep))
    write_json(cache_path, cache)
    clips.sort(key=lambda c: (c["id"], c["slot"]))
    khz = ", ".join(f"{r / 1000:g}" for r in sorted(r for r in rates if r)) or "?"
    AUDIO_MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    AUDIO_MANIFEST.write_text(json.dumps({"schema": 1, "accent": "us", "format": f"mp3 mono {args.bitrate} kbps {khz} kHz",
                                          "clips": clips}, ensure_ascii=False, indent=1), "utf-8")
    total = sum(c["bytes"] for c in clips)
    print(f"Master: {len(clips):,} Study clips, {total / 1e6:.1f} MB in {APP_DIR}; manifest {shown(AUDIO_MANIFEST)}")
    if failed:
        print(f"  Left out {len(failed):,} clips that failed the check (see {REVIEW_PAGE}).")
    if unchecked:
        print(f"  {unchecked:,} clips have not been checked yet: run the check command.")
    kept = sum(1 for m in seed.values() if not is_study_clip(m))
    if kept:
        print(f"  {kept:,} Listen clips stay in the seed until the Listen release reads them.")


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="command", required=True)
    for name in ("plan", "sample", "generate", "check", "master"):
        s = sub.add_parser(name)
        s.add_argument("--workers", type=int, default=4)
        if name != "master":
            s.add_argument("--languages", default=",".join(LANGUAGES), type=languages_of,
                           help=f"any of {','.join(LANGUAGES)} (default: all)")
        if name in ("plan", "sample", "generate"):
            s.add_argument("--provider", choices=sorted(PROVIDERS), default="google")
            s.add_argument("--monthly-cap", type=int, default=None,
                           help="stop when this many characters have been sent this month (0: no cap). Default: the"
                                f" free tier less {FREE_TIER_MARGIN:,}")
        if name in ("plan", "generate"):
            s.add_argument("--voice", help="the voice name (Google) or voice id (ElevenLabs); default: the chosen one")
        if name == "plan":
            s.add_argument("--json", action="store_true", help="print counts as JSON")
            s.add_argument("--names", action="store_true", help="with --json, also list every file name")
        if name == "sample":
            s.add_argument("--voices", help="comma-separated voices to compare (default for Google: "
                                            f"{SAMPLE_VOICES['google']})")
            s.add_argument("--cards", type=int, default=5, help="cards per language (default 5)")
            s.add_argument("--prompts", type=int, default=5, help="narration lines per language (default 5)")
            s.add_argument("--dry-run", action="store_true", help="show what would be recorded; record nothing")
        if name == "generate":
            s.add_argument("--dry-run", action="store_true", help="check the key and voice; record nothing")
            s.add_argument("--retake", action="store_true", help="record again the clips that failed the check")
        if name == "check":
            s.add_argument("--transcriber", choices=["auto", "mlx", "faster", "none"], default="auto")
            s.add_argument("--model", help="Whisper model (default: large-v3-turbo with mlx, small with faster)")
        if name == "master":
            s.add_argument("--bitrate", type=int, choices=[48, 64, 96, 128], default=64)
            s.add_argument("--archive-flac", action="store_true", help="also write lossless FLAC copies")
    args = p.parse_args(argv)
    {"plan": cmd_plan, "sample": cmd_sample, "generate": cmd_generate, "check": cmd_check,
     "master": cmd_master}[args.command](args)


if __name__ == "__main__":
    main()
