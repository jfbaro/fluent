#!/usr/bin/env python3
"""
Fluent audio: record every line with one voice, check every clip, then master the app's MP3s.
Specification: docs/audio/audio-pipeline-spec.md. Voice, presets and free tier: docs/decisions/0046-recorded-voice.md.

What is recorded, per language (--languages, default en,pt-BR,es,fr):
  en              each card's expression, English meaning and English example (Study and Listen), and Listen's
                  narration in English
  pt-BR, es, fr   each card's meaning in that language, and Listen's narration in that language (Listen)
One voice for every language: Google Chirp 3 HD "Charon" by default (--provider, --voice). Lines are recorded in the
order a learner meets them: the narration, then card by card, so a run that stops part way leaves whole cards.
Each voice keeps its own recordings (audio/seed/<voice>/), so a second voice can be added later and a learner's phone
downloads only the voice it uses.

Commands, each safe to re-run:

  plan      Count lines and characters, how many are recorded, and the months of free tier they need. No key.
  sample    Record a few cards and narration lines with one or more voices into audio/samples/, and write
            audio/samples/index.html to compare them by ear before the full run. --dry-run records nothing.
  compare   Measure the sample of each voice: how well Whisper understands it in each language, its pitch, how much
            the pitch moves, how statements end, and its pace. Adds the table to the sample page.
  generate  Record into audio/seed/<voice>/ (16-bit WAV). Resumable: a line whose words, voice and settings did not change is
            skipped, and clips that say old words come first. Keeps a count of characters per provider and month in
            audio/characters.json and stops before
            the free tier runs out (--monthly-cap). --dry-run checks the key and voice and records nothing.
            --retake records again, with a small change, the clips the check failed (three takes at most).
  check     Measure every recorded clip and transcribe it back with Whisper; write audio/seed/<voice>/check.json
            and audio/seed/<voice>/review.html with the clips a person should listen to.
  verdict   Keep what a person heard on the review page: --ok CLIP... sound right (they pass), --redo CLIP... sound
            wrong (they fail, so --retake records them again). A verdict holds for the take that was heard; a new
            take is checked afresh. Kept in audio/seed/<voice>/verdicts.json.
  master    From the seed only: trim silence, two-pass loudness normalisation to -16 LUFS, a 60 ms tail, mono MP3 at
            a constant 64 kbps, named by the SHA-256 of its bytes (audio/app/<sha>.mp3). Study's English clips go
            into content/audio/audio-manifest.json; Listen's other meanings and narration into
            content/audio/listen-manifest.json. Clips that failed the check, that say words the catalog has since
            changed, or whose card left the catalog are left out; their recordings stay in the seed.
  archive   Write audio/archive/fluent-recordings-<date>.tar: the seed as FLAC, what was recorded, checked and heard,
            the character count and the app clips the manifests name, each with its SHA-256 (decision 0146). The
            recordings never go into Git; this file goes to Google Drive.
  restore   Put an archive back into the work folder (or --into another), checking every file; never overwrites a
            file that differs. Decodes the seed back to WAV, so every command above works as before.

On the Mac (Python 3.9+, ffmpeg; Whisper in ~/.venvs/fluent-audio for the check):
  npm run audio:plan
  python3 tools/audio/generate_audio.py sample                          # the candidate voices
  ~/.venvs/fluent-audio/bin/python tools/audio/generate_audio.py compare  # then open audio/samples/index.html
  python3 tools/audio/generate_audio.py generate --languages en,pt-BR --dry-run
  python3 tools/audio/generate_audio.py generate --languages en,pt-BR
  ~/.venvs/fluent-audio/bin/python tools/audio/generate_audio.py check
  python3 tools/audio/generate_audio.py generate --languages en,pt-BR --retake && (check again)
  python3 tools/audio/generate_audio.py verdict --ok NAME.wav --redo OTHER.wav   # after listening to review.html
  python3 tools/audio/generate_audio.py master --archive-flac
  npm run deploy                                                       # uploads only new clips
  npm run audio:archive                                                # then upload the file to Google Drive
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
import statistics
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
import recordings_archive  # noqa: E402
from spoken_lines import (  # noqa: E402
    CATALOG, KINDS, LANGUAGES, LISTEN_PROMPTS, ROOT, accepted_forms, build_lines, card_lines, load_cards,
    load_prompts, prompt_lines, sample_cards, sample_prompts,
)
from voices import PROVIDERS, KeyRefused, LineRefused, QuotaExhausted, make_voice  # noqa: E402

AUDIO_DIR = Path(os.environ.get("FLUENT_AUDIO_DIR") or ROOT / "audio")
SEED_ROOT = AUDIO_DIR / "seed"
SAMPLES_DIR = AUDIO_DIR / "samples"
FLAC_ROOT = AUDIO_DIR / "seed-flac"
APP_DIR = AUDIO_DIR / "app"
ARCHIVE_DIR = AUDIO_DIR / "archive"
LEDGER = AUDIO_DIR / "characters.json"
COMPARISON = SAMPLES_DIR / "compare.json"
AUDIO_MANIFEST = ROOT / "content/audio/audio-manifest.json"
LISTEN_MANIFEST = ROOT / "content/audio/listen-manifest.json"

# Stop this many characters short of the free tier, for anything else the account sends in the same month
FREE_TIER_MARGIN = 50_000
MAX_TAKES = 3
# Male voices Google describes as informative, firm, knowledgeable, clear, even or smooth: the brief is a confident
# executive who is not arrogant (decision 0046)
SAMPLE_VOICES = {"google": "Charon,Rasalgethi,Orus,Alnilam,Sadaltager,Iapetus,Schedar,Algieba", "elevenlabs": None}


class Store:
    """Where one voice's recordings live: its seed clips, what was recorded, the check results, what a person heard
    and the review page"""

    def __init__(self, voice):
        self.dir = SEED_ROOT / voice.label
        self.manifest = self.dir / "seed_manifest.json"
        self.checks = self.dir / "check.json"
        self.verdicts = self.dir / "verdicts.json"
        self.review = self.dir / "review.html"
        self.flac = FLAC_ROOT / voice.label


# ------------------------------------------------------------------------------------------------
# Small stores: JSON files written atomically
# ------------------------------------------------------------------------------------------------

def read_json(path: Path, default):
    return json.loads(path.read_text("utf-8")) if path.exists() else default


def replace_text(path: Path, text: str):
    """Writes the file whole: a reader gets the old text or the new one, never half of one"""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.tmp")
    tmp.write_text(text, "utf-8")
    tmp.replace(path)


def write_json(path: Path, value):
    replace_text(path, json.dumps(value, ensure_ascii=False, indent=1, sort_keys=True))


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


def says_old_words(entry: dict | None, text: str | None) -> bool:
    """Whether a clip was recorded from words the catalog or the narration has since changed"""
    return entry is not None and text is not None and entry.get("text") != text


def lines_to_record(store, manifest: dict, languages, retake: bool = False) -> list[dict]:
    """Every line of these languages at the take it is on, as plan counts them and generate records them"""
    checks = read_json(store.checks, {})
    return current_takes(build_lines(load_cards(), load_prompts(), languages), manifest, checks, retake)


def current_takes(lines: list[dict], manifest: dict, checks: dict, retake: bool) -> list[dict]:
    """Each line at the take it is on; with retake, the next take for a clip whose current take failed the check.
    A line whose words or pronunciation hints changed starts again from its first take."""
    out = []
    for x in lines:
        entry = manifest.get(x["name"], {})
        same_words = entry.get("text") == x["text"] and (entry.get("hints") or []) == x.get("hints", [])
        take = entry.get("take", 1) if same_words else 1
        if retake and same_words and checks.get(x["name"], {}).get("status") == "fail" and take < MAX_TAKES and \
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
    store = Store(voice)
    manifest = read_json(store.manifest, {})
    # A clip recorded again is on a later take: counted at its first take, it would look still to record (R50).
    lines = lines_to_record(store, manifest, args.languages)
    if args.json:
        summary = {}
        for x in lines:
            g = summary.setdefault(x["lang"], {}).setdefault(x["kind"], {"lines": 0, "characters": 0})
            g["lines"] += 1
            g["characters"] += len(x["text"])
        print(json.dumps({"voice": voice.label, "lines": summary,
                          "names": [x["name"] for x in lines] if args.names else None}, ensure_ascii=False))
        return
    todo = report(lines, voice, store.dir, manifest, "Plan (no API call, no cost)")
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
    write_json(SAMPLES_DIR / "lines.json", [{k: x[k] for k in ("name", "text", "kind", "lang")} for x in lines])
    page = SAMPLES_DIR / "index.html"
    page.write_text(listening_pages.sample_page(lines, [v.label for v in voices], SAMPLES_DIR), "utf-8")
    print(f"Listen: open {page}")
    print("Then measure every voice: ~/.venvs/fluent-audio/bin/python tools/audio/generate_audio.py compare")


def line_of(name: str, entry: dict) -> dict:
    """A recorded line as the check sees it, from its manifest entry"""
    hints = entry.get("hints") or []
    return {"name": name, "text": entry["text"], "kind": entry["kind"], "lang": entry["lang"], "hints": hints,
            "accept": accepted_forms(entry["text"], hints)}


def is_statement(text: str) -> bool:
    return text.rstrip("\"”’»)").endswith((".", "!"))


def mean(values) -> float | None:
    return round(sum(values) / len(values), 3) if values else None


def median(values) -> float | None:
    return round(statistics.median(values), 2) if values else None


def voice_summary(items: list[tuple[dict, dict]]) -> dict:
    """One voice's sample in numbers, per language: how many words Whisper got wrong in sentences, how alike the
    expressions sounded, the pace, the pitch, how much it moves and how statements end"""
    langs = {}
    for x, r in items:
        g = langs.setdefault(x["lang"], {"wer": [], "term": [], "pace": [], "f0": [], "spread": [], "end": [],
                                         "flagged": 0})
        if "score" in r:
            (g["term"] if x["kind"] == "term" else g["wer"]).append(r["score"])
        if r.get("status", "pass") != "pass":
            g["flagged"] += 1
        sentence = x["kind"] != "term"
        pace = clip_check.pace_of(x, r["measure"])
        if pace and sentence:
            g["pace"].append(pace)
        p = r.get("pitch")
        if p:
            g["f0"].append(p["f0_hz"])
            if sentence:
                g["spread"].append(p["spread_st"])
                if is_statement(x["text"]):
                    g["end"].append(p["end_st"])
    per_lang = {lang: {"words_wrong": mean(g["wer"]), "expression_match": mean(g["term"]),
                       "pace_cps": median(g["pace"]), "pitch_hz": median(g["f0"]), "movement_st": median(g["spread"]),
                       "statement_end_st": median(g["end"]), "flagged": g["flagged"]}
                for lang, g in sorted(langs.items(), key=lambda kv: LANGUAGES.index(kv[0]))}
    wrong = [v["words_wrong"] for v in per_lang.values() if v["words_wrong"] is not None]
    return {"lines": len(items), "words_wrong": mean(wrong), "flagged": sum(v["flagged"] for v in per_lang.values()),
            "languages": per_lang}


def cmd_compare(args):
    if args.voices:
        labels = [make_voice(args.provider, v.strip()).label for v in args.voices.split(",") if v.strip()]
    else:
        labels = sorted(d.name for d in SAMPLES_DIR.iterdir() if (d / "manifest.json").exists()) \
            if SAMPLES_DIR.exists() else []
    if not labels:
        sys.exit("No sample yet. Run the sample command first.")
    transcriber = clip_check.make_transcriber(args.transcriber, args.model)
    if transcriber is None:
        print("No Whisper library found: comparing measurements only. Run this command with"
              " ~/.venvs/fluent-audio/bin/python for the full comparison.")
    summaries = {}
    for label in labels:
        folder = SAMPLES_DIR / label
        manifest = read_json(folder / "manifest.json", {})
        results = read_json(folder / "check.json", {})
        items = []
        for name, entry in sorted(manifest.items()):
            path = folder / name
            if not path.exists():
                continue
            x = line_of(name, entry)
            old = results.get(name, {})
            fresh = old.get("hash") == entry["hash"]
            r = {"hash": entry["hash"],
                 "measure": clip_check.measure_of(old, entry["hash"], path),
                 "pitch": old["pitch"] if fresh and "pitch" in old else clip_check.pitch(path)}
            heard = old.get("heard") if fresh else None
            if heard is None and transcriber is not None:
                heard = transcriber(path, x["lang"])
            if heard is not None:
                status, reasons, score = clip_check.compare(x, heard)
                r.update({"heard": heard, "status": status, "reasons": reasons, "score": score})
            results[name] = r
            items.append((x, r))
        write_json(folder / "check.json", results)
        summaries[label] = voice_summary(items)
        print(f"  {label}: {len(items)} clips measured", flush=True)
    write_json(COMPARISON, summaries)
    rows = listening_pages.comparison_rows(summaries)
    print(listening_pages.comparison_text(rows))
    lines = read_json(SAMPLES_DIR / "lines.json", [])
    if lines:
        page = SAMPLES_DIR / "index.html"
        page.write_text(listening_pages.sample_page(lines, labels, SAMPLES_DIR, rows), "utf-8")
        print(f"Page with the table and every clip: {page}")
    print(f"Numbers per language: {COMPARISON}")


def cmd_generate(args):
    voice = make_voice(args.provider, args.voice)
    store = Store(voice)
    manifest = read_json(store.manifest, {})
    lines = lines_to_record(store, manifest, args.languages, args.retake)
    if args.retake:
        lines = [x for x in lines if x.get("take", 1) > manifest.get(x["name"], {}).get("take", 1)]
    # Under a monthly cap, a clip that says old words comes before a line with no clip yet (decision 0086)
    lines.sort(key=lambda x: not says_old_words(manifest.get(x["name"]), x["text"]))
    title = "Retakes of clips that failed the check" if args.retake else "This run"
    todo = report(lines, voice, store.dir, manifest,
                  f"{title} ({'dry run, records nothing' if args.dry_run else 'recording'})")
    cap = monthly_cap(voice, args.monthly_cap)
    ledger = Ledger()
    report_budget(voice, ledger, cap, todo)
    check_account(voice, args.languages)
    if args.dry_run or not todo:
        return
    if not voice.key:
        sys.exit(f"No {voice.provider} key: set it in the environment or the key file (see --help).")
    finish(record(lines, voice, store.dir, store.manifest, ledger, cap, args.workers), "Recording")


def cmd_check(args):
    voice = make_voice(args.provider, args.voice)
    store = Store(voice)
    manifest = read_json(store.manifest, {})
    if not manifest:
        sys.exit(f"Nothing recorded yet with {voice.label}. Run the generate command first.")
    results = read_json(store.checks, {})
    verdicts = read_json(store.verdicts, {})
    wanted = set(args.languages)
    items = [(line_of(name, entry), entry, store.dir / name) for name, entry in sorted(manifest.items())
             if entry.get("lang") in wanted and (store.dir / name).exists()]
    transcriber = clip_check.make_transcriber(args.transcriber, args.model)
    if transcriber is None:
        print("No Whisper library found: checking measurements only. For the full check run this command with"
              " ~/.venvs/fluent-audio/bin/python (pip install mlx-whisper, or faster-whisper).")
    measured = []
    for x, entry, path in items:
        measured.append((x, clip_check.measure_of(results.get(x["name"], {}), entry["hash"], path)))
    paces = clip_check.median_paces(measured)
    done = 0
    started = time.time()
    model = getattr(transcriber, "model", None)
    for (x, m), (_, entry, path) in zip(measured, items):
        old = results.get(x["name"], {})
        made_by = old.get("model", clip_check.LARGE_MODEL)
        # A transcript of the same take is kept when the same model made it, when the clip passed, or when the large
        # model made it: a quick first pass with a small model (--model) leaves only the doubtful clips to the large
        # one, and never overrules it.
        heard_before = old.get("hash") == entry["hash"] and "heard" in old and (
            made_by in (model, clip_check.LARGE_MODEL) or old.get("status") == "pass")
        median_pace = paces.get((x["lang"], x["kind"]))
        pace = clip_check.pace_of(x, m)
        status, reasons = clip_check.judge_signal(m, x["kind"], pace / median_pace if pace and median_pace else None)
        result = {"hash": entry["hash"], "measure": m}
        if transcriber is not None:
            heard = old["heard"] if heard_before else transcriber(path, x["lang"])
            said, why, score = clip_check.compare(x, heard)
            status, reasons = clip_check.worst(status, said), reasons + why
            result.update({"heard": heard, "score": score, "model": made_by if heard_before else model})
            if not heard_before:
                done += 1
                if done % 100 == 0:
                    write_json(store.checks, results)
                    print(f"  {done:,} transcribed, {(time.time() - started) / done:.2f} s each", flush=True)
        if entry.get("hints_refused"):
            status = clip_check.worst(status, "review")
            reasons.append("pronunciation hint refused; recorded without it")
        result.update({"status": status, "reasons": reasons, "take": entry.get("take", 1)})
        results[x["name"]] = clip_check.with_verdict(result, verdicts.get(x["name"]))
    write_json(store.checks, results)
    counts = {s: sum(1 for x, _, _ in items if results[x["name"]]["status"] == s) for s in ("pass", "review", "fail")}
    flagged = sorted(((x, results[x["name"]]) for x, _, _ in items if results[x["name"]]["status"] != "pass"),
                     key=lambda xr: (xr[1]["status"] != "fail", xr[0]["lang"], xr[0]["name"]))
    store.review.write_text(listening_pages.review_page(flagged, store.dir, store.dir), "utf-8")
    print(f"Check: {counts['pass']:,} pass, {counts['review']:,} to listen to, {counts['fail']:,} fail."
          f" Page: {store.review}")
    retakeable = sum(1 for x, entry, _ in items
                     if results[x["name"]]["status"] == "fail" and entry.get("take", 1) < MAX_TAKES)
    if retakeable:
        print(f"  {retakeable:,} failed clips can be recorded again: generate --retake, then check again.")


def cmd_verdict(args):
    """Keeps what a person heard on the review page. A clip that sounds right passes and master keeps it; one that
    sounds wrong fails, so generate --retake records it again and master leaves it out. Each verdict holds for the
    take that was heard."""
    voice = make_voice(args.provider, args.voice)
    store = Store(voice)
    manifest = read_json(store.manifest, {})
    asked = {**{name: "ok" for name in args.ok}, **{name: "redo" for name in args.redo}}
    if not asked:
        sys.exit("Name the clips: --ok for those that sound right, --redo for those that sound wrong.")
    both = sorted(set(args.ok) & set(args.redo))
    unknown = sorted(name for name in asked if name not in manifest)
    if both or unknown:
        sys.exit("; ".join(([f"both right and wrong: {', '.join(both)}"] if both else []) +
                           ([f"not recorded with {voice.label}: {', '.join(unknown)}"] if unknown else [])))
    verdicts = read_json(store.verdicts, {})
    checks = read_json(store.checks, {})
    for name, verdict in asked.items():
        verdicts[name] = {"hash": manifest[name]["hash"], "verdict": verdict}
        if name in checks:
            checks[name] = clip_check.with_verdict(checks[name], verdicts[name])
    write_json(store.verdicts, verdicts)
    write_json(store.checks, checks)
    redo = [name for name, verdict in asked.items() if verdict == "redo"]
    last = [name for name in redo if manifest[name].get("take", 1) >= MAX_TAKES]
    print(f"Verdicts kept in {shown(store.verdicts)}: {len(asked) - len(redo):,} sound right, {len(redo):,} sound"
          " wrong. master now keeps the first and leaves out the second; check again to update the review page.")
    if len(redo) > len(last):
        print(f"  {len(redo) - len(last):,} can be recorded again: generate --retake, then check again.")
    if last:
        print(f"  {len(last):,} had their last take. Change their words or add a pronunciation hint in"
              f" tools/audio/spoken_lines.py, then generate records them from a first take: {', '.join(last)}")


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


def flac_copy(src: Path, flac_dir: Path) -> Path:
    """The seed clip's lossless FLAC copy, written again only when the clip is newer than it"""
    flac = flac_dir / f"{src.stem}.flac"
    if not flac.exists() or flac.stat().st_mtime_ns < src.stat().st_mtime_ns:
        flac_dir.mkdir(parents=True, exist_ok=True)
        ffmpeg("-i", str(src), "-c:a", "flac", "-compression_level", "8", str(flac))
    return flac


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
    # Mono at the seed's own rate (24 kHz from Google, 32 kHz from ElevenLabs): no resampling. Constant bit rate, so
    # Listen can tell a clip's length from its size before it downloads.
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


