// Pure helpers with no page access, so they can be tested with Node.
export const LANGUAGES = {
  "English": "en-GB", "Spanish": "es", "French": "fr", "German": "de", "Portuguese": "pt",
  "Italian": "it", "Polish": "pl", "Ukrainian": "uk", "Arabic": "ar", "Urdu": "ur",
  "Hindi": "hi", "Chinese (Simplified)": "zh-CN", "Vietnamese": "vi", "Tagalog": "fil", "Turkish": "tr",
};
export const MAX_FILE = 3 * 1024 * 1024;
export const MAX_PAGES = 6;
export const MAX_TEXT = 30000;

export function isoDay(d) {
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}
export function fromIso(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
export function longDate(iso, language = "English") {
  return fromIso(iso).toLocaleDateString(LANGUAGES[language] || "en-GB",
    { day: "numeric", month: "long", year: "numeric", calendar: "gregory" });
}
export function daysLeft(iso, now = new Date()) {
  return Math.round((fromIso(iso) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
}
export function countdown(iso, language = "English", now = new Date()) {
  return new Intl.RelativeTimeFormat(LANGUAGES[language] || "en-GB", { numeric: "auto" }).format(daysLeft(iso, now), "day");
}

// Plans saved by an earlier version may lack newer fields.
export function normalize(p) {
  return { terms: [], ifIgnored: "", notes: "", done: [], deadlines: [], amounts: [], warnings: [], unclear: [], ...p };
}

// Where each quote sits in the letter. Spacing may differ, so match word by word.
export function findQuotes(text, quotes) {
  return quotes.map((q) => {
    const words = (q || "").trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const m = words[0] && new RegExp(words.join("\\s+"), "iu").exec(text);
    return m ? [m.index, m.index + m[0].length] : null;
  });
}

// Applies fn to every phrase of a plan that is written for the reader. Quotes, names, dates
// and amounts are left alone, and so is wording the server adds, which the app translates itself.
export const SERVER_LIMIT = /^The letter gives a time limit: (.+)$/;
export function mapWords(plan, fn) {
  const f = (s) => (s ? fn(s) : s), what = (x) => (SERVER_LIMIT.test(x.what) ? x : { ...x, what: f(x.what) });
  return { ...plan, title: f(plan.title), summary: f(plan.summary), ifIgnored: f(plan.ifIgnored),
    deadlines: plan.deadlines.map(what), amounts: plan.amounts.map(what),
    steps: plan.steps.map((s) => ({ ...s, title: f(s.title), detail: f(s.detail) })),
    terms: plan.terms.map((x) => ({ ...x, meaning: f(x.meaning) })),
    warnings: plan.warnings.map(f), unclear: plan.unclear.map(f) };
}
export function planWords(plan) { const out = []; mapWords(plan, (s) => { out.push(s); return s; }); return out; }

export function nextStep(plan) { return plan.steps.findIndex((_, i) => !plan.done.includes(i)); }

export function upcoming(plans, now = new Date()) {
  return plans.filter((p) => !p.example && nextStep(p) >= 0)      // practice dates aren't real
    .flatMap((p) => p.deadlines.filter((d) => d.date && daysLeft(d.date, now) >= 0).map((d) => ({ ...d, plan: p })))
    .sort((a, b) => a.date.localeCompare(b.date));
}

const plain = (s, v = {}) => s.replace(/\{(\w+)\}/g, (all, k) => v[k] ?? all);
export function planText(plan, t = plain) {
  const out = [plan.title, "", plan.summary];
  if (plan.warnings.length) out.push("", `${t("This could be a scam")}:`, ...plan.warnings.map((w) => `- ${w}`));
  if (plan.deadlines.length) {
    out.push("", `${t("Dates")}:`, ...plan.deadlines.map((d) => `- ${d.date ? longDate(d.date, plan.language) : t("Date not clear")}: ${d.what}`
      + (d.date && !d.stated ? ` (${t("check this date")})` : "")));
  }
  if (plan.amounts.length) out.push("", `${t("Money")}:`, ...plan.amounts.map((a) => `- ${a.amount}: ${a.what}`));
  out.push("", `${t("What to do")}:`, ...plan.steps.map((s, i) => `[${plan.done.includes(i) ? "x" : " "}] ${s.title}${s.detail ? `. ${s.detail}`.replace(/([.!?])\. /, "$1 ") : ""}`));
  out.push("", t("Made with Unletter. Check it against the original letter."));
  return out.join("\n");
}

export function calendarFile(dates, title, now = new Date(), t = plain) {
  const esc = (s) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
  const bytes = new TextEncoder();
  const fold = (s) => {   // a line may hold at most 75 bytes
    const out = [];
    let cur = "", size = 0;
    for (const ch of s) {
      const n = bytes.encode(ch).length;
      if (size + n > 73) { out.push(cur); cur = " "; size = 1; }
      cur += ch; size += n;
    }
    return [...out, cur].join("\r\n");
  };
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const events = dates.flatMap((d, i) => {
    const end = fromIso(d.date);
    end.setDate(end.getDate() + 1);
    return ["BEGIN:VEVENT", `UID:${stamp}-${i}-${Math.random().toString(36).slice(2)}@unletter`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${d.date.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${isoDay(end).replace(/-/g, "")}`,
      `SUMMARY:${esc(d.what)}`, `DESCRIPTION:${esc(`${title}\n${t("From the letter: {quote}", { quote: d.quote })}`)}`,
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(d.what)}`, "TRIGGER:-P2D", "END:VALARM", "END:VEVENT"];
  });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Unletter//EN", ...events, "END:VCALENDAR", ""].map(fold).join("\r\n");
}
