// Loaded in <head> on every page, so the chosen text size applies before anything is drawn.
"use strict";
(() => {
  const root = document.documentElement;
  const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage is off */ } };
  const apply = () => {
    root.dataset.size = get("unletter.size") || "normal";
    root.dataset.spacing = get("unletter.spacing") || "normal";
  };
  apply();
  document.addEventListener("DOMContentLoaded", () => {
    const menu = document.querySelector(".display");
    for (const r of menu.querySelectorAll("input[type=radio]")) {
      r.checked = r.value === root.dataset.size;
      r.onchange = () => { root.dataset.size = r.value; set("unletter.size", r.value); };
    }
    const spacing = menu.querySelector("input[type=checkbox]");
    spacing.checked = root.dataset.spacing === "wide";
    spacing.onchange = () => { root.dataset.spacing = spacing.checked ? "wide" : "normal"; set("unletter.spacing", root.dataset.spacing); };
    document.addEventListener("click", (e) => { if (!menu.contains(e.target)) menu.open = false; });
    menu.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { menu.open = false; menu.querySelector("summary").focus(); }
    });
  });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
})();
