// Klänge aus dem Browser: Effekte, Umgebung und Musik mit eigenen Melodien je Stimmung. Aufnahmen (klang/*.mp3, musik/) gehen vor; fehlt eine, springt der erzeugte Klang ein.
import { G } from './ctx.js';
import { ARENA, trackR, P } from './world.js';

const N = m => 440 * 2 ** ((m - 69) / 12), rnd = (a = 0, b = 1) => a + Math.random() * (b - a);
let a = null, mood = 'titel', on = true; const vol = { music: .5, fx: .8 }; // a: der laufende Tonaufbau {ac, music, fx, amb, hall, noise, wave, deck}

// --- Aufbau: Musik und Effekte -> Begrenzer -> Lautsprecher; ein kleiner Hall für beide
function aufbau(ac) {
  const g = (v, to) => { const n = ac.createGain(); n.gain.value = v; if (to) n.connect(to); return n; }, x = { ac }; const out = g(.62, ac.destination), lim = ac.createDynamicsCompressor(); lim.threshold.value = -8; lim.knee.value = 6; lim.ratio.value = 12; lim.attack.value = .003; lim.release.value = .2; lim.connect(out);
  x.master = g(on ? 1 : 0, lim); x.music = g(vol.music, x.master); x.fx = g(vol.fx, x.master); x.amb = g(2.3, x.fx);
  const len = ac.sampleRate * 1.7 | 0, ir = ac.createBuffer(2, len, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < len; i++) { const u = i / len; lp += (Math.random() * 2 - 1 - lp) * (.55 - .4 * u); d[i] = lp * (1 - u) ** 2.6 * (i < 400 ? i / 400 : 1); } }
  const con = ac.createConvolver(); con.buffer = ir; con.connect(x.master); x.hallM = g(vol.music, con); x.hallF = g(vol.fx, con); x.hall = g(.5, x.hallM); x.hallFx = g(.12, x.hallF);
  x.noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate); const p = x.noise.getChannelData(0); for (let i = 0; i < p.length; i++) p[i] = Math.random() * 2 - 1;
  const w = l => ac.createPeriodicWave(new Float32Array(l.length + 1), new Float32Array([0, ...l])); x.wave = { harfe: w([1, .42, .22, .1, .06, .03]), klavier: w([1, .5, .26, .16, .08, .05, .03]), floete: w([1, .16, .07, .015]), zieh: w([1, .35, .42, .12, .2, .05, .08]) }; return x;
}
const T = () => a.ac.currentTime;

export const audio = {
  // Steckplatz für aufgenommene Musik (js/musik.js): { start(ac, regler), stimmung(m), spielt() }. Solange sie spielt, schweigt die eingebaute Musik.
  extern: null,
  init() {
    if (a) { if (a.ac.state !== 'running' && !document.hidden) a.ac.resume().catch(() => {}); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; try { a = aufbau(new C({ latencyHint: 'interactive' })); } catch (e) { console.warn('Ton', e); a = null; return; }
    a.ac.resume?.().catch(() => {}); audio.extern?.start(a.ac, a.music); holen(a.ac); setInterval(tick, 200); document.addEventListener('visibilitychange', () => { if (document.hidden) a.ac.suspend(); else a.ac.resume().catch(() => {}); });
  },
  mute(v) { on = !v; if (a) a.master.gain.setTargetAtTime(on ? 1 : 0, T(), .05); },
  volume(k, v) { vol[k] = v; if (a) for (const g of k === 'music' ? [a.music, a.hallM] : [a.fx, a.hallF]) g.gain.setTargetAtTime(v, T(), .05); },
  mood(m) { mood = m; audio.extern?.stimmung(m); }, // 0 Morgen, 1 Tag, 2 Abend, 3 Nacht, 'spannung', 'liebe', 'fest', 'titel', 'rennen', 'sternenritt'
  pruef: () => ({ laeuft: a?.ac.state, stimmung: mood, aufnahme: !!audio.extern?.spielt(), stueck: audio.extern?.jetzt?.(), erzeugt: !!a?.deck, proben: Object.keys(PROBE) }), // für Tests
  play(n, k = 1, o) { if (a && a.ac.state === 'running' && FX[n]) try { ort = o || null; FX[n](k); } catch (e) { console.warn(e); } finally { ort = null; } }, // o: { pos, pan } für Geräusche anderer (js/leben.js)
  // Nur zum Prüfen ohne Lautsprecher: rechnet Musik (mood), Effekte ([[name, stärke, sekunde]]) oder Umgebung (amb) in einen AudioBuffer.
  async probe({ m = null, fx = [], amb = null, sec = 20, rate = 44100 } = {}) {
    const old = a, C = window.OfflineAudioContext || window.webkitOfflineAudioContext; const neu = aufbau(new C(2, sec * rate, rate)); a = neu;
    try { if (m !== null) { const d = deck(m, .1); while (d.next < sec) takt(d); neu.noten = d.log; } for (const [n, k, t] of fx) { zeit = t; FX[n](k); } zeit = null; if (amb) for (let t = .1; t < sec; t += .2) umgebung(t, amb); } finally { zeit = null; a = old; }
    return { buffer: await neu.ac.startRendering(), noten: neu.noten || [] };
  },
};

// --- Bausteine
let zeit = null, ort = null; const jetzt = () => zeit ?? T();
const filter = (type, f, q) => { const b = a.ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; try { b.frequency.automationRate = 'k-rate'; } catch { /* ältere Browser */ } return b; }; // k-rate spart viel Rechenzeit auf dem Handy
const pan = (x, to) => { if (!a.ac.createStereoPanner) return to; const p = a.ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, x)); p.connect(to); return p; };
function tone(f, t, len, v, type = 'sine', out = a.fx, f2, att = .012) {
  const o = a.ac.createOscillator(), g = a.ac.createGain(); if (typeof type === 'string') o.type = type; else o.setPeriodicWave(type); o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + Math.min(att, len * .4)); g.gain.exponentialRampToValueAtTime(v * .003, t + len); g.gain.linearRampToValueAtTime(0, t + len + .02); o.connect(g); g.connect(out); o.start(t); o.stop(t + len + .04); return o;
}
function hiss(t, len, v, fr, q = 1, type = 'bandpass', out = a.fx, f2, att = .004) {
  const s = a.ac.createBufferSource(), g = a.ac.createGain(), f = filter(type, fr, q); s.buffer = a.noise; s.loop = true; f.frequency.setValueAtTime(fr, t); if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + Math.min(att, len * .5)); g.gain.exponentialRampToValueAtTime(v * .003, t + len); g.gain.linearRampToValueAtTime(0, t + len + .02); s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random() * 2); s.stop(t + len + .04);
}

