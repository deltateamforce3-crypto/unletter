// Run with: node --test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { calendarFile, countdown, daysLeft, findQuotes, longDate, mapWords, nextStep, normalize, planText, planWords, upcoming, LANGUAGES } from "./static/lib.js";
import { buildExamples } from "./static/examples.js";

const now = new Date(2026, 11, 28, 23, 30);

test("dates and countdowns", () => {
  assert.equal(daysLeft("2027-01-05", now), 8);
  assert.equal(daysLeft("2027-04-05", new Date(2027, 2, 1)), 35);   // across a clock change
  assert.equal(countdown("2026-12-29", "English", now), "tomorrow");
  assert.equal(longDate("2027-01-05"), "5 January 2027");
  for (const name of Object.keys(LANGUAGES)) assert.ok(longDate("2027-01-05", name) && countdown("2027-01-05", name, now), name);
});

test("quotes are found despite odd spacing and symbols", () => {
  assert.deepEqual(findQuotes("Pay  $5.00\nby May (final)", ["pay $5.00 by", "May (final)", "nope", ""]), [[0, 13], [14, 25], null, null]);
});

test("example letters back up every claim", () => {
  for (const [name, p] of Object.entries(buildExamples(now))) {
    const quotes = [...p.deadlines, ...p.amounts].map((x) => x.quote).concat(p.terms.map((t) => t.term));
    findQuotes(p.letter, quotes).forEach((s, i) => assert.ok(s, `${name}: ${quotes[i]}`));
  }
});

test("calendar file is valid for tricky text", () => {
  const ics = calendarFile([{ date: "2026-12-31", what: "Pay; now, " + "ü".repeat(80), quote: "a\nb" }, { date: "2027-01-05", what: "x", quote: "" }], "T", now);
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 2);
  assert.ok(ics.includes("DTEND;VALUE=DATE:20270101"));
  assert.ok(ics.includes("Pay\\; now\\, "));
  for (const line of ics.split("\r\n")) assert.ok(Buffer.byteLength(line) <= 75);
});

test("saved letters", () => {
  const { bill, school } = buildExamples(now);
  assert.equal(normalize({ steps: [] }).notes, "");
  assert.equal(nextStep({ ...bill, done: [0, 1] }), 2);
  const finished = { ...school, done: school.steps.map((_, i) => i) };
  const mine = (p) => ({ ...p, example: false });
  assert.deepEqual(upcoming([bill], now), []);      // practice dates never show as coming up
  assert.deepEqual(upcoming([mine(bill), mine(finished)], now).map((d) => d.date), ["2027-01-05", "2027-01-05", "2027-01-12"]);
  const text = planText({ ...bill, done: [0] });
  assert.ok(text.includes("[x] Check that you owe this. Compare"));
  assert.ok(text.includes("(check this date)"));
});

test("changing language keeps everything but the words", () => {
  const p = { ...buildExamples(now).bill, done: [1], notes: "mine" };
  p.deadlines.push({ date: null, what: "The letter gives a time limit: within 14 days", quote: "within 14 days" });
  const words = planWords(p), next = mapWords(p, (s) => `es ${s}`);
  assert.ok(words.length > 20 && !words.some((w) => w.startsWith("The letter gives a time")));
  assert.deepEqual(planWords(next), words.map((w) => `es ${w}`));
  for (const k of ["letter", "sender", "done", "notes"]) assert.deepEqual(next[k], p[k]);
  next.deadlines.forEach((d, i) => assert.deepEqual([d.date, d.quote], [p.deadlines[i].date, p.deadlines[i].quote]));
  assert.equal(next.deadlines.at(-1).what, p.deadlines.at(-1).what);
});

test("offline file list matches what the server offers", () => {
  const sw = readFileSync("static/sw.js", "utf8");
  const listed = sw.match(/FILES = \[([\s\S]*?)\.\.\./)[1].match(/"([^"]+)"/g).map((s) => s.slice(1, -1));
  for (const code of Object.values(LANGUAGES)) assert.ok(sw.includes(`"${code === "en-GB" ? "en" : code}"`), code);
  for (const f of listed) readFileSync(`static/${f === "/" ? "index.html" : f.slice(1)}`);
});

test("every phrase exists in every language", () => {
  const read = (code) => readFileSync(`static/lang/${code}.txt`, "utf8").trimEnd().split("\n");
  const blanks = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  const en = read("en");
  assert.equal(new Set(en).size, en.length);
  for (const code of Object.values(LANGUAGES).slice(1)) {
    const other = read(code);
    assert.equal(other.length, en.length, code);
    en.forEach((line, i) => {
      assert.ok(other[i].trim(), `${code} line ${i + 1}`);
      assert.equal(blanks(other[i]), blanks(line), `${code} line ${i + 1}`);
    });
    const same = en.filter((line, i) => line === other[i] && line.length > 12 && !line.startsWith("Hillside"));
    assert.deepEqual(same, [], code);
  }

  const known = new Set(en), used = [];
  const page = readFileSync("static/index.html", "utf8").replace(/^[\s\S]*<body>/, "").replace(/<select[\s\S]*?<\/select>/g, "");
  const guide = readFileSync("static/guide.html", "utf8").replace(/^[\s\S]*<main/, "<main");
  for (const m of guide.matchAll(/>([^<>]+)</g)) used.push(m[1].trim());
  for (const p of Object.values(buildExamples(now))) used.push(...planWords(p));
  for (const m of readFileSync("static/guide.js", "utf8").matchAll(/"([^"]{20,})"/g)) used.push(m[1]);
  for (const m of page.matchAll(/>([^<>]+)</g)) used.push(m[1].trim());
  for (const m of page.matchAll(/(?:placeholder|aria-label)="([^"]+)"/g)) used.push(m[1]);
  for (const file of ["app.js", "lib.js", "guide.js"]) {
    const code = readFileSync(`static/${file}`, "utf8");
    for (const m of code.matchAll(/\bt\((?:[\w.()!> ]+\? )?"((?:[^"\\]|\\.)+)"(?: : "((?:[^"\\]|\\.)+)")?/g)) used.push(m[1], m[2]);
  }
  for (const m of readFileSync("server.py", "utf8").matchAll(/AppError\(4(?:22|29), "([^"]+)"(?:\s+"([^"]+)")?/g)) used.push(m[1] + (m[2] || ""));
  const missing = used.filter((s) => s && !known.has(s) && !["Un", "letter", ".", "A"].includes(s));
  assert.deepEqual(missing, []);
  assert.ok(used.length > 150);
});
