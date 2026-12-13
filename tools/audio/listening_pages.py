"""
Pages for listening: the sample page that compares voices before a full run, and the review page that lists the
clips the automatic check could not clear. Plain HTML next to the audio, opened from the Mac with `open`.
"""

from __future__ import annotations

import html
import os
from pathlib import Path

LANGUAGE_NAMES = {"en": "English", "pt-BR": "Português", "es": "Español", "fr": "Français"}
KIND_NAMES = {"term": "Expression", "meaning": "Meaning", "example": "Example", "prompt": "Narration"}

STYLE = """
body { font: 15px/1.45 -apple-system, BlinkMacSystemFont, sans-serif; margin: 24px; color: #1d1d1f; }
h1 { font-size: 22px; } h2 { font-size: 17px; margin-top: 28px; }
table { border-collapse: collapse; width: 100%; }
th, td { text-align: left; vertical-align: top; padding: 6px 8px; border-bottom: 1px solid #e5e5ea; }
th { font-weight: 600; background: #f5f5f7; position: sticky; top: 0; }
td.text { max-width: 420px; } td.small { color: #6e6e73; font-size: 13px; }
audio { width: 220px; height: 32px; }
.fail { color: #b42318; font-weight: 600; } .review { color: #b54708; font-weight: 600; }
"""


def _audio(src: str) -> str:
    return f'<audio controls preload="none" src="{html.escape(src)}"></audio>'


def _page(title: str, intro: str, body: str) -> str:
    return (f"<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><title>{html.escape(title)}</title>"
            f"<style>{STYLE}</style><h1>{html.escape(title)}</h1><p>{intro}</p>{body}</html>")


def sample_page(lines: list[dict], voices: list[str], page_dir: Path) -> str:
    """One row per line, one column per voice, grouped by language"""
    head = "".join(f"<th>{html.escape(v)}</th>" for v in voices)
    sections = []
    for lang, language in LANGUAGE_NAMES.items():
        rows = [x for x in lines if x["lang"] == lang]
        if not rows:
            continue
        trs = []
        for x in rows:
            name = x["name"]
            cells = "".join(f"<td>{_audio(f'{v}/{name}')}</td>" for v in voices)
            trs.append(f"<tr><td class=\"small\">{KIND_NAMES[x['kind']]}</td>"
                       f"<td class=\"text\">{html.escape(x['text'])}</td>{cells}</tr>")
        sections.append(f"<h2>{language}</h2><table><tr><th>Kind</th><th>Text</th>{head}</tr>{''.join(trs)}</table>")
    intro = ("Each column is one voice reading the same lines. Pick the voice you want for every language; "
             "the full recording starts only after that choice.")
    return _page("Fluent voices: listening sample", intro, "".join(sections))


def review_page(entries: list[tuple[dict, dict]], seed_dir: Path, page_dir: Path) -> str:
    """The clips the check could not clear, worst first, each with its text, what Whisper heard and why"""
    rel = os.path.relpath(seed_dir, page_dir)
    trs = []
    for x, r in entries:
        name = x["name"]
        trs.append(
            f"<tr><td class=\"{r['status']}\">{r['status']}</td>"
            f"<td class=\"small\">{LANGUAGE_NAMES[x['lang']]}<br>{KIND_NAMES[x['kind']]}<br>{html.escape(x['name'])}</td>"
            f"<td class=\"text\">{html.escape(x['text'])}</td>"
            f"<td class=\"text\">{html.escape(r.get('heard', ''))}</td>"
            f"<td class=\"small\">{html.escape('; '.join(r.get('reasons', [])))}</td>"
            f"<td>{_audio(f'{rel}/{name}')}</td></tr>"
        )
    body = ("<table><tr><th>Status</th><th>Line</th><th>Should say</th><th>Whisper heard</th><th>Why</th>"
            f"<th>Listen</th></tr>{''.join(trs)}</table>") if trs else "<p>Every clip passed.</p>"
    intro = ("Clips the automatic check could not clear. <b>fail</b> clips were recorded again up to three times; "
             "<b>review</b> clips are probably fine. Listen, and list any that sound wrong.")
    return _page("Fluent audio: clips to listen to", intro, body)
