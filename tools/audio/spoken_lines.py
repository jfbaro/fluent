"""
What Fluent's recordings say: every line to record, with its file name, its kind and the exact words a voice reads.

The words are decided here, once, so every voice reads the same text (decision 0046). Nothing here calls the network
or needs a key.

Kinds of line:
  term     the expression alone, in US English (Study and Listen)
  meaning  a meaning: English (Study and Listen), or Brazilian Portuguese, Spanish or French (Listen)
  example  the English example sentence (Study and Listen)
  prompt   a line of Listen's narration in one of the four languages (content/audio/listen-prompts.csv)

File names:
  {card id}-{term|meaning|example}-us.wav   Study's English lines; the names Study has always used
  {card id}-meaning-{pt-BR|es|fr}.wav       a meaning in another language, for Listen
  listen-{cue id}-{locale}.wav              Listen's narration
"""

from __future__ import annotations

import csv
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
# Another catalog or narration file can be read instead, for a trial or a test
CATALOG = Path(os.environ.get("FLUENT_AUDIO_CATALOG") or ROOT / "content/catalog/catalog.csv")
LISTEN_PROMPTS = Path(os.environ.get("FLUENT_AUDIO_PROMPTS") or ROOT / "content/audio/listen-prompts.csv")

LANGUAGES = ("en", "pt-BR", "es", "fr")
KINDS = ("prompt", "term", "meaning", "example")
MEANING_COLUMNS = {"en": "meaning_en", "pt-BR": "meaning_pt", "es": "meaning_es", "fr": "meaning_fr"}
OR_WORDS = {"en": "or", "pt-BR": "ou", "es": "o", "fr": "ou"}

# Acronyms said letter by letter. The hyphens make every voice spell them out.
SPELLED_OUT = {
    "ICQA": "I-C-Q-A", "CPT": "C-P-T", "TOT": "T-O-T", "IXD": "I-X-D", "ISA": "I-S-A", "DSP": "D-S-P",
    "FBA": "F-B-A", "ASN": "A-S-N", "FFP": "F-F-P", "DEA": "D-E-A", "DPMO": "D-P-M-O", "PR FAQ": "P-R, F-A-Q",
    "WBR": "W-B-R", "COE": "C-O-E", "OEE": "O-E-E", "QBR": "Q-B-R", "SOW": "S-O-W", "RFP": "R-F-P",
    "MOQ": "M-O-Q", "UAT": "U-A-T", "FCL": "F-C-L", "HS code": "H-S code", "DDP": "D-D-P", "VTO": "V-T-O",
    "RTV": "R-T-V", "MTTR": "M-T-T-R", "RTO": "R-T-O", "RPO": "R-P-O",
}

