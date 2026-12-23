"""
Tests for the audio tools: what each line says, how each voice is asked, the recording run against a stand-in for
Google's API (resuming, the monthly cap, refused hints, retries, retakes), the automatic check and the pages.
Run: python3 -m unittest discover -s tools/audio -p "test_*.py" (npm test runs it too). No network, no key.
"""

from __future__ import annotations

import base64
import contextlib
import csv
import hashlib
import io
import json
import math
import os
import re
import shutil
import struct
import sys
import tarfile
import tempfile
import threading
import unittest
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORK = Path(tempfile.mkdtemp(prefix="fluent-audio-test-"))
FIXTURE_CATALOG = WORK / "catalog.csv"
FIXTURE_PROMPTS = WORK / "prompts.csv"
FIXTURE_CATALOG.write_text(
    "id,term,audio_text_us,meaning_en,meaning_pt,meaning_es,meaning_fr,example,priority\n"
    "en-c,circle back,circle back,Return to a topic later.,Retomar depois.,Retomar luego.,Y revenir plus tard.,"
    "\"Let's circle back next week.\",2\n"
    "en-a,mezzanine,mezzanine,A partial floor between two main floors.,Mezanino.,Entrepiso.,Mezzanine.,"
    "We store spare parts on the mezzanine.,1\n"
    "en-b,ICQA,ICQA,Inventory control and quality assurance.,Controle de estoque.,Control de inventario.,"
    "Contrôle des stocks.,ICQA counted the bins.,1\n",
    "utf-8",
)
FIXTURE_PROMPTS.write_text(
    "cue_id,group,locale,language_code,spoken_text\n"
    "intro.hello,intro,en,en,Welcome to Fluent.\n"
    "bridge.next,bridge,en,en,Here’s the next one.\n"
    "intro.hello,intro,pt-BR,pt,Boas-vindas ao Fluent.\n",
    "utf-8",
)
os.environ.update({
    "FLUENT_AUDIO_DIR": str(WORK / "audio"),
    "FLUENT_AUDIO_CATALOG": str(FIXTURE_CATALOG),
    "FLUENT_AUDIO_PROMPTS": str(FIXTURE_PROMPTS),
    "GOOGLE_TTS_API_KEY": "test-key",
})
sys.path.insert(0, str(HERE))

import clip_check  # noqa: E402
import generate_audio  # noqa: E402
import recordings_archive  # noqa: E402
import spoken_lines  # noqa: E402
import voices  # noqa: E402

REAL_CATALOG = spoken_lines.ROOT / "content/catalog/catalog.csv"
REAL_PROMPTS = spoken_lines.ROOT / "content/audio/listen-prompts.csv"
# en-US phonemes, stress and syllable marks that Google lists (docs.cloud.google.com/text-to-speech/docs/phonemes)
GOOGLE_EN_US_IPA = {
    "p", "b", "t", "d", "k", "ɡ", "m", "n", "ŋ", "f", "v", "s", "z", "θ", "ð", "ʃ", "ʒ", "h", "l", "ɹ", "ʧ", "ʤ", "j",
    "w", "æ", "ɑː", "ə", "ɚ", "ɛ", "ɪ", "iː", "ɔː", "ʊ", "uː", "ʌ", "aɪ", "aʊ", "eɪ", "ɔɪ", "oʊ", "ˈ", "ˌ", ".",
}


def wav_bytes(seconds: float = 0.8, rate: int = 24000, amplitude: int = 8000, silent: bool = False) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        frames = b"".join(
            struct.pack("<h", 0 if silent else int(amplitude * math.sin(2 * math.pi * 220 * i / rate)))
            for i in range(int(seconds * rate))
        )
        w.writeframes(frames)
    return buf.getvalue()


class FakeGoogle:
    """A stand-in for texttospeech.googleapis.com that records every request"""

    def __init__(self):
        self.requests = []
        self.refuse_hints = False
        self.busy_for = 0  # answer 429 to this many requests first
        self.forbidden = False
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def reply(self, code, payload):
                body = json.dumps(payload).encode()
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_GET(self):
                lang = self.path.split("languageCode=")[-1]
                names = [f"{lang}-Chirp3-HD-{v}" for v in ("Charon", "Iapetus")]
                self.reply(200, {"voices": [{"name": n} for n in names]})

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                fake.requests.append({"key": self.headers.get("x-goog-api-key"), **body})
                if fake.forbidden:
                    return self.reply(403, {"error": {"code": 403, "message": "Cloud Text-to-Speech API has not been used"}})
                if fake.busy_for > 0:
                    fake.busy_for -= 1
                    return self.reply(429, {"error": {"code": 429, "message": "Quota exceeded per minute"}})
                if fake.refuse_hints and "customPronunciations" in body["input"]:
                    return self.reply(400, {"error": {"code": 400, "message": "Invalid pronunciation"}})
                audio = base64.b64encode(wav_bytes(0.4 + len(body["input"]["text"]) / 15)).decode()
                self.reply(200, {"audioContent": audio})

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        # Looks every hundredth of a second whether to stop: by default each test waited up to half a second at its end
        threading.Thread(target=self.server.serve_forever, args=(0.01,), daemon=True).start()
        self.url = f"http://127.0.0.1:{self.server.server_port}/v1"

    def close(self):
        self.server.shutdown()
        self.server.server_close()


def run(*argv) -> tuple[int, str]:
    """Run a command of the tool; returns its exit code and what it printed"""
    out = io.StringIO()
    code = 0
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
        try:
            generate_audio.main(list(argv))
        except SystemExit as e:
            code = e.code if isinstance(e.code, int) else 1
            print(e.code)
    return code, out.getvalue()


