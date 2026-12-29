// Loaded in <head> on every page, so the chosen text size applies before anything is drawn.
"use strict";
(() => {
  const root = document.documentElement;
  const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage is off */ } };
  const old = { normal: 100, large: 120, xlarge: 140 };   // sizes saved by an earlier version
  const saved = get("unletter.size");
  let size = Math.min(160, Math.max(80, Number(old[saved] || saved) || 100));
  const apply = () => { root.style.fontSize = `${size}%`; };
  apply();
  root.dataset.spacing = get("unletter.spacing") || "normal";
  document.addEventListener("DOMContentLoaded", () => {
    const menu = document.querySelector(".display");
    const slider = menu.querySelector("input[type=range]"), shown = menu.querySelector("output");
    const label = () => { shown.textContent = `${size}%`; slider.setAttribute("aria-valuetext", `${size}%`); };
    slider.value = size;
    label();
    slider.oninput = () => { size = Number(slider.value); apply(); label(); set("unletter.size", size); };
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
