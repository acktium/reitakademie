// Offline-Vorrat. Netz zuerst, immer mit Rückfrage beim Server (cache: 'no-cache'). Der Vorrat springt ein, wenn das Netz fehlt oder im Funkloch nicht antwortet.
// Eine neue Version kommt beim nächsten Öffnen an. Beim Neuladen im selben Tab nimmt der Browser Dateien bis zu zehn Minuten aus seinem eigenen Speicher, ohne hier zu fragen: Tab schließen und neu öffnen hilft.
const VORRAT = 'sternentau', MIT = ['musik/liste.json', ...'huf_gras huf_stein schnauben wiehern miau schnurren'.split(' ').map(n => `klang/${n}.mp3`), ...'merle pferd momo milo pferd_fern lemar jule adler fiete vicky quast berger runa momo_fern milo_fern schueler1 schueler2 schueler3 schueler4 schueler5 pferd_weit'.split(' ').map(n => `modelle/${n}.glb`), 'modelle/schueler.bin'];
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
const eigen = u => new URL(u, self.location).origin === self.location.origin;
self.addEventListener('message', e => { // die Seite meldet, was sie schon geladen hatte, bevor es diesen Helfer gab
  const l = e.data?.merken; if (!Array.isArray(l)) return; l.push(...MIT.map(n => new URL(n, self.location).href)); // Figuren und Klänge laden erst später und fehlen in der Meldung manchmal noch
  e.waitUntil(caches.open(VORRAT).then(async c => { for (const u of l.filter(eigen)) if (!await c.match(u)) try { const r = await fetch(u); if (r.ok) await c.put(u, r); } catch { /* beim nächsten Mal */ } }));
});
// Antwortet das Netz auf die Seite vier Sekunden lang nicht, kommt sie aus dem Vorrat, und mit ihr alles Weitere dieses Fensters: So mischen sich alte und neue Dateien nicht.
const ausVorrat = new Set(), warte = ms => new Promise(r => setTimeout(r, ms));
self.addEventListener('fetch', e => {
  const q = e.request; if (q.method !== 'GET' || !eigen(q.url) || q.headers.has('range')) return;
  e.respondWith((async () => {
    const seite = q.mode === 'navigate', vorrat = async () => await caches.match(q) || (seite && (await caches.match(new URL('./', self.registration.scope).href) || await caches.match(new URL('index.html', self.registration.scope).href))) || null;
    if (!seite && ausVorrat.has(e.clientId)) { const r = await vorrat(); if (r) return r; }
    const netz = (async () => { const r = await fetch(q, { cache: 'no-cache' }); if (r.ok && r.type === 'basic') { const k = r.clone(); e.waitUntil(caches.open(VORRAT).then(c => c.put(q, k)).catch(() => {})); } return r; })(); e.waitUntil(netz.catch(() => {})); // auch eine späte Antwort landet noch im Vorrat
    try { const r = await Promise.race([netz, warte(seite ? 4000 : 15000)]); if (r) return r; const alt = await vorrat(); if (!alt) return await netz; if (seite) ausVorrat.add(e.resultingClientId); return alt; }
    catch (err) { const alt = await vorrat(); if (alt) return alt; throw err; }
  })());
});