class SpokenLinesTest(unittest.TestCase):
    """What each line says and what it is called"""

    @classmethod
    def setUpClass(cls):
        cls.cards = spoken_lines.load_cards(REAL_CATALOG)
        cls.prompts = spoken_lines.load_prompts(REAL_PROMPTS)
        cls.lines = spoken_lines.build_lines(cls.cards, cls.prompts, spoken_lines.LANGUAGES)

    def test_every_card_has_its_study_lines_and_three_more_meanings(self):
        counts = {}
        for x in self.lines:
            counts[(x["lang"], x["kind"])] = counts.get((x["lang"], x["kind"]), 0) + 1
        n = len(self.cards)
        with REAL_CATALOG.open(encoding="utf-8-sig", newline="") as f:
            self.assertEqual(n, sum(1 for _ in csv.DictReader(f)))
        self.assertGreaterEqual(n, 2551)
        for kind in ("term", "meaning", "example"):
            self.assertEqual(counts[("en", kind)], n)
        for lang in ("pt-BR", "es", "fr"):
            self.assertEqual(counts[(lang, "meaning")], n)
            self.assertNotIn((lang, "example"), counts)
        for lang in spoken_lines.LANGUAGES:
            self.assertEqual(counts[(lang, "prompt")], 71)

    def test_file_names_are_unique_and_keep_studys_names(self):
        names = [x["name"] for x in self.lines]
        self.assertEqual(len(names), len(set(names)))
        pattern = re.compile(r"^(en-[0-9a-f]{16}-(term|meaning|example)-us|en-[0-9a-f]{16}-meaning-(pt-BR|es|fr)"
                             r"|listen-[a-zA-Z0-9.]+-(en|pt-BR|es|fr))\.wav$")
        self.assertEqual([n for n in names if not pattern.match(n)], [])

    def test_narration_comes_first_then_cards_in_the_order_a_learner_meets_them(self):
        kinds = [x["kind"] for x in self.lines]
        self.assertEqual(set(kinds[:284]), {"prompt"})
        ids = [x["id"] for x in self.lines if x["kind"] == "term"]
        priorities = {c["id"]: int(c["priority"]) for c in self.cards}
        self.assertEqual([priorities[i] for i in ids], sorted(priorities[i] for i in ids))

    def test_every_line_ends_on_a_full_stop_or_other_end_mark(self):
        self.assertEqual([x["name"] for x in self.lines if not re.search(r"[.!?…][\"”’»)]*$", x["text"])], [])

    def test_acronyms_are_spelled_out_and_slashes_read_as_or(self):
        self.assertEqual(spoken_lines.spoken_term("ICQA"), "I-C-Q-A.")
        self.assertEqual(spoken_lines.spoken_term("PR FAQ"), "P-R, F-A-Q.")
        self.assertEqual(spoken_lines.speakable("Turn it on/off", "en"), "Turn it on or off.")
        self.assertEqual(spoken_lines.speakable("Ligar/desligar", "pt-BR"), "Ligar ou desligar.")
        self.assertEqual(spoken_lines.speakable("See the PR/FAQ.", "en"), "See the PR FAQ.")
        self.assertEqual(spoken_lines.speakable("  Two   spaces?  ", "en"), "Two spaces?")

    def test_abbreviations_a_voice_misreads_are_said_in_full_r40(self):
        """Whisper heard "(EUA)" in a Portuguese meaning as "eu há" in all three takes, so the clip was left out (R40)"""
        self.assertEqual(spoken_lines.speakable("Adiar a discussão por enquanto (EUA).", "pt-BR"),
                         "Adiar a discussão por enquanto (Estados Unidos).")
        self.assertEqual(spoken_lines.speakable("Usada nos EUA", "pt-BR"), "Usada nos Estados Unidos.")
        self.assertEqual(spoken_lines.speakable("EUAX", "pt-BR"), "EUAX.")
        self.assertEqual(spoken_lines.speakable("EUA", "en"), "EUA.")
        # English: "4PL" was heard as "four-pita leader", and "ARR" as "a range buy"
        self.assertEqual(spoken_lines.speakable("A 4PL coordinates all our carriers.", "en"),
                         "A 4-P-L coordinates all our carriers.")
        self.assertEqual(spoken_lines.speakable("We crossed $10M in ARR.", "en"),
                         "We crossed 10 million dollars in A-R-R.")
        self.assertEqual([x["text"] for x in self.lines if x["lang"] == "pt-BR" and re.search(r"\bEUA\b", x["text"])],
                         [])

    def test_portuguese_lines_spell_4pl_and_keep_the_a_of_apetite_a_risco_r500(self):
        """The owner heard "4PL" read as "4 petalitros" and "Apetite a risco" without its "a" (R500)"""
        lines = {x["name"]: x for x in self.lines}
        fourth_party = lines["en-406f7e4b96c85d13-meaning-pt-BR.wav"]
        self.assertEqual(fourth_party["text"], "Operador logístico integrador (4PL).")
        self.assertEqual(fourth_party["hints"], [["4PL", spoken_lines.PORTUGUESE_PRONUNCIATIONS["4PL"]["ipa"]]])
        self.assertEqual(lines["en-406f7e4b96c85d13-meaning-es.wav"]["hints"], [])
        self.assertEqual(spoken_lines.speakable("Apetite a risco.", "pt-BR"), "Apetite à risco.")

    def test_pronunciation_hints_use_only_symbols_google_lists_for_us_english(self):
        hints = [p["ipa"] for p in spoken_lines.PRONUNCIATIONS.values()]
        hints += [ipa for h in spoken_lines.TERM_HINTS.values() for ipa in h.values()]
        symbols = sorted(GOOGLE_EN_US_IPA, key=len, reverse=True)
        for ipa in hints:
            rest = ipa
            while rest:
                match = next((s for s in symbols if rest.startswith(s)), None)
                self.assertIsNotNone(match, f"{ipa!r} has a symbol Google does not list: {rest[0]!r}")
                rest = rest[len(match):]

    def test_hints_apply_to_english_lines_and_heteronyms_only_to_the_expression(self):
        self.assertEqual(spoken_lines.hints_for("We stored it on the mezzanine.", "en"), [["mezzanine", "ˈmɛ.zə.niːn"]])
        self.assertEqual(spoken_lines.hints_for("Mezanino no mezzanine.", "pt-BR"), [])
        self.assertEqual(spoken_lines.hints_for("lead time.", "en", "lead time"), [["lead", "ˈliːd"]])
        self.assertEqual(spoken_lines.hints_for("Our lead time is long.", "en"), [])
        self.assertEqual(spoken_lines.hints_for("A pit stop.", "en"), [])
        self.assertEqual(spoken_lines.hints_for("The PIT driver.", "en"), [["PIT", "ˈpɪt"]])
        terms = {x["text"]: x for x in self.lines if x["kind"] == "term"}
        self.assertEqual(terms["sail close to the wind."]["hints"], [["close", "ˈkloʊs"], ["wind", "ˈwɪnd"]])

    def test_voices_without_phonetic_hints_get_a_respelling(self):
        self.assertEqual(spoken_lines.respelled("SKU.", [["SKU", "ˈskjuː"]]), "skew.")
        self.assertEqual(spoken_lines.respelled("A buoy.", [["buoy", "ˈbuː.iː"]]), "A booey.")
        self.assertEqual(spoken_lines.respelled("mezzanine.", [["mezzanine", "x"]]), "mezzanine.")

    def test_the_sample_mixes_hard_expressions_with_ordinary_ones(self):
        picked = spoken_lines.sample_cards(self.cards, 5)
        self.assertEqual(len({c["id"] for c in picked}), 5)
        kinds = [spoken_lines.tricky_kind(c) for c in picked]
        self.assertEqual(sorted(k for k in kinds if k), ["heteronym", "hinted", "spelled"])
        self.assertEqual(picked, spoken_lines.sample_cards(self.cards, 5))
        prompts = spoken_lines.sample_prompts(self.prompts, 5)
        self.assertEqual(len(prompts), 20)
        self.assertEqual(len({p["group"] for p in prompts if p["locale"] == "en"}), 5)

    def test_the_sample_never_holds_a_card_twice(self):
        """Twice in the list is recorded twice at once: paid twice, and one take could take the other's file away"""
        few = spoken_lines.load_cards(FIXTURE_CATALOG)
        self.assertEqual([spoken_lines.tricky_kind(c) for c in few], ["hinted", "spelled", None])
        for n in range(1, 6):
            ids = [c["id"] for c in spoken_lines.sample_cards(few, n)]
            self.assertEqual(sorted(set(ids)), sorted(ids))
            self.assertEqual(len(ids), min(n, len(few)))
        self.assertEqual(len({c["id"] for c in spoken_lines.sample_cards(self.cards, 40)}), 40)


