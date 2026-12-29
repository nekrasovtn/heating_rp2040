// The cache is scoped to the public app shell. No state, API calls or OAuth callbacks.
const prefix = "boilernaya-dom-";
const cacheName = prefix + "__VERSION__";
const files = ["index.html","house.js?v=__VERSION__","connect.js?v=__VERSION__","haws.js",
  "mark.svg","manifest.webmanifest","inter.woff2","icon-192.png","icon-512.png"];
const urls = new Set(files.map(path => new URL(path,self.registration.scope).href));
// Cache the car art on first use only. Never fetch it for homes without a car.
const carImages = new Set((/*__LI9_IMAGES__*/[]).map(path => new URL(path,self.registration.scope).href));
self.addEventListener("install", event => event.waitUntil(
  caches.open(cacheName).then(cache => cache.addAll(files)).then(() => self.skipWaiting())
));
self.addEventListener("activate", event => event.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k=>k.startsWith(prefix) && k!==cacheName).map(k=>caches.delete(k))))
    .then(() => self.clients.claim())
));
self.addEventListener("fetch", event => {
  if (event.request.method!=="GET") return;
  if (carImages.has(event.request.url)) {
    event.respondWith((async()=>{
      const cache = await caches.open(cacheName);
      const saved = await cache.match(event.request);
      if (saved) return saved;
      const response = await fetch(event.request);
      if (response.ok && response.headers.get("content-type")?.startsWith("image/"))
        await cache.put(event.request,response.clone()).catch(()=>{});
      return response;
    })());
    return;
  }
  if (!urls.has(event.request.url)) return;
  event.respondWith(fetch(event.request,{cache:"no-cache"}).catch(() => caches.match(event.request)));
});
