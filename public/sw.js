// Shows what DESCU sends while no page of it is open. It stores nothing and answers no requests, so it can never serve an old page.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

const pathOf = url => {
    try {
        const u = new URL(url || '/', self.location.origin);
        return u.origin === self.location.origin ? u.pathname + u.search : '/';
    } catch {
        return '/';
    }
};
const pages = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });

self.addEventListener('push', event => {
    event.waitUntil((async () => {
        let said = {};
        try { said = event.data ? event.data.json() : {}; } catch { /* nothing readable came */ }
        const path = pathOf(said.url), open = await pages();
        for (const page of open) page.postMessage({ type: 'notice', path });
        // Whoever is looking at that very chat or order reads it there.
        if (open.some(page => page.focused && pathOf(page.url) === path)) return;
        await self.registration.showNotification(said.title || 'DESCU', {
            body: said.body || '', icon: '/logo-512.png', badge: '/badge-96.png', tag: said.tag || path, renotify: true, data: { path },
        });
    })());
});

self.addEventListener('notificationclick', event => {
    event.notification.close();
    event.waitUntil((async () => {
        const path = (event.notification.data && event.notification.data.path) || '/';
        for (const page of await pages()) {
            try { await page.focus(); page.postMessage({ type: 'open', path }); return; } catch { /* that window does not come forward: the next one, or a new one */ }
        }
        await self.clients.openWindow(path);
    })());
});
