#!/usr/bin/env python3
"""
Fluent pronunciation audio: ElevenLabs lossless seed + content-addressed app MP3s.
Specification: docs/audio/audio-pipeline-spec.md (v2).

Three commands, each safe to re-run:

  plan      Count clips and characters per slot. No API key, no cost.
  generate  Stage 1. Download lossless WAV (wav_32000) per clip into audio/seed/.
            Resumable: a SHA-256 of (text, voice, model, format, settings) skips unchanged clips.
  master    Stage 2. From the WAV seed only: two-pass loudness normalisation to -16 LUFS,
            leading-silence trim, 60 ms tail, mono MP3 at 64 kbps / 32 kHz, named by the SHA-256
            of the MP3 bytes (audio/app/<sha>.mp3). Optional lossless FLAC archive.
            Writes content/audio/audio-manifest.json, which the release build turns into the audio index.

Scope (docs/decisions/0005): US accent for the expression, its English meaning and its example.
UK audio is parked; --accents us,uk adds UK clips for expressions whose pronunciation differs.

Quick start (macOS, Python 3.9+, ffmpeg):
  python3 tools/audio/generate_audio.py plan
  export ELEVENLABS_API_KEY=... ELEVENLABS_US_VOICE_ID=...
  python3 tools/audio/generate_audio.py generate --sample 30     # listen before the full run
  python3 tools/audio/generate_audio.py generate
  python3 tools/audio/generate_audio.py master --archive-flac
  npm run deploy                                                  # uploads only new clips
"""

import argparse
import concurrent.futures
import csv
import hashlib
import json
import os
import shutil
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CATALOG = ROOT / "content/catalog/candidates-v8.1.0.csv"
SEED_DIR = ROOT / "audio/seed"
FLAC_DIR = ROOT / "audio/seed-flac"
APP_DIR = ROOT / "audio/app"
AUDIO_MANIFEST = ROOT / "content/audio/audio-manifest.json"

MODEL = "eleven_v4"
SEED_FORMAT = "wav_32000"  # lossless 32 kHz / 16-bit PCM; 44.1 kHz WAV needs the Pro plan
VOICE_SETTINGS = {"stability": 0.72, "similarity_boost": 0.75, "style": 0.0, "use_speaker_boost": True, "speed": 0.96}
SEED = 42

# Expressions spoken letter by letter or by their spoken form (both accents).
SPOKEN_OVERRIDES = {
    "ICQA": "I-C-Q-A", "CPT": "C-P-T", "TOT": "T-O-T", "IXD": "I-X-D", "ISA": "I-S-A", "DSP": "D-S-P",
    "FBA": "F-B-A", "ASN": "A-S-N", "FFP": "F-F-P", "DEA": "D-E-A", "DPMO": "D-P-M-O", "PR FAQ": "P-R, F-A-Q",
    "WBR": "W-B-R", "COE": "C-O-E", "OEE": "O-E-E", "QBR": "Q-B-R", "SOW": "S-O-W", "RFP": "R-F-P",
    "MOQ": "M-O-Q", "UAT": "U-A-T", "FCL": "F-C-L", "HS code": "H-S code", "DDP": "D-D-P", "VTO": "V-T-O",
    "RTV": "R-T-V", "TI-HI": "tie high", "FEFO": "fee-foe", "MAPE": "mayp", "SKU": "skew",
    "SKU rationalization": "skew rationalization", "SLAM": "slam", "PIT": "pit", "COGS": "cogs",
}

# High-risk words where the model needs inline IPA (eleven_v4). Expressions only.
IPA_US = {
    "buoy": "/ˈbuːi/", "byzantine": "/ˈbɪzəntiːn/", "acumen": "/əˈkjuːmən/", "chassis": "/ˈtʃæsi/",
    "mezzanine": "/ˈmɛzəniːn/", "caveat": "/ˈkæviɑːt/", "placate": "/ˈpleɪkeɪt/", "demur": "/dɪˈmɜːr/",
    "eschew": "/ɪsˈtʃuː/", "quash": "/kwɑːʃ/", "stymie": "/ˈstaɪmi/", "sanguine": "/ˈsæŋɡwɪn/",
    "kludge": "/kluːdʒ/", "takt time": "/tɑːkt taɪm/", "poka-yoke": "/ˌpoʊkəˈjoʊkeɪ/",
    "gemba walk": "/ˈɡɛmbə wɔːk/", "andon cord": "/ˈændɑːn kɔːrd/", "vis-à-vis": "/ˌviːzəˈviː/",
}
IPA_UK = {
    "buoy": "/bɔɪ/", "byzantine": "/baɪˈzæntaɪn/", "acumen": "/ˈækjʊmən/", "chassis": "/ˈʃæsi/",
    "mezzanine": "/ˌmɛzəˈniːn/", "caveat": "/ˈkæviæt/", "placate": "/pləˈkeɪt/", "demur": "/dɪˈmɜː/",
    "eschew": "/ɪsˈtʃuː/", "quash": "/kwɒʃ/", "stymie": "/ˈstaɪmi/", "sanguine": "/ˈsæŋɡwɪn/",
    "kludge": "/kluːdʒ/", "have leverage": "have /ˈliːvərɪdʒ/", "reach an impasse": "reach an /ˈɪmpɑːs/",
    "at your leisure": "at your /ˈlɛʒə/", "dock scheduling": "dock /ˈʃɛdjuːlɪŋ/",
    "appointment scheduling": "appointment /ˈʃɛdjuːlɪŋ/", "finite capacity scheduling": "finite capacity /ˈʃɛdjuːlɪŋ/",
    "reschedule-in message": "/ˌriːˈʃɛdjuːl/ in message", "reschedule-out message": "/ˌriːˈʃɛdjuːl/ out message",
}

