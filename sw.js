// Версия комплекта игры. Меняйте при каждом выпуске HTML, CSS и JS:
// открытые вкладки используют свой набор файлов, а новая версия ждёт их закрытия.
const CACHE = 'football-sim-v26';
const RUNTIME_CACHE = `${CACHE}-runtime`;
const BASE = new URL(self.registration.scope);
const ENTRY = new URL('index.html', BASE);
const ASSETS = ['manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
    'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png', 'assets/stadium-tunnel.jpg',
    'assets/competitions/fnl.svg', ...['ucl', 'uel', 'uecl', 'superuefa', 'worldcup', 'euro', 'copa', 'clubwc',
        'rpl', 'ruscup', 'superru', 'eng', 'esp', 'ita', 'ger', 'fra'].map(id => `assets/competitions/${id}.png`)];

self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const response = await fetch(ENTRY, { cache: 'reload' });
        if (!response.ok) throw new Error('Не удалось скачать страницу игры');
        const html = await response.clone().text();
        const refs = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map(match => new URL(match[1], ENTRY));
        const local = refs.filter(url => url.href.startsWith(BASE.href)).map(url => url.href);
        const urls = [...new Set([...ASSETS.map(asset => new URL(asset, BASE).href), ...local])];
        const cache = await caches.open(CACHE);
        await cache.addAll(urls.map(url => new Request(url, { cache: 'reload' })));
        await cache.put(ENTRY, response);
    })());
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.filter(key => key.startsWith('football-sim-v') && key !== CACHE && key !== RUNTIME_CACHE)
            .map(key => caches.delete(key)));
        // Начинаем кэшировать эмблемы уже при первом запуске после установки.
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', event => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    const insideGame = url.href.startsWith(BASE.href);
    const font = ['fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname);
    if (!insideGame && !font) return;

    event.respondWith((async () => {
        const shell = await caches.open(CACHE);
        if (request.mode === 'navigate' && (url.pathname === BASE.pathname || url.pathname === ENTRY.pathname)) {
            return (await shell.match(ENTRY)) || fetch(request);
        }
        const packaged = insideGame && await shell.match(url.href, { ignoreSearch: true });
        if (packaged) return packaged;

        const runtime = await caches.open(RUNTIME_CACHE);
        const key = insideGame ? url.origin + url.pathname : request;
        const cached = await runtime.match(key);
        if (cached && (font || (insideGame && /\/assets\/(?:crests|flags)\//.test(url.pathname)))) return cached;
        try {
            const response = await fetch(request);
            if (response.ok || response.type === 'opaque') {
                try { await runtime.put(key, response.clone()); } catch (error) { /* кэш переполнен */ }
                return response;
            }
            return cached || response;
        } catch (error) { return cached || Response.error(); }
    })());
});