// --- Aufnahmen: Datei -> Klang. play() nimmt sie, sobald sie da sind.
const PROBE = {}; let geholt = false;
export function holen(ac) { if (geholt) return Promise.resolve(); geholt = true; return Promise.all(['huf_gras', 'huf_stein', 'schnauben', 'wiehern', 'miau', 'schnurren'].map(async n => { try { const r = await fetch(new URL(`../klang/${n}.mp3`, import.meta.url)); if (!r.ok) throw Error(r.status); PROBE[n] = await ac.decodeAudioData(await r.arrayBuffer()); } catch (e) { console.warn('Geräusch fehlt:', n, e.message || e); } })); }
// Spielt eine Aufnahme mit leicht wechselnder Tonhöhe; false, wenn sie (noch) fehlt
function probe(n, v, tempo = 1, streu = .06, out = a.fx, tief = 0, hall = null) { const b = PROBE[n]; if (!b) return false; const s = a.ac.createBufferSource(), g = a.ac.createGain(); s.buffer = b; s.playbackRate.value = tempo * rnd(1 - streu, 1 + streu); g.gain.value = v * rnd(.88, 1.08); if (tief) { const f = filter('lowpass', tief, .5); s.connect(f); f.connect(g); } else s.connect(g); g.connect(out); if (hall) g.connect(hall); s.start(jetzt()); return true; }

