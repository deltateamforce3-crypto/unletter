"""Run with: python3 -m unittest. Uses a stand-in for Gemini, so no key is needed."""

import base64
import importlib.util
import json
import threading
import time
import unittest
from unittest import mock
import urllib.error
import urllib.request
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import server

LETTER = "Dear customer,\nyou owe $80.00. Please pay by 14 January\n2027 or call us within 10 days."
PLAN = {
    "is_letter": True, "title": "Pay your bill", "sender": "Acme", "summary": "You owe $80.",
    "urgency": "soon", "warnings": [], "unclear": [], "transcript": "",
    "deadlines": [
        {"date": "2027-01-10", "what": "Call", "quote": "within 10 days"},
        {"date": "2027-01-14", "what": "Pay", "quote": "pay by 14 January 2027"},
        {"date": "2027-02-30", "what": "Impossible date", "quote": "made up words"},
    ],
    "amounts": [{"amount": "$80.00", "what": "Bill", "quote": "you owe $80.00"}],
    "if_ignored": "They may add a charge.",
    "terms": [{"term": "customer", "meaning": "You."}, {"term": "arrears", "meaning": "Not in it."}],
    "steps": [{"title": "Pay", "detail": "Use the website."}],
}


class FakeGemini(BaseHTTPRequestHandler):
    reply, status, seen, busy, slow, models = "", 200, None, 0, 0, []

    def do_POST(self):
        FakeGemini.seen = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        body = json.dumps({"candidates": [{"content": {"parts": [
            {"text": "private thinking", "thought": True}, {"text": FakeGemini.reply}]}}]}).encode()
        status = FakeGemini.status
        FakeGemini.models.append(self.path.split("/")[-1].split(":")[0])
        if FakeGemini.slow:
            FakeGemini.slow -= 1
            time.sleep(0.6)
        if FakeGemini.busy:
            FakeGemini.busy -= 1
            status = 503
        self.send_response(status)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


def start(handler):
    s = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    s.daemon_threads = True
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s, f"http://127.0.0.1:{s.server_address[1]}"


class ApiTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        server.Handler.log_message = lambda *a: None
        server.RETRY_DELAYS = (0, 0, 0)
        cls.fake, server.API_BASE = start(FakeGemini)
        cls.app, cls.url = start(server.Handler)

    @classmethod
    def tearDownClass(cls):
        for s in (cls.fake, cls.app):
            s.shutdown()
            s.server_close()

    def setUp(self):
        server.API_KEY = "test-key"
        server.limiter = server.Limiter(100, 1000)
        FakeGemini.reply, FakeGemini.status, FakeGemini.seen = json.dumps(PLAN), 200, None

    def post(self, path, body):
        raw = body if isinstance(body, bytes) else json.dumps(body).encode()
        try:
            with urllib.request.urlopen(urllib.request.Request(self.url + path, data=raw)) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            with e:
                return e.code, json.loads(e.read())

    def test_reads_text_and_checks_evidence(self):
        status, plan = self.post("/api/read", {"text": LETTER, "language": "Spanish"})
        self.assertEqual(status, 200)
        call, pay, bad = plan["deadlines"]
        self.assertEqual((call["found"], call["stated"]), (True, False))
        self.assertEqual((pay["found"], pay["stated"]), (True, True))
        self.assertEqual((bad["date"], bad["found"]), (None, False))
        self.assertTrue(plan["amounts"][0]["found"])
        self.assertEqual([x["term"] for x in plan["terms"]], ["customer"])
        self.assertEqual(plan["ifIgnored"], "They may add a charge.")
        self.assertIn("Spanish", FakeGemini.seen["systemInstruction"]["parts"][0]["text"])

    def test_reads_photo_using_transcript(self):
        FakeGemini.reply = json.dumps({**PLAN, "transcript": LETTER})
        data = base64.b64encode(b"fake image").decode()
        status, plan = self.post("/api/read", {"files": [{"mime": "image/jpeg", "data": data}] * 2})
        self.assertEqual(len(FakeGemini.seen["contents"][0]["parts"]), 3)
        self.assertEqual((status, plan["fromText"], plan["letter"]), (200, False, LETTER))
        sent = FakeGemini.seen["contents"][0]["parts"][0]["inlineData"]
        self.assertEqual(sent, {"mimeType": "image/jpeg", "data": data})

    def test_help(self):
        FakeGemini.reply = "Dear Acme, [your name]"
        body = {"action": "reply", "step": "Pay", "letter": LETTER, "summary": "x"}
        self.assertEqual(self.post("/api/help", body), (200, {"text": "Dear Acme, [your name]"}))

    def test_translate(self):
        lines = ["You owe $80.", "Pay by 14 January"]
        ask = {"action": "translate", "language": "Spanish", "lines": lines}
        FakeGemini.models = []
        FakeGemini.reply = json.dumps(["Debes $80.", "Paga antes del 14 de enero"])
        self.assertEqual(self.post("/api/help", ask), (200, {"lines": json.loads(FakeGemini.reply)}))
        self.assertEqual(FakeGemini.models, server.BACKUP_MODELS[:1])       # the quick model first
        for reply in ('["Only one"]', '["One", ""]', "{broken", '{"a": 1}'):
            FakeGemini.reply = reply
            self.assertEqual(self.post("/api/help", ask)[0], 502)
        for bad in (None, [], [""], [1], ["x"] * 81, ["x" * 1501]):
            self.assertEqual(self.post("/api/help", {**ask, "lines": bad})[0], 400)

    def test_bad_requests(self):
        cases = [
            ("/api/read", {"text": "short"}, 400),
            ("/api/read", {"text": LETTER, "language": "Klingon"}, 400),
            ("/api/read", {"text": LETTER, "language": ["English"]}, 400),
            ("/api/read", {"files": [{"mime": "text/html", "data": ""}]}, 415),
            ("/api/read", {"files": [{"mime": "image/png", "data": "***"}]}, 400),
            ("/api/read", {"files": "nope"}, 400),
            ("/api/read", {"files": [1]}, 400),
            ("/api/read", {"files": [{"mime": ["x"], "data": "eA=="}]}, 415),
            ("/api/read", {"files": [{"mime": "image/png", "data": "eA=="}] * 7}, 413),
            ("/api/help", {"action": "ask", "step": " "}, 400),
            ("/api/read", b"not json", 400),
            ("/api/read", [], 400),
            ("/api/help", {"action": "hack", "step": "x"}, 400),
            ("/api/nope", {}, 404),
        ]
        for path, body, want in cases:
            with self.subTest(body=body):
                status, answer = self.post(path, body)
                self.assertEqual(status, want)
                self.assertTrue(answer["error"])
        self.assertIsNone(FakeGemini.seen)

    def test_model_failures(self):
        FakeGemini.reply = "{broken"
        self.assertEqual(self.post("/api/read", {"text": LETTER})[0], 502)
        FakeGemini.reply = json.dumps({**PLAN, "is_letter": False})
        self.assertEqual(self.post("/api/read", {"text": LETTER})[0], 422)
        FakeGemini.status = 429
        self.assertEqual(self.post("/api/read", {"text": LETTER})[0], 429)

    def test_vercel_functions(self):
        for name, body in (("config", None), ("read", {"text": LETTER}),
                           ("help", {"action": "call", "step": "Pay"})):
            path = Path(__file__).parent / "api" / f"{name}.py"
            spec = importlib.util.spec_from_file_location(f"vercel_{name}", path)
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            app, url = start(module.handler)
            data = None if body is None else json.dumps(body).encode()
            with self.subTest(name=name), urllib.request.urlopen(f"{url}/api/{name}", data=data) as r:
                self.assertEqual(r.status, 200)
                self.assertTrue(json.loads(r.read()))
            app.shutdown()
            app.server_close()

    def test_file_size_limit(self):
        for size, want in ((server.MAX_FILE, 200), (server.MAX_FILE + 1, 413)):
            data = base64.b64encode(b"x" * size).decode()
            body = {"files": [{"mime": "application/pdf", "data": data}]}
            self.assertLess(len(json.dumps(body)), server.MAX_BODY)
            self.assertEqual(self.post("/api/read", body)[0], want)

    def test_backup_model(self):
        every = [server.MODEL, *server.BACKUP_MODELS]
        for name, busy, slow, want, used in (
                ("busy", 1, 0, 200, every[:2]), ("slow", 0, 1, 200, every[:2]),
                ("three busy", 3, 0, 200, every),
                ("all busy", 4, 0, 429, every)):
            with self.subTest(name), mock.patch.object(server, "MAIN_TIMEOUT", 0.2):
                FakeGemini.busy, FakeGemini.slow, FakeGemini.models = busy, slow, []
                self.assertEqual(self.post("/api/read", {"text": LETTER})[0], want)
                self.assertEqual(FakeGemini.models, used)

    def test_missed_time_limits(self):
        letter = "Pay $80. If you cannot, call us within 14 days\nof this letter. Thank you."
        found = server.missed_limits(letter, "Pay the bill")
        self.assertEqual([(d["date"], d["quote"]) for d in found],
                         [(None, "If you cannot, call us within 14 days of this letter.")])
        self.assertEqual(server.missed_limits(letter, "Call within 14 days"), [])
        self.assertEqual(server.missed_limits("We replied within our office.", ""), [])

        plan = {**PLAN, "deadlines": []}
        self.assertEqual(len(server.clean_plan(plan, letter)["deadlines"]), 1)
        plan["warnings"] = ["Asks for gift cards"]
        self.assertEqual(server.clean_plan(plan, letter)["deadlines"], [])

    def test_files_and_text_together(self):
        photo = [{"mime": "image/jpeg", "data": base64.b64encode(b"x").decode()}]
        FakeGemini.reply = json.dumps({**PLAN, "transcript": "From the photo."})
        status, plan = self.post("/api/read", {"files": photo, "text": LETTER})
        self.assertEqual(status, 200)
        self.assertTrue(plan["letter"].startswith("From the photo."))
        self.assertTrue(plan["amounts"][0]["found"])       # the quote is in the typed part
        self.assertIn("you owe $80.00", json.dumps(FakeGemini.seen).lower())
        self.assertEqual(self.post("/api/read", {"files": photo, "text": "x" * 30001})[0], 413)

    def test_bad_request_is_not_repeated(self):
        FakeGemini.status, FakeGemini.models = 400, []
        self.assertEqual(self.post("/api/read", {"text": LETTER})[0], 502)
        self.assertEqual(FakeGemini.models, [server.MODEL])

    def test_backup_can_be_off(self):
        with mock.patch.object(server, "BACKUP_MODELS", []):
            FakeGemini.busy, FakeGemini.models = 1, []
            self.assertEqual(self.post("/api/read", {"text": LETTER})[0], 200)
            self.assertEqual(FakeGemini.models, [server.MODEL] * 2)

    def test_ask(self):
        FakeGemini.reply = "The letter doesn't say."
        status, answer = self.post("/api/help", {"action": "ask", "step": "Can I pay by card?"})
        self.assertEqual((status, answer["text"]), (200, "The letter doesn't say."))
        self.assertIn("Question: Can I pay by card?", json.dumps(FakeGemini.seen))

    def test_no_key(self):
        server.API_KEY = ""
        self.assertEqual(self.post("/api/read", {"text": LETTER})[0], 503)

    def test_only_listed_files_are_served(self):
        for path in ("/server.py", "/../server.py", "/static/app.js"):
            with self.assertRaises(urllib.error.HTTPError) as caught:
                urllib.request.urlopen(self.url + path)
            self.assertEqual(caught.exception.code, 404)
            caught.exception.close()


class RulesTest(unittest.TestCase):
    def test_dates(self):
        for day, quote, want in [
            ("2027-01-14", "by January 14, 2027", True),
            ("2027-01-14", "by 14/01/2027", True),
            ("2027-01-14", "due 2027-01-14", True),
            ("2027-01-14", "within 14 days", False),
            ("2027-04-03", "by 03/04/2027", False),   # March or April?
            ("2027-01-14", "by 14 January 2026", False),
            ("2027-01-14", "by 14 February 2027", False),
        ]:
            with self.subTest(quote=quote):
                self.assertEqual(server.date_is_stated(date.fromisoformat(day), quote), want)

    def test_limits(self):
        lim = server.Limiter(2, 3)
        lim.take("a", 0)
        lim.take("a", 1)
        with self.assertRaises(server.AppError):
            lim.take("a", 2)
        lim.take("b", 3)
        with self.assertRaises(server.AppError):
            lim.take("c", 4)
        lim.take("a", 90000)


if __name__ == "__main__":
    unittest.main()
