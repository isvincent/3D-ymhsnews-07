// -*- coding: utf-8 -*-
/**
 * 楊梅高中・時空新聞廣播總部 PWA Service Worker
 * 支援 GitHub Pages 子目錄部署、核心 3D 資產與 CDN 離線快取、以及新聞資料庫網路優先更新。
 */

const CACHE_VERSION = "ymhs-newsroom-pwa-v1.0.0";
const RUNTIME_CACHE = "ymhs-newsroom-runtime-v1";

const PRECACHE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/style.css",
  "./js/app.js",
  "./js/world.js",
  "./js/textures.js",
  "./js/audio.js",
  "./js/drive-sync.js",
  "./data/news_archive.js",
  "./校徽.jpg",
  "./icons/favicon-32.png",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
];

const CDN_ALLOWLIST = [
  "cdn.jsdelivr.net",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (key !== CACHE_VERSION && key !== RUNTIME_CACHE) {
              return caches.delete(key);
            }
            return Promise.resolve();
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // 不攔截 Google Drive 預覽、API 同步端點與外部跨域代理
  if (
    url.pathname.includes("/api/drive-sync") ||
    url.hostname.includes("drive.google.com") ||
    url.hostname.includes("googleapis.com") ||
    url.hostname.includes("allorigins.win") ||
    url.hostname.includes("corsproxy.io")
  ) {
    return;
  }

  // 同源檔案（特別是 index.html 與 data/news_archive.js）：採用「網路優先、離線退回快取」，確保新增年份與檔案能即時生效
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(request)
        .then((networkResp) => {
          if (networkResp && networkResp.status === 200) {
            const clone = networkResp.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, clone));
          }
          return networkResp;
        })
        .catch(() =>
          caches.match(request).then((cached) => cached || caches.match("./index.html"))
        )
    );
    return;
  }

  // Three.js / GSAP / Tone.js / Google Fonts CDN：採用「快取優先、背景更新」提升啟動速度並支援離線 3D 執行
  if (CDN_ALLOWLIST.some((host) => url.hostname.includes(host))) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const fetchPromise = fetch(request)
          .then((networkResp) => {
            if (networkResp && (networkResp.status === 200 || networkResp.type === "opaque")) {
              const clone = networkResp.clone();
              caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, clone));
            }
            return networkResp;
          })
          .catch(() => cached);

        return cached || fetchPromise;
      })
    );
  }
});