// --- Effekte
export function boden() { // worauf stehen Merle oder Pferd gerade?
  const p = ort?.pos || G.player?.pos; if (!p) return 'gras'; const { x, z } = p; if (Math.abs(x - ARENA.x) < ARENA.w && Math.abs(z - ARENA.z) < ARENA.d) return 'sand'; if (Math.abs(Math.hypot(x, z) - trackR(Math.atan2(z, x))) < 5.4) return 'sand'; if (Math.hypot(x - P.pond[0], z - P.pond[1]) < 9) return 'holz';
  const weg = [[0, 6, 0, -37], [-5, 0, -33, -8], [5, 1, 35, -5], [3, 5, 25, 21], [-3, 5, -24, 29], [0, 6, 0, 88]].some(([ax, az, bx, bz]) => { const dx = bx - ax, dz = bz - az, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - ax - dx * u, z - az - dz * u) < 2.6; }); return weg || Math.hypot(x, z) < 9 ? 'kies' : 'gras';
}
let bein = 0;
const FX = {
  hoof(k) { const t = jetzt(), b = boden(), s = bein = (bein + 1) % 4, h = [1, 1.12, .94, 1.06][s] * rnd(.96, 1.04), o = pan(ort ? ort.pan : (s % 2 ? 1 : -1) * .16, a.fx);
    if (b === 'kies' || b === 'holz' ? probe('huf_stein', .42 * k, h * (b === 'holz' ? .8 : 1), .03, o, b === 'holz' ? 1800 : 0) : probe('huf_gras', .5 * k, h, .03, o, b === 'sand' ? 900 : 0)) return;
    if (b === 'kies') { tone(210 * h, t, .06, .24 * k, 'sine', o, 95); hiss(t, .045, .46 * k, 980 * h, 5, 'bandpass', o); hiss(t + .012, .06, .05 * k, 3200, .7, 'bandpass', o); } else if (b === 'holz') { tone(175 * h, t, .13, .24 * k, 'triangle', o, 120); hiss(t, .05, .2 * k, 620 * h, 4, 'bandpass', o); }
    else if (b === 'sand') { tone(92 * h, t, .11, .3 * k, 'sine', o, 48); hiss(t, .09, .13 * k, 520 * h, .8, 'lowpass', o); } else { tone(104 * h, t, .1, .34 * k, 'sine', o, 52); hiss(t, .08, .14 * k, 760 * h, 1, 'bandpass', o); hiss(t + .02, .07, .022 * k, 4200, .6, 'bandpass', o); } },
  step(k = 1) { const t = jetzt(), b = boden(), h = rnd(.85, 1.15), o = ort ? pan(ort.pan, a.fx) : a.fx; if (b === 'kies') { hiss(t, .05, .1 * k, 1900 * h, 1.1, 'bandpass', o); hiss(t + .035, .06, .06 * k, 2700 * h, .9, 'bandpass', o); } else if (b === 'holz') { tone(150 * h, t, .08, .11 * k, 'triangle', o, 105); hiss(t, .03, .08 * k, 700, 2, 'bandpass', o); } else if (b === 'sand') hiss(t, .09, .1 * k, 640 * h, .8, 'bandpass', o); else { hiss(t, .08, .075 * k, 900 * h, 1, 'bandpass', o); hiss(t + .015, .06, .024 * k, 4600, .7, 'bandpass', o); } },
  pfote(k = 1) { const t = jetzt(), b = boden(), h = rnd(.9, 1.15), o = ort ? pan(ort.pan, a.fx) : a.fx; if (b === 'holz' || b === 'kies') { tone(330 * h, t, .03, .02 * k, 'sine', o, 190); hiss(t, .025, .03 * k, 2300 * h, 1.4, 'bandpass', o); } else hiss(t, .045, .026 * k, 1300 * h, 1, 'bandpass', o); }, // vier weiche Ballen
  besen(k = 1) { hiss(jetzt(), .34, .06 * k, 2100 * rnd(.9, 1.1), .6, 'bandpass', ort ? pan(ort.pan, a.fx) : a.fx, 3600, .16); },
  tap() { const t = jetzt(); tone(540, t, .07, .07, 'sine', a.fx, 700); hiss(t, .02, .03, 2400, 1.5); },
  seite() { const t = jetzt(); hiss(t, .2, .07, 1500, .8, 'bandpass', a.fx, 5200, .06); hiss(t + .13, .12, .045, 3800, .8, 'bandpass', a.fx, 1700, .03); },
  blip(k) { const t = jetzt(), f = 205 * k * [1, 1.06, .95, 1.12, 1][Math.random() * 5 | 0]; tone(f, t, .055, .036, 'triangle', a.fx, f * rnd(.93, 1.05)); tone(f * 3.1, t, .035, .006); },
  good() { const t = jetzt(); [74, 78, 81, 86].forEach((n, i) => klang('spieluhr', n, t + i * .09, .9, .11, a.fx, a.hallFx)); klang('harfe', 62, t, 1, .12, a.fx); },
  star() { const t = jetzt(); [86, 90, 93].forEach((n, i) => klang('spieluhr', n, t + i * .06, .7, .075, a.fx, a.hallFx)); },
  bad() { const t = jetzt(); klang('klavier', 57, t, .5, .13, a.fx); klang('klavier', 53, t + .16, .9, .13, a.fx); },
  kapitel() { const t = jetzt(); [[50, 0], [57, .12], [66, .3], [69, .62], [74, .94], [78, 1.26]].forEach(([n, d]) => klang('harfe', n, t + d, 2.4, .15, a.fx, a.hallFx)); klang('spieluhr', 86, t + 1.62, 2, .11, a.fx, a.hallFx); },
  rail() { const t = jetzt(); [[310, 0], [268, .11], [335, .2], [290, .33], [300, .39]].forEach(([f, d], i) => { const v = 1 - i * .16; tone(f * rnd(.97, 1.03), t + d, .13, .2 * v, 'triangle', a.fx, f * .8); hiss(t + d, .05, .22 * v, 1150 + i * 90, 5); }); hiss(t, .3, .06, 420, .7, 'lowpass'); },
  fanfare() { const t = jetzt(); [[62, 0, .16], [66, .17, .16], [69, .34, .16], [74, .51, .34], [69, .85, .16], [74, 1.02, 1.5]].forEach(([n, d, l]) => { for (const [q, v] of [[0, .13], [-5, .06], [-12, .08]]) klang('horn', n + q, t + d, l, v, a.fx, a.hallFx); }); [78, 81, 86].forEach((n, i) => klang('spieluhr', n, t + 1.05 + i * .1, 1.2, .09, a.fx, a.hallFx)); },
  meow(k) { if (probe('miau', .4, k, .07, a.fx, 0, a.hallFx)) return; const t = jetzt(), b = 470 * k * rnd(.95, 1.08), l = rnd(.42, .7), o = a.ac.createOscillator(), g = a.ac.createGain(), sum = a.ac.createGain(); o.type = 'sawtooth'; const hoch = rnd(1.3, 1.6); o.frequency.setValueAtTime(b, t); o.frequency.linearRampToValueAtTime(b * hoch, t + l * .32); o.frequency.linearRampToValueAtTime(b * 1.15, t + l * .7); o.frequency.linearRampToValueAtTime(b * .82, t + l);
    for (const [f1, f2, f3, q, v] of [[520, 1050, 480, 4, 1], [1900, 2500, 1300, 6, .55], [3400, 3800, 3100, 8, .18]]) { const f = filter('bandpass', f1, q), m = a.ac.createGain(); f.frequency.setValueAtTime(f1, t); f.frequency.linearRampToValueAtTime(f2, t + l * .38); f.frequency.linearRampToValueAtTime(f3, t + l); m.gain.value = v; o.connect(f); f.connect(m); m.connect(sum); }
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.32, t + l * .2); g.gain.linearRampToValueAtTime(.24, t + l * .6); g.gain.linearRampToValueAtTime(0, t + l); sum.connect(g); g.connect(a.fx); g.connect(a.hallFx); o.start(t); o.stop(t + l + .05); },
  purr() { if (probe('schnurren', .24, 1, .05)) return; const t = jetzt(); for (let i = 0; i < 4; i++) { const u = t + i * .62, ein = i % 2 === 0, s = a.ac.createBufferSource(), f = a.ac.createBiquadFilter(), am = a.ac.createGain(), lfo = a.ac.createOscillator(), lg = a.ac.createGain(), g = a.ac.createGain(); s.buffer = a.noise; s.loop = true; f.type = 'lowpass'; f.frequency.value = ein ? 320 : 230; f.Q.value = 2; am.gain.value = .5; lfo.type = 'sawtooth'; lfo.frequency.value = ein ? 27 : 23; lg.gain.value = .5; lfo.connect(lg); lg.connect(am.gain); g.gain.setValueAtTime(0, u); g.gain.linearRampToValueAtTime(ein ? .3 : .4, u + .2); g.gain.setValueAtTime(ein ? .3 : .4, u + .42); g.gain.linearRampToValueAtTime(0, u + .6); s.connect(f); f.connect(am); am.connect(g); g.connect(a.fx); s.start(u, rnd(0, 2)); lfo.start(u); s.stop(u + .65); lfo.stop(u + .65); } },
  neigh() { if (probe('wiehern', .4, 1, .05, a.fx, 0, a.hallFx)) return; const t = jetzt(), o = a.ac.createOscillator(), g = a.ac.createGain(), l = a.ac.createOscillator(), lg = a.ac.createGain(), k = rnd(.94, 1.06); o.type = 'sawtooth'; o.frequency.setValueAtTime(620 * k, t); o.frequency.linearRampToValueAtTime(1020 * k, t + .18); o.frequency.linearRampToValueAtTime(860 * k, t + .5); o.frequency.linearRampToValueAtTime(330 * k, t + 1.25); l.frequency.setValueAtTime(15, t); l.frequency.linearRampToValueAtTime(9, t + 1.2); lg.gain.setValueAtTime(40, t); lg.gain.linearRampToValueAtTime(110, t + .4); lg.gain.linearRampToValueAtTime(50, t + 1.2); l.connect(lg); lg.connect(o.frequency);
    for (const [f0, q, v] of [[950, 1.4, 1], [2300, 2.5, .4]]) { const f = a.ac.createBiquadFilter(), m = a.ac.createGain(); f.type = 'bandpass'; f.frequency.value = f0; f.Q.value = q; m.gain.value = v; o.connect(f); f.connect(m); m.connect(g); } g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.17, t + .07); g.gain.setValueAtTime(.17, t + .6); g.gain.linearRampToValueAtTime(0, t + 1.28); g.connect(a.fx); g.connect(a.hallFx); o.start(t); l.start(t); o.stop(t + 1.3); l.stop(t + 1.3); hiss(t + 1.15, .3, .08, 480, .8); },
  snort() { if (probe('schnauben', .28, 1, .08)) return; const t = jetzt(); for (let i = 0; i < 5; i++) hiss(t + i * .055, .06, 0.32 * (1 - i * .13), 430 - i * 35, 1, 'bandpass', a.fx, 0, .012); hiss(t, .42, .19, 900, .5, 'bandpass', a.fx, 380, .05); },
  brush() { hiss(jetzt(), .17, .07, 2300, .7, 'bandpass', a.fx, 3900, .07); }, munch() { const t = jetzt(); for (let i = 0; i < 5; i++) { hiss(t + i * .24, .09, .16, rnd(1100, 1700), 1.1, 'bandpass', a.fx, 700, .02); hiss(t + i * .24 + .07, .05, .06, 2900, 1); } },
  water() { const t = jetzt(); for (let i = 0; i < 8; i++) { const f = rnd(340, 760); tone(f, t + i * .085 + rnd(0, .03), .075, .06, 'sine', a.fx, f * 1.7); } hiss(t, .7, .025, 1500, .7, 'bandpass', a.fx, 900, .2); },
  whistle() { const t = jetzt(); for (const [f1, f2, d, l] of [[1500, 2150, 0, .2], [1650, 2450, .27, .24], [2450, 1900, .5, .2]]) { tone(f1, t + d, l, .085, 'sine', a.fx, f2, .03); hiss(t + d, l, .012, f2, 6); } },
  phone() { const t = jetzt(); klang('spieluhr', 83, t, .3, .1, a.fx); klang('spieluhr', 88, t + .09, .5, .1, a.fx); },
  thunder() { const t = jetzt(); hiss(t, 3.6, .8, 260, .5, 'lowpass', a.fx, 60, .25); hiss(t + .1, 1.6, .16, 420, .6, 'bandpass', a.fx, 130, .15); for (const d of [.35, .8, 1.5]) hiss(t + d, 1.2, .5, 150, .7, 'lowpass', a.fx, 60, .12); }, bell() { const t = jetzt(); for (const d of [0, .85, 1.7]) for (const [q, v, l] of [[1, .11, 2.2], [2.01, .05, 1.4], [2.76, .035, .9], [.5, .05, 2.4]]) tone(N(76) * q, t + d, l, v, 'sine', a.fx, 0, .004); },
  heart() { const t = jetzt(); for (const d of [0, .9]) { tone(74, t + d, .15, .34, 'sine', a.fx, 46); tone(64, t + d + .22, .17, .24, 'sine', a.fx, 40); } }, count() { klang('klavier', 69, jetzt(), .3, .18, a.fx); }, go() { const t = jetzt(); klang('klavier', 74, t, .6, .16, a.fx); klang('klavier', 81, t, .7, .16, a.fx, a.hallFx); },
};

