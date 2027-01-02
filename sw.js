// При каждом выпуске меняем версию. Новые файлы устанавливаются отдельно от работающей игры.
const CACHE = 'football-sim-v79';
const RUNTIME_CACHE = CACHE + '-runtime';
const BASE = new URL(self.registration.scope);
const ENTRY = new URL('index.html', BASE);
const ASSETS = [
    ...['inter','oswald'].flatMap(face=>['cyrillic','latin-ext','latin'].map(set=>'assets/fonts/'+face+'-'+set+'.woff2')),
    'assets/offline.json', 'assets/match-flight.webp', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
    'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png', 'assets/stadium-tunnel.jpg',
    'assets/competitions/fnl.svg','assets/competitions/unl.svg', ...['ucl', 'uel', 'uecl', 'superuefa', 'worldcup', 'euro', 'copa', 'clubwc',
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
        const data = await fetch(new URL('data/standard.json', BASE), {cache:'reload'});
        if (data.ok) await cache.put(new URL('data/standard.json', BASE), data);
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

// Эмблемы скачиваем отдельно. Потеря сети во время загрузки картинок не блокирует игру.
let loading, progress;
async function mediaPack() {
    const shell = await caches.open(CACHE);
    const list = await (await shell.match(new URL('assets/offline.json', BASE))).json();
    const cache = await caches.open(RUNTIME_CACHE);
    const installed = new Set((await cache.keys()).map(req => req.url));
    const queue = list.map(file => new URL(file, BASE).href).filter(url => !installed.has(url));
    progress = { total: list.length, done: list.length - queue.length };
    async function download() {
        while (queue.length) {
            const url = queue.pop();
            try {
                const response = await fetch(url);
                if (response.ok && response.headers.get('content-type')?.startsWith('image/')) {
                    await cache.put(url, response);
                    progress.done++;
                }
            } catch { return; }
        }
    }
    await Promise.all(Array.from({ length: 6 }, download));
}

self.addEventListener('message', event => {
    const reply = result => event.ports[0]?.postMessage(result);
    if (event.data === 'activate') {
        event.waitUntil((async () => {
            const tabs = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
                .filter(c => c.url.startsWith(BASE.href));
            if (tabs.some(c => c.id !== event.source.id)) return reply(false);
            reply(true);
            await self.skipWaiting();
        })());
    }
    if (event.data === 'media') {
        if (!loading) loading = mediaPack().catch(() => { progress = null; }).finally(() => { loading = null; });
        event.waitUntil(loading.then(() => reply(progress)));
    }
    if (event.data === 'status') reply({ version: CACHE, progress, busy: !!loading });
});

self.addEventListener('fetch', event => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    const insideGame = url.href.startsWith(BASE.href);
    if (insideGame && url.pathname.startsWith(BASE.pathname + 'downloads/')) return;
    if (!insideGame || request.headers.has('authorization')) return;

    event.respondWith((async () => {
        const shell = await caches.open(CACHE);
        if (request.mode === 'navigate' && (url.pathname === BASE.pathname || url.pathname === ENTRY.pathname)) {
            return (await shell.match(ENTRY)) || fetch(request);
        }
        const standard = url.pathname === new URL('data/standard.json', BASE).pathname && insideGame;
        const packaged = insideGame && await shell.match(url.href, { ignoreSearch: true });
        if (standard) {
            try {
                const response = await fetch(request);
                if (!response.ok) return packaged || response;
                try { await shell.put(new URL('data/standard.json', BASE), response.clone()); } catch {}
                return response;
            } catch { return packaged || Response.error(); }
        }
        if (packaged) return packaged;

        const runtime = await caches.open(RUNTIME_CACHE);
        const key = insideGame ? url.origin + url.pathname : request;
        const cached = await runtime.match(key);
        if (cached && /\/assets\/(?:crests|flags)\//.test(url.pathname)) return cached;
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
