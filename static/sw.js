const CACHE_NAME = 'stb-ops-pwa-v1';
const SHELL_ASSETS = ['/manifest.webmanifest', '/icon-192.svg', '/icon-512.svg'];

self.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(CACHE_NAME)
			.then((cache) => cache.addAll(SHELL_ASSETS))
			.catch(() => undefined)
	);
	self.skipWaiting();
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
			)
	);
	self.clients.claim();
});

self.addEventListener('fetch', (event) => {
	const req = event.request;
	if (req.method !== 'GET') return;

	const url = new URL(req.url);
	if (url.origin !== self.location.origin) return;
	if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return;

	// Network-first for HTML navigations and immutable static assets
	event.respondWith(
		fetch(req)
			.then((res) => {
				if (res.ok && SHELL_ASSETS.includes(url.pathname)) {
					const clone = res.clone();
					caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => undefined);
				}
				return res;
			})
			.catch(() => caches.match(req))
	);
});
