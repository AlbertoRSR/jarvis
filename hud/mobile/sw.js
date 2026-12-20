// Service worker mínimo: hace la app instalable. No guarda en caché datos de Jarvis
// (agenda, correo, conversaciones): todo se pide siempre al servidor.
self.addEventListener('install', e => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => { /* red normal, sin caché */ })
