// The app's own words. Each file in /lang has one phrase per line, in the same order as en.txt.
import { LANGUAGES } from "./lib.js";

const NAMES = ["English", "Español", "Français", "Deutsch", "Português", "Italiano", "Polski", "Українська",
  "العربية", "اردو", "हिन्दी", "简体中文", "Tiếng Việt", "Tagalog", "Türkçe"];
export const NATIVE = Object.fromEntries(Object.keys(LANGUAGES).map((name, i) => [name, NAMES[i]]));
const KEY = "unletter.language";
let words = new Map();
let fixed = null;        // the page's own text, remembered in English
export let language = "English";

export function t(english, values = {}) {
  return (words.get(english) || english).replace(/\{(\w+)\}/g, (all, k) => values[k] ?? all);
}
function firstChoice() {
  try { const saved = localStorage.getItem(KEY); if (saved in LANGUAGES) return saved; } catch { /* storage is off */ }
  for (const wanted of navigator.languages || []) {
    const base = wanted.toLowerCase().split("-")[0].replace(/^tl$/, "fil");
    const hit = Object.keys(LANGUAGES).find((n) => LANGUAGES[n].toLowerCase().split("-")[0] === base);
    if (hit) return hit;
  }
  return "English";
}
async function lines(code) {
  const res = await fetch(`/lang/${code}.txt`);
  if (!res.ok) throw new Error(code);
  return (await res.text()).trimEnd().split("\n");
}
function remember(root) {
  fixed = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode, text = node.data.trim();
    if (text && !node.parentElement.closest("script, select, [data-english]")) fixed.push([node, "data", text, node.data]);
  }
  for (const name of ["placeholder", "aria-label"]) {
    root.querySelectorAll(`[${name}]`).forEach((n) => fixed.push([n, name, n.getAttribute(name)]));
  }
}
function paint() {
  const root = document.documentElement;
  root.lang = LANGUAGES[language].replace("en-GB", "en");
  root.dir = ["Arabic", "Urdu"].includes(language) ? "rtl" : "ltr";
  for (const [node, where, text, whole] of fixed) {
    if (where === "data") node.data = whole.replace(text, () => t(text));
    else node.setAttribute(where, t(text));
  }
}
export async function setLanguage(name, save = true) {
  let next = new Map();
  if (name !== "English") {
    const [from, to] = await Promise.all([lines("en"), lines(LANGUAGES[name])]);
    next = new Map(from.map((line, i) => [line, to[i]]));
  }
  words = next;
  language = name;
  if (save) try { localStorage.setItem(KEY, name); } catch { /* storage is off */ }
  paint();
}
// Fills the language menu and shows the page in the visitor's language.
export async function startLanguage(onChange = () => {}) {
  remember(document.body);
  const menu = document.getElementById("language");
  menu.append(...Object.keys(NATIVE).map((n) => Object.assign(document.createElement("option"), { value: n, textContent: NATIVE[n], lang: LANGUAGES[n] })));
  await setLanguage(firstChoice(), false).catch(() => {});
  menu.value = language;
  menu.onchange = async () => {
    try { await setLanguage(menu.value); } catch { menu.value = language; return onChange(false); }
    onChange(true);
  };
}
