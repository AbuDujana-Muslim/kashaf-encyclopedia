/* =========================================
   موسوعة الكشاف - Service Worker للعمل بدون إنترنت
   إعداد: القائد محمود أبو ياسين
   ========================================= */

const CACHE_NAME = "kashaf-encyclopedia-v4";

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./fonts/Cairo.ttf",
  "./data.js",
  "./games.js",
  "./firebase-config.js",
  "./script.js",
  "./manifest.json",
  "./icon.png",
  "./hero-camp.png"
];

/* تثبيت الـ Service Worker وتخزين الملفات الأساسية */
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

/* تفعيل النسخة الجديدة وحذف أي كاش قديم */
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

/* استراتيجية: الشبكة أولاً للتحديثات الفورية، مع الرجوع للكاش بدون إنترنت */
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() =>
        caches.match(event.request).then((cached) => {
          if (cached) return cached;
          if (event.request.mode === "navigate") {
            return caches.match("./index.html");
          }
          return Response.error();
        })
      )
  );
});