# Words and acronyms a voice often gets wrong, with how to say them. "ipa" uses only the en-US symbols that
# Google Text-to-Speech lists (docs.cloud.google.com/text-to-speech/docs/phonemes): ɹ for r, ʧ and ʤ, ɚ, and length
# marks only on ɑː iː ɔː uː. "respelled" is for voices that take no phonetic hints. Applied wherever the word
# appears in an English line.
PRONUNCIATIONS = {
    "buoy": {"ipa": "ˈbuː.iː", "respelled": "booey"},
    "byzantine": {"ipa": "ˈbɪ.zən.tiːn"},
    "acumen": {"ipa": "əˈkjuː.mən"},
    "chassis": {"ipa": "ˈʧæ.siː", "respelled": "chassy"},
    "mezzanine": {"ipa": "ˈmɛ.zə.niːn"},
    "caveat": {"ipa": "ˈkæ.viː.ɑːt"},
    "placate": {"ipa": "ˈpleɪ.keɪt"},
    "demur": {"ipa": "dɪˈmɚ", "respelled": "dih-mur"},
    "eschew": {"ipa": "ɛsˈʧuː"},
    "quash": {"ipa": "ˈkwɑːʃ"},
    "stymie": {"ipa": "ˈstaɪ.miː"},
    "sanguine": {"ipa": "ˈsæŋ.ɡwɪn"},
    "kludge": {"ipa": "ˈkluːʤ", "respelled": "klooj"},
    "takt": {"ipa": "ˈtɑːkt"},
    "poka-yoke": {"ipa": "ˌpoʊ.kəˈjoʊ.keɪ", "respelled": "poka-yokay"},
    "gemba": {"ipa": "ˈɡɛm.bə"},
    "andon": {"ipa": "ˈæn.dɑːn"},
    "vis-à-vis": {"ipa": "ˌviː.zəˈviː"},
    # Latin and French in catalog v10, as American dictionaries say them
    "a fortiori": {"ipa": "ˌeɪˌfɔːɹ.tiːˈɔːɹ.iː"},
    "a priori": {"ipa": "ˌɑː.pɹiːˈɔːɹ.iː"},
    "apropos": {"ipa": "ˌæ.pɹəˈpoʊ"},
    "bête noire": {"ipa": "ˌbɛtˈnwɑːɹ"},
    "cause célèbre": {"ipa": "ˌkɔːz.səˈlɛ.bɹə"},
    "ceteris paribus": {"ipa": "ˌkeɪ.tə.ɹɪsˈpæ.ɹə.bəs"},
    "coup de grâce": {"ipa": "ˌkuː.dəˈɡɹɑːs"},
    "cui bono": {"ipa": "ˌkwiːˈboʊ.noʊ"},
    "de jure": {"ipa": "ˌdeɪˈʤʊɹ.iː"},
    "de minimis": {"ipa": "ˌdeɪˈmɪ.nə.mɪs"},
    "esprit de corps": {"ipa": "ɪˌspɹiː.dəˈkɔːɹ"},
    "ex gratia": {"ipa": "ˌɛksˈɡɹeɪ.ʃə"},
    "fait accompli": {"ipa": "ˌfeɪt.ə.kɑːmˈpliː"},
    "force majeure": {"ipa": "ˌfɔːɹs.mɑːˈʒɚ"},
    "inter alia": {"ipa": "ˌɪn.tɚˈeɪ.liː.ə"},
    "mutatis mutandis": {"ipa": "muːˌtɑː.tɪs.muːˈtɑːn.dɪs"},
    "noblesse oblige": {"ipa": "noʊˌblɛs.əˈbliːʒ"},
    "pari passu": {"ipa": "ˌpæ.ɹiːˈpæ.suː"},
    "prima facie": {"ipa": "ˌpɹaɪ.məˈfeɪ.ʃə"},
    "raison d'être": {"ipa": "ˌɹeɪ.zoʊnˈdɛ.tɹə"},
    "rapprochement": {"ipa": "ˌɹæ.pɹoʊʃˈmɑːn"},
    "sangfroid": {"ipa": "ˌsɑːŋˈfɹwɑː"},
    "sine qua non": {"ipa": "ˌsɪ.nɪ.kwɑːˈnoʊn"},
    "sui generis": {"ipa": "ˌsuː.aɪˈʤɛ.nə.ɹɪs"},
    "ultra vires": {"ipa": "ˌʌl.tɹəˈvaɪ.ɹiːz"},
    "volte-face": {"ipa": "ˌvɔːltˈfɑːs"},
    # Words of catalog v10 that are easy to misread
    "chimera": {"ipa": "kaɪˈmɪ.ɹə"},
    "ersatz": {"ipa": "ˈɛɹ.zɑːts"},
    "imbroglio": {"ipa": "ɪmˈbɹoʊl.joʊ"},
    "internecine": {"ipa": "ˌɪn.tɚˈnɛ.siːn"},
    "inveigh": {"ipa": "ɪnˈveɪ"},
    "loath": {"ipa": "ˈloʊθ"},
    "Sisyphean": {"ipa": "ˌsɪ.səˈfiː.ən"},
    # Acronyms said as a word
    "SKU": {"ipa": "ˈskjuː", "respelled": "skew"},
    "COGS": {"ipa": "ˈkɑːɡz", "respelled": "cogs"},
    "SLAM": {"ipa": "ˈslæm", "respelled": "slam"},
    "PIT": {"ipa": "ˈpɪt", "respelled": "pit"},
    "MAPE": {"ipa": "ˈmeɪp", "respelled": "mayp"},
    "FEFO": {"ipa": "ˈfiː.foʊ", "respelled": "fee-foe"},
    "TI-HI": {"ipa": "ˈtaɪ.haɪ", "respelled": "tie high"},
    "BATNA": {"ipa": "ˈbæt.nə", "respelled": "batna"},
    "BLUF": {"ipa": "ˈblʌf", "respelled": "bluff"},
    "BOPIS": {"ipa": "ˈboʊ.pɪs", "respelled": "bo-piss"},
    "CAGR": {"ipa": "ˈkeɪ.ɡɚ", "respelled": "kay-gur"},
    "EBITDA": {"ipa": "ˈiː.bɪt.dɑː", "respelled": "ee-bit-dah"},
    "MECE": {"ipa": "ˈmiː.siː", "respelled": "mee-see"},
    "RACI": {"ipa": "ˈɹeɪ.siː", "respelled": "racy"},
    "RAG": {"ipa": "ˈɹæɡ", "respelled": "rag"},
    "TAM": {"ipa": "ˈtæm", "respelled": "tam"},
    "ZOPA": {"ipa": "ˈzoʊ.pə", "respelled": "zopa"},
}
# The same for Brazilian Portuguese lines. The owner heard "4PL" read as "4 petalitros"; of the ways tried to spell it
# out, this is the one the owner chose by ear (R500).
PORTUGUESE_PRONUNCIATIONS = {"4PL": {"ipa": "ˈkwa.tɾu ˈpe ˈɛ.li"}}
HINTED_WORDS = {"en": PRONUNCIATIONS, "pt-BR": PORTUGUESE_PRONUNCIATIONS}
CASE_SENSITIVE = {
    "SKU", "COGS", "SLAM", "PIT", "MAPE", "FEFO", "TI-HI", "BATNA", "BLUF", "BOPIS", "CAGR", "EBITDA", "MECE", "RACI",
    "RAG", "TAM", "ZOPA",
}

