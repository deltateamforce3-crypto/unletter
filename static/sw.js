// Lets saved letters open without a connection. Always tries the network first,
// so a new version shows up straight away. Letters and answers are never cached.
const CACHE = "unletter-5";
const FILES = ["/", "/guide.html", "/style.css", "/prefs.js", "/lib.js", "/i18n.js", "/files.js", "/examples.js", "/app.js", "/guide.js",
  "/manifest.webmanifest", "/icon-180.png", "/icon-512.png",
  ...["en", "es", "fr", "de", "pt", "it", "pl", "uk", "ar", "ur", "hi", "zh-CN", "vi", "fil", "tr"].map((c) => `/lang/${c}.txt`)];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || !FILES.includes(url.pathname)) return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(url.pathname, copy))); }
    return res;
  }).catch(() => caches.match(url.pathname).then((hit) => hit || Response.error())));
});