class VoicesTest(unittest.TestCase):
    """How each provider is asked to read a line"""

    def line(self, **kw):
        base = {"name": "en-a-term-us.wav", "text": "mezzanine.", "kind": "term", "lang": "en",
                "hints": [["mezzanine", "ˈmɛ.zə.niːn"]]}
        return {**base, **kw}

    def test_google_reads_each_language_with_the_same_voice_name(self):
        v = voices.GoogleVoice("Charon", key="k")
        for lang, locale in (("en", "en-US"), ("pt-BR", "pt-BR"), ("es", "es-US"), ("fr", "fr-FR")):
            body = v.request(self.line(lang=lang, kind="meaning", hints=[]))
            self.assertEqual(body["voice"], {"languageCode": locale, "name": f"{locale}-Chirp3-HD-Charon"})
            self.assertNotIn("customPronunciations", body["input"])

    def test_google_preset_slows_the_expression_and_sends_ipa_hints(self):
        body = voices.GoogleVoice("Charon", key="k").request(self.line())
        self.assertEqual(body["audioConfig"], {"audioEncoding": "LINEAR16", "sampleRateHertz": 24000, "speakingRate": 0.9})
        self.assertEqual(body["input"]["customPronunciations"]["pronunciations"], [
            {"phrase": "mezzanine", "phoneticEncoding": "PHONETIC_ENCODING_IPA", "pronunciation": "ˈmɛ.zə.niːn"}])
        retake = voices.GoogleVoice("Charon", key="k").request(self.line(pace=0.95))
        self.assertEqual(retake["audioConfig"]["speakingRate"], 0.855)

    def test_elevenlabs_respells_and_changes_its_seed_for_each_take(self):
        v = voices.ElevenLabsVoice(key="k")
        first = v.request(self.line(text="SKU.", hints=[["SKU", "ˈskjuː"]]))
        self.assertEqual(first["text"], "skew.")
        self.assertEqual(first["model_id"], "eleven_multilingual_v2")
        self.assertEqual(first["voice_settings"]["stability"], 0.7)
        self.assertEqual(first["seed"], v.request(self.line(text="SKU.", hints=[["SKU", "ˈskjuː"]]))["seed"])
        self.assertNotEqual(first["seed"], v.request(self.line(text="SKU.", take=2))["seed"])

    def test_a_different_voice_is_a_different_take(self):
        x = self.line()
        a = generate_audio.line_hash(x, voices.GoogleVoice("Charon", key="k"))
        b = generate_audio.line_hash(x, voices.GoogleVoice("Iapetus", key="k"))
        c = generate_audio.line_hash(x, voices.ElevenLabsVoice(key="k"))
        self.assertEqual(len({a, b, c}), 3)