def is_listen_clip(meta: dict) -> bool:
    """Listen's own clips: a card's meaning in Portuguese, Spanish or French, and the narration in every language.
    Listen plays Study's English clips too, so they are not repeated."""
    return meta.get("kind") == "prompt" or (meta.get("slot") == "meaning" and meta.get("lang") != "en")


def cmd_master(args):
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg not found. On macOS: brew install ffmpeg")
    voice = make_voice(args.provider, args.voice)
    store = Store(voice)
    seed = read_json(store.manifest, {})
    if not seed:
        sys.exit(f"Nothing recorded yet with {voice.label}. Run the generate command first.")
    checks = read_json(store.checks, {})
    APP_DIR.mkdir(parents=True, exist_ok=True)
    cache_path = APP_DIR / "master_cache.json"
    cache = read_json(cache_path, {})
    if args.archive_flac:
        store.flac.mkdir(parents=True, exist_ok=True)
    # A clip is named in the manifests only while it says what its card says now: an edited line goes back to the
    # device voice until it is recorded again, and a retired card's clips stay in the seed but leave the app (R84).
    said_now = {x["name"]: x["text"] for x in build_lines(load_cards(), load_prompts(), LANGUAGES)}
    recorded = {n: m for n, m in seed.items() if (is_study_clip(m) or is_listen_clip(m)) and (store.dir / n).exists()}
    old_words = sum(1 for n, m in recorded.items() if says_old_words(m, said_now.get(n)))
    retired = sum(1 for n in recorded if n not in said_now)
    wanted = {n: m for n, m in recorded.items() if said_now.get(n) == m["text"]}
    failed = sorted(n for n, m in wanted.items()
                    if checks.get(n, {}).get("hash") == m["hash"] and checks[n]["status"] == "fail")
    unchecked = sum(1 for n, m in wanted.items() if checks.get(n, {}).get("hash") != m["hash"])
    done, rates = {}, set()
    lock = threading.Lock()

    def work(item):
        name, meta = item
        src = store.dir / name
        key = f"{voice.label}:{meta['hash']}:{args.bitrate}"
        hit = cache.get(key)
        if hit and (APP_DIR / f"{hit['sha256']}.mp3").exists():
            digest, size, rate = hit["sha256"], hit["bytes"], hit.get("rate", 0)
        else:
            digest, size, rate = master_one(src, args.bitrate)
        if args.archive_flac:
            flac_copy(src, store.flac)
        with lock:
            cache[key] = {"sha256": digest, "bytes": size, "rate": rate}
            rates.add(rate)
            done[name] = {"sha256": digest, "bytes": size}

    keep = sorted((n, m) for n, m in wanted.items() if n not in failed)
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        list(pool.map(work, keep))
    write_json(cache_path, cache)
    khz = ", ".join(f"{r / 1000:g}" for r in sorted(r for r in rates if r)) or "?"
    fmt = f"mp3 mono {args.bitrate} kbps {khz} kHz"
    study = sorted(({"id": m["id"], "slot": m["slot"], **done[n], "text": m["text"]}
                    for n, m in keep if is_study_clip(m)), key=lambda c: (c["id"], c["slot"]))
    listen = sorted(({"id": m["id"], "slot": "meaning", "lang": m["lang"], **done[n], "text": m["text"]}
                     for n, m in keep if is_listen_clip(m) and m.get("kind") != "prompt"),
                    key=lambda c: (c["id"], c["lang"]))
    prompts = sorted(({"cue": m["cue"], "locale": m["lang"], **done[n], "text": m["text"]}
                      for n, m in keep if m.get("kind") == "prompt"), key=lambda c: (c["cue"], c["locale"]))
    write_manifest(AUDIO_MANIFEST, {"schema": 1, "voice": voice.slug, "accent": "us", "format": fmt, "clips": study})
    write_manifest(LISTEN_MANIFEST, {"schema": 1, "voice": voice.slug, "format": fmt, "clips": listen,
                                     "prompts": prompts})
    size = sum(c["bytes"] for c in study) / 1e6
    print(f"Master ({voice.label}, {fmt}): {len(study):,} Study clips ({size:.1f} MB) in {shown(AUDIO_MANIFEST)};"
          f" {len(listen):,} Listen meanings and {len(prompts):,} narration lines in {shown(LISTEN_MANIFEST)}."
          f" Files in {APP_DIR}.")
    if failed:
        print(f"  Left out {len(failed):,} clips that failed the check (see {store.review}).")
    if old_words:
        print(f"  Left out {old_words:,} clips that say old words: generate records them again.")
    if retired:
        print(f"  Left out {retired:,} clips of retired cards; their recordings are kept in {store.dir}.")
    if unchecked:
        print(f"  {unchecked:,} clips have not been checked yet: run the check command.")