# Expressions whose words are said two ways (heteronyms), with the way that fits the expression. Applied to the
# expression alone; meanings and examples are full sentences, and the sentence decides.
TERM_HINTS = {
    "wind down": {"wind": "ˈwaɪnd"},
    "wind up": {"wind": "ˈwaɪnd"},
    "get wind of": {"wind": "ˈwɪnd"},
    "take the wind out of someone's sails": {"wind": "ˈwɪnd"},
    "sail close to the wind": {"close": "ˈkloʊs", "wind": "ˈwɪnd"},
    "go live": {"live": "ˈlaɪv"},
    "live load": {"live": "ˈlaɪv"},
    "live unload": {"live": "ˈlaɪv"},
    "live up to": {"live": "ˈlɪv"},
    "bow out": {"bow": "ˈbaʊ"},
    "bow to": {"bow": "ˈbaʊ"},
    "go down like a lead balloon": {"lead": "ˈlɛd"},
    "lead time": {"lead": "ˈliːd"},
    "supplier lead time": {"lead": "ˈliːd"},
    "safety lead time": {"lead": "ˈliːd"},
    "demand lead time": {"lead": "ˈliːd"},
    "lead by example": {"lead": "ˈliːd"},
    "tear apart": {"tear": "ˈtɛɹ"},
    "close the loop": {"close": "ˈkloʊz"},
    "a close call": {"close": "ˈkloʊs"},
    "too close to call": {"close": "ˈkloʊs"},
    "keep your cards close to your chest": {"close": "ˈkloʊs"},
    "resume": {"resume": "ɹɪˈzuːm"},
    "plight": {"plight": "ˈplaɪt"},  # heard as "plate" in three takes without it
    "take something as read": {"read": "ˈɹɛd"},
    "separate the wheat from the chaff": {"separate": "ˈsɛ.pə.ɹeɪt"},
}