class RecordingRunTest(unittest.TestCase):
    """The generate and sample commands against a stand-in for Google's API"""

    def setUp(self):
        shutil.rmtree(generate_audio.AUDIO_DIR, ignore_errors=True)
        self.fake = FakeGoogle()
        voices.GOOGLE_ENDPOINT = self.fake.url
        voices.RETRY_BASE_SECONDS = 0.01
        voices.GoogleVoice.requests_per_minute = 60_000

    def tearDown(self):
        self.fake.close()

    def store(self, name="Charon"):
        return generate_audio.Store(voices.GoogleVoice(name, key="k"))

    def manifest(self):
        return json.loads(self.store().manifest.read_text("utf-8"))

    def checks(self):
        return json.loads(self.store().checks.read_text("utf-8"))

    def test_records_every_line_once_and_counts_the_characters(self):
        code, out = run("generate", "--languages", "en,pt-BR")
        self.assertEqual(code, 0, out)
        manifest = self.manifest()
        self.assertEqual(len(manifest), 3 + 9 + 3)  # narration, three cards in English, three meanings in Portuguese
        self.assertEqual({r["key"] for r in self.fake.requests}, {"test-key"})
        sent = sum(len(r["input"]["text"]) for r in self.fake.requests)
        ledger = json.loads(generate_audio.LEDGER.read_text("utf-8"))
        self.assertEqual(ledger["google"][generate_audio.billing_month()], sent)
        first_term = next(r for r in self.fake.requests if r["input"]["text"] == "mezzanine.")
        self.assertIn("customPronunciations", first_term["input"])
        self.assertEqual(manifest["en-b-term-us.wav"]["text"], "I-C-Q-A.")
        self.assertTrue((generate_audio.SEED_ROOT / "google-Charon" / "en-a-meaning-pt-BR.wav").exists())
        # In the order a learner meets them: priority 1 cards before the priority 2 card
        terms = [r["input"]["text"] for r in self.fake.requests if r["audioConfig"]["speakingRate"] == 0.9]
        self.assertEqual(terms[-1], "circle back.")

        self.fake.requests.clear()
        code, out = run("generate", "--languages", "en,pt-BR")
        self.assertEqual((code, self.fake.requests), (0, []), out)

    def test_stops_at_the_monthly_cap_and_carries_on_next_time(self):
        code, out = run("generate", "--languages", "en", "--monthly-cap", "120", "--workers", "1")
        self.assertEqual(code, 1)
        self.assertIn("monthly cap", out)
        ledger = json.loads(generate_audio.LEDGER.read_text("utf-8"))
        self.assertLessEqual(ledger["google"][generate_audio.billing_month()], 120)
        recorded = len(self.manifest())
        self.assertGreater(recorded, 0)
        code, out = run("generate", "--languages", "en", "--monthly-cap", "0")
        self.assertEqual(code, 0, out)
        self.assertEqual(len(self.manifest()), 11)

    def test_a_refused_hint_is_recorded_without_it_and_listed_for_listening(self):
        self.fake.refuse_hints = True
        code, out = run("generate", "--languages", "en")
        self.assertEqual(code, 0, out)
        entry = self.manifest()["en-a-term-us.wav"]
        self.assertIn("Invalid pronunciation", entry["hints_refused"])
        code, out = run("check", "--languages", "en", "--transcriber", "none")
        self.assertEqual(self.checks()["en-a-term-us.wav"]["status"], "review")
        self.assertTrue(self.store().review.exists())

    def test_waits_out_rate_limits(self):
        self.fake.busy_for = 2
        code, out = run("generate", "--languages", "en", "--workers", "1")
        self.assertEqual(code, 0, out)
        self.assertEqual(len(self.manifest()), 11)

    def test_a_refused_key_stops_the_run_with_googles_reason(self):
        self.fake.forbidden = True
        code, out = run("generate", "--languages", "en")
        self.assertEqual(code, 1)
        self.assertIn("has not been used", out)
        self.assertFalse(self.store().manifest.exists() and self.manifest())

    def test_a_failed_clip_is_recorded_again_a_little_slower(self):
        run("generate", "--languages", "en")
        run("check", "--languages", "en", "--transcriber", "none")
        results = self.checks()
        results["en-c-example-us.wav"]["status"] = "fail"
        generate_audio.write_json(self.store().checks, results)
        self.fake.requests.clear()
        code, out = run("generate", "--languages", "en", "--retake")
        self.assertEqual(code, 0, out)
        self.assertEqual([r["input"]["text"] for r in self.fake.requests], ["Let's circle back next week."])
        self.assertEqual(self.fake.requests[0]["audioConfig"]["speakingRate"], 0.95)
        self.assertEqual(self.manifest()["en-c-example-us.wav"]["take"], 2)
        self.fake.requests.clear()
        code, out = run("generate", "--languages", "en")
        self.assertEqual((code, self.fake.requests), (0, []), out)

    def test_plan_counts_a_clip_recorded_again_as_recorded_r50(self):
        run("generate", "--languages", "en")
        run("check", "--languages", "en", "--transcriber", "none")
        results = self.checks()
        results["en-c-example-us.wav"]["status"] = "fail"
        generate_audio.write_json(self.store().checks, results)
        run("generate", "--languages", "en", "--retake")
        code, out = run("plan", "--languages", "en")
        self.assertEqual(code, 0, out)
        self.assertIn("; 0 characters still to record.", out)

    def heard(self):
        """Records English, checks it, fails one clip as the check might, then keeps what a person heard: that clip
        sounds right, and another sounds wrong"""
        run("generate", "--languages", "en")
        run("check", "--languages", "en", "--transcriber", "none")
        results = self.checks()
        results["en-a-example-us.wav"]["status"] = "fail"
        generate_audio.write_json(self.store().checks, results)
        return run("verdict", "--ok", "en-a-example-us.wav", "--redo", "en-c-term-us.wav")

    def test_a_persons_verdict_decides_for_the_take_they_heard(self):
        code, out = self.heard()
        self.assertEqual(code, 0, out)
        self.assertIn("1 sound right, 1 sound wrong", out)
        checks = self.checks()
        self.assertEqual((checks["en-a-example-us.wav"]["status"], checks["en-c-term-us.wav"]["status"]),
                         ("pass", "fail"))
        self.assertEqual(checks["en-c-term-us.wav"]["reasons"], ["a person listened: it sounds wrong"])
        # Checking again keeps what the person heard
        run("check", "--languages", "en", "--transcriber", "none")
        checks = self.checks()
        self.assertEqual((checks["en-a-example-us.wav"]["status"], checks["en-c-term-us.wav"]["status"]),
                         ("pass", "fail"))
        # A new take of the one that sounded wrong is checked afresh
        self.fake.requests.clear()
        run("generate", "--languages", "en", "--retake")
        self.assertEqual([r["input"]["text"] for r in self.fake.requests], ["circle back."])
        run("check", "--languages", "en", "--transcriber", "none")
        self.assertEqual(self.checks()["en-c-term-us.wav"]["status"], "pass")
        self.assertNotIn("verdict", self.checks()["en-c-term-us.wav"])

    @unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
    def test_master_keeps_what_a_person_heard_as_right_and_leaves_out_the_rest(self):
        generate_audio.AUDIO_MANIFEST = WORK / "audio-manifest.json"
        generate_audio.LISTEN_MANIFEST = WORK / "listen-manifest.json"
        self.heard()
        code, out = run("master")
        self.assertEqual(code, 0, out)
        kept = {(c["id"], c["slot"]) for c in json.loads(generate_audio.AUDIO_MANIFEST.read_text("utf-8"))["clips"]}
        self.assertIn(("en-a", "example"), kept)
        self.assertNotIn(("en-c", "term"), kept)

    @unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
    def test_an_archive_brings_back_every_recording_into_an_empty_folder(self):
        """Decision 0146: the recordings never go into Git, so the archive is what survives the loss of the Mac"""
        generate_audio.AUDIO_MANIFEST = WORK / "audio-manifest.json"
        generate_audio.LISTEN_MANIFEST = WORK / "listen-manifest.json"
        self.heard()
        self.assertEqual(run("master")[0], 0)
        archive = WORK / "archive-test" / "recordings.tar"
        code, out = run("archive", "--out", str(archive))
        self.assertEqual(code, 0, out)
        self.assertIn("Google Drive", out)

        into = Path(tempfile.mkdtemp(prefix="fluent-restore-"))
        code, out = run("restore", str(archive), "--into", str(into))
        self.assertEqual(code, 0, out)
        seed = generate_audio.SEED_ROOT / "google-Charon"
        wavs = sorted(p.name for p in seed.glob("*.wav"))
        self.assertEqual(sorted(p.name for p in (into / "seed/google-Charon").glob("*.wav")), wavs)
        for name in wavs:  # the same sound, sample for sample
            with wave.open(str(seed / name)) as a, wave.open(str(into / "seed/google-Charon" / name)) as b:
                self.assertEqual((a.getframerate(), a.readframes(a.getnframes())),
                                 (b.getframerate(), b.readframes(b.getnframes())), name)
        for name in ("seed_manifest.json", "check.json", "verdicts.json"):
            self.assertEqual((into / "seed/google-Charon" / name).read_bytes(), (seed / name).read_bytes(), name)
        self.assertEqual((into / "characters.json").read_bytes(), generate_audio.LEDGER.read_bytes())
        named = generate_audio.manifest_clips()
        self.assertTrue(named)
        self.assertEqual({p.stem for p in (into / "app").glob("*.mp3")}, named)

        # Again: nothing to write. Then a file that differs stops it before anything is written.
        code, out = run("restore", str(archive), "--into", str(into))
        self.assertEqual(code, 0, out)
        self.assertIn("0 files written", out)
        (into / "characters.json").write_text("{}", "utf-8")
        shutil.rmtree(into / "app")
        code, out = run("restore", str(archive), "--into", str(into))
        self.assertEqual(code, 1, out)
        self.assertIn("differ from the archive, such as characters.json", out)
        self.assertFalse((into / "app").exists())

    def test_a_restore_refuses_a_file_that_is_not_a_recordings_archive(self):
        bad = WORK / "archive-test" / "escape.tar"
        bad.parent.mkdir(parents=True, exist_ok=True)
        with tarfile.open(bad, "w") as tar:
            for name, data in [("SHA256SUMS", f"{hashlib.sha256(b'x').hexdigest()}  ../x\n".encode()),
                               ("../x", b"x")]:
                info = tarfile.TarInfo(name)
                info.size = len(data)
                tar.addfile(info, io.BytesIO(data))
        into = Path(tempfile.mkdtemp(prefix="fluent-restore-"))
        with self.assertRaisesRegex(ValueError, r"unexpected entry: \.\./x"):
            recordings_archive.restore_archive(bad, into / "audio")
        self.assertFalse((into / "x").exists())

    def test_a_verdict_names_clips_that_were_recorded(self):
        run("generate", "--languages", "en")
        for argv, says in [
            ([], "Name the clips"),
            (["--ok", "en-z-term-us.wav"], "not recorded with google-Charon: en-z-term-us.wav"),
            (["--ok", "en-a-term-us.wav", "--redo", "en-a-term-us.wav"], "both right and wrong: en-a-term-us.wav"),
        ]:
            code, out = run("verdict", *argv)
            self.assertEqual(code, 1, out)
            self.assertIn(says, out)
        self.assertFalse(self.store().verdicts.exists())

    def test_a_line_whose_words_change_starts_again_from_its_first_take(self):
        line = {"name": "en-a-meaning-pt-BR.wav", "text": "Usada nos Estados Unidos.", "hints": []}
        manifest = {line["name"]: {"hash": "h", "text": "Usada nos EUA.", "hints": [], "take": 3, "pace": 1.05}}
        checks = {line["name"]: {"hash": "h", "status": "fail"}}
        self.assertNotIn("take", generate_audio.current_takes([line], manifest, checks, retake=False)[0])
        same = {**line, "text": "Usada nos EUA."}
        self.assertEqual(generate_audio.current_takes([same], manifest, checks, retake=True)[0]["take"], 3)
        # Through generate: the catalog's "EUA" is recorded as said in full, at the preset's own pace
        catalog = WORK / "catalog-eua.csv"
        catalog.write_text(FIXTURE_CATALOG.read_text("utf-8").replace("Retomar depois.", "Retomar depois (EUA)."),
                           "utf-8")
        original = spoken_lines.CATALOG
        spoken_lines.CATALOG = catalog
        try:
            code, out = run("generate", "--languages", "pt-BR")
        finally:
            spoken_lines.CATALOG = original
        self.assertEqual(code, 0, out)
        said = [r for r in self.fake.requests if r["input"]["text"].startswith("Retomar depois")]
        self.assertEqual([(r["input"]["text"], r["audioConfig"]["speakingRate"]) for r in said],
                         [("Retomar depois (Estados Unidos).", 1.0)])

    @contextlib.contextmanager
    def edited_catalog(self, *changes, without=""):
        """The fixture catalog with words changed and, optionally, one card taken out"""
        text = FIXTURE_CATALOG.read_text("utf-8")
        for before, after in changes:
            self.assertIn(before, text)
            text = text.replace(before, after)
        if without:
            text = "".join(row for row in text.splitlines(keepends=True) if not row.startswith(f"{without},"))
        catalog = WORK / "catalog-edited.csv"
        catalog.write_text(text, "utf-8")
        original = spoken_lines.CATALOG
        spoken_lines.CATALOG = catalog
        try:
            yield
        finally:
            spoken_lines.CATALOG = original

    @unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
    def test_master_leaves_out_clips_that_say_old_words_and_those_of_retired_cards_r84(self):
        """After a catalog change the manifests still named every clip recorded before, so an edited card showed its
        new words and played the old ones until it was recorded again (R84)"""
        generate_audio.AUDIO_MANIFEST = WORK / "audio-manifest.json"
        generate_audio.LISTEN_MANIFEST = WORK / "listen-manifest.json"
        run("generate", "--languages", "en,pt-BR")
        run("check", "--languages", "en,pt-BR", "--transcriber", "none")
        with self.edited_catalog(("back next week", "back on Monday"), ("Retomar depois.", "Voltar a isso."), without="en-b"):
            code, out = run("master")
        self.assertEqual(code, 0, out)
        study = json.loads(generate_audio.AUDIO_MANIFEST.read_text("utf-8"))["clips"]
        self.assertEqual([(c["id"], c["slot"]) for c in study],
                         [("en-a", "example"), ("en-a", "meaning"), ("en-a", "term"), ("en-c", "meaning"), ("en-c", "term")])
        listen = json.loads(generate_audio.LISTEN_MANIFEST.read_text("utf-8"))
        self.assertEqual([c["id"] for c in listen["clips"]], ["en-a"])
        self.assertEqual(len(listen["prompts"]), 3)
        self.assertIn("2 clips that say old words", out)
        self.assertIn("4 clips of retired cards", out)
        # Nothing recorded is deleted: if the old words or the card come back, so does the clip
        self.assertTrue((self.store().dir / "en-b-term-us.wav").exists())

    def test_clips_that_say_old_words_are_recorded_before_new_ones(self):
        """Under a monthly cap, an edited card comes before a card that has no recording yet"""
        with self.edited_catalog(without="en-a"):
            run("generate", "--languages", "en")
        self.fake.requests.clear()
        with self.edited_catalog(("back next week", "back on Monday")):
            code, out = run("generate", "--languages", "en", "--workers", "1")
        self.assertEqual(code, 0, out)
        self.assertEqual([r["input"]["text"] for r in self.fake.requests],
                         ["Let's circle back on Monday.", "mezzanine.", "A partial floor between two main floors.",
                          "We store spare parts on the mezzanine."])

    @unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
    def test_the_lossless_copy_follows_a_clip_recorded_again(self):
        generate_audio.AUDIO_MANIFEST = WORK / "audio-manifest.json"
        generate_audio.LISTEN_MANIFEST = WORK / "listen-manifest.json"
        run("generate", "--languages", "en")
        run("master", "--archive-flac")
        flac = self.store().flac / "en-c-example-us.flac"
        kept = self.store().flac / "en-c-term-us.flac"
        before = (hashlib.sha256(flac.read_bytes()).hexdigest(), kept.stat().st_mtime_ns)
        (self.store().dir / "en-c-example-us.wav").write_bytes(wav_bytes(seconds=1.4))
        run("master", "--archive-flac")
        self.assertNotEqual(hashlib.sha256(flac.read_bytes()).hexdigest(), before[0])
        self.assertEqual(kept.stat().st_mtime_ns, before[1], "a copy that is current is not made again")

    def test_a_manifest_is_replaced_whole(self):
        """A build reading the manifest while master writes it gets the old one or the new one, never half of one"""
        path = WORK / "whole.json"
        generate_audio.write_manifest(path, {"clips": ["old"] * 1000})
        with path.open(encoding="utf-8") as reader:
            generate_audio.write_manifest(path, {"clips": ["new"]})
            self.assertEqual(json.load(reader), {"clips": ["old"] * 1000})
        self.assertEqual(json.loads(path.read_text("utf-8")), {"clips": ["new"]})

    def test_a_quick_first_check_leaves_only_the_doubtful_clips_to_the_large_model(self):
        run("generate", "--languages", "en")
        said = {name: entry["text"] for name, entry in self.manifest().items()}

        class Whisper:
            def __init__(self, model, slip=None):
                self.model, self.slip, self.heard = model, slip, []

            def __call__(self, path, lang):
                self.heard.append(path.name)
                text = said[path.name]
                return text.rsplit(" ", 2)[0] if path.name == self.slip else text

        small = Whisper("small", slip="en-c-example-us.wav")
        large = Whisper(clip_check.LARGE_MODEL)
        original = clip_check.make_transcriber
        try:
            clip_check.make_transcriber = lambda *a: small
            run("check", "--languages", "en")
            self.assertEqual(self.checks()["en-c-example-us.wav"]["status"], "fail")
            clip_check.make_transcriber = lambda *a: large
            code, out = run("check", "--languages", "en")
        finally:
            clip_check.make_transcriber = original
        self.assertEqual(code, 0, out)
        self.assertEqual(large.heard, ["en-c-example-us.wav"])
        results = self.checks()
        self.assertEqual((results["en-c-example-us.wav"]["status"], results["en-c-example-us.wav"]["model"]),
                         ("pass", clip_check.LARGE_MODEL))
        self.assertEqual(results["en-a-term-us.wav"]["model"], "small")
        # The large model's judgement stands: another quick pass does not hear that clip again
        small.heard.clear()
        clip_check.make_transcriber = lambda *a: small
        try:
            run("check", "--languages", "en")
        finally:
            clip_check.make_transcriber = original
        self.assertEqual(small.heard, [])

    def test_the_sample_page_puts_each_voice_side_by_side(self):
        code, out = run("sample", "--voices", "Charon,Iapetus", "--cards", "2", "--prompts", "1", "--languages", "en,pt-BR")
        self.assertEqual(code, 0, out)
        page = (generate_audio.SAMPLES_DIR / "index.html").read_text("utf-8")
        self.assertIn('src="google-Iapetus/en-a-term-us.wav"', page)
        self.assertIn("Português", page)
        self.assertTrue((generate_audio.SAMPLES_DIR / "google-Charon" / "listen-intro.hello-pt-BR.wav").exists())
        self.assertFalse(generate_audio.SEED_ROOT.exists(), "a sample never counts as a recorded clip")

    def test_compare_measures_each_voice_and_puts_the_table_on_the_sample_page(self):
        code, out = run("sample", "--voices", "Charon,Iapetus", "--cards", "3", "--prompts", "2", "--languages", "en,pt-BR")
        self.assertEqual(code, 0, out)
        said = {}
        for label in ("google-Charon", "google-Iapetus"):
            for name, entry in json.loads((generate_audio.SAMPLES_DIR / label / "manifest.json").read_text()).items():
                said[(label, name)] = entry["text"]

        def whisper(path, lang):  # hears Charon perfectly and drops Iapetus's last word
            text = said[(path.parent.name, path.name)]
            return text if path.parent.name == "google-Charon" else text.rsplit(" ", 1)[0]

        original = clip_check.make_transcriber
        clip_check.make_transcriber = lambda *a: whisper
        try:
            code, out = run("compare")
        finally:
            clip_check.make_transcriber = original
        self.assertEqual(code, 0, out)
        summary = json.loads(generate_audio.COMPARISON.read_text("utf-8"))
        self.assertEqual(set(summary), {"google-Charon", "google-Iapetus"})
        self.assertEqual(summary["google-Charon"]["words_wrong"], 0)
        self.assertGreater(summary["google-Iapetus"]["words_wrong"], 0.1)
        self.assertEqual(set(summary["google-Charon"]["languages"]), {"en", "pt-BR"})
        if has_numpy():
            self.assertAlmostEqual(summary["google-Charon"]["languages"]["en"]["pitch_hz"], 220, delta=3)
        page = (generate_audio.SAMPLES_DIR / "index.html").read_text("utf-8")
        self.assertIn("Words Whisper got wrong", page)
        self.assertIn('src="google-Iapetus/en-a-term-us.wav"', page)
        self.assertIn("google-Iapetus", out)

    def test_dry_run_checks_the_voice_in_every_language_and_records_nothing(self):
        code, out = run("generate", "--languages", "en,es", "--dry-run", "--voice", "Iapetus")
        self.assertEqual(code, 0, out)
        self.assertIn("in every language", out)
        self.assertEqual(self.fake.requests, [])
        code, out = run("generate", "--languages", "en", "--dry-run", "--voice", "Kore")
        self.assertEqual(code, 1)
        self.assertIn("missing in en", out)

    @unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
    def test_master_leaves_out_failed_clips_and_writes_study_and_listen_manifests(self):
        generate_audio.AUDIO_MANIFEST = WORK / "audio-manifest.json"
        generate_audio.LISTEN_MANIFEST = WORK / "listen-manifest.json"
        run("generate", "--languages", "en,pt-BR")
        run("check", "--languages", "en,pt-BR", "--transcriber", "none")
        results = self.checks()
        results["en-a-example-us.wav"]["status"] = "fail"
        results["listen-bridge.next-en.wav"]["status"] = "fail"
        generate_audio.write_json(self.store().checks, results)
        code, out = run("master")
        self.assertEqual(code, 0, out)
        study = json.loads(generate_audio.AUDIO_MANIFEST.read_text("utf-8"))
        self.assertEqual((study["schema"], study["voice"], study["accent"]), (1, "google-charon", "us"))
        self.assertEqual(study["format"], "mp3 mono 64 kbps 24 kHz")
        self.assertEqual(len(study["clips"]), 8)
        self.assertNotIn(("en-a", "example"), {(c["id"], c["slot"]) for c in study["clips"]})
        self.assertEqual(set(study["clips"][0]), {"id", "slot", "sha256", "bytes", "text"})
        listen = json.loads(generate_audio.LISTEN_MANIFEST.read_text("utf-8"))
        self.assertEqual((listen["schema"], listen["voice"], listen["format"]), (1, "google-charon", study["format"]))
        self.assertEqual([(c["id"], c["slot"], c["lang"]) for c in listen["clips"]],
                         [("en-a", "meaning", "pt-BR"), ("en-b", "meaning", "pt-BR"), ("en-c", "meaning", "pt-BR")])
        self.assertEqual([(c["cue"], c["locale"]) for c in listen["prompts"]],
                         [("intro.hello", "en"), ("intro.hello", "pt-BR")])
        self.assertEqual(listen["prompts"][1]["text"], "Boas-vindas ao Fluent.")
        for c in study["clips"] + listen["clips"] + listen["prompts"]:
            data = (generate_audio.APP_DIR / f"{c['sha256']}.mp3").read_bytes()
            self.assertEqual((len(data), hashlib.sha256(data).hexdigest()), (c["bytes"], c["sha256"]))
        self.assertIn("Left out 2", out)
        # A second run reuses what it made
        code, again = run("master")
        self.assertEqual(json.loads(generate_audio.LISTEN_MANIFEST.read_text("utf-8")), listen)


