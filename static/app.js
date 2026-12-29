import { LANGUAGES, MAX_FILE, MAX_PAGES, MAX_TEXT, calendarFile, SERVER_LIMIT, countdown, daysLeft, findQuotes, isoDay, longDate,
  mapWords, nextStep, normalize, planText, planWords, upcoming } from "./lib.js";
import { TEXT_FILE, fileText } from "./files.js";
import { buildExamples } from "./examples.js";
import { NATIVE, language, startLanguage, t } from "./i18n.js";

const $ = (id) => document.getElementById(id);
const STORE = "unletter.plans";
const OPEN = "unletter.open";
let ai = false;
let pages = [];          // { canvas, name } for photos, { data, size, name } for PDFs, { text, name } for documents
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
  $(id).textContent = message;   // already translated
  $(id).classList.toggle("error", isError);
}
async function post(url, body, signal) {
  let res;
  try {
    res = await fetch(url, { method: "POST", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch (e) {
    if (e.name === "AbortError") throw e;
    throw new Error(t("Can't reach Unletter. Check your connection and try again."));
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(t(data.error || "Something went wrong. Try again."));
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
  if (!remember(STORE, JSON.stringify(list))) say("planStatus", t("This device is out of space, so your last change wasn't saved."), true);
}

// ---- adding pages ----
function toBase64(blob) {
  return new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(r.result.slice(r.result.indexOf(",") + 1));
    r.onerror = () => fail(new Error(t("That file couldn't be opened. Use a photo, PDF, Word document or text file.")));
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
const isPdf = (f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
const isText = (f) => TEXT_FILE.test(f.name) || f.type === "text/plain";
const isPhoto = (f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name);
async function addFiles(files) {
  if (reading) return;
  say("status", "");
  for (const f of files) {
    try {
      if (pages.length >= MAX_PAGES) throw new Error(t("You can add up to {n} pages at a time.", { n: MAX_PAGES }));
      if (isPdf(f)) {
        const used = pages.reduce((n, p) => n + (p.size || 0), 0);
        if (used + f.size > MAX_FILE) throw new Error(t("PDFs can be up to 3 MB. Try a smaller one, or photograph the pages."));
        pages.push({ data: await toBase64(f), size: f.size, name: f.name });
      } else if (isText(f)) {
        const text = await fileText(f).catch(() => "");
        if (!text) throw new Error(t("That file couldn't be opened. Use a photo, PDF, Word document or text file."));
        if (text.length > MAX_TEXT) throw new Error(t("That's too much text for one letter. Try part of it."));
        pages.push({ text, name: f.name });
      } else {
        const bitmap = await createImageBitmap(f).catch(() => { throw new Error(t("That file couldn't be opened. Use a photo, PDF, Word document or text file.")); });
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
    const thumb = p.canvas ? scaled(p.canvas, 240) : el("div", { className: p.text ? "pdf words" : "pdf", textContent: p.text ? p.text.slice(0, 400) : "PDF" });
    if (p.canvas) { thumb.setAttribute("role", "img"); thumb.setAttribute("aria-label", t("Page {n}", { n: i + 1 })); }
    return el("li", {}, thumb, el("span", { className: "name", textContent: p.name }),
      p.canvas && link(t("Cover details"), () => openCover(p), `${t("Cover details")}: ${t("Page {n}", { n: i + 1 })}`),
      link(t("Remove"), () => { pages = pages.filter((x) => x !== p); renderPages(); $("submit").focus(); }, `${t("Remove")}: ${t("Page {n}", { n: i + 1 })}`));
  }));
}
async function encodePages() {
  const fixed = pages.reduce((n, p) => n + (p.size || 0), 0);
  const budget = (MAX_FILE - fixed) / Math.max(1, pages.filter((p) => p.canvas).length);
  const files = [], blobs = [];
  for (const p of pages) {
    if (p.text) continue;      // goes along as text
    if (!p.canvas) { files.push({ mime: "application/pdf", data: p.data }); continue; }
    let blob = null;
    for (const [side, quality] of [[2200, 0.88], [2000, 0.75], [1700, 0.65], [1400, 0.5], [1000, 0.4]]) {
      blob = await new Promise((ok) => scaled(p.canvas, side).toBlob(ok, "image/jpeg", quality)); // also drops location data
      if (blob && blob.size <= budget) break;
      blob = null;
    }
    if (!blob) throw new Error(t("Those pages are too big together. Remove one and try again."));
    blobs.push(blob);
    files.push({ mime: "image/jpeg", data: await toBase64(blob) });
  }
  return { files, blobs };
}

// ---- picking from a folder ----
let folderUrls = [];
function openFolder(files) {
  if (reading) return;
  const usable = files.filter((f) => !f.name.startsWith(".") && (isPdf(f) || isPhoto(f) || isText(f)))
    .sort((a, b) => b.lastModified - a.lastModified).slice(0, 200);     // newest first
  const room = MAX_PAGES - pages.length;
  if (!usable.length) return say("status", t("There are no files Unletter can read in that folder."), true);
  if (room < 1) return say("status", t("You can add up to {n} pages at a time.", { n: MAX_PAGES }), true);
  say("status", "");
  const boxes = usable.map(() => el("input", { type: "checkbox" }));
  const limit = () => {
    const picked = boxes.filter((b) => b.checked).length;
    boxes.forEach((b) => { b.disabled = !b.checked && picked >= room; });
    $("folderAdd").disabled = !picked;
  };
  $("folderHint").textContent = t("Tick up to {n}. Nothing is sent until you choose “Read my letter”.", { n: room });
  $("folderList").replaceChildren(...usable.map((f, i) => {
    let thumb = el("div", { className: "thumb pdf", textContent: isPdf(f) ? "PDF" : f.name.split(".").pop().toUpperCase().slice(0, 4) });
    if (isPhoto(f)) {
      const src = URL.createObjectURL(f);
      folderUrls.push(src);
      thumb = el("img", { className: "thumb", loading: "lazy", alt: "", src });
    }
    boxes[i].onchange = limit;
    return el("li", {}, el("label", {}, boxes[i], thumb, el("span", { textContent: f.name, dir: "auto" })));
  }));
  $("folderAdd").onclick = () => { const chosen = usable.filter((_, i) => boxes[i].checked); $("folderPick").close(); addFiles(chosen); };
  limit();
  $("folderPick").showModal();
}
async function filesIn(entry) {      // a folder dropped on the page
  if (entry.isFile) return [await new Promise((ok, fail) => entry.file(ok, fail))];
  const reader = entry.createReader(), out = [];
  for (;;) {                          // folders are handed over in batches
    const batch = await new Promise((ok, fail) => reader.readEntries(ok, fail));
    if (!batch.length || out.length > 2000) return out;
    for (const e of batch) out.push(...await filesIn(e).catch(() => []));
  }
}
async function dropped(data) {
  const files = [...data.files];     // read at once: the browser empties `data` after this event
  const entries = [...data.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.some((e) => e.isDirectory)) return addFiles(files);
  openFolder((await Promise.all(entries.map((e) => filesIn(e).catch(() => [])))).flat());
}

// ---- pasting and the computer's camera ----
async function pasteAnything() {
  if (reading) return;
  say("status", "");
  let found = false;
  try {
    for (const item of await navigator.clipboard.read()) {
      const photo = item.types.find((type) => type.startsWith("image/"));
      if (photo) await addFiles([new File([await item.getType(photo)], "photo", { type: photo })]);
      else if (item.types.includes("text/plain")) putText(await (await item.getType("text/plain")).text());
      else continue;
      found = true;
    }
  } catch {                       // not allowed or not supported: the box still takes a normal paste
    $("pasteBox").open = true;
    return $("text").focus();
  }
  if (!found) say("status", t("There was nothing to paste. Copy your letter first."), true);
}
function putText(text) {
  if (!text.trim()) return;
  $("pasteBox").open = true;
  $("text").value = [$("text").value.trim(), text.trim()].filter(Boolean).join("\n\n");
}
let stream = null, asking = 0;
async function openWebcam() {
  if (reading) return;
  say("status", "");
  const mine = ++asking;
  try {
    const got = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 2560 }, height: { ideal: 1440 } } });
    if (mine !== asking) return got.getTracks().forEach((track) => track.stop());
    stream = got;
  } catch { return say("status", t("The camera isn't available. Allow it in your browser settings, or choose a photo instead."), true); }
  $("webcamStatus").textContent = "";
  $("webcamVideo").srcObject = stream;
  $("webcam").showModal();
}
function snap() {
  const v = $("webcamVideo");
  if (!v.videoWidth) return;
  if (pages.length >= MAX_PAGES) { $("webcamStatus").textContent = t("You can add up to {n} pages at a time.", { n: MAX_PAGES }); return; }
  const c = el("canvas", { width: v.videoWidth, height: v.videoHeight });
  c.getContext("2d").drawImage(v, 0, 0);
  pages.push({ canvas: c, name: t("Page {n}", { n: pages.length + 1 }) });
  renderPages();
  $("webcamStatus").textContent = `${t("Page {n}", { n: pages.length })}: ${t("Done")}`;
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
let readingNote = "";
async function requestPlan(body, onDone) {
  if (reading) return;
  const control = reading = new AbortController();
  $("submit").disabled = true;
  $("cancel").hidden = $("working").hidden = false;
  readingNote = "Reading your letter. This can take a minute or two.";
  say("status", t(readingNote));
  const slow = setTimeout(() => { readingNote = "Still reading. Longer letters take more time."; say("status", t(readingNote)); }, 20000);
  try {
    const { files, blobs } = body.files ? await encodePages() : {};
    if (files) body.files = files;
    const result = await post("/api/read", { ...body, today: isoDay(new Date()) }, control.signal);
    if (reading !== control) return;
    say("status", "");
    onDone(result, blobs || []);
  } catch (e) {
    if (reading === control && e.name !== "AbortError") say("status", e.message, true);
  } finally {
    clearTimeout(slow);
    if (reading === control) stopReading();
  }
}
function stopReading() {
  reading?.abort();
  reading = null;
  $("submit").disabled = !ai;
  $("cancel").hidden = $("working").hidden = true;
}
function readLetter(event) {
  event.preventDefault();
  const text = [...pages.map((p) => p.text), $("text").value.trim()].filter(Boolean).join("\n\n"), into = language;
  if (!pages.length && !text) return say("status", t("Add a photo or paste the text first."), true);
  if (text.length > MAX_TEXT) return say("status", t("That's too much text for one letter. Try part of it."), true);
  requestPlan({ language: into, text, files: pages.some((p) => !p.text) }, (result, blobs) => {
    pages = [];
    renderPages();
    $("text").value = "";
    show(newPlan(result, into), blobs.map((b) => URL.createObjectURL(b)));
    translatePlan();      // in case the language was changed while it was being read
  });
}
function newPlan(result, into) {
  return normalize({ ...result, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, language: into });
}
function practice(p) {      // practice letters are translated ahead of time, so they never need the AI
  const example = buildExamples()[p.id.replace("example-", "")];
  if (!example) return p;
  const next = mapWords(example, t), keep = (list, old) => list.map((x, i) => ({ ...x, ...old[i], what: x.what }));
  return { ...p, ...next, language, letter: p.letter, done: p.done, notes: p.notes,
    deadlines: keep(next.deadlines, p.deadlines), amounts: keep(next.amounts, p.amounts) };
}
const versions = new Map();      // a letter's words in each language seen so far, so switching back is instant
let changing = null;             // AbortController while a letter is being put into another language
function stopChanging() { changing?.abort(); changing = null; }
async function translatePlan() {      // same letter, ticks, notes and dates: only the words change
  stopChanging();
  const into = language, id = plan.id;
  if (into === plan.language) return;
  if (plan.example) { show(practice(plan), images, true); return persist(); }
  // Always work from the first explanation, so mistakes don't build up from one language to the next.
  const first = plan.first || { language: plan.language, lines: planWords(plan) };
  const swap = (lines) => {
    let i = 0;
    show({ ...mapWords(plan, () => lines[i++]), language: into, first }, images, true);
    persist();
  };
  if (into === first.language) return swap(first.lines);
  if (versions.has(`${id} ${into}`)) return swap(versions.get(`${id} ${into}`));
  if (!ai) return;
  const control = changing = new AbortController();
  $("relang").hidden = true;
  say("planStatus", t("Changing this letter to {language}. You can keep reading.", { language: NATIVE[into] }));
  try {
    const { lines } = await post("/api/help", { action: "translate", language: into, lines: first.lines }, control.signal);
    if (changing !== control) return;
    versions.set(`${id} ${into}`, lines);
    swap(lines);
  } catch (e) {
    if (changing !== control) return;
    changing = null;
    say("planStatus", e.message, true);
    offerLanguage();
  }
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
  if (!item.found) out.push(el("p", { className: "check", textContent: t("This wording wasn't found in the letter. Check it yourself.") }));
  else if (markFor[i]) {
    const b = link(t("Show in letter"), () => {
      jumpedFrom = b;
      const m = markFor[i];
      m.scrollIntoView({ block: "center" });
      m.classList.remove("flash");
      void m.offsetWidth;      // restarts the animation
      m.classList.add("flash");
      $("letterText").focus({ preventScroll: true });
      $("backToPlan").hidden = false;
    }, `${t("Show in letter")}: ${item.what}`);
    out.push(b);
  }
  return out;
}
function deadlineItem(d, i) {
  const limit = SERVER_LIMIT.exec(d.what);     // written by the server, not the AI
  const li = el("li", {}, el("strong", { textContent: d.date ? longDate(d.date, plan.language) : t("Date not clear") }));
  if (d.date) li.append(el("span", { className: "left" + (daysLeft(d.date) <= 3 ? " late" : ""), textContent: countdown(d.date, plan.language) }));
  li.append(el("p", { textContent: limit ? t("The letter gives a time limit: {limit}", { limit: limit[1] }) : d.what, dir: "auto" }));
  if (d.date && d.found && !d.stated) {
    li.append(el("p", { className: "check", textContent: t("Unletter worked this date out from the wording. Check it before relying on it.") }));
  }
  li.append(...evidence(d, i));
  if (d.date && !plan.warnings.length) li.append(link(t("Add to calendar"), () => downloadCalendar([d]), `${t("Add to calendar")}: ${d.what}`));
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
    .map(([action, name]) => [action, t(name)]).map(([action, label]) => link(label, () => getHelp(action, label, step), `${label}: ${step.title}`)));
}
function renderSteps(moveFocus = false) {
  const total = plan.steps.length, finished = plan.done.length >= total;
  const progress = () => (plan.done.length >= total ? t("All done. That's everything for this letter.") : t("{n} of {total} done", { n: plan.done.length, total }));
  $("progress").textContent = progress();
  $("focusToggle").textContent = t(focusMode ? "Show all steps" : "One step at a time");
  if (focusMode && !finished) {
    const step = plan.steps[focusAt];
    const go = (n) => { focusAt = (n + total) % total; renderSteps(true); };
    const heading = el("h3", { textContent: step.title, dir: "auto", tabIndex: -1 });
    const done = plan.done.includes(focusAt);
    $("steps").replaceChildren(el("li", { className: "one" },
      el("p", { className: "small", textContent: t("Step {n} of {total}", { n: focusAt + 1, total }) + (done ? ` (${t("Done")})` : "") }), heading,
      step.detail && el("p", { textContent: step.detail, dir: "auto" }), stepHelp(step),
      el("div", { className: "row" },
        el("button", { type: "button", className: "button", textContent: t(done ? "Mark as not done" : "Done, next step"),
          onclick: () => { setDone(focusAt, !done); if (!done) { const n = nextStep(plan); go(n < 0 ? 0 : n); } else renderSteps(true); } }),
        el("button", { type: "button", className: "button quiet", textContent: t("Skip for now"), onclick: () => go(focusAt + 1) }))));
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
      $("progress").textContent = progress();
    };
    return li;
  }));
  if (moveFocus) $("stepsHead").focus({ preventScroll: true });
}
function show(next, urls = [], keepPlace = false) {
  stopChanging();
  stopSpeaking();
  if (urls !== images) images.forEach((u) => URL.revokeObjectURL(u));
  plan = normalize(next);
  images = urls;
  if (!keepPlace) focusMode = false;
  $("intake").hidden = true;
  $("result").hidden = false;
  $("exampleNote").hidden = !plan.example;
  $("sender").textContent = plan.sender ? t("From {name}", { name: plan.sender }) : "";
  $("title").textContent = plan.title;
  $("summary").textContent = plan.summary;
  $("ignored").hidden = !plan.ifIgnored;
  $("ignored").lastElementChild.textContent = plan.ifIgnored;
  $("letterImages").replaceChildren(...images.map((src, i) => el("img", { src, alt: t("Page {n}", { n: i + 1 }) })));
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
  if (!keepPlace) { $("answers").replaceChildren(); $("question").value = ""; }
  $("notes").value = plan.notes;
  offerLanguage();
  $("noteHint").textContent = t("Who you spoke to, when, and any reference number.");
  $("save").textContent = t(isSaved() ? "Saved" : "Save to My letters");
  $("speak").hidden = !("speechSynthesis" in window);
  $("backToPlan").hidden = true;
  say("planStatus", "");
  keepOpen();
  document.title = `${plan.title} - Unletter`;
  if (!history.state?.letter) history.pushState({ letter: true }, "", "#letter");
  if (!keepPlace) { scrollTo(0, 0); $("title").focus({ preventScroll: true }); }
}
function offerLanguage() {            // only seen if the letter couldn't be changed by itself
  $("relang").hidden = !ai || plan.example || plan.language === language;
  $("relangGo").textContent = t("Show this letter in {language}", { language: NATIVE[language] });
}
function showHome() {
  stopReading();
  stopChanging();
  stopSpeaking();
  try { sessionStorage.removeItem(OPEN); } catch { /* storage is off */ }
  $("result").hidden = true;
  $("intake").hidden = false;
  document.title = "Unletter: understand your bills and letters";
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
  $("helpText").textContent = t("Writing…");
  $("copy").disabled = true;
  $("copy").textContent = t("Copy");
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
  const answer = el("p", { className: "pre", textContent: t("Looking in your letter…"), dir: "auto" });
  $("answers").prepend(el("div", { className: "answer" }, el("h3", { textContent: question, dir: "auto" }), answer));
  $("question").value = "";
  button.disabled = true;
  try {
    answer.textContent = (await post("/api/help", { action: "ask", language: about.language, step: question, summary: about.summary, letter: about.letter })).text;
  } catch (e) { answer.textContent = e.message; } finally { button.disabled = false; }
}
function downloadCalendar(dates) {
  const url = URL.createObjectURL(new Blob([calendarFile(plan.example ? dates.map((d) => ({ ...d, what: `${t("Practice")}: ${d.what}` })) : dates, plan.title, new Date(), t)], { type: "text/calendar" }));
  el("a", { href: url, download: "unletter-dates.ics" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function sharePlan() {
  const text = (plan.example ? `${t("Practice")}: ` : "") + planText(plan, t);
  if (navigator.share) {
    try { await navigator.share({ title: plan.title, text }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  try { await navigator.clipboard.writeText(text); say("planStatus", t("Plan copied. Paste it into a message or email.")); }
  catch { say("planStatus", t("Your browser blocked copying. Try Print instead."), true); }
}
let speakingRun = 0, speaking = false;
function stopSpeaking() {
  speakingRun++;
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  document.querySelectorAll(".speaking").forEach((n) => n.classList.remove("speaking"));
  speaking = false;
  $("speak").textContent = t("Read aloud");
}
function speak() {
  if (speaking) return stopSpeaking();
  const code = LANGUAGES[plan.language] || "en-GB", base = code.split("-")[0], same = (v) => v.lang.toLowerCase().replace("_", "-").replace(/^tl\b/, "fil");
  const voices = speechSynthesis.getVoices();
  const voice = voices.find((v) => same(v) === code.toLowerCase()) || voices.find((v) => same(v).split("-")[0] === base);
  if (voices.length && !voice) return say("planStatus", t("This device has no voice for this language. You can add one in its settings."), true);
  say("planStatus", "");
  const run = ++speakingRun, items = $("steps").children;
  const lines = [[$("title"), plan.title], [$("summary"), plan.summary], [$("warnings"), plan.warnings.join(" ")], [$("ignored"), plan.ifIgnored],
    ...plan.steps.map((s, i) => [focusMode ? null : items[i], `${i + 1}. ${s.title}. ${s.detail}`]),
    ...plan.deadlines.filter((d) => d.date).map((d, i) => [$("deadlines").children[i], `${longDate(d.date, plan.language)}. ${d.what}`])].filter(([, t]) => t);
  speaking = true;
  $("speak").textContent = t("Stop reading");
  lines.forEach(([node, text], i) => {   // short pieces, because some browsers cut off long ones
    const u = new SpeechSynthesisUtterance(text);
    u.lang = code;
    if (voice) u.voice = voice;
    u.rate = 0.95;
    u.onstart = () => { if (run === speakingRun) node?.classList.add("speaking"); };
    u.onend = () => { node?.classList.remove("speaking"); if (run === speakingRun && i === lines.length - 1) stopSpeaking(); };
    u.onerror = () => { if (run === speakingRun) stopSpeaking(); };
    speechSynthesis.speak(u);
  });
}
function savePlan() {
  if (isSaved()) return say("planStatus", t("This letter is already in My letters."));
  const ok = remember(STORE, JSON.stringify([plan, ...savedPlans()]));
  if (ok) $("save").textContent = t("Saved");
  say("planStatus", t(ok ? "Saved on this device. Find it under My letters." : "Your browser wouldn't save it. Print or share it instead."), !ok);
}

// ---- my letters ----
function renderMine() {
  const list = savedPlans().map((p) => (p.example ? practice(p) : p)), soon = upcoming(list).slice(0, 5);
  $("empty").hidden = !!list.length;
  $("mineFull").hidden = !list.length;
  $("soonBox").hidden = !soon.length;
  $("soon").replaceChildren(...soon.map((d) => el("li", {},
    el("strong", { textContent: longDate(d.date, d.plan.language) }),
    el("span", { className: "left" + (daysLeft(d.date) <= 3 ? " late" : ""), textContent: countdown(d.date, d.plan.language) }),
    el("p", { textContent: d.what, dir: "auto" }), link(d.plan.title, () => openPlan(d.plan)))));
  $("saved").replaceChildren(...list.map((p) => {
    const n = nextStep(p);
    return el("li", {}, link(p.title, () => openPlan(p)), p.example && el("em", { className: "tag", textContent: t("Practice") }),
      el("p", { className: "small", dir: "auto", textContent: n < 0 ? t("All done") : `${t("{n} of {total} done", { n: p.done.length, total: p.steps.length })}. ${t("Next: {step}", { step: p.steps[n].title })}` }),
      link(t("Delete"), () => { remember(STORE, JSON.stringify(savedPlans().filter((x) => x.id !== p.id))); renderMine(); $("mineHead").focus(); }, `${t("Delete")}: ${p.title}`));
  }));
  sure = false;
  $("deleteAll").textContent = t("Delete all saved letters");
}
let sure = false;
function deleteAll() {
  if (!sure) { sure = true; $("deleteAll").textContent = t("Tap again to delete them all"); return; }
  try { localStorage.removeItem(STORE); } catch { /* storage is off */ }
  renderMine();
  $("mineHead").focus();
}
function openPlan(p) {       // a letter still being read must not replace the one just opened
  stopReading();
  show(p);
  translatePlan();
}
function openExample(name) {
  const example = buildExamples()[name];
  if (!example) return;
  openPlan(savedPlans().find((p) => p.id === example.id) || example);
}

// ---- start ----
await startLanguage((ok) => {
  if (!ok) return say($("result").hidden ? "status" : "planStatus", t("Can't reach Unletter. Check your connection and try again."), true);
  say("status", reading ? t(readingNote) : "");
  renderPages();
  renderMine();
  explainOffline();
  if ($("result").hidden) return;
  show(plan, images, true);      // the buttons and labels change at once
  translatePlan();
});
$("relangGo").onclick = translatePlan;
$("ownBill").onclick = () => leaveLetter(() => { scrollTo(0, 0); $("hero").focus({ preventScroll: true }); });
if ("speechSynthesis" in window) speechSynthesis.getVoices();     // some browsers only load the list once asked
$("folderWrap").hidden = !("webkitdirectory" in $("folder"));
$("pasteGo").onclick = pasteAnything;
$("webcamWrap").hidden = !navigator.mediaDevices?.getUserMedia;
$("webcamGo").onclick = openWebcam;
$("webcamSnap").onclick = snap;
$("webcamClose").onclick = () => $("webcam").close();
$("webcam").onclose = () => { asking++; stream?.getTracks().forEach((track) => track.stop()); stream = null; $("webcamVideo").srcObject = null; };
for (const id of ["file", "camera", "photos", "phoneFile"]) $(id).onchange = async () => { await addFiles([...$(id).files]); $(id).value = ""; };
$("folder").onchange = () => { openFolder([...$("folder").files]); $("folder").value = ""; };
$("folderCancel").onclick = () => $("folderPick").close();
$("folderPick").onclose = () => { $("folderList").replaceChildren(); folderUrls.forEach((u) => URL.revokeObjectURL(u)); folderUrls = []; };
$("drop").ondragover = (e) => { e.preventDefault(); $("drop").classList.add("over"); };
$("drop").ondragleave = () => $("drop").classList.remove("over");
$("drop").ondrop = (e) => { e.preventDefault(); $("drop").classList.remove("over"); dropped(e.dataTransfer); };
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
$("cancel").onclick = () => { stopReading(); say("status", t("Stopped.")); };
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
$("notes").onchange = () => { if (plan.notes && !isSaved()) say("planStatus", ""), $("noteHint").textContent = t("Save this letter to keep your notes."); };
$("askForm").onsubmit = ask;
$("closeHelp").onclick = () => $("help").close();
$("help").onclose = () => { helping++; };
$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("helpText").textContent); $("copy").textContent = t("Copied"); }
  catch { $("copy").textContent = t("Select the text to copy"); }
};
$("deleteAll").onclick = deleteAll;
addEventListener("popstate", () => {
  if (history.state?.letter && plan) { show(plan, images); return translatePlan(); }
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
    if (last?.steps) { show(last); return translatePlan(); }
  }
  history.replaceState(null, "", location.pathname);
  if (hash.startsWith("#example-")) openExample(hash.slice(9));
  else if (hash === "#mine") { $("mine").scrollIntoView(); $("mineHead").focus({ preventScroll: true }); }
}
let notice = "";
function explainOffline() {
  $("offline").hidden = !notice;
  $("offline").textContent = t(notice);
}
$("submit").disabled = true;
renderMine();
followHash();
fetch("/api/config").then((r) => r.json()).then((c) => {
  ai = !!c.ai;
  if (!ai) notice = "Reading your own letters is off right now. The practice letters still work.";
  if (!reading) $("submit").disabled = !ai;
  if (!plan || $("result").hidden) return;
  renderSteps();
  $("askBox").hidden = !ai;
  translatePlan();      // it may have opened before we knew the AI was on
}).catch(() => {
  notice = "You seem to be offline. Saved letters and practice letters still open. Reload when you're connected to read a new one.";
}).finally(explainOffline);
