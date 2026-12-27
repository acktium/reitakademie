// Aufgenommene Musik: lädt ein Stück erst, wenn es gebraucht wird, blendet weich über und wiederholt mit Überlappung.
// Solange spielt() false meldet (Datei fehlt, lädt nicht oder zu lange), spielt audio.js die eingebaute Musik. Nie beide zugleich.
const BLENDE = 2.6, GEDULD = 7; // Sekunden: Überblenden; so lange bleibt es beim ersten Laden still, bevor die eingebaute Musik einspringt
export const STUECKE = {}; // Stimmung -> { datei, laut }, wird aus musik/liste.json gefüllt
const ORT = new URL('../musik/', import.meta.url).href; // vom Skript aus, damit es auch auf Testseiten in Unterordnern stimmt
let ac = null, ziel = null, liste = null, jetzt = null, wunsch = null, uhr = 0, aus0 = 0; const kaputt = new Map(), stelle = {}; // kaputt: Datei -> Zeitpunkt; stelle: wo Hintergrundstücke zuletzt waren

export const musik = {
  // Nach dem ersten Tippen: Tonkontext und Zielregler (der Musikregler aus audio.js).
  async start(kontext, regler) {
    ac = kontext; ziel = regler; jetzt = null; aus0 = performance.now() + GEDULD * 1000; // die Liste ist gleich da
    if (!liste) liste = fetch(ORT + 'liste.json').then(r => { if (!r.ok) throw Error(r.status); return r.json(); }).then(l => Object.assign(STUECKE, l)).catch(e => { console.warn('Musikliste fehlt:', e.message || e); });
    await liste; aus0 = 0; if (!uhr) uhr = setInterval(wache, 500); if (wunsch !== null) musik.stimmung(wunsch);
  },
  stimmung(m) {
    wunsch = m; if (!ac) return; const s = STUECKE[m]; if (!s || performance.now() - (kaputt.get(s.datei) ?? -1e9) < 6e4) { aus(); return; } if (jetzt?.datei === s.datei) return;
    for (let k = jetzt?.vorher; k; k = k.vorher) if (k.datei === s.datei && k.quelle) { jetzt = k; return; } // klingt noch, das andere war noch gar nicht da
    hole(s);
  },
  // Ist noch etwas davon zu hören oder gleich zu hören? Beim Überblenden klingt das alte Stück, bis das neue geladen ist.
  spielt() { const t = performance.now(); if (t < aus0) return true; if (!jetzt) return false; for (let k = jetzt; k; k = k.vorher) if (k.quelle) return true; return t - jetzt.seit < GEDULD * 1000; },
  jetzt: () => jetzt && { datei: jetzt.datei, quelle: !!jetzt.quelle },
};
async function hole(s) {
  const n = { datei: s.datei, laut: s.laut ?? 1, puffer: null, quelle: null, seit: performance.now(), vorher: jetzt }, mein = ac; jetzt = n;
  try {
    const r = await fetch(ORT + s.datei); if (!r.ok) throw Error(r.status); const b = await mein.decodeAudioData(await r.arrayBuffer());
    if (jetzt !== n || ac !== mein) return; n.puffer = b; const ab = stelle[n.datei] || 0; stumm(n.vorher); n.vorher = null; los(n, ab < b.duration - 20 ? ab : 0);
  } catch (e) { console.warn('Musik fehlt:', s.datei, e.message || e); kaputt.set(s.datei, performance.now()); if (jetzt === n) aus(); }
}
function los(n, ab = 0) {
  const t = ac.currentTime + .03, q = ac.createBufferSource(), g = ac.createGain(), d = Math.min(BLENDE, n.puffer.duration / 4); q.buffer = n.puffer; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(n.laut, t + d);
  q.connect(g); g.connect(ziel); q.start(t, ab); q.onended = () => { q.disconnect(); g.disconnect(); }; n.quelle = q; n.regler = g; n.ende = t + n.puffer.duration - ab;
}
function stumm(n) { for (let k = n, i = 0; k && i < 9; k = k.vorher, i++) if (k.quelle) { const t = ac.currentTime, g = k.regler.gain; if (/morgen|tag|abend|nacht/.test(k.datei)) stelle[k.datei] = Math.max(0, k.puffer.duration - (k.ende - t)); // Hintergrundstücke gehen später dort weiter
  const v = g.value; g.cancelScheduledValues(t); g.setValueAtTime(v, t); g.setTargetAtTime(0, t, BLENDE / 4); try { k.quelle.stop(t + BLENDE * 1.5); } catch { /* schon aus */ } k.quelle = null; k.puffer = null; } }
function aus() { if (!jetzt) return; let klang = false; for (let k = jetzt; k; k = k.vorher) klang ||= !!k.quelle; stumm(jetzt); jetzt = null; if (klang) aus0 = performance.now() + BLENDE * 450; } // ausklingen lassen, dann erst übernimmt die eingebaute
// Kurz vor dem Ende dasselbe Stück überlappend neu beginnen.
function wache() { const n = jetzt; if (!ac || ac.state !== 'running' || !n?.quelle) return; const rest = n.ende - ac.currentTime; if (rest < BLENDE + .6) { const g = n.regler.gain, t = ac.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(0, t, Math.max(.2, rest / 3)); los(n); } }