// --- Instrumente. klang(name, Ton, Zeit, Dauer, Stärke, Ausgang, Hall)
function klang(i, n, t, d, v, out, hall) {
  const ac = a.ac, f = N(n), g = ac.createGain(), end = i === 'harfe' ? Math.max(.7, 2.6 - (n - 50) * .035) : i === 'klavier' ? Math.max(d + .5, 1.2) : i === 'spieluhr' ? 1.5 : i === 'bass' ? Math.max(.5, d) : d + (i === 'flaeche' ? 1.6 : .22), G0 = g.gain; g.connect(out); if (hall) g.connect(hall);
  const osc = (w, det = 0, q = 1) => { const o = ac.createOscillator(); if (a.wave[w]) o.setPeriodicWave(a.wave[w]); else o.type = w; o.frequency.value = f * q; o.detune.value = det; o.start(t); o.stop(t + end + .05); return o; }, tief = fr => { const b = filter('lowpass', fr, .4); b.connect(g); return b; };
  G0.setValueAtTime(0, t);
  if (i === 'harfe') { const b = tief(Math.min(7000, f * 7)); b.frequency.setValueAtTime(Math.min(7000, f * 7), t); b.frequency.exponentialRampToValueAtTime(f * 1.8, t + .7); osc('harfe').connect(b); G0.linearRampToValueAtTime(v, t + .006); G0.exponentialRampToValueAtTime(v * .003, t + end); }
  else if (i === 'klavier') { const b = tief(Math.min(6000, f * 6)); b.frequency.setValueAtTime(Math.min(6000, f * 6), t); b.frequency.exponentialRampToValueAtTime(f * 2, t + .9); osc('klavier', -2).connect(b); G0.linearRampToValueAtTime(v, t + .008); G0.exponentialRampToValueAtTime(v * .45, t + .35); G0.exponentialRampToValueAtTime(v * .003, t + end); }
  else if (i === 'spieluhr') { osc('sine').connect(g); const h = ac.createGain(); h.gain.setValueAtTime(.35, t); h.gain.exponentialRampToValueAtTime(.002, t + .28); h.connect(g); osc('sine', 0, 3.98).connect(h); G0.linearRampToValueAtTime(v, t + .004); G0.exponentialRampToValueAtTime(v * .003, t + end); }
  else if (i === 'floete') { const o = osc('floete'), l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 4.8; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(d > .5 ? 9 : 0, t + Math.min(.6, d)); l.connect(lg); lg.connect(o.detune); l.start(t); l.stop(t + end + .05); o.connect(g); G0.linearRampToValueAtTime(v, t + .07); G0.linearRampToValueAtTime(v * .78, t + Math.max(.09, d * .8)); G0.linearRampToValueAtTime(0, t + end); }
  else if (i === 'zieh') { const b = tief(2200); osc('zieh', -5).connect(b); osc('zieh', 6).connect(b); G0.linearRampToValueAtTime(v, t + .05); G0.setValueAtTime(v, t + d * .85); G0.linearRampToValueAtTime(0, t + end); }
  else if (i === 'horn') { const b = tief(600); b.frequency.setValueAtTime(600, t); b.frequency.linearRampToValueAtTime(2400, t + .06); osc('sawtooth').connect(b); G0.linearRampToValueAtTime(v, t + .03); G0.linearRampToValueAtTime(v * .7, t + d); G0.linearRampToValueAtTime(0, t + end); }
  else if (i === 'flaeche') { const b = tief(750); osc('triangle', -6).connect(b); osc('triangle', 7).connect(b); G0.linearRampToValueAtTime(v, t + Math.min(1, d * .4)); G0.setValueAtTime(v, t + d); G0.linearRampToValueAtTime(0, t + end); }
  else { const b = tief(520); osc('triangle').connect(b); G0.linearRampToValueAtTime(v, t + .012); G0.exponentialRampToValueAtTime(v * .01, t + end); }
}

