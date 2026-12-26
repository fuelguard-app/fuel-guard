/* sw.js — يجعل البرنامج يفتح دون إنترنت بعد أول زيارة (عند رفعه على موقع).
   يحمّل أحدث نسخة من الشبكة أولًا، وإن انقطعت يستخدم النسخة المخزنة. لا علاقة له ببيانات التعبئة. */
const CACHE = "fuel-guard-v7";
const FILES = ["./", "index.html", "css/style.css?v=7", ...["utils", "storage", "analysis", "insights", "car", "charts", "gauges", "obd", "cloud", "pdf", "xlsx", "app"].map((f) => "js/" + f + ".js?v=7"), "fonts/alexandria-arabic-wght-normal.woff2", "fonts/alexandria-latin-wght-normal.woff2", "img/car-side.webp", "img/car-front.webp", "img/car-rear.webp", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png"];
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))); });
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("fuel-guard-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then((r) => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request).then((r) => r || Response.error())));
});