# Slashes that belong to a name, read as a pause; any other slash between words is read as "or"
SLASH_NAMES = {"PR/FAQ": "PR FAQ", "lockout/tagout": "lockout, tagout"}
# Abbreviations and phrases a voice reads as some other word, said in full instead. In December 2026, Whisper heard
# Google's Portuguese voice read "EUA" as "eu há"; its Spanish voices already say "EE. UU." as "Estados Unidos".
# The owner heard it swallow the "a" of "apetite a risco" (R500).
SAID_IN_FULL = {
    "en": {
        "4PL": "4-P-L", "ARR": "A-R-R", "TTM": "T-T-M", "$10M": "10 million dollars", "$40M": "40 million dollars",
        "Friend-shoring": "Friendshoring",
    },
    "pt-BR": {"EUA": "Estados Unidos", "Apetite a risco": "Apetite à risco"},
}
SENTENCE_END = re.compile(r"[.!?…][\"”’»)]*$")


def speakable(text: str, lang: str) -> str:
    """A sentence as a voice should read it: single spaces, abbreviations a voice gets wrong said in full, a slash
    between words read as "or", and a full stop at the end so it ends on a falling tone"""
    t = " ".join(text.split())
    for written, said in SAID_IN_FULL.get(lang, {}).items():
        t = re.sub(rf"(?<!\w){re.escape(written)}(?!\w)", said, t)
    for written, said in SLASH_NAMES.items():
        t = t.replace(written, said)
    t = re.sub(r"(?<=\w)\s*/\s*(?=\w)", f" {OR_WORDS[lang]} ", t)
    return t if not t or SENTENCE_END.search(t) else f"{t}."


def spoken_term(text: str) -> str:
    """An expression said alone: acronyms spelled out, and a full stop so it ends on a falling tone"""
    t = " ".join(text.split())
    return speakable(SPELLED_OUT.get(t, t), "en")


def _occurs(word: str, text: str) -> bool:
    flags = 0 if word in CASE_SENSITIVE else re.IGNORECASE
    return re.search(rf"(?<![\w-]){re.escape(word)}(?![\w-])", text, flags) is not None


def hints_for(text: str, lang: str, term: str | None = None) -> list[list[str]]:
    """Pronunciation hints for a line: [phrase, IPA] pairs, in the order they appear in the text"""
    found = {w: p["ipa"] for w, p in HINTED_WORDS.get(lang, {}).items() if _occurs(w, text)}
    if term is not None:
        for w, ipa in TERM_HINTS.get(term, {}).items():
            if _occurs(w, text):
                found[w] = ipa
    return sorted(([w, ipa] for w, ipa in found.items()), key=lambda h: text.lower().find(h[0].lower()))


def respelled(text: str, hints: list[list[str]]) -> str:
    """The text for a voice that takes no phonetic hints: hinted words that have a respelling are replaced by it"""
    for word, _ in hints:
        alt = PRONUNCIATIONS.get(word, {}).get("respelled")
        if alt:
            flags = 0 if word in CASE_SENSITIVE else re.IGNORECASE
            text = re.sub(rf"(?<![\w-]){re.escape(word)}(?![\w-])", alt, text, flags=flags)
    return text


def accepted_forms(text: str, hints: list[list[str]]) -> list[str]:
    """Other ways a transcript may correctly write the line, for the automatic check"""
    alt = respelled(text, hints)
    return [alt] if alt != text else []


def line(name: str, text: str, kind: str, lang: str, hints: list[list[str]] | None = None, **extra) -> dict:
    hints = hints or []
    return {"name": name, "text": text, "kind": kind, "lang": lang, "hints": hints,
            "accept": accepted_forms(text, hints), **extra}