// --- Lieder. mel: 'Ton:Schläge', | trennt Takte, r = Pause. Das Sternentau-Motiv (fis a d') steckt in Titel, Abend und Fest.
const THEMA = { A: { ch: 'D A/C# Bm G D G Em A', mel: 'F#4:1 A4:1 D5:1|E5:2 C#5:1|D5:2 B4:1|B4:1 A4:1 G4:1|F#4:1 A4:1 D5:1|G5:2 F#5:1|E5:2 D5:1|E5:3' }, A2: { ch: 'D A/C# Bm G D G A D', mel: 'F#4:1 A4:1 D5:1|E5:2 C#5:1|D5:1 F#5:1 B4:1|D5:1 B4:1 G4:1|F#4:1 A4:1 D5:1|G5:1.5 F#5:.5 D5:1|E5:1 F#5:.5 E5:.5 C#5:1|D5:3' }, B: { ch: 'Bm F#m G D Em G A A', mel: 'F#5:1.5 E5:.5 D5:1|C#5:2 A4:1|B4:1 D5:1 G5:1|F#5:2 D5:1|E5:1.5 F#5:.5 G5:1|B5:2 G5:1|A5:1 G5:1 E5:1|C#5:3' } };
const LIED = {
  titel: { bpm: 88, takt: 3, begl: 'wiege', v: 1, lead: ['spieluhr', 'floete', 'klavier'], form: ['A', 'A2', 'B', 'A2', '-'], ...THEMA },
  0: { bpm: 84, takt: 3, begl: 'wiege', v: .95, lead: ['floete', 'harfe', 'spieluhr'], form: ['A', 'B', 'A', '-'], A: { ch: 'F C Dm Bb F Bb C F', mel: 'C5:2 A4:1|G4:2 C5:1|A4:1 D5:1 F5:1|D5:3|C5:2 F5:1|D5:1 C5:1 Bb4:1|G4:1 A4:1 Bb4:1|A4:3' }, B: { ch: 'Dm Am Bb F Gm Bb C C', mel: 'F5:2 E5:1|E5:1 C5:1 A4:1|D5:2 F5:1|C5:3|D5:1 Bb4:1 G4:1|F5:2 D5:1|E5:1 D5:1 C5:1|G4:2 r:1' } },
  1: { bpm: 94, takt: 4, begl: 'zupf', v: .95, lead: ['harfe', 'floete', 'klavier'], form: ['A', 'A', 'B', 'A', '-'], A: { ch: 'G C Em D G C D G', mel: 'B4:1 D5:1 G5:1.5 F#5:.5|E5:2 C5:1 E5:1|B4:1.5 C5:.5 B4:1 G4:1|A4:3 r:1|B4:1 D5:1 G5:1.5 A5:.5|G5:1 E5:1 C5:1 E5:1|D5:1.5 C5:.5 A4:1 F#4:1|G4:3 r:1' }, B: { ch: 'Em Bm C G Am C D D', mel: 'E5:1 G5:1 F#5:1 E5:1|D5:2 B4:2|C5:1 E5:1 D5:1 C5:1|B4:3 r:1|A4:1 C5:1 E5:1.5 D5:.5|C5:1 D5:.5 E5:.5 G5:2|F#5:1.5 E5:.5 D5:2|A4:2 r:2' } },
  2: { bpm: 72, takt: 3, begl: 'wiege', v: 1, lead: ['klavier', 'floete', 'harfe'], form: ['A', 'B', 'A2', '-'], ...THEMA },
  3: { bpm: 62, takt: 4, begl: 'ruhig', v: .9, lead: ['spieluhr', 'klavier', 'spieluhr'], form: ['A', '-', 'B', '-'], A: { ch: 'Am F C G Am F Dm Em', mel: 'A4:1 C5:1 E5:2|F5:1.5 E5:.5 C5:2|G4:1 C5:1 E5:2|D5:3 r:1|A4:1 C5:1 E5:2|A5:2 F5:2|F5:1 E5:1 D5:2|E5:2 B4:2' }, B: { ch: 'F G C Am F G Am Am', mel: 'C5:2 A4:2|B4:2 D5:2|E5:3 D5:1|C5:2 A4:2|F4:1 A4:1 C5:2|D5:2 B4:2|A4:4|r:4' } },
  spannung: { bpm: 104, takt: 4, begl: 'puls', v: .95, lead: ['klavier', 'floete', 'harfe'], form: ['A', 'B', 'A', '-'], A: { ch: 'Am Am F E Am Dm E Am', mel: 'A4:3 B4:1|C5:3 B4:1|A4:2 C5:2|B4:3 r:1|E5:3 D5:1|F5:2 D5:2|E5:1 D5:1 B4:1 G#4:1|A4:4' }, B: { ch: 'F G Am Am Dm Am E E', mel: 'C5:2 A4:2|D5:2 B4:2|E5:2 C5:2|A4:3 r:1|F5:3 E5:1|C5:2 E5:2|B4:2 G#4:2|E4:3 r:1' } },
  liebe: { bpm: 70, takt: 4, begl: 'zupf', v: 1, lead: ['klavier', 'floete', 'klavier'], form: ['A', 'B', 'A', '-'], A: { ch: 'C G/B Am F C F Dm G', mel: 'E5:1.5 D5:.5 C5:1 G4:1|D5:3 B4:1|C5:1.5 D5:.5 E5:1 A4:1|C5:3 A4:1|G4:1 C5:1 E5:1 G5:1|A5:2 F5:1 C5:1|F5:1.5 E5:.5 D5:2|B4:2 D5:2' }, B: { ch: 'Am Em F C Dm F G G', mel: 'C5:1 E5:1 A5:2|G5:2 E5:1 B4:1|C5:1 A4:1 F5:2|E5:3 r:1|D5:1 F5:1 A5:1.5 G5:.5|F5:1 E5:1 C5:2|D5:2 B4:1 G4:1|G4:2 r:2' } },
  fest: { bpm: 138, takt: 3, begl: 'walzer', v: .95, lead: ['zieh', 'floete', 'zieh'], form: ['A', 'A2', 'B', 'A2'], ...THEMA },
};
LIED.rennen = { ...LIED.fest, bpm: 152, lead: ['harfe', 'zieh', 'floete'] }; LIED.sternenritt = { ...LIED[2], bpm: 80, lead: ['spieluhr', 'floete', 'klavier'] };
const PC = { C: 0, 'C#': 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, Bb: 10, B: 11 };
const ton = s => PC[s.slice(0, -1)] + 12 * (+s.slice(-1) + 1), in12 = (pc, von) => von + ((pc - von) % 12 + 12) % 12;
function akkord(s) { const [k, b] = s.split('/'), moll = k.endsWith('m'), r = PC[moll ? k.slice(0, -1) : k]; return { bass: in12(b ? PC[b] : r, 38), t: [r, r + (moll ? 3 : 4), r + 7].map(p => in12(p, 55)).sort((x, y) => x - y), pcs: [r % 12, (r + (moll ? 3 : 4)) % 12, (r + 7) % 12] }; }
for (const l of Object.values(LIED)) for (const t of ['A', 'A2', 'B']) if (l[t] && !l[t].takte) { l[t].akk = l[t].ch.split(' ').map(akkord); l[t].takte = l[t].mel.split('|').map(m => m.split(' ').map(n => { const [h, d] = n.split(':'); return [h === 'r' ? null : ton(h), +d]; })); }