SLOTS = ("term", "meaning", "example")


def spoken(text, accent, slot):
    text = text.strip()
    if slot == "term":
        if text in SPOKEN_OVERRIDES:
            return SPOKEN_OVERRIDES[text], "acronym"
        traps = IPA_US if accent == "us" else IPA_UK
        if text in traps:
            return traps[text], "ipa"
    return text, ""


def load_rows():
    with CATALOG.open("r", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def build_jobs(rows, accents, slots):
    jobs = []
    for r in rows:
        cid = r["id"]
        uk_differs = r["audio_text_us"].strip() != r["audio_text_uk"].strip() or r.get("ipa_us", "").strip() != ""
        for slot in slots:
            raw_us = {"term": r["audio_text_us"], "meaning": r["meaning_en"], "example": r["example"]}[slot]
            text, tag = spoken(raw_us, "us", slot)
            if "us" in accents and text:
                jobs.append({"id": cid, "slot": slot, "accent": "us", "text": text, "tag": tag})
            # UK is parked: only expressions whose pronunciation differs, and only when requested.
            if "uk" in accents and slot == "term" and uk_differs:
                text_uk, tag_uk = spoken(r["audio_text_uk"], "uk", slot)
                jobs.append({"id": cid, "slot": slot, "accent": "uk", "text": text_uk, "tag": tag_uk})
    return jobs


def seed_name(job):
    return f"{job['id']}-{job['slot']}-{job['accent']}.wav"


def job_hash(job, voice_id):
    payload = json.dumps([job["text"], voice_id, MODEL, SEED_FORMAT, VOICE_SETTINGS, SEED], ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


# ------------------------------------------------------------------------------------------------
# plan
# ------------------------------------------------------------------------------------------------

def cmd_plan(args):
    rows = load_rows()
    jobs = build_jobs(rows, args.accents, args.slots)
    by_slot = {}
    for j in jobs:
        key = f"{j['slot']}-{j['accent']}"
        c = by_slot.setdefault(key, [0, 0])
        c[0] += 1
        c[1] += len(j["text"])
    total = sum(len(j["text"]) for j in jobs)
    print(f"Catalog: {CATALOG.relative_to(ROOT)} ({len(rows):,} rows)")
    for key, (n, chars) in sorted(by_slot.items()):
        print(f"  {key:16s} {n:6,} clips {chars:9,} characters")
    seconds = total * 0.085 + len(jobs) * 0.35
    print(f"Total: {len(jobs):,} clips, {total:,} characters (+5% re-roll buffer: {int(total * 1.05):,})")
    print(f"Estimated speech: {seconds / 3600:.1f} h; app MP3 at 64 kbps ≈ {seconds * 8000 / 1e6:.0f} MB; WAV seed ≈ {seconds * 64000 / 1e6:.0f} MB")
    print("Credits: check your ElevenLabs plan. Starter lists 30,000 credits a month, Creator 121,000, Pro 600,000.")
    overrides = [j for j in jobs if j["tag"]][:8]
    for j in overrides:
        print(f"  override {j['accent']} {j['tag']:7s} {j['id']} -> {j['text']}")


# ------------------------------------------------------------------------------------------------
# generate (Stage 1)
# ------------------------------------------------------------------------------------------------

def synthesize(api_key, voice_id, text, retries=5):
    url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}?output_format={SEED_FORMAT}"
    body = json.dumps({"text": text, "model_id": MODEL, "language_code": "en", "seed": SEED, "voice_settings": VOICE_SETTINGS}).encode("utf-8")
    headers = {"xi-api-key": api_key, "Content-Type": "application/json", "Accept": "audio/wav"}
    for attempt in range(1, retries + 1):
        req = urllib.request.Request(url, data=body, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=90) as resp:
                data = resp.read()
                if not data.startswith(b"RIFF"):
                    raise RuntimeError(f"not a WAV response for {text!r}")
                return data
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", errors="replace")[:300]
            if e.code in (429, 500, 502, 503, 504) and attempt < retries:
                time.sleep(min(2 ** attempt, 30))
                continue
            raise RuntimeError(f"HTTP {e.code} for {text!r}: {detail}") from e
        except urllib.error.URLError as e:
            if attempt < retries:
                time.sleep(min(2 ** attempt, 30))
                continue
            raise RuntimeError(f"network error for {text!r}: {e}") from e
    raise RuntimeError(f"failed after {retries} attempts: {text!r}")


def cmd_generate(args):
    api_key = os.environ.get("ELEVENLABS_API_KEY", "").strip()
    voices = {"us": os.environ.get("ELEVENLABS_US_VOICE_ID", "").strip(), "uk": os.environ.get("ELEVENLABS_UK_VOICE_ID", "").strip()}
    if not api_key or not voices["us"] or ("uk" in args.accents and not voices["uk"]):
        sys.exit("Set ELEVENLABS_API_KEY and ELEVENLABS_US_VOICE_ID (and ELEVENLABS_UK_VOICE_ID for --accents us,uk).")
    jobs = build_jobs(load_rows(), args.accents, args.slots)
    if args.sample:
        tagged = [j for j in jobs if j["tag"]]
        rest = [j for j in jobs if not j["tag"]]
        jobs = (tagged[: args.sample // 3] + rest)[: args.sample]
    SEED_DIR.mkdir(parents=True, exist_ok=True)
    manifest_path = SEED_DIR / "seed_manifest.json"
    manifest = json.loads(manifest_path.read_text("utf-8")) if manifest_path.exists() else {}
    lock = threading.Lock()
    stats = {"done": 0, "generated": 0, "skipped": 0, "chars": 0, "errors": 0}
    started = time.time()

    def work(job):
        voice = voices[job["accent"]]
        key = seed_name(job)
        digest = job_hash(job, voice)
        out = SEED_DIR / key
        with lock:
            if manifest.get(key, {}).get("hash") == digest and out.exists() and out.stat().st_size > 44:
                stats["skipped"] += 1
                stats["done"] += 1
                return
        data = synthesize(api_key, voice, job["text"])
        tmp = out.with_suffix(".part")
        tmp.write_bytes(data)
        tmp.replace(out)
        with lock:
            manifest[key] = {"hash": digest, "text": job["text"], "id": job["id"], "slot": job["slot"], "accent": job["accent"], "bytes": len(data)}
            stats["generated"] += 1
            stats["chars"] += len(job["text"])
            stats["done"] += 1
            if stats["generated"] % 25 == 0:
                tmpm = manifest_path.with_suffix(".tmp")
                tmpm.write_text(json.dumps(manifest, ensure_ascii=False, indent=1, sort_keys=True), "utf-8")
                tmpm.replace(manifest_path)
                rate = stats["done"] / max(1, time.time() - started)
                print(f"  {stats['done']:,}/{len(jobs):,}  new {stats['generated']:,}  billed ≈ {stats['chars']:,} chars  ETA {((len(jobs) - stats['done']) / max(rate, 0.01)) / 60:.0f} min")

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        for fut in concurrent.futures.as_completed([pool.submit(work, j) for j in jobs]):
            try:
                fut.result()
            except Exception as e:  # noqa: BLE001 - report and continue; re-running retries failures
                with lock:
                    stats["errors"] += 1
                print(f"  ERROR {e}", file=sys.stderr)
    tmpm = manifest_path.with_suffix(".tmp")
    tmpm.write_text(json.dumps(manifest, ensure_ascii=False, indent=1, sort_keys=True), "utf-8")
    tmpm.replace(manifest_path)
    print(f"Stage 1: {stats['generated']:,} generated, {stats['skipped']:,} cached, {stats['errors']} errors, ≈ {stats['chars']:,} characters billed")
    if stats["errors"]:
        sys.exit("Re-run the same command to retry failed clips.")


# ------------------------------------------------------------------------------------------------
# master (Stage 2)
# ------------------------------------------------------------------------------------------------

def ffmpeg(*args, capture=False):
    cmd = ["ffmpeg", "-hide_banner", "-nostdin", "-y", *args]
    res = subprocess.run(cmd, check=True, capture_output=True, text=True)
    return res.stderr if capture else None


def measure(src):
    """First loudnorm pass: measure integrated loudness, true peak, LRA and threshold."""
    log = ffmpeg("-i", str(src), "-af", "silenceremove=start_periods=1:start_duration=0:start_threshold=-55dB,loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-", capture=True)
    block = log[log.rfind("{"): log.rfind("}") + 1]
    return json.loads(block)


def master_one(src, bitrate):
    m = measure(src)
    chain = (
        "silenceremove=start_periods=1:start_duration=0:start_threshold=-55dB,"
        f"loudnorm=I=-16:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
        f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true,"
        "apad=pad_dur=0.06"
    )
    tmp = APP_DIR / f".{src.stem}.mp3"
    # 32 kHz is native to the seed: no resampling. Mono 64 kbps is transparent for single-speaker speech.
    ffmpeg("-i", str(src), "-af", chain, "-ac", "1", "-ar", "32000", "-c:a", "libmp3lame", "-b:a", f"{bitrate}k", "-map_metadata", "-1", "-id3v2_version", "0", "-write_xing", "1", str(tmp))
    data = tmp.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    final = APP_DIR / f"{digest}.mp3"
    if final.exists():
        tmp.unlink()
    else:
        tmp.replace(final)
    return digest, len(data)


def cmd_master(args):
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg not found. On macOS: brew install ffmpeg")
    manifest_path = SEED_DIR / "seed_manifest.json"
    if not manifest_path.exists():
        sys.exit("No seed manifest. Run the generate command first.")
    seed = json.loads(manifest_path.read_text("utf-8"))
    APP_DIR.mkdir(parents=True, exist_ok=True)
    cache_path = APP_DIR / "master_cache.json"
    cache = json.loads(cache_path.read_text("utf-8")) if cache_path.exists() else {}
    if args.archive_flac:
        FLAC_DIR.mkdir(parents=True, exist_ok=True)
    clips = []
    lock = threading.Lock()

    def work(item):
        name, meta = item
        if meta["accent"] != "us":
            return  # UK clips are parked until the app exposes them (docs/decisions/0005)
        src = SEED_DIR / name
        if not src.exists():
            return
        key = f"{meta['hash']}:{args.bitrate}"
        hit = cache.get(name)
        if hit and hit["key"] == key and (APP_DIR / f"{hit['sha256']}.mp3").exists():
            digest, size = hit["sha256"], hit["bytes"]
        else:
            digest, size = master_one(src, args.bitrate)
        if args.archive_flac:
            flac = FLAC_DIR / f"{src.stem}.flac"
            if not flac.exists():
                ffmpeg("-i", str(src), "-c:a", "flac", "-compression_level", "8", str(flac))
        with lock:
            cache[name] = {"key": key, "sha256": digest, "bytes": size}
            clips.append({"id": meta["id"], "slot": meta["slot"], "sha256": digest, "bytes": size, "text": meta["text"]})

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        list(pool.map(work, sorted(seed.items())))
    cache_path.write_text(json.dumps(cache, indent=1, sort_keys=True), "utf-8")
    clips.sort(key=lambda c: (c["id"], c["slot"]))
    AUDIO_MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    AUDIO_MANIFEST.write_text(json.dumps({"schema": 1, "accent": "us", "format": f"mp3 mono {args.bitrate} kbps 32 kHz", "clips": clips}, ensure_ascii=False, indent=1), "utf-8")
    total = sum(c["bytes"] for c in clips)
    print(f"Stage 2: {len(clips):,} app clips, {total / 1e6:.1f} MB in audio/app; manifest {AUDIO_MANIFEST.relative_to(ROOT)}")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="command", required=True)
    for name in ("plan", "generate", "master"):
        s = sub.add_parser(name)
        s.add_argument("--accents", default="us", help="us (default) or us,uk")
        s.add_argument("--slots", default="term,meaning,example", help="any of term,meaning,example")
        s.add_argument("--workers", type=int, default=3 if name == "generate" else 4)
        if name == "generate":
            s.add_argument("--sample", type=int, default=0, help="generate only N clips (overrides first) for a listening check")
        if name == "master":
            s.add_argument("--bitrate", type=int, choices=[48, 64, 96, 128], default=64)
            s.add_argument("--archive-flac", action="store_true", help="also write lossless FLAC copies for the Drive archive")
    args = p.parse_args()
    args.accents = [a.strip() for a in args.accents.split(",") if a.strip()]
    args.slots = [s.strip() for s in args.slots.split(",") if s.strip() in SLOTS]
    {"plan": cmd_plan, "generate": cmd_generate, "master": cmd_master}[args.command](args)


if __name__ == "__main__":
    main()
