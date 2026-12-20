// The cache is scoped to the public app shell. No state, API calls or OAuth callbacks.
const prefix = "boilernaya-dom-";
const cacheName = prefix + "__VERSION__";
const files = ["index.html","house.js?v=__VERSION__","connect.js?v=__VERSION__","haws.js",
  "mark.svg","manifest.webmanifest","inter.woff2","icon-192.png","icon-512.png"];
const urls = new Set(files.map(path => new URL(path,self.registration.scope).href));
self.addEventListener("install", event => event.waitUntil(
  caches.open(cacheName).then(cache => cache.addAll(files)).then(() => self.skipWaiting())
));
self.addEventListener("activate", event => event.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k=>k.startsWith(prefix) && k!==cacheName).map(k=>caches.delete(k))))
    .then(() => self.clients.claim())
));
self.addEventListener("fetch", event => {
  if (event.request.method!=="GET" || !urls.has(event.request.url)) return;
  event.respondWith(fetch(event.request,{cache:"no-cache"}).catch(() => caches.match(event.request)));
});