// Ein Deck spielt eine Stimmung; beim Wechsel blendet das alte aus, während das neue einsetzt.
const merk = {}; // wo jede Stimmung zuletzt war: Rückkehr beginnt mit dem nächsten Teil statt immer von vorn
function deck(m, t) { const id = LIED[m] ? m : 1, o = a.ac.createGain(), h = a.ac.createGain(); o.gain.setValueAtTime(0, t); o.gain.linearRampToValueAtTime(1.5, t + (id === 'spannung' ? .4 : 1.2)); h.gain.setValueAtTime(0, t); h.gain.linearRampToValueAtTime(1.5, t + 1); o.connect(a.music); h.connect(a.hall); const s = merk[id] || 0; return { id, out: o, hall: h, next: t, teil: s, takt: 0, log: [] }; }
function takt(d) { // schreibt einen Takt Musik ab d.next
  const l = LIED[d.id], b = 60 / l.bpm, name = l.form[d.teil % l.form.length], runde = d.teil / l.form.length | 0, zw = name === '-', S = l[zw ? 'A' : name], ak = S.akk[d.takt], L = l.takt, t = d.next, lead = l.lead[(runde + (name === 'B' ? 1 : 0)) % l.lead.length], v = l.v, H = () => rnd(0, .014), dyn = [1, .92, .97, .9][d.takt % 4];
  const spiel = (i, n, beat, dur, s, hall = d.hall) => { klang(i, n, t + beat * b + H(), dur * b, s * v * dyn * rnd(.9, 1.06), d.out, hall); d.log.push([i, n, t + beat * b, beat, d.takt, name]); }, [x, y, z] = ak.t, sch = (runde % 2) * .5;
  if (l.begl === 'wiege') { spiel('bass', ak.bass, 0, L * .9, .2); (runde % 2 ? [y, z, x + 12, z, y] : [x, y, z, y, x]).forEach((n, i) => spiel('harfe', n, .5 * (i + 1), 1, .085 - i * .006)); }
  else if (l.begl === 'zupf') { spiel('bass', ak.bass, 0, 1.8, .2); spiel('bass', ak.bass + (d.takt % 2 ? 7 : 0), 2, 1.6, .13); (runde % 2 ? [y, x, z, y, x, z, y] : [x, y, z, y, x, y, z]).forEach((n, i) => { if (!(zw && i % 2)) spiel('harfe', n, .5 * (i + 1), 1, .072); }); }
  else if (l.begl === 'ruhig') { spiel('bass', ak.bass, 0, 3.6, .19); [[y, 1], [z, 2], [x + 12, 3]].forEach(([n, q]) => { if (Math.random() < .85) spiel('harfe', n, q + sch * .5, 2, .07); }); }
  else if (l.begl === 'puls') { for (let i = 0; i < 8; i++) spiel('bass', i % 4 === 3 ? ak.bass + 7 : ak.bass, i * .5, .4, i % 4 ? .11 : .19, null); [[x, .5], [y, 1.5], [z, 2.5], [y, 3.5]].forEach(([n, q]) => spiel('harfe', n, q, .5, .06)); }
  else { spiel('bass', ak.bass + (d.takt % 2 ? 7 : 0) - (ak.bass + 7 > 48 && d.takt % 2 ? 12 : 0), 0, .9, .22); for (const q of [1, 2]) for (const n of [y, z]) spiel('harfe', n, q, .5, .065); }
  if (l.begl !== 'walzer') for (const n of ak.t) spiel('flaeche', n - (n > 62 ? 12 : 0), 0, L, zw ? .03 : .022);
  if (!zw) { const S0 = { spieluhr: .17, floete: .15, klavier: .2, harfe: .24, zieh: .085 }[lead], okt = lead === 'spieluhr' ? 12 : 0; let q = 0; for (const [n, dur] of S.takte[d.takt]) { if (n !== null) spiel(lead, n + okt, q, dur * .96, S0 * (q === 0 ? 1.05 : .95)); q += dur; } }
  else if (d.takt === 3 || d.takt === 7) spiel('spieluhr', z + 24, 0, 2, .06);
  d.next += L * b; const ende = zw ? 4 : 8; if (++d.takt >= ende) { d.takt = 0; d.teil++; merk[d.id] = d.teil % (l.form.length * 6); if (zw) d.next += rnd(5, 11); } // nach dem Zwischenspiel eine Atempause: Dann hört man das Gut
}
function tick() {
  if (!a || a.ac.state !== 'running') return; const t = T(), m = LIED[mood] ? mood : 1; let d = a.deck; if (audio.extern?.spielt()) { if (d) { for (const g of [d.out, d.hall]) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, .6); } a.deck = null; setTimeout(() => { d.out.disconnect(); d.hall.disconnect(); }, 5000); } umgebung(t + .1); return; }
  if (!d || String(d.id) !== String(m)) { if (d) { for (const g of [d.out, d.hall]) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, m === 'spannung' ? .3 : .75); } setTimeout(() => { d.out.disconnect(); d.hall.disconnect(); }, 6000); if (d.takt) merk[d.id] = d.teil + 1; } d = a.deck = deck(m, t + (d ? m === 'spannung' ? .4 : 1.1 : .15)); }
  if (d.next < t) d.next = t + .1; while (d.next < t + 1.2) takt(d); umgebung(t + .1);
}

