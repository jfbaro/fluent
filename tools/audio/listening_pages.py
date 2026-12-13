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
td.text { max-width: 420px; } td.small, p.small { color: #6e6e73; font-size: 13px; }
audio { width: 220px; height: 32px; }
.fail { color: #b42318; font-weight: 600; } .review { color: #b54708; font-weight: 600; }
"""


def _audio(src: str) -> str:
    return f'<audio controls preload="none" src="{html.escape(src)}"></audio>'


def _page(title: str, intro: str, body: str) -> str:
    return (f"<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><title>{html.escape(title)}</title>"
            f"<style>{STYLE}</style><h1>{html.escape(title)}</h1><p>{intro}</p>{body}</html>")


COMPARISON_COLUMNS = [
    ("voice", "Voice"),
    ("wrong", "Words Whisper got wrong (all languages)"),
    ("wrong_en", "English"), ("wrong_pt-BR", "Português"), ("wrong_es", "Español"), ("wrong_fr", "Français"),
    ("match", "Expressions heard right"),
    ("pitch", "Pitch (Hz)"),
    ("movement", "Pitch movement (semitones)"),
    ("end", "Statements end (semitones)"),
    ("pace", "Pace (characters a second)"),
    ("flagged", "Clips flagged"),
]


def _pct(v) -> str:
    return "" if v is None else f"{v:.0%}"


def _num(v, digits=1) -> str:
    return "" if v is None else f"{v:.{digits}f}"


def comparison_rows(summaries: dict) -> list[dict]:
    """One row per voice, its English numbers for pitch and pace (every voice reads the same English lines)"""
    rows = []
    for voice, s in summaries.items():
        langs = s["languages"]
        en = langs.get("en", {})
        rows.append({
            "voice": voice,
            "wrong": _pct(s["words_wrong"]),
            **{f"wrong_{lang}": _pct(langs.get(lang, {}).get("words_wrong")) for lang in LANGUAGE_NAMES},
            "match": _pct(en.get("expression_match")),
            "pitch": _num(en.get("pitch_hz"), 0),
            "movement": _num(en.get("movement_st")),
            "end": _num(en.get("statement_end_st")),
            "pace": _num(en.get("pace_cps")),
            "flagged": str(s["flagged"]),
        })
    return rows


def comparison_text(rows: list[dict]) -> str:
    """The comparison as a plain table for the terminal"""
    short = {"voice": "voice", "wrong": "wrong", "wrong_en": "en", "wrong_pt-BR": "pt-BR", "wrong_es": "es",
             "wrong_fr": "fr", "match": "terms", "pitch": "Hz", "movement": "move", "end": "end", "pace": "pace",
             "flagged": "flag"}
    widths = {k: max(len(short[k]), *(len(r[k]) for r in rows)) for k, _ in COMPARISON_COLUMNS}
    line = lambda r: "  ".join(r[k].rjust(widths[k]) if k != "voice" else r[k].ljust(widths[k])  # noqa: E731
                               for k, _ in COMPARISON_COLUMNS)
    return "\n".join([line(short), *(line(r) for r in rows)])


def _comparison_table(rows: list[dict]) -> str:
    head = "".join(f"<th>{html.escape(title)}</th>" for _, title in COMPARISON_COLUMNS)
    body = "".join("<tr>" + "".join(f"<td>{html.escape(r[k])}</td>" for k, _ in COMPARISON_COLUMNS) + "</tr>"
                   for r in rows)
    note = ("Words wrong: the share of words Whisper heard differently in the sentences, lower is clearer. "
            "Pitch, movement, statement ends and pace are measured on the English lines: movement is how much the "
            "pitch varies (very low sounds flat, very high sounds excited); statement ends below zero fall, as a "
            "settled statement does.")
    return f"<h2>Measured</h2><table><tr>{head}</tr>{body}</table><p class=\"small\">{note}</p>"


def sample_page(lines: list[dict], voices: list[str], page_dir: Path, comparison: list[dict] | None = None) -> str:
    """One row per line, one column per voice, grouped by language; the measured comparison on top when there is one"""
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
    intro = ("Each column is one voice reading the same lines in every language. The chosen voice reads every "
             "card; the others stay here, so the choice can change later.")
    top = _comparison_table(comparison) if comparison else ""
    return _page("Fluent voices: listening sample", intro, top + "".join(sections))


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
