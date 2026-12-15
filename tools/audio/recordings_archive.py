"""
The recordings archive: one file that holds everything the audio work folder cannot get back from Git (decision 0146).

The recordings are server data, not part of the open-source app, so they never go into Git. The work folder on the
owner's Mac (FLUENT_AUDIO_DIR) is the only full copy: R2 holds the app's MP3s but not the lossless seed they are
mastered from, nor what the check found and what a person heard. Losing the seed would mean recording again, which
takes months of free tier. So the archive holds, relative to the work folder:

  seed-flac/<voice>/*.flac        every seed clip, lossless (FLAC is the seed's WAV at about half the size)
  seed/<voice>/*.json             what was recorded and how (seed_manifest), the check, the verdicts
  characters.json                 the characters sent per provider and month
  app/<sha256>.mp3                the mastered clips the manifests in Git name, so a deploy works right after a restore
  SHA256SUMS                      the SHA-256 of every file above, checked on restore

It is a plain tar (FLAC and MP3 do not compress further), written to a temporary name and renamed when whole.
Restoring never overwrites a file that differs: it stops and names it.
"""

from __future__ import annotations

import hashlib
import io
import tarfile
from dataclasses import dataclass
from pathlib import Path, PurePosixPath

SUMS = "SHA256SUMS"
SEED_FILES = ("seed_manifest.json", "check.json", "verdicts.json")


@dataclass(frozen=True)
class Restored:
    written: int
    unchanged: int


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def archive_members(audio_dir: Path, app_clips: set[str]) -> list[str]:
    """The files the archive holds, relative to the work folder, in a stable order. Missing app clips are left to the
    caller to report: a clip in a manifest but not on disk is a gap the deploy would find too."""
    members = []
    for voice in sorted(p for p in (audio_dir / "seed").glob("*") if p.is_dir()):
        members += [f"seed/{voice.name}/{name}" for name in SEED_FILES if (voice / name).is_file()]
        flac = audio_dir / "seed-flac" / voice.name
        members += sorted(f"seed-flac/{voice.name}/{p.name}" for p in flac.glob("*.flac"))
    if (audio_dir / "characters.json").is_file():
        members.append("characters.json")
    members += sorted(f"app/{sha}.mp3" for sha in app_clips if (audio_dir / "app" / f"{sha}.mp3").is_file())
    return members


def write_archive(audio_dir: Path, members: list[str], out: Path) -> int:
    """Writes the members and their sums to out; returns its size in bytes"""
    sums = "".join(f"{sha256_of(audio_dir / m)}  {m}\n" for m in members).encode("utf-8")
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_name(f".{out.name}.tmp")
    with tarfile.open(tmp, "w", format=tarfile.PAX_FORMAT) as tar:
        info = tarfile.TarInfo(SUMS)
        info.size = len(sums)
        tar.addfile(info, io.BytesIO(sums))
        for m in members:
            tar.add(audio_dir / m, arcname=m, recursive=False)
    tmp.replace(out)
    return out.stat().st_size


def safe_member(name: str) -> bool:
    path = PurePosixPath(name)
    return not path.is_absolute() and ".." not in path.parts and bool(path.parts)


def restore_archive(archive: Path, audio_dir: Path) -> Restored:
    """Checks every file against SHA256SUMS while it extracts it into the work folder. An identical file already there
    is left as it is; a different one stops the restore before anything is written."""
    with tarfile.open(archive, "r") as tar:
        first = tar.next()
        if first is None or first.name != SUMS:
            raise ValueError(f"{archive.name} is not a recordings archive: it does not start with {SUMS}")
        expected = {}
        for line in tar.extractfile(first).read().decode("utf-8").splitlines():
            sha, name = line.split("  ", 1)
            expected[name] = sha
        members = [m for m in tar.getmembers() if m.name != SUMS]
        for m in members:
            if not (m.isfile() and safe_member(m.name) and m.name in expected):
                raise ValueError(f"{archive.name} holds an unexpected entry: {m.name}")
        missing = sorted(set(expected) - {m.name for m in members})
        if missing:
            raise ValueError(f"{archive.name} lacks {len(missing):,} files named in {SUMS}, such as {missing[0]}")
        clashes = [m.name for m in members
                   if (audio_dir / m.name).exists() and sha256_of(audio_dir / m.name) != expected[m.name]]
        if clashes:
            raise ValueError(f"{len(clashes):,} files in {audio_dir} differ from the archive, such as {clashes[0]}."
                             " Restore into an empty folder (--into) and compare.")
        written = unchanged = 0
        for m in members:
            target = audio_dir / m.name
            if target.exists():
                unchanged += 1
                continue
            data = tar.extractfile(m).read()
            if hashlib.sha256(data).hexdigest() != expected[m.name]:
                raise ValueError(f"{m.name} is damaged in {archive.name}: its SHA-256 does not match")
            target.parent.mkdir(parents=True, exist_ok=True)
            tmp = target.with_name(f".{target.name}.tmp")
            tmp.write_bytes(data)
            tmp.replace(target)
            written += 1
    return Restored(written, unchanged)
