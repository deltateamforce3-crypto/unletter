// Run with: node --test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { calendarFile, countdown, daysLeft, findQuotes, longDate, nextStep, normalize, planText, upcoming, LANGUAGES } from "./static/lib.js";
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
  assert.deepEqual(upcoming([bill, finished], now).map((d) => d.date), ["2027-01-05", "2027-01-05", "2027-01-12"]);
  const text = planText({ ...bill, done: [0] });
  assert.ok(text.includes("[x] Check that you owe this. Compare"));
  assert.ok(text.includes("(check this date)"));
});

test("offline file list matches what the server offers", () => {
  const listed = readFileSync("static/sw.js", "utf8").match(/FILES = \[([^\]]+)\]/)[1].match(/"([^"]+)"/g).map((s) => s.slice(1, -1));
  for (const f of listed) readFileSync(`static/${f === "/" ? "index.html" : f.slice(1)}`);
});
