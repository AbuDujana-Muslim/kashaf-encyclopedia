/* =========================================
   موسوعة الكشاف - Service Worker للعمل بدون إنترنت
   إعداد: القائد محمود أبو ياسين
   ========================================= */

const CACHE_NAME = "kashaf-encyclopedia-v2";

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./data.js",
  "./games.js",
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

/* استراتيجية: الكاش أولاً مع التخزين التلقائي لأي ملف درس جديد */
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;

      return fetch(event.request)
        .then((response) => {
          if (!response || response.status !== 200) return response;
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          return response;
        })
        .catch(() => {
          if (event.request.mode === "navigate") {
            return caches.match("./index.html");
          }
        });
    })
  );
});