def manifest_clips() -> set[str]:
    """The SHA-256 of every app clip the manifests in Git name: Study's, Listen's meanings and its narration"""
    study = read_json(AUDIO_MANIFEST, {})
    listen = read_json(LISTEN_MANIFEST, {})
    return {c["sha256"] for c in study.get("clips", []) + listen.get("clips", []) + listen.get("prompts", [])}


def cmd_archive(args):
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg not found. On macOS: brew install ffmpeg")
    voice_dirs = sorted(p for p in SEED_ROOT.glob("*") if p.is_dir())
    if not voice_dirs:
        sys.exit(f"Nothing recorded in {SEED_ROOT}: there is nothing to archive.")
    for voice in voice_dirs:
        wavs = sorted(voice.glob("*.wav"))
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
            list(pool.map(lambda src: flac_copy(src, FLAC_ROOT / voice.name), wavs))
        print(f"{voice.name}: {len(wavs):,} seed clips have a current FLAC copy in {shown(FLAC_ROOT / voice.name)}.")
    named = manifest_clips()
    absent = sorted(sha for sha in named if not (APP_DIR / f"{sha}.mp3").exists())
    members = recordings_archive.archive_members(AUDIO_DIR, named)
    out = Path(args.out) if args.out else ARCHIVE_DIR / f"fluent-recordings-{datetime.now():%Y-%m-%d}.tar"
    size = recordings_archive.write_archive(AUDIO_DIR, members, out)
    print(f"Archive: {out} ({size / 1e6:,.1f} MB, {len(members):,} files and their SHA-256).")
    if absent:
        print(f"  {len(absent):,} app clips the manifests name are not in {APP_DIR}, such as {absent[0]}.mp3;"
              " master makes them again from the seed.")
    print("  Upload it to the \"Fluent recordings\" folder in Google Drive, then delete all but the two newest there"
          " (docs/audio/audio-pipeline-spec.md, section 9).")


