"use strict";
const $ = (id) => document.getElementById(id);
const LANGUAGES = {
  "English": "en", "Spanish": "es", "French": "fr", "German": "de", "Portuguese": "pt",
  "Italian": "it", "Polish": "pl", "Ukrainian": "uk", "Arabic": "ar", "Urdu": "ur",
  "Hindi": "hi", "Chinese (Simplified)": "zh-CN", "Vietnamese": "vi", "Tagalog": "tl", "Turkish": "tr",
};
const STORE = "unletter.plans";
const MAX_FILE = 3 * 1024 * 1024;
let ai = false;
let file = null;        // { mime, data, url } chosen on the first screen
let plan = null;        // the plan on screen
let request = 0;        // ignores answers that arrive after the user moved on

// ---- helpers ----
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
function isoDay(d) {
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}
function fromIso(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
function longDate(d) { return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }); }
function daysLeft(iso) {
  const t = new Date();
  return Math.round((fromIso(iso) - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5);
}
function setStatus(message, isError = false) {
  $("status").textContent = message;
  $("status").classList.toggle("error", isError);
}
async function post(url, body) {
  let res;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch { throw new Error("Can't reach Unletter. Check your connection and try again."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Try again.");
  return data;
}
function savedPlans() {
  try { const v = JSON.parse(localStorage.getItem(STORE)); return Array.isArray(v) ? v : []; } catch { return []; }
}
function writePlans(list) {
  try { localStorage.setItem(STORE, JSON.stringify(list)); return true; } catch { return false; }
}

// ---- choosing a letter ----
function readAsBase64(blob) {
  return new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(r.result.split(",")[1]);
    r.onerror = () => fail(new Error("That file couldn't be opened."));
    r.readAsDataURL(blob);
  });
}
async function shrink(f) {
  const bitmap = await createImageBitmap(f).catch(() => { throw new Error("That photo couldn't be opened. Try a JPG or PNG."); });
  const scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height));
  const canvas = el("canvas", { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  // Re-encoding also drops location data.
  for (const quality of [0.88, 0.7, 0.5]) {
    const blob = await new Promise((ok) => canvas.toBlob(ok, "image/jpeg", quality));
    if (blob && blob.size <= MAX_FILE) return blob;
  }
  throw new Error("That photo is too big. Try a smaller one.");
}
async function chooseFile(f) {
  if (!f) return;
  clearFile();
  try {
    if (f.type === "application/pdf") {
      if (f.size > MAX_FILE) throw new Error("That PDF is over 3 MB. Try a smaller one, or photograph the page.");
      file = { mime: f.type, data: await readAsBase64(f), url: null };
    } else if (["image/jpeg", "image/png", "image/webp"].includes(f.type)) {
      const blob = await shrink(f);
      file = { mime: "image/jpeg", data: await readAsBase64(blob), url: URL.createObjectURL(blob) };
      $("preview").src = file.url;
      $("preview").hidden = false;
    } else throw new Error("Use a JPG, PNG or WebP photo, or a PDF.");
    $("fileName").textContent = f.name;
    $("removeFile").hidden = false;
    setStatus("");
  } catch (e) { clearFile(); setStatus(e.message, true); }
}
function clearFile() {
  file = null;
  $("file").value = "";
  $("preview").hidden = true;
  $("preview").removeAttribute("src");
  $("removeFile").hidden = true;
  $("fileName").textContent = "or drop one here";
}

async function readLetter(event) {
  event.preventDefault();
  const text = $("text").value.trim();
  if (!file && !text) return setStatus("Add a photo or paste the text first.", true);
  const mine = ++request;
  const image = file && file.url;
  const language = $("language").value;
  const body = { language, today: isoDay(new Date()) };
  if (file) body.file = { mime: file.mime, data: file.data }; else body.text = text;
  $("submit").disabled = true;
  setStatus("Reading your letter. This can take up to a minute.");
  try {
    const result = await post("/api/read", body);
    if (mine !== request) return;
    setStatus("");
    show({ ...result, id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()), language, done: [] }, image);
  } catch (e) {
    if (mine === request) setStatus(e.message, true);
  } finally { if (mine === request) $("submit").disabled = false; }
}