// --- Umgebung: Wind, Regen, Vögel am Tag, Grillen und Käuzchen in der Nacht
function schleife(type, fr, q) { const s = a.ac.createBufferSource(), f = a.ac.createBiquadFilter(), g = a.ac.createGain(); s.buffer = a.noise; s.loop = true; f.type = type; f.frequency.value = fr; f.Q.value = q; g.gain.value = 0; s.connect(f); f.connect(g); g.connect(a.amb); s.start(0, Math.random()); return { g: g.gain, f: f.frequency }; }
function umgebung(t, test) {
  const ph = test?.ph ?? G.state?.phase ?? 1, regen = test?.rain ?? G.rain ?? 0, p = test?.pos || G.player?.pos || { x: 0, z: 0 }, wald = p.z < -80, hoch = Math.hypot(p.x - P.mill[0], p.z - P.mill[1]) < 28, k = a.ac.createStereoPanner ? rnd(-.8, .8) : 0;
  if (!a.wind) { a.wind = schleife('lowpass', 380, .3); a.regen = schleife('bandpass', 5200, .35); a.regenT = schleife('lowpass', 700, .3); a.grille = 0; }
  const boe = .5 + .3 * Math.sin(t * .23) + .2 * Math.sin(t * .61 + 1); a.wind.g.setTargetAtTime((hoch ? .1 : wald ? .06 : .035) * boe + regen * .03, t, .8); a.wind.f.setTargetAtTime(260 + 260 * boe, t, .8); a.regen.g.setTargetAtTime(regen * .034, t, .7); a.regenT.g.setTargetAtTime(regen * .024, t, .7);
  if (regen > .3) { if (Math.random() < regen * .7) tone(rnd(1400, 3200), t + rnd(0, .2), .03, .012, 'sine', pan(k, a.amb), 900); return; }
  orte(t, ph, p);
  if (ph < 2) { if (Math.random() < (ph === 0 ? .07 : .035) * (wald ? 1.8 : 1)) vogel(t, k); if (wald && Math.random() < .006) for (const i of [0, 1, 2]) { tone(N(76), t + i * 1.25, .2, .03, 'sine', pan(k, a.hallFx), 0, .04); tone(N(72), t + i * 1.25 + .32, .3, .03, 'sine', pan(k, a.hallFx), 0, .04); tone(N(76), t + i * 1.25, .2, .012, 'sine', pan(k, a.amb), 0, .04); tone(N(72), t + i * 1.25 + .32, .3, .012, 'sine', pan(k, a.amb), 0, .04); } }
  else { if (t > a.grille) { a.grille = t + rnd(.7, 1.3); const f = rnd(4150, 4350), o = pan(k * .6, a.amb), v = ph === 3 ? .011 : .006; for (let i = 0; i < 4; i++) tone(f, t + i * .045, .035, v, 'sine', o); } if (ph === 2 && Math.random() < .012) vogel(t, k, true); if (ph === 3 && Math.random() < .005) for (const [d, l] of [[0, .55], [1.1, .16], [1.35, .16], [1.6, .7]]) { tone(392, t + d, l, .05, 'sine', pan(k, a.hallFx), 350, .07); tone(392, t + d, l, .014, 'sine', pan(k, a.amb), 350, .07); } }
}
// Was nur an seinem Ort klingt: Teich mit Plätschern, Enten und Fröschen, Stall mit zufriedenem Kauen, knarrendes Holz an der Mühle. Leiser mit der Entfernung.
function orte(t, ph, p) {
  const nah = (o, r) => Math.max(0, 1 - Math.hypot(p.x - o[0], p.z - o[1]) / r), teich = nah(P.pond, 34), stall = nah([37, -6], 24), muehle = nah(P.mill, 26), r = Math.random, seite = () => pan(rnd(-.7, .7), a.amb);
  if (teich) { if (r() < .3 * teich) { const o = seite(), u = t + rnd(0, .15), h = rnd(380, 720); tone(h, u, rnd(.05, .1), .012 * teich, 'sine', o, h * rnd(1.4, 1.9)); if (r() < .4) hiss(u, .5, .008 * teich, 900, .7, 'bandpass', o, 500, .2); }
    if (ph < 2 && r() < .012 * teich) { const o = seite(), n = 2 + r() * 3 | 0, h = rnd(.92, 1.1); for (let i = 0; i < n; i++) for (const [q, v] of [[1, 1], [2.1, .5]]) tone(330 * h * q, t + i * .2, .11, .011 * v * teich * (1 - i * .15), 'sawtooth', o, 235 * h * q, .015); }
    if (ph > 1 && r() < .035 * teich) { const o = seite(), h = rnd(.85, 1.2); for (let i = 0; i < 2 + r() * 3; i++) for (let j = 0; j < 5; j++) tone(240 * h, t + i * .42 + j * .036, .03, .013 * teich, 'triangle', o, 290 * h); } }
  if (stall) { if (r() < .02 * stall) { const o = seite(); for (let i = 0; i < 4; i++) hiss(t + i * .3, .1, .03 * stall, rnd(900, 1400), 1.1, 'bandpass', o, 600, .02); } if (r() < .0035 * stall) for (let i = 0; i < 4; i++) hiss(t + i * .06, .07, .07 * stall, 400 - i * 35, 1, 'bandpass', a.amb, 0, .012); if (r() < .002 * stall) { tone(84, t, .1, .06 * stall, 'sine', a.amb, 50); tone(80, t + .2, .1, .04 * stall, 'sine', a.amb, 48); } }
  if (muehle && r() < .012 * muehle) { const o = seite(), h = rnd(160, 230); tone(h, t, .9, .009 * muehle, 'triangle', o, h * 1.18, .3); tone(h * 2.02, t + .1, .7, .004 * muehle, 'triangle', o, h * 2.3, .3); } // Holz knarrt im Wind
}
function vogel(t, k, amsel = Math.random() < .3) {
  const o = pan(k, a.amb), v = rnd(.012, .026), g = a.ac.createGain(); g.gain.value = .5; g.connect(a.hallFx);
  if (amsel) { let u = t, f = rnd(1700, 2300); for (let i = 0; i < 4 + Math.random() * 4; i++) { const l = rnd(.09, .24), f2 = f * [1, 1.12, .84, 1.26, .94][Math.random() * 5 | 0]; tone(f, u, l, v, 'sine', o, f2, .03); f = Math.max(1500, Math.min(3000, f2 * rnd(.9, 1.12))); u += l + rnd(.02, .09); } return; }
  const f = rnd(2900, 4300), n = 2 + Math.random() * 5 | 0, r = rnd(.09, .17), auf = Math.random() < .5; for (let i = 0; i < n; i++) tone(f * (auf ? 1 : 1.3), t + i * r, .06, v * .8, 'sine', o, f * (auf ? 1.32 : .96), .012);
}
export const _klang = async (i, n) => { const old = a, C = window.OfflineAudioContext || window.webkitOfflineAudioContext; a = aufbau(new C(2, 44100, 44100)); const n2 = a; klang(i, n, .05, .6, .3, a.fx); a = old; return n2.ac.startRendering(); };
export const _lieder = LIED; // für tests: Akkorde und Melodien