def cmd_restore(args):
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg not found. On macOS: brew install ffmpeg")
    into = Path(args.into).resolve() if args.into else AUDIO_DIR
    try:
        done = recordings_archive.restore_archive(Path(args.archive), into)
    except (ValueError, OSError) as error:
        sys.exit(f"Nothing restored: {error}")
    decoded = 0
    for flac_dir in sorted(p for p in (into / "seed-flac").glob("*") if p.is_dir()):
        for flac in sorted(flac_dir.glob("*.flac")):
            wav = into / "seed" / flac_dir.name / f"{flac.stem}.wav"
            if wav.exists():
                continue
            wav.parent.mkdir(parents=True, exist_ok=True)
            ffmpeg("-i", str(flac), "-c:a", "pcm_s16le", "-map_metadata", "-1", str(wav))
            # As old as its FLAC copy, so the next archive does not encode it again
            stamp = flac.stat()
            os.utime(wav, ns=(stamp.st_atime_ns, stamp.st_mtime_ns))
            decoded += 1
    print(f"Restored into {into}: {done.written:,} files written, {done.unchanged:,} already there and identical,"
          f" {decoded:,} seed clips decoded from FLAC to WAV.")


def write_manifest(path: Path, value: dict):
    replace_text(path, json.dumps(value, ensure_ascii=False, indent=1) + "\n")


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="command", required=True)
    for name in ("plan", "sample", "compare", "generate", "check", "verdict", "master", "archive", "restore"):
        s = sub.add_parser(name)
        s.add_argument("--workers", type=int, default=4)
        s.add_argument("--provider", choices=sorted(PROVIDERS), default="google")
        if name in ("plan", "sample", "generate", "check"):
            s.add_argument("--languages", default=",".join(LANGUAGES), type=languages_of,
                           help=f"any of {','.join(LANGUAGES)} (default: all)")
        if name in ("plan", "sample", "generate"):
            s.add_argument("--monthly-cap", type=int, default=None,
                           help="stop when this many characters have been sent this month (0: no cap). Default: the"
                                f" free tier less {FREE_TIER_MARGIN:,}")
        if name in ("plan", "generate", "check", "verdict", "master"):
            s.add_argument("--voice", help="the voice name (Google) or voice id (ElevenLabs); default: the chosen one")
        if name in ("sample", "compare"):
            s.add_argument("--voices", help="comma-separated voices (default for sample: "
                                            f"{SAMPLE_VOICES['google']}; for compare: every voice sampled)")
        if name in ("check", "compare"):
            s.add_argument("--transcriber", choices=["auto", "mlx", "faster", "none"], default="auto")
            s.add_argument("--model", help="Whisper model (default: large-v3-turbo with mlx, small with faster)")
        if name == "plan":
            s.add_argument("--json", action="store_true", help="print counts as JSON")
            s.add_argument("--names", action="store_true", help="with --json, also list every file name")
        if name == "sample":
            s.add_argument("--cards", type=int, default=8, help="cards per language (default 8)")
            s.add_argument("--prompts", type=int, default=5, help="narration lines per language (default 5)")
            s.add_argument("--dry-run", action="store_true", help="show what would be recorded; record nothing")
        if name == "generate":
            s.add_argument("--dry-run", action="store_true", help="check the key and voice; record nothing")
            s.add_argument("--retake", action="store_true", help="record again the clips that failed the check")
        if name == "verdict":
            s.add_argument("--ok", nargs="+", default=[], metavar="CLIP",
                           help="file names of clips that sound right, as on the review page")
            s.add_argument("--redo", nargs="+", default=[], metavar="CLIP",
                           help="file names of clips that sound wrong")
        if name == "master":
            s.add_argument("--bitrate", type=int, choices=[48, 64, 96, 128], default=64)
            s.add_argument("--archive-flac", action="store_true", help="also write lossless FLAC copies")
        if name == "archive":
            s.add_argument("--out", help="where to write the archive (default: audio/archive/fluent-recordings-DATE.tar)")
        if name == "restore":
            s.add_argument("archive", help="the archive file, as downloaded from Google Drive")
            s.add_argument("--into", help="the work folder to restore into (default: FLUENT_AUDIO_DIR or audio/)")
    args = p.parse_args(argv)
    {"plan": cmd_plan, "sample": cmd_sample, "compare": cmd_compare, "generate": cmd_generate, "check": cmd_check,
     "verdict": cmd_verdict, "master": cmd_master, "archive": cmd_archive, "restore": cmd_restore}[args.command](args)


if __name__ == "__main__":
    main()