// ---- showing the plan ----
function markLetter(text, quotes) {
  // Quotes can differ from the letter in spacing, so match word by word.
  const spans = [];
  for (const q of quotes) {
    const words = q.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const m = words[0] && new RegExp(words.join("\\s+"), "iu").exec(text);
    if (m) spans.push([m.index, m.index + m[0].length]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  const box = $("letterText");
  box.replaceChildren();
  let at = 0;
  for (const [from, to] of spans) {
    if (to <= at) continue;
    const start = Math.max(from, at);
    box.append(text.slice(at, start), el("mark", { textContent: text.slice(start, to) }));
    at = to;
  }
  box.append(text.slice(at));
}
function countdown(iso) {
  const n = daysLeft(iso);
  const words = n < 0 ? `${-n} day${n === -1 ? "" : "s"} ago` : n === 0 ? "Today" : n === 1 ? "Tomorrow" : `in ${n} days`;
  return el("span", { className: "left" + (n <= 3 ? " late" : ""), textContent: words });
}
function evidence(item) {
  const out = [];
  if (item.quote) out.push(el("p", {}, el("q", { textContent: item.quote, dir: "auto" })));
  if (!item.found) out.push(el("p", { className: "check", textContent: "This wording wasn't found in the letter. Check it yourself." }));
  return out;
}
function deadlineItem(d) {
  const li = el("li", {}, el("strong", { textContent: d.date ? longDate(fromIso(d.date)) : "Date not clear" }));
  if (d.date) li.append(countdown(d.date));
  li.append(el("p", { textContent: d.what, dir: "auto" }), ...evidence(d));
  if (d.date && d.found && !d.stated) {
    li.append(el("p", { className: "check", textContent: "This date was worked out from the wording. Check it before relying on it." }));
  }
  if (d.date) {
    const b = el("button", { type: "button", className: "link", textContent: "Add to calendar" });
    b.onclick = () => downloadCalendar(d);
    li.append(b);
  }
  return li;
}
function stepItem(step, i) {
  const box = el("input", { type: "checkbox", checked: plan.done.includes(i) });
  const li = el("li", { className: box.checked ? "done" : "" },
    el("label", {}, box, el("span", { textContent: step.title, dir: "auto" })));
  box.onchange = () => {
    plan.done = box.checked ? [...plan.done, i] : plan.done.filter((x) => x !== i);
    li.classList.toggle("done", box.checked);
    const list = savedPlans();
    const at = list.findIndex((p) => p.id === plan.id);
    if (at >= 0) { list[at] = plan; writePlans(list); }
  };
  if (step.detail) li.append(el("p", { textContent: step.detail, dir: "auto" }));
  if (ai) {
    const tools = el("div", { className: "tools" });
    for (const [action, label] of [["reply", "Draft a reply"], ["call", "Phone script"], ["explain", "Explain more simply"]]) {
      const b = el("button", { type: "button", className: "link", textContent: label });
      b.onclick = () => getHelp(action, label, step);
      tools.append(b);
    }
    li.append(tools);
  }
  return li;
}
function show(next, image = null) {
  speechSynthesis?.cancel();
  plan = next;
  $("intake").hidden = true;
  $("result").hidden = false;
  $("exampleNote").hidden = !plan.example;
  $("sender").textContent = plan.sender ? `From ${plan.sender}` : "";
  $("title").textContent = plan.title;
  $("summary").textContent = plan.summary;
  $("letterImage").hidden = !image;
  if (image) $("letterImage").src = image; else $("letterImage").removeAttribute("src");
  markLetter(plan.letter, [...plan.deadlines, ...plan.amounts].filter((x) => x.found).map((x) => x.quote));
  $("letterText").hidden = !plan.letter;
  const fill = (box, list, items) => { $(box).hidden = !items.length; list.replaceChildren(...items); };
  const line = (t) => el("li", { textContent: t, dir: "auto" });
  fill("warnings", $("warnings").querySelector("ul"), plan.warnings.map(line));
  fill("deadlineBox", $("deadlines"), plan.deadlines.map(deadlineItem));
  fill("amountBox", $("amounts"), plan.amounts.map((a) => el("li", {},
    el("strong", { textContent: a.amount }), el("p", { textContent: a.what, dir: "auto" }), ...evidence(a))));
  fill("unclearBox", $("unclear"), plan.unclear.map(line));
  $("steps").replaceChildren(...plan.steps.map(stepItem));
  $("save").textContent = savedPlans().some((p) => p.id === plan.id) ? "Saved" : "Save on this device";
  $("speak").hidden = !("speechSynthesis" in window);
  $("speak").textContent = "Read aloud";
  scrollTo(0, 0);
  $("title").focus({ preventScroll: true });
}
function goHome() {
  request++;
  speechSynthesis?.cancel();
  $("submit").disabled = !ai;
  $("result").hidden = true;
  $("intake").hidden = false;
  setStatus("");
  renderSaved();
  scrollTo(0, 0);
}

// ---- actions ----
async function getHelp(action, label, step) {
  const mine = ++request;
  $("helpTitle").textContent = label;
  $("helpText").textContent = "Writing…";
  $("copy").disabled = true;
  $("copy").textContent = "Copy";
  $("help").showModal();
  try {
    const { text } = await post("/api/help", {
      action, language: plan.language, step: `${step.title}. ${step.detail}`, summary: plan.summary, letter: plan.letter,
    });
    if (mine !== request) return;
    $("helpText").textContent = text;
    $("copy").disabled = false;
  } catch (e) { if (mine === request) $("helpText").textContent = e.message; }
}
function calendarFile(d, title) {
  const esc = (s) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
  const fold = (s) => {   // lines may hold at most 75 bytes
    const out = [];
    let cur = "", size = 0;
    for (const ch of s) {
      const n = new TextEncoder().encode(ch).length;
      if (size + n > 73) { out.push(cur); cur = " "; size = 1; }
      cur += ch; size += n;
    }
    return [...out, cur].join("\r\n");
  };
  const day = d.date.replace(/-/g, "");
  const next = fromIso(d.date);
  next.setDate(next.getDate() + 1);
  const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, "");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Unletter//EN", "BEGIN:VEVENT",
    `UID:${stamp}-${Math.random().toString(36).slice(2)}@unletter`, `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${isoDay(next).replace(/-/g, "")}`,
    `SUMMARY:${esc(d.what)}`, `DESCRIPTION:${esc(`${title}\nFrom the letter: ${d.quote}`)}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(d.what)}`, "TRIGGER:-P2D", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", ""].map(fold).join("\r\n");
}
function downloadCalendar(d) {
  const url = URL.createObjectURL(new Blob([calendarFile(d, plan.title)], { type: "text/calendar" }));
  el("a", { href: url, download: "unletter-date.ics" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function speak() {
  if (speechSynthesis.speaking) { speechSynthesis.cancel(); $("speak").textContent = "Read aloud"; return; }
  const words = [plan.title, plan.summary, ...plan.warnings, ...plan.steps.map((s, i) => `${i + 1}. ${s.title}. ${s.detail}`)];
  const u = new SpeechSynthesisUtterance(words.join("\n"));
  u.lang = LANGUAGES[plan.language] || "en";
  u.rate = 0.95;
  u.onend = u.onerror = () => { $("speak").textContent = "Read aloud"; };
  $("speak").textContent = "Stop reading";
  speechSynthesis.speak(u);
}
function savePlan() {
  const ok = writePlans([plan, ...savedPlans().filter((p) => p.id !== plan.id)]);
  $("save").textContent = ok ? "Saved" : "Couldn't save here";
}
function renderSaved() {
  const list = savedPlans();
  $("savedBox").hidden = !list.length;
  $("saved").replaceChildren(...list.map((p) => {
    const open = el("button", { type: "button", className: "link", textContent: `${p.title} (${p.done.length} of ${p.steps.length} done)` });
    open.onclick = () => show(p);
    const del = el("button", { type: "button", className: "link", textContent: "Delete" });
    del.setAttribute("aria-label", `Delete ${p.title}`);
    del.onclick = () => { writePlans(savedPlans().filter((x) => x.id !== p.id)); renderSaved(); };
    return el("li", {}, open, del);
  }));
}

// ---- the example: an invented letter, dated relative to today ----
function examplePlan() {
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
  const sent = longDate(day(-6)), due = longDate(day(8)), visit = longDate(day(15));
  const letter = `NORTHMERE WATER
Customer Accounts
${sent}

Account reference: EXAMPLE-0042

Dear Customer,

NOTICE OF OUTSTANDING BALANCE

Further to our previous correspondence, our records indicate that the sum of £186.40 remains outstanding in respect of the above account. Payment in full must be received no later than ${due}.

Should you be experiencing difficulty in meeting this liability, you may make application for a payment arrangement or for assessment under our Reduced Tariff Scheme. Applications must be received within 14 days of the date of this letter and be accompanied by evidence of household income.

In the absence of payment or contact, a field officer will attend the property on ${visit} and a visit charge of £25.00 may be applied to the account.

Yours faithfully,
Accounts Recovery Team`;
  return {
    id: "example", example: true, language: "English", done: [], letter, sender: "Northmere Water", fromText: true,
    title: "You have an unpaid water bill, and you can ask for help paying",
    summary: "The water company says you owe £186.40. You can pay it all, ask to pay in smaller amounts, or apply for a cheaper rate. If you do nothing, someone may visit and add a £25 charge.",
    urgency: "soon", warnings: [],
    deadlines: [
      { date: isoDay(day(8)), what: "Pay the full amount, if you can", quote: `no later than ${due}`, found: true, stated: true },
      { date: isoDay(day(8)), what: "Apply for a payment plan or the cheaper rate", quote: "within 14 days of the date of this letter", found: true, stated: false },
      { date: isoDay(day(15)), what: "Someone may visit if you haven't paid or been in touch", quote: `a field officer will attend the property on ${visit}`, found: true, stated: true },
    ],
    amounts: [
      { amount: "£186.40", what: "The unpaid bill", quote: "the sum of £186.40 remains outstanding", found: true },
      { amount: "£25.00", what: "Possible extra charge if they have to visit", quote: "a visit charge of £25.00 may be applied", found: true },
    ],
    steps: [
      { title: "Check that you owe this", detail: "Compare the amount with your last bill and any payments you've made." },
      { title: "Decide whether you can pay it all", detail: "If you can, pay using the details on a previous bill or the company's official website." },
      { title: "If you can't, ask for a payment plan", detail: "This lets you pay in smaller amounts. Contact them before the date above." },
      { title: "Collect proof of your income", detail: "For example payslips or benefit letters. You need these for the cheaper rate." },
      { title: "Write down who you spoke to and when", detail: "Keep it with the letter in case there's a disagreement later." },
    ],
    unclear: ["The letter gives no phone number or address. Look on a previous bill.", "It doesn't say who can get the cheaper rate."],
  };
}

// ---- start ----
for (const name of Object.keys(LANGUAGES)) $("language").append(el("option", { textContent: name }));
try { const l = localStorage.getItem("unletter.language"); if (l in LANGUAGES) $("language").value = l; } catch { /* storage is off */ }
$("language").onchange = () => { try { localStorage.setItem("unletter.language", $("language").value); } catch { /* storage is off */ } };
$("file").onchange = () => chooseFile($("file").files[0]);
$("removeFile").onclick = clearFile;
$("drop").ondragover = (e) => { e.preventDefault(); $("drop").classList.add("over"); };
$("drop").ondragleave = () => $("drop").classList.remove("over");
$("drop").ondrop = (e) => { e.preventDefault(); $("drop").classList.remove("over"); chooseFile(e.dataTransfer.files[0]); };
$("form").onsubmit = readLetter;
$("example").onclick = () => { request++; $("submit").disabled = !ai; show(savedPlans().find((p) => p.id === "example") || examplePlan()); };
$("home").onclick = goHome;
$("speak").onclick = speak;
$("save").onclick = savePlan;
$("closeHelp").onclick = () => $("help").close();
$("help").onclose = () => { request++; };
$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("helpText").textContent); $("copy").textContent = "Copied"; }
  catch { $("copy").textContent = "Select the text to copy"; }
};
renderSaved();
fetch("/api/config").then((r) => r.json()).then((c) => { ai = c.ai; $("offline").hidden = ai; $("submit").disabled = !ai; })
  .catch(() => setStatus("Can't reach Unletter. Check your connection and reload.", true));
