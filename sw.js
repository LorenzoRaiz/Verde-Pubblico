const CACHE = 'verde-rumo-v1';
const FILE = ['./', 'index.html', 'app.js', 'config.js', 'style.css', 'punto.html', 'punto.js', 'punto.css',
    'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
    e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
    e.waitUntil(caches.keys()
        .then(k => Promise.all(k.filter(n => n.startsWith('verde-rumo-') && n !== CACHE).map(n => caches.delete(n))))
        .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
    if (e.request.method !== 'GET') return;
    const url = new URL(e.request.url);
    const mio = url.origin === location.origin;
    const libreria = url.hostname === 'unpkg.com' || (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/'));
    if (!mio && !libreria) return; // database, meteo e mappe passano sempre dalla rete

    const salva = res => {
        if (res.ok || res.type === 'opaque') {
            const copia = res.clone();
            caches.open(CACHE).then(c => c.put(e.request, copia));
        }
        return res;
    };
    const inCache = () => caches.match(e.request, { ignoreSearch: mio });
    e.respondWith(libreria
        ? inCache().then(r => r || fetch(e.request).then(salva))
        : fetch(e.request, { cache: 'no-cache' }).then(salva).catch(inCache));
});