def load_cards(path: Path | None = None) -> list[dict]:
    """Catalog rows in the order a learner meets them: editorial priority, then the catalog's own order"""
    with (path or CATALOG).open("r", encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    order = sorted(range(len(rows)), key=lambda i: (int(rows[i]["priority"] or 9), i))
    return [rows[i] for i in order]


def load_prompts(path: Path | None = None) -> list[dict]:
    with (path or LISTEN_PROMPTS).open("r", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def card_lines(card: dict, languages) -> list[dict]:
    """One card's lines: its expression, English meaning and example (Study), then its other meanings (Listen)"""
    cid, term = card["id"], " ".join(card["audio_text_us"].split())
    out = []
    if "en" in languages:
        study = {
            "term": spoken_term(term),
            "meaning": speakable(card["meaning_en"], "en"),
            "example": speakable(card["example"], "en"),
        }
        for slot, text in study.items():
            if text:
                hints = hints_for(text, "en", term if slot == "term" else None)
                out.append(line(f"{cid}-{slot}-us.wav", text, slot, "en", hints, id=cid, slot=slot, accent="us"))
    for lang in languages:
        if lang != "en":
            text = speakable(card[MEANING_COLUMNS[lang]], lang)
            if text:
                hints = hints_for(text, lang)
                out.append(line(f"{cid}-meaning-{lang}.wav", text, "meaning", lang, hints, id=cid, slot="meaning"))
    return out


def prompt_lines(prompts: list[dict], languages) -> list[dict]:
    return [
        line(f"listen-{p['cue_id']}-{p['locale']}.wav", speakable(p["spoken_text"], p["locale"]), "prompt",
             p["locale"], cue=p["cue_id"], group=p["group"])
        for p in prompts
        if p["locale"] in languages and p["spoken_text"].strip()
    ]


def build_lines(cards: list[dict], prompts: list[dict], languages) -> list[dict]:
    """Every line for these languages, in recording order: Listen's narration, then card by card in the order a
    learner meets them, so a run that stops part way leaves whole cards"""
    out = prompt_lines(prompts, languages)
    for card in cards:
        out.extend(card_lines(card, languages))
    return out


def tricky_kind(card: dict) -> str | None:
    """Why an expression is hard for a voice: spelled out, a word with a pronunciation hint, or a heteronym"""
    term = " ".join(card["audio_text_us"].split())
    if term in SPELLED_OUT:
        return "spelled"
    if term in TERM_HINTS:
        return "heteronym"
    if hints_for(term, "en"):
        return "hinted"
    return None


def sample_cards(cards: list[dict], n: int) -> list[dict]:
    """n cards to listen to before a full run: about half are expressions voices often get wrong (one of each kind
    in turn), the rest are spread evenly through the catalog"""
    if n <= 0:
        return []
    queues: dict[str, list[dict]] = {"hinted": [], "heteronym": [], "spelled": []}
    for c in cards:
        kind = tricky_kind(c)
        if kind:
            queues[kind].append(c)
    plain = [c for c in cards if tricky_kind(c) is None]
    # Few ordinary cards: all of them and more of the others, never one twice
    tricky = max(min(n - min(2, n - 1), max(1, (n + 1) // 2)), n - len(plain))
    picked: list[dict] = []
    while len(picked) < tricky and any(queues.values()):
        for q in queues.values():
            if q and len(picked) < tricky:
                picked.append(q.pop(0))
    want = min(n - len(picked), len(plain))
    if want > 0:
        picked += [plain[round(i * (len(plain) - 1) / max(1, want - 1))] for i in range(want)]
    return picked


def sample_prompts(prompts: list[dict], n: int) -> list[dict]:
    """n narration lines per language, one from each kind of moment first (welcome, instruction, bridge, ...)"""
    by_locale: dict[str, list[dict]] = {}
    for p in prompts:
        by_locale.setdefault(p["locale"], []).append(p)
    out = []
    for rows in by_locale.values():
        seen, first, rest = set(), [], []
        for p in rows:
            (rest if p["group"] in seen else first).append(p)
            seen.add(p["group"])
        out.extend((first + rest)[:n])
    return out