def has_numpy() -> bool:
    try:
        import numpy  # noqa: F401
    except ImportError:
        return False
    return True


def tone(path: Path, f0, seconds: float = 1.5, rate: int = 24000):
    """A voiced, buzzy tone whose pitch follows f0(t), saved as 16-bit WAV"""
    import numpy as np

    t = np.arange(int(seconds * rate)) / rate
    phase = 2 * np.pi * np.cumsum(f0(t)) / rate
    signal = sum((0.6 / k) * np.sin(k * phase) for k in range(1, 8)) * (0.5 + 0.5 * np.sin(2 * np.pi * 3 * t) ** 2)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes((signal * 0.4 * 32767).astype("<i2").tobytes())


class CheckTest(unittest.TestCase):
    """The automatic check of each clip"""

    @unittest.skipUnless(has_numpy(), "needs numpy")
    def test_pitch_finds_a_low_voice_and_a_falling_end(self):
        import numpy as np

        tone(WORK / "flat.wav", lambda t: np.full_like(t, 110.0))
        flat = clip_check.pitch(WORK / "flat.wav")
        self.assertAlmostEqual(flat["f0_hz"], 110, delta=1)
        self.assertLess(flat["spread_st"], 0.2)
        tone(WORK / "falling.wav", lambda t: 140 * (100 / 140) ** (t / t[-1]))
        falling = clip_check.pitch(WORK / "falling.wav")
        self.assertLess(falling["end_st"], -1.5)
        self.assertGreater(falling["spread_st"], 1)
        path = WORK / "quiet.wav"
        path.write_bytes(wav_bytes(1.0, silent=True))
        self.assertIsNone(clip_check.pitch(path))

    def test_measures_silence_and_length(self):
        path = WORK / "tone.wav"
        silence = wav_bytes(0.5, silent=True)
        with wave.open(io.BytesIO(silence)) as w:
            pad = w.readframes(w.getnframes())
        with wave.open(io.BytesIO(wav_bytes(1.0))) as w:
            tone = w.readframes(w.getnframes())
        with wave.open(str(path), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(24000)
            w.writeframes(pad + tone + pad + pad + pad + tone)
        m = clip_check.measure(path)
        self.assertAlmostEqual(m["seconds"], 4.0, places=2)
        self.assertEqual(m["lead_ms"], 500)
        self.assertEqual(m["trail_ms"], 0)
        self.assertEqual(m["gap_ms"], 1500)
        status, reasons = clip_check.judge_signal(m, "meaning", 1.0)
        self.assertEqual(status, "review")
        self.assertIn("a pause of 1500 ms inside the speech", reasons)

    def test_silence_fails(self):
        path = WORK / "silence.wav"
        path.write_bytes(wav_bytes(1.0, silent=True))
        self.assertEqual(clip_check.judge_signal(clip_check.measure(path), "term", None)[0], "fail")

    def test_pace_far_from_the_usual_fails(self):
        m = {"speech_seconds": 2.0, "lead_ms": 0, "trail_ms": 0, "gap_ms": 0, "clipped": 0, "clipped_run": 0,
             "peak_dbfs": -3.0}
        self.assertEqual(clip_check.judge_signal(m, "meaning", 3.0)[0], "fail")
        self.assertEqual(clip_check.judge_signal(m, "meaning", 2.0)[0], "review")
        self.assertEqual(clip_check.judge_signal(m, "meaning", 1.1)[0], "pass")

    def test_transcripts_are_compared_word_by_word_or_letter_by_letter(self):
        term = {"text": "I-C-Q-A.", "kind": "term", "lang": "en"}
        self.assertEqual(clip_check.compare(term, "ICQA.")[0], "pass")
        self.assertEqual(clip_check.compare(term, "I see you.")[0], "fail")
        sku = {"text": "SKU.", "kind": "term", "lang": "en", "accept": ["skew."]}
        self.assertEqual(clip_check.compare(sku, "Skew.")[0], "pass")
        sentence = {"text": "The new process cuts picking time by 20 percent — at last.", "kind": "example", "lang": "en"}
        self.assertEqual(clip_check.compare(sentence, "The new process cuts picking time by 20% at last.")[0], "pass")
        self.assertEqual(clip_check.compare(sentence, "The new process cuts picking time.")[0], "fail")
        self.assertEqual(clip_check.compare(sentence, "")[0], "fail")
        pt = {"text": "Retomar este assunto mais tarde.", "kind": "meaning", "lang": "pt-BR"}
        self.assertEqual(clip_check.compare(pt, "Retomar esse assunto mais tarde.")[0], "review")

    def test_numbers_said_as_words_and_words_that_sound_alike_compare_as_the_same(self):
        for lang, text, heard in [
            ("es", "Tendrás cinco segundos para pensar.", "Tendrás 5 segundos para pensar."),
            ("fr", "Vous aurez cinq secondes pour réfléchir.", "Vous aurez 5 secondes pour réfléchir."),
            ("fr", "Il reste dix-sept jours.", "Il reste 17 jours."),
            ("pt-BR", "Você terá cinco segundos para pensar.", "Você terá 5 segundos para pensar."),
            ("pt-BR", "Ritmo de produção necessário para atender à demanda.",
             "Ritmo de produção necessário para atender a demanda."),
            ("en", "You’ll have five seconds to think.", "You'll have 5 seconds to think."),
            ("en", "A twenty-five-year-old led forty people.", "A 25-year-old led 40 people."),
            ("pt-BR", "Em vinte e cinco dias.", "Em 25 dias."),
        ]:
            line = {"text": text, "kind": "prompt", "lang": lang}
            self.assertEqual(clip_check.compare(line, heard), ("pass", [], 0.0), f"{lang}: {heard}")
        # A different number or a different word is still a difference
        five = {"text": "Você terá cinco segundos para pensar.", "kind": "prompt", "lang": "pt-BR"}
        self.assertNotEqual(clip_check.compare(five, "Você terá 6 segundos para pensar.")[0], "pass")
        you = {"text": "You’ll have five seconds to think.", "kind": "prompt", "lang": "en"}
        self.assertNotEqual(clip_check.compare(you, "We'll have 5 seconds to think.")[0], "pass")
        # Spanish has no "à": the mark stays a difference there
        self.assertEqual(clip_check.words("à", "es"), ["à"])

    def test_an_english_word_heard_as_another_that_sounds_the_same_passes_r95(self):
        """Whisper wrote "shoot" for "chute" in all three takes, so the card had no recording of its expression (R95)"""
        line = {"name": "x", "text": "chute.", "kind": "term", "lang": "en"}
        self.assertEqual(clip_check.compare(line, "Shoot.")[0], "pass")
        self.assertEqual(clip_check.compare(line, "Plate.")[0], "fail")

    def test_numbers_written_as_one_word_or_with_et_compare_as_digits_r39(self):
        """Listen's "veintinueve expresiones" was listed as words said wrong because Whisper wrote "29" (R39)"""
        for lang, text, heard in [
            ("es", "En esta sesión, escuchaste veintinueve expresiones en inglés.",
             "En esta sesión, escuchaste 29 expresiones en inglés."),
            ("es", "En esta sesión, escuchaste veintiuna expresiones en inglés.",
             "En esta sesión, escuchaste 21 expresiones en inglés."),
            ("fr", "Pendant cette séance, vous avez écouté vingt et une expressions en anglais.",
             "Pendant cette séance, vous avez écouté 21 expressions en anglais."),
            ("fr", "Il en reste trente-et-un.", "Il en reste 31."),
        ]:
            line = {"text": text, "kind": "prompt", "lang": lang}
            self.assertEqual(clip_check.compare(line, heard), ("pass", [], 0.0), f"{lang}: {heard}")
        nine = {"text": "Escuchaste veintinueve expresiones.", "kind": "prompt", "lang": "es"}
        self.assertNotEqual(clip_check.compare(nine, "Escuchaste 28 expresiones.")[0], "pass")

    @unittest.skipUnless(has_numpy(), "needs numpy")
    def test_a_period_is_refined_only_at_a_true_peak_and_never_leaves_the_range(self):
        import numpy as np

        lo, hi = 60, 400
        r = np.full(hi + 2, 0.1)
        # The best repeat sits on the edge of the range, still rising beyond it, with a nearly flat curve: a parabola
        # through it would land 30 samples away, outside the range (a negative pitch once it passed zero)
        r[59], r[60], r[61] = 0.9, 0.6, 0.29
        self.assertEqual(clip_check.period(r, lo, hi), 60)
        r = np.full(hi + 2, 0.1)
        r[99], r[100], r[101] = 0.85, 0.9, 0.75
        self.assertAlmostEqual(clip_check.period(r, lo, hi), 99.75)
        self.assertIsNone(clip_check.period(np.full(hi + 2, 0.2), lo, hi))

    def test_a_peak_touching_full_scale_passes_and_a_flattened_run_is_listed(self):
        from array import array

        top, bottom = clip_check.FULL_SCALE, -clip_check.FULL_SCALE - 1
        wave_ = array("h", [0, 9000, top, 9000, 0, -9000, bottom, -9000] * 6)
        self.assertEqual(clip_check.clipping(wave_), (12, 1))
        flat = array("h", [0, 9000, top, top, top, top, top, 9000, 0])
        self.assertEqual(clip_check.clipping(flat), (5, 5))
        m = {"speech_seconds": 2.0, "lead_ms": 0, "trail_ms": 0, "gap_ms": 0, "peak_dbfs": -1.0}
        self.assertEqual(clip_check.judge_signal({**m, "clipped": 43, "clipped_run": 2}, "term", None)[0], "pass")
        self.assertEqual(clip_check.judge_signal({**m, "clipped": 5, "clipped_run": 5}, "term", None),
                         ("review", ["5 clipped samples, 5 in a row"]))
        self.assertEqual(clip_check.judge_signal({**m, "clipped": 120, "clipped_run": 1}, "term", None)[0], "review")

    def test_measurements_are_kept_only_for_the_same_take_measured_the_current_way(self):
        path = WORK / "kept.wav"
        path.write_bytes(wav_bytes(1.0))
        current = clip_check.measure(path)
        self.assertEqual(current["version"], clip_check.MEASURE_VERSION)
        kept = {**current, "seconds": 99}
        self.assertEqual(clip_check.measure_of({"hash": "a", "measure": kept}, "a", path)["seconds"], 99)
        self.assertEqual(clip_check.measure_of({"hash": "b", "measure": kept}, "a", path), current)
        older = {k: v for k, v in kept.items() if k != "version"}
        self.assertEqual(clip_check.measure_of({"hash": "a", "measure": older}, "a", path), current)

    def test_dotted_acronyms_and_spelled_out_country_names_compare_as_the_same(self):
        meaning = {"text": "Postpone it (US usage; opposite of UK use).", "kind": "meaning", "lang": "en"}
        self.assertEqual(clip_check.compare(meaning, "Postpone it, U.S. usage, opposite of U.K. use.")[0], "pass")
        es = {"text": "Posponerlo (uso de EE. UU.).", "kind": "meaning", "lang": "es"}
        self.assertEqual(clip_check.compare(es, "Posponerlo, uso de Estados Unidos.")[0], "pass")
        sop = {"text": "Procedimiento operativo estándar (SOP).", "kind": "meaning", "lang": "es"}
        self.assertEqual(clip_check.compare(sop, "Procedimiento operativo estándar, S o P.")[0], "pass")
        self.assertEqual(clip_check.words("Il y a un client e o b.", "fr"), ["il", "ya", "1", "client", "eob"])

    def test_billing_month_is_pacific_time(self):
        from datetime import datetime, timezone

        self.assertEqual(generate_audio.billing_month(datetime(2027, 1, 1, 5, 0, tzinfo=timezone.utc)), "2026-12")
        self.assertEqual(generate_audio.billing_month(datetime(2027, 1, 1, 9, 0, tzinfo=timezone.utc)), "2027-01")


if __name__ == "__main__":
    unittest.main()
