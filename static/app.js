import { LANGUAGES, MAX_FILE, MAX_PAGES, calendarFile, countdown, daysLeft, findQuotes, isoDay, longDate,
  nextStep, normalize, planText, upcoming } from "./lib.js";
import { buildExamples } from "./examples.js";

const $ = (id) => document.getElementById(id);
const STORE = "unletter.plans";
const OPEN = "unletter.open";
let ai = false;
let pages = [];          // { canvas, name } for photos, { data, size, name } for PDFs
let plan = null;         // the plan on screen
let images = [];         // object URLs of the photos on screen
let reading = null;      // AbortController while a letter is being read
let helping = 0;         // ignores answers that arrive after the dialog closed
let focusMode = false;
let focusAt = 0;

// ---- helpers ----
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}
function link(text, onclick, label) {
  const b = el("button", { type: "button", className: "link", textContent: text, onclick });
  if (label) b.setAttribute("aria-label", label);
  return b;
}
function say(id, message, isError = false) {
  $(id).textContent = message;
  $(id).classList.toggle("error", isError);
}
async function post(url, body, signal) {
  let res;
  try {
    res = await fetch(url, { method: "POST", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch (e) {
    if (e.name === "AbortError") throw e;
    throw new Error("Can't reach Unletter. Check your connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Try again.");
  return data;
}
function remember(key, value) { try { localStorage.setItem(key, value); return true; } catch { return false; } }
function savedPlans() {
  try {
    const v = JSON.parse(localStorage.getItem(STORE));
    return Array.isArray(v) ? v.filter((p) => p && Array.isArray(p.steps)).map(normalize) : [];
  } catch { return []; }
}
function isSaved() { return savedPlans().some((p) => p.id === plan.id); }
function persist() {      // keeps ticks and notes for good only if the person chose to save the letter
  keepOpen();
  const list = savedPlans();
  const at = list.findIndex((p) => p.id === plan.id);
  if (at < 0) return;
  list[at] = plan;
  if (!remember(STORE, JSON.stringify(list))) say("planStatus", "This device is out of space, so your last change wasn't saved.", true);
}

// ---- adding pages ----
function toBase64(blob) {
  return new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(r.result.slice(r.result.indexOf(",") + 1));
    r.onerror = () => fail(new Error("That file couldn't be opened."));
    r.readAsDataURL(blob);
  });
}
function scaled(source, longest) {
  const k = Math.min(1, longest / Math.max(source.width, source.height));
  const c = el("canvas", { width: Math.max(1, Math.round(source.width * k)), height: Math.max(1, Math.round(source.height * k)) });
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(source, 0, 0, c.width, c.height);
  return c;
}
async function addFiles(files) {
  if (reading) return;
  say("status", "");
  for (const f of files) {
    try {
      if (pages.length >= MAX_PAGES) throw new Error(`You can add up to ${MAX_PAGES} pages at a time.`);
      if (f.type === "application/pdf") {
        const used = pages.reduce((n, p) => n + (p.size || 0), 0);
        if (used + f.size > MAX_FILE) throw new Error("PDFs can be up to 3 MB. Try a smaller one, or photograph the pages.");
        pages.push({ data: await toBase64(f), size: f.size, name: f.name });
      } else {
        const bitmap = await createImageBitmap(f).catch(() => { throw new Error("That file couldn't be opened. Use a photo (JPG or PNG) or a PDF."); });
        pages.push({ canvas: scaled(bitmap, 2200), name: f.name });
        bitmap.close();
      }
    } catch (e) { say("status", e.message, true); break; }
  }
  renderPages();
}
function renderPages() {
  $("pages").hidden = !pages.length;
  $("pages").replaceChildren(...pages.map((p, i) => {
    const thumb = p.canvas ? scaled(p.canvas, 240) : el("div", { className: "pdf", textContent: "PDF" });
    if (p.canvas) { thumb.setAttribute("role", "img"); thumb.setAttribute("aria-label", `Page ${i + 1}`); }
    return el("li", {}, thumb, el("span", { className: "name", textContent: p.name }),
      p.canvas && link("Cover details", () => openCover(p), `Cover details on page ${i + 1}`),
      link("Remove", () => { pages = pages.filter((x) => x !== p); renderPages(); $("file").focus(); }, `Remove page ${i + 1}`));
  }));
}
async function encodePages() {
  const fixed = pages.reduce((n, p) => n + (p.size || 0), 0);
  const budget = (MAX_FILE - fixed) / Math.max(1, pages.filter((p) => p.canvas).length);
  const files = [], blobs = [];
  for (const p of pages) {
    if (!p.canvas) { files.push({ mime: "application/pdf", data: p.data }); continue; }
    let blob = null;
    for (const [side, quality] of [[2200, 0.88], [2000, 0.75], [1700, 0.65], [1400, 0.5], [1000, 0.4]]) {
      blob = await new Promise((ok) => scaled(p.canvas, side).toBlob(ok, "image/jpeg", quality)); // also drops location data
      if (blob && blob.size <= budget) break;
      blob = null;
    }
    if (!blob) throw new Error("Those pages are too big together. Remove one and try again.");
    blobs.push(blob);
    files.push({ mime: "image/jpeg", data: await toBase64(blob) });
  }
  return { files, blobs };
}

// ---- covering private details ----
let covering = null;     // { page, boxes, from }
function drawCover(extra) {
  const c = $("coverCanvas"), ctx = c.getContext("2d");
  ctx.drawImage(covering.page.canvas, 0, 0);
  ctx.fillStyle = "#000";
  for (const b of [...covering.boxes, extra].filter(Boolean)) ctx.fillRect(...b);
}
function openCover(page) {
  covering = { page, boxes: [], from: null };
  Object.assign($("coverCanvas"), { width: page.canvas.width, height: page.canvas.height });
  drawCover();
  $("cover").showModal();
}
function coverPoint(e) {
  const c = $("coverCanvas"), r = c.getBoundingClientRect();
  return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height];
}
function coverBox(e) {
  const [x, y] = coverPoint(e), [a, b] = covering.from;
  return [Math.min(x, a), Math.min(y, b), Math.abs(x - a), Math.abs(y - b)];
}

// ---- reading ----
async function requestPlan(body, onDone, statusId) {
  if (reading) return;
  const control = reading = new AbortController();
  $("submit").disabled = $("language2").disabled = true;
  $("cancel").hidden = $("working").hidden = false;
  say(statusId, "Reading your letter. This can take up to a minute.");
  const slow = setTimeout(() => say(statusId, "Still reading. Longer letters take more time."), 20000);
  try {
    const { files, blobs } = body.files ? await encodePages() : {};
    if (files) body.files = files;
    const result = await post("/api/read", { ...body, today: isoDay(new Date()) }, control.signal);
    if (reading !== control) return;
    say(statusId, "");
    onDone(result, blobs || []);
  } catch (e) {
    if (reading === control && e.name !== "AbortError") say(statusId, e.message, true);
  } finally {
    clearTimeout(slow);
    if (reading === control) stopReading();
  }
}
function stopReading() {
  reading?.abort();
  reading = null;
  $("submit").disabled = !ai;
  $("language2").disabled = false;
  $("cancel").hidden = $("working").hidden = true;
}
function readLetter(event) {
  event.preventDefault();
  const text = $("text").value.trim(), language = $("language").value;
  if (!pages.length && !text) return say("status", "Add a photo or paste the text first.", true);
  requestPlan(pages.length ? { language, files: true } : { language, text }, (result, blobs) => {
    pages = [];
    renderPages();
    $("text").value = "";
    show(newPlan(result, language), blobs.map((b) => URL.createObjectURL(b)));
  }, "status");
}
function newPlan(result, language) {
  return normalize({ ...result, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, language });
}
function translatePlan() {
  const language = $("language2").value, old = plan;
  if (language === old.language || !old.letter) return;
  requestPlan({ language, text: old.letter }, (result) => {
    if (plan !== old) return;
    const saved = isSaved();
    const next = { ...newPlan(result, language), id: saved ? old.id : undefined, notes: old.notes, fromText: old.fromText };
    next.id ??= `${Date.now()}`;
    show(next, images, true);
    if (saved) persist();
  }, "planStatus").then(() => { if (plan === old) $("language2").value = old.language; });
}

// ---- showing the plan ----
let markFor = [], jumpedFrom = null;
function markLetter() {
  const facts = [...plan.deadlines, ...plan.amounts];
  const spans = findQuotes(plan.letter, facts.map((f) => (f.found ? f.quote : "")));
  const box = $("letterText");
  box.replaceChildren();
  markFor = [];
  let at = 0, last = null;
  spans.map((s, i) => [s, i]).filter(([s]) => s).sort((a, b) => a[0][0] - b[0][0]).forEach(([[from, to], i]) => {
    if (to > at) {
      const start = Math.max(from, at);
      last = el("mark", { textContent: plan.letter.slice(start, to) });
      box.append(plan.letter.slice(at, start), last);
      at = to;
    }
    markFor[i] = last;
  });
  box.append(plan.letter.slice(at));
}
function evidence(item, i) {
  const out = [];
  if (item.quote) out.push(el("p", {}, el("q", { textContent: item.quote, dir: "auto" })));
  if (!item.found) out.push(el("p", { className: "check", textContent: "This wording wasn't found in the letter. Check it yourself." }));
  else if (markFor[i]) {
    const b = link("Show in letter", () => {
      jumpedFrom = b;
      const m = markFor[i];
      m.scrollIntoView({ block: "center" });
      m.classList.remove("flash");
      void m.offsetWidth;      // restarts the animation
      m.classList.add("flash");
      $("letterText").focus({ preventScroll: true });
      $("backToPlan").hidden = false;
    }, `Show in letter: ${item.what}`);
    out.push(b);
  }
  return out;
}
function deadlineItem(d, i) {
  const li = el("li", {}, el("strong", { textContent: d.date ? longDate(d.date, plan.language) : "Date not clear" }));
  if (d.date) li.append(el("span", { className: "left" + (daysLeft(d.date) <= 3 ? " late" : ""), textContent: countdown(d.date, plan.language) }));
  li.append(el("p", { textContent: d.what, dir: "auto" }));
  if (d.date && d.found && !d.stated) {
    li.append(el("p", { className: "check", textContent: "Unletter worked this date out from the wording. Check it before relying on it." }));
  }
  li.append(...evidence(d, i));
  if (d.date && !plan.warnings.length) li.append(link("Add to calendar", () => downloadCalendar([d]), `Add to calendar: ${d.what}`));
  return li;
}
function setDone(i, done) {
  plan.done = done ? [...new Set([...plan.done, i])] : plan.done.filter((x) => x !== i);
  persist();
}
function stepHelp(step) {
  if (!ai) return null;
  return el("div", { className: "tools" }, ...[["reply", "Draft a reply"], ["call", "Phone script"], ["explain", "Explain more simply"]]
    .filter(([action]) => action === "explain" || !plan.warnings.length)   // never help someone answer a scammer
    .map(([action, label]) => link(label, () => getHelp(action, label, step), `${label}: ${step.title}`)));
}
function renderSteps(moveFocus = false) {
  const total = plan.steps.length, count = plan.done.length, finished = count >= total;
  $("progress").textContent = finished ? "All done. That's everything for this letter." : `${count} of ${total} done`;
  $("focusToggle").textContent = focusMode ? "Show all steps" : "One step at a time";
  if (focusMode && !finished) {
    const step = plan.steps[focusAt];
    const go = (n) => { focusAt = (n + total) % total; renderSteps(true); };
    const heading = el("h3", { textContent: step.title, dir: "auto", tabIndex: -1 });
    const done = plan.done.includes(focusAt);
    $("steps").replaceChildren(el("li", { className: "one" },
      el("p", { className: "small", textContent: `Step ${focusAt + 1} of ${total}${done ? ", done" : ""}` }), heading,
      step.detail && el("p", { textContent: step.detail, dir: "auto" }), stepHelp(step),
      el("div", { className: "row" },
        el("button", { type: "button", className: "button", textContent: done ? "Mark as not done" : "Done, next step",
          onclick: () => { setDone(focusAt, !done); if (!done) { const n = nextStep(plan); go(n < 0 ? 0 : n); } else renderSteps(true); } }),
        el("button", { type: "button", className: "button quiet", textContent: "Skip for now", onclick: () => go(focusAt + 1) }))));
    if (moveFocus) heading.focus({ preventScroll: true });
    return;
  }
  $("steps").replaceChildren(...plan.steps.map((step, i) => {
    const box = el("input", { type: "checkbox", checked: plan.done.includes(i) });
    const li = el("li", { className: box.checked ? "done" : "" }, el("label", {}, box, el("span", { textContent: step.title, dir: "auto" })),
      step.detail && el("p", { textContent: step.detail, dir: "auto" }), stepHelp(step));
    box.onchange = () => {
      setDone(i, box.checked);
      li.classList.toggle("done", box.checked);
      $("progress").textContent = plan.done.length >= total ? "All done. That's everything for this letter." : `${plan.done.length} of ${total} done`;
    };
    return li;
  }));
  if (moveFocus) $("stepsHead").focus({ preventScroll: true });
}
function show(next, urls = [], keepPlace = false) {
  stopSpeaking();
  if (urls !== images) images.forEach((u) => URL.revokeObjectURL(u));
  plan = normalize(next);
  images = urls;
  focusMode = false;
  $("intake").hidden = true;
  $("result").hidden = false;
  $("exampleNote").hidden = !plan.example;
  $("sender").textContent = plan.sender ? `From ${plan.sender}` : "";
  $("title").textContent = plan.title;
  $("summary").textContent = plan.summary;
  $("ignored").hidden = !plan.ifIgnored;
  $("ignored").lastElementChild.textContent = plan.ifIgnored;
  $("letterImages").replaceChildren(...images.map((src, i) => el("img", { src, alt: `Page ${i + 1} of your letter` })));
  markLetter();
  $("letterText").hidden = !plan.letter;
  const fill = (box, list, items) => { $(box).hidden = !items.length; list.replaceChildren(...items); };
  const line = (t) => el("li", { textContent: t, dir: "auto" });
  fill("warnings", $("warnings").querySelector("ul"), plan.warnings.map(line));
  fill("deadlineBox", $("deadlines"), plan.deadlines.map(deadlineItem));
  $("allDates").hidden = plan.warnings.length > 0 || plan.deadlines.filter((d) => d.date).length < 2;
  fill("amountBox", $("amounts"), plan.amounts.map((a, i) => el("li", {},
    el("strong", { textContent: a.amount }), el("p", { textContent: a.what, dir: "auto" }), ...evidence(a, plan.deadlines.length + i))));
  fill("termBox", $("terms"), plan.terms.map((t) => el("div", {}, el("dt", { textContent: t.term, dir: "auto" }), el("dd", { textContent: t.meaning, dir: "auto" }))));
  fill("unclearBox", $("unclear"), plan.unclear.map(line));
  renderSteps();
  $("askBox").hidden = !ai;
  $("answers").replaceChildren();
  $("question").value = "";
  $("notes").value = plan.notes;
  $("relang").hidden = !ai || !plan.letter;
  $("language2").value = plan.language;
  $("save").textContent = isSaved() ? "Saved" : "Save to My letters";
  $("speak").hidden = !("speechSynthesis" in window);
  $("backToPlan").hidden = true;
  say("planStatus", "");
  keepOpen();
  document.title = `${plan.title} - Unletter`;
  if (!history.state?.letter) history.pushState({ letter: true }, "", "#letter");
  if (!keepPlace) { scrollTo(0, 0); $("title").focus({ preventScroll: true }); }
}
function showHome() {
  stopReading();
  stopSpeaking();
  try { sessionStorage.removeItem(OPEN); } catch { /* storage is off */ }
  $("result").hidden = true;
  $("intake").hidden = false;
  document.title = "Unletter: snap the letter, get the next step";
  say("status", "");
  renderMine();
}
function leaveLetter(then) {
  if ($("result").hidden) return then?.();
  afterHome = then;
  history.back();              // the popstate handler shows the first screen
}
let afterHome = null;

// ---- actions on a plan ----
async function getHelp(action, label, step) {
  const mine = ++helping;
  $("helpTitle").textContent = label;
  $("helpText").textContent = "Writing…";
  $("copy").disabled = true;
  $("copy").textContent = "Copy";
  $("help").showModal();
  try {
    const { text } = await post("/api/help", { action, language: plan.language, step: `${step.title}. ${step.detail}`, summary: plan.summary, letter: plan.letter });
    if (mine !== helping) return;
    $("helpText").textContent = text;
    $("copy").disabled = false;
  } catch (e) { if (mine === helping) $("helpText").textContent = e.message; }
}
async function ask(event) {
  event.preventDefault();
  const question = $("question").value.trim(), about = plan, button = $("askForm").querySelector("button");
  if (!question) return $("question").focus();
  const answer = el("p", { className: "pre", textContent: "Looking in your letter…", dir: "auto" });
  $("answers").prepend(el("div", { className: "answer" }, el("h3", { textContent: question, dir: "auto" }), answer));
  $("question").value = "";
  button.disabled = true;
  try {
    answer.textContent = (await post("/api/help", { action: "ask", language: about.language, step: question, summary: about.summary, letter: about.letter })).text;
  } catch (e) { answer.textContent = e.message; } finally { button.disabled = false; }
}
function downloadCalendar(dates) {
  const url = URL.createObjectURL(new Blob([calendarFile(dates, plan.title)], { type: "text/calendar" }));
  el("a", { href: url, download: "unletter-dates.ics" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function sharePlan() {
  const text = planText(plan);
  if (navigator.share) {
    try { await navigator.share({ title: plan.title, text }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  try { await navigator.clipboard.writeText(text); say("planStatus", "Plan copied. Paste it into a message or email."); }
  catch { say("planStatus", "Your browser blocked copying. Try Print instead.", true); }
}
let speakingRun = 0;
function stopSpeaking() {
  speakingRun++;
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  document.querySelectorAll(".speaking").forEach((n) => n.classList.remove("speaking"));
  $("speak").textContent = "Read aloud";
}
function speak() {
  if ($("speak").textContent !== "Read aloud") return stopSpeaking();
  const run = ++speakingRun, items = $("steps").children;
  const lines = [[$("title"), plan.title], [$("summary"), plan.summary], [$("warnings"), plan.warnings.join(" ")], [$("ignored"), plan.ifIgnored],
    ...plan.steps.map((s, i) => [focusMode ? null : items[i], `${i + 1}. ${s.title}. ${s.detail}`]),
    ...plan.deadlines.filter((d) => d.date).map((d, i) => [$("deadlines").children[i], `${longDate(d.date, plan.language)}. ${d.what}`])].filter(([, t]) => t);
  $("speak").textContent = "Stop reading";
  lines.forEach(([node, text], i) => {   // short pieces, because some browsers cut off long ones
    const u = new SpeechSynthesisUtterance(text);
    u.lang = LANGUAGES[plan.language] || "en-GB";
    u.rate = 0.95;
    u.onstart = () => { if (run === speakingRun) node?.classList.add("speaking"); };
    u.onend = () => { node?.classList.remove("speaking"); if (run === speakingRun && i === lines.length - 1) stopSpeaking(); };
    u.onerror = () => { if (run === speakingRun) stopSpeaking(); };
    speechSynthesis.speak(u);
  });
}
function savePlan() {
  if (isSaved()) return say("planStatus", "This letter is already in My letters.");
  const ok = remember(STORE, JSON.stringify([plan, ...savedPlans()]));
  if (ok) $("save").textContent = "Saved";
  say("planStatus", ok ? "Saved on this device. Find it under My letters." : "Your browser wouldn't save it. Print or share it instead.", !ok);
}

// ---- my letters ----
function renderMine() {
  const list = savedPlans(), soon = upcoming(list).slice(0, 5);
  $("empty").hidden = !!list.length;
  $("mineFull").hidden = !list.length;
  $("soonBox").hidden = !soon.length;
  $("soon").replaceChildren(...soon.map((d) => el("li", {},
    el("strong", { textContent: longDate(d.date, d.plan.language) }),
    el("span", { className: "left" + (daysLeft(d.date) <= 3 ? " late" : ""), textContent: countdown(d.date, d.plan.language) }),
    el("p", { textContent: d.what, dir: "auto" }), link(d.plan.title, () => openPlan(d.plan)))));
  $("saved").replaceChildren(...list.map((p) => {
    const n = nextStep(p);
    return el("li", {}, link(p.title, () => openPlan(p)),
      el("p", { className: "small", dir: "auto", textContent: n < 0 ? "All done" : `${p.done.length} of ${p.steps.length} done. Next: ${p.steps[n].title}` }),
      link("Delete", () => { remember(STORE, JSON.stringify(savedPlans().filter((x) => x.id !== p.id))); renderMine(); $("mineHead").focus(); }, `Delete ${p.title}`));
  }));
  $("deleteAll").textContent = "Delete all saved letters";
}
function deleteAll() {
  if ($("deleteAll").textContent !== "Tap again to delete them all") { $("deleteAll").textContent = "Tap again to delete them all"; return; }
  try { localStorage.removeItem(STORE); } catch { /* storage is off */ }
  renderMine();
  $("mineHead").focus();
}
function openPlan(p) {       // a letter still being read must not replace the one just opened
  stopReading();
  show(p);
}
function openExample(name) {
  const example = buildExamples()[name];
  if (example) openPlan(savedPlans().find((p) => p.id === example.id) || example);
}

// ---- start ----
for (const id of ["language", "language2"]) $(id).append(...Object.keys(LANGUAGES).map((name) => el("option", { textContent: name })));
try { const l = localStorage.getItem("unletter.language"); if (l in LANGUAGES) $("language").value = l; } catch { /* storage is off */ }
$("language").onchange = () => remember("unletter.language", $("language").value);
$("language2").onchange = translatePlan;
$("cameraWrap").hidden = !matchMedia("(pointer: coarse)").matches;
for (const id of ["file", "camera"]) $(id).onchange = async () => { await addFiles([...$(id).files]); $(id).value = ""; };
$("drop").ondragover = (e) => { e.preventDefault(); $("drop").classList.add("over"); };
$("drop").ondragleave = () => $("drop").classList.remove("over");
$("drop").ondrop = (e) => { e.preventDefault(); $("drop").classList.remove("over"); addFiles([...e.dataTransfer.files]); };
document.addEventListener("paste", (e) => {
  if (!$("intake").hidden && e.clipboardData?.files.length) { e.preventDefault(); addFiles([...e.clipboardData.files]); }
});
$("coverCanvas").onpointerdown = (e) => { covering.from = coverPoint(e); $("coverCanvas").setPointerCapture(e.pointerId); };
$("coverCanvas").onpointermove = (e) => { if (covering?.from) drawCover(coverBox(e)); };
$("coverCanvas").onpointerup = (e) => {
  if (!covering?.from) return;
  const b = coverBox(e);
  covering.from = null;
  if (b[2] > 4 && b[3] > 4) covering.boxes.push(b);
  drawCover();
};
$("coverCanvas").onpointercancel = () => { covering.from = null; drawCover(); };
$("coverUndo").onclick = () => { covering.boxes.pop(); drawCover(); };
$("coverCancel").onclick = () => $("cover").close();
$("coverDone").onclick = () => {
  const ctx = covering.page.canvas.getContext("2d");
  ctx.fillStyle = "#000";
  covering.boxes.forEach((b) => ctx.fillRect(...b));   // painted over for good, before anything is sent
  $("cover").close();
  renderPages();
};
$("form").onsubmit = readLetter;
$("cancel").onclick = () => { stopReading(); say("status", "Stopped."); };
document.querySelectorAll("[data-example]").forEach((b) => { b.onclick = () => openExample(b.dataset.example); });
$("home").onclick = (e) => { e.preventDefault(); leaveLetter(() => { scrollTo(0, 0); $("hero").focus({ preventScroll: true }); }); };
$("mineLink").onclick = (e) => { e.preventDefault(); leaveLetter(() => { $("mine").scrollIntoView(); $("mineHead").focus({ preventScroll: true }); }); };
$("save").onclick = savePlan;
$("speak").onclick = speak;
$("share").onclick = sharePlan;
$("print").onclick = () => print();
$("allDates").onclick = () => downloadCalendar(plan.deadlines.filter((d) => d.date));
$("focusToggle").onclick = () => { focusMode = !focusMode; focusAt = Math.max(0, nextStep(plan)); stopSpeaking(); renderSteps(true); };
$("backToPlan").onclick = () => { $("backToPlan").hidden = true; jumpedFrom?.scrollIntoView({ block: "center" }); jumpedFrom?.focus({ preventScroll: true }); };
$("notes").oninput = () => { plan.notes = $("notes").value; persist(); };
$("notes").onchange = () => { if (plan.notes && !isSaved()) say("planStatus", ""), $("noteHint").textContent = "Save this letter to keep your notes."; };
$("askForm").onsubmit = ask;
$("closeHelp").onclick = () => $("help").close();
$("help").onclose = () => { helping++; };
$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("helpText").textContent); $("copy").textContent = "Copied"; }
  catch { $("copy").textContent = "Select the text to copy"; }
};
$("deleteAll").onclick = deleteAll;
addEventListener("popstate", () => {
  if (history.state?.letter && plan) return show(plan, images);
  showHome();
  const then = afterHome;
  afterHome = null;
  then?.();
  followHash();
});
function openLetter() {       // the letter on screen, kept for this tab only, so a refresh doesn't lose it
  try { return JSON.parse(sessionStorage.getItem(OPEN)); } catch { return null; }
}
function keepOpen() {
  try { sessionStorage.setItem(OPEN, JSON.stringify(plan)); } catch { /* storage is off */ }
}
function followHash() {      // links such as /#example-scam and /#mine
  const hash = location.hash;
  if (!hash) return;
  if (hash === "#letter") {
    const last = openLetter();
    if (last?.steps) return show(last);
  }
  history.replaceState(null, "", location.pathname);
  if (hash.startsWith("#example-")) openExample(hash.slice(9));
  else if (hash === "#mine") { $("mine").scrollIntoView(); $("mineHead").focus({ preventScroll: true }); }
}
renderMine();
followHash();
$("submit").disabled = true;
fetch("/api/config").then((r) => r.json()).then((c) => {
  ai = !!c.ai;
  $("offline").hidden = ai;
  $("offline").textContent = "Reading your own letters is off because this server has no Gemini key. The example letters still work.";
  $("submit").disabled = !ai;
  if (plan && !$("result").hidden) { renderSteps(); $("askBox").hidden = !ai; $("relang").hidden = !ai || !plan.letter; }
}).catch(() => {
  $("offline").hidden = false;
  $("offline").textContent = "You seem to be offline. Saved letters and examples still open. Reload when you're connected to read a new one.";
});
