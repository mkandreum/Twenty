const CACHE_NAME = 'twentty-cache-v4';
const MAX_UPLOAD_ENTRIES = 200;
const APP_SHELL = ['/', '/index.html', '/manifest.json'];

self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((names) =>
            Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)))
        )
    );
    self.clients.claim();
});

// Evita que la caché crezca sin límite con las fotos subidas
const trimUploads = async (cache) => {
    const keys = (await cache.keys()).filter((req) => new URL(req.url).pathname.startsWith('/uploads/'));
    for (let i = 0; i < keys.length - MAX_UPLOAD_ENTRIES; i++) {
        await cache.delete(keys[i]);
    }
};

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);

    // Solo nuestro dominio, y nunca la API ni el socket (antes se guardaban
    // las peticiones del socket y la caché no paraba de crecer)
    if (url.origin !== self.location.origin) return;
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io')) return;

    // Fotos subidas y assets con hash: no cambian nunca → primero caché
    if (url.pathname.startsWith('/uploads/') || url.pathname.startsWith('/assets/')) {
        event.respondWith(
            caches.match(request).then((cached) => {
                if (cached) return cached;
                return fetch(request).then((response) => {
                    if (response.ok) {
                        const copy = response.clone();
                        caches.open(CACHE_NAME).then(async (cache) => {
                            await cache.put(request, copy);
                            if (url.pathname.startsWith('/uploads/')) trimUploads(cache);
                        });
                    }
                    return response;
                });
            })
        );
        return;
    }

    // Páginas de la app: primero red, y si no hay conexión, la versión guardada
    if (request.mode === 'navigate') {
        event.respondWith(
            fetch(request)
                .then((response) => {
                    if (response.ok) {
                        const copy = response.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
                    }
                    return response;
                })
                .catch(() => caches.match('/index.html'))
        );
        return;
    }

    event.respondWith(
        fetch(request)
            .then((response) => {
                if (response.ok) {
                    const copy = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
                }
                return response;
            })
            .catch(() => caches.match(request))
    );
});
