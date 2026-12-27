// Gemeinsamer Zustand aller Module.
export const G = { busy: 0, mini: null, npcs: {}, cats: [], auto: null, ready: false, holds: 0, snap: null };
// Frei für Neues? In freien Minispielen ist busy 0, holds und mini sagen dann trotzdem Nein.
G.idle = () => !G.busy && !G.holds && !G.mini;
// Sperre mit Netz: Das Spiel ist belegt, solange fn läuft, und wird danach immer wieder frei.
G.hold = async fn => { G.busy++; G.holds++; try { return await fn(); } finally { G.holds = Math.max(0, G.holds - 1); G.busy = Math.max(0, G.busy - 1); } };
export const SAVE = 'sternentau.v1';
export const newState = () => ({ v: 1, ch: 0, step: 0, day: 1, phase: 1, rel: { lemar: 0, vicky: 0, jule: 0, adler: 0, fiete: 0 }, met: {}, flags: {}, horse: { clean: .25, food: .4, water: .4, trust: .1 }, best: {}, fails: {}, coll: [], schatz: { seiten: {}, gesehen: 0, band: 'beere', decke: 'petrol', farben: 0 }, tips: {}, opt: { music: .5, fx: .8, assist: false, fast: false, low: matchMedia('(pointer: coarse)').matches } });
// Laden prüft jedes Feld: Ein alter oder beschädigter Spielstand darf nie zu einem schwarzen Bild führen. Was nicht passt, bekommt den Anfangswert.
const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {}, num = (v, d, a, b) => v !== null && v !== '' && isFinite(v) ? Math.max(a, Math.min(b, +v)) : d, nums = (v, d, a, b) => { const o = { ...d }; for (const [k, x] of Object.entries(obj(v))) o[k] = num(x, d[k] ?? 0, a, b); return o; };
// Bilderbuch und Farben (js/schaetze.js): seiten = Name der Seite -> Kapitel, in dem sie gefunden wurde
const schatzkiste = (v, d) => { const s = obj(v), wort = (x, y) => typeof x === 'string' && /^\w{1,20}$/.test(x) ? x : y; return { seiten: nums(s.seiten, {}, 0, 9), gesehen: num(s.gesehen, 0, 0, 99), band: wort(s.band, d.band), decke: wort(s.decke, d.decke), farben: num(s.farben, 0, 0, 99) }; };
let alt = false, letzter = null; // so sah der Spielstand zuletzt aus, als dieses Fenster ihn gelesen oder geschrieben hat
export function load() { try { const t = localStorage.getItem(SAVE), s = JSON.parse(t); letzter = t; if (!s || s.v !== 1) return null; const n = newState(), o = { ...n.opt, ...obj(s.opt) }; return { ...n, ...s, ch: Math.floor(num(s.ch, 0, 0, 99)), step: Math.floor(num(s.step, 0, 0, 999)), day: num(s.day, 1, 1, 999), phase: Math.floor(num(s.phase, 1, 0, 3)), rel: nums(s.rel, n.rel, -99, 99), met: { ...obj(s.met) }, flags: { ...obj(s.flags) }, horse: nums(s.horse, n.horse, 0, 1), best: nums(s.best, {}, 0, 1), fails: nums(s.fails, {}, 0, 99), schatz: schatzkiste(s.schatz, n.schatz), tips: nums(s.tips, {}, 0, 99), opt: { ...o, music: num(o.music, .5, 0, 1), fx: num(o.fx, .8, 0, 1) } }; } catch { return null; } }
// Mitten in einem Schritt gelten Beziehungen, Merker und Tageszeit vom Schrittbeginn (G.snap): Wer neu lädt, spielt den Schritt von vorn und zählt nichts doppelt.
export const snapshot = () => { const s = G.state; return JSON.parse(JSON.stringify({ rel: s.rel, flags: s.flags, phase: s.phase, day: s.day, met: s.met })); };
// Safari räumt Speicher nach einigen Tagen ohne Besuch auf: einmal um Dauer bitten. Firefox würde dafür ein Fenster zeigen, dort bleibt es beim Üblichen.
let gebeten = false; const behalten = () => { if (gebeten) return; gebeten = true; if (!/Firefox/.test(navigator.userAgent)) navigator.storage?.persist?.().catch(() => {}); };
// schritt: Name des Schritts neben seiner Nummer, damit ein Spielstand auch nach eingefügten Schritten noch passt.
const fremd = () => { const t = localStorage.getItem(SAVE); return t !== null && t !== letzter; }; // ein anderes Fenster hat inzwischen weitergespielt
G.save = () => { if (!G.state || alt) return; const s = G.state, t = JSON.stringify({ ...s, ...G.snap, schritt: G.CH?.[s.ch]?.steps[s.step]?.id }); if (G.auto) { G.auto.saved = t; return; } try { if (document.hidden && fremd()) return; localStorage.setItem(SAVE, t); letzter = t; G.speicherAus = 0; behalten(); } catch { G.speicherAus ||= 1; /* voller oder gesperrter Speicher: main.js sagt es einmal, das Menü immer */ } };
// Zurück in einem alten Fenster, während woanders weitergespielt wurde: neu laden statt den neueren Stand zu überschreiben.
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { try { if (!document.hidden && G.ready && !G.auto && fremd()) { alt = true; location.reload(); } } catch { /* kein Speicher */ } });
