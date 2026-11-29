'use strict';
/* Serve solo a rendere l'app installabile: non conserva copie, così non mostra mai dati vecchi. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
