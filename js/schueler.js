// Die sechzig Schüler: fünf eigene Figuren (modelle/schueler1..5), jede bleibt ein Ganzes mit eigenem Skelett. Größe, Haut, Haare und Kleidung wechseln.
// Ihre Pullover sind im Bild grün und ihre Hosen blau: So findet das Umfärben sie sicher, ohne Flecken auf Haut und Haar.
// Beim Laden spielt js/mensch.js jede Bewegung einmal vor, die Knochen landen als Bild auf der Grafikkarte:
// So kostet jede Figur kaum Rechenzeit, und ein Zeichenaufruf zeichnet alle mit derselben Gestalt.
// Reine Zierde: Die Geschichte weiß nichts davon. Wo sie spielt, nachts und bei Regen ist niemand im Weg.
import * as THREE from 'three';
import { G } from './ctx.js';
import { machMensch } from './mensch.js';
import * as figuren from './figuren.js';
import { ground, collide, P } from './world.js';
import { clamp, lerp, angDiff } from './geo.js';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), PI = Math.PI, v1 = V(), warte = () => new Promise(r => setTimeout(r, 0)), atmen = () => new Promise(r => G.titleOn || document.hidden || G.testReady === undefined && !G.ready ? setTimeout(r, 0) : requestAnimationFrame(() => setTimeout(r, 0)));
const zufall = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const zuf = (a, b) => a + Math.random() * (b - a), eins = l => l[Math.random() * l.length | 0];

// --- Gestalten: [Name, Junge?, Hautton-Faktoren, Haarfarben (null: wie im Bild)]. stirn: Oberkante der Brauen (Anteil der Höhe); ab: Rothelligkeit, ab der es am Kopf Haut und kein Haar mehr ist. Hautfaktoren nah an 1, damit Gesichter natürlich bleiben
const GESTALT = [
  { name: 'schueler1', stirn: 0.905, ab: [0.6, 0.78], junge: 0, haut: ['#ffffff', '#f6e6dc', '#e3c4ae'], haar: [null, '#2c1d17', '#8a5a34', '#b98c4e', '#7c3018', '#4a2f20'] },
  { name: 'schueler2', stirn: 0.9, ab: [0.1, 0.18], junge: 0, haut: ['#ffffff', '#e6dcd6'], haar: [null, '#2a1c17', '#46291c'] },
  { name: 'schueler3', stirn: 0.9, ab: [0.3, 0.5], junge: 0, haut: ['#ffffff', '#f3dfd0'], haar: [null, '#3a251b', '#5c3823'] },
  { name: 'schueler4', stirn: 0.905, ab: [0.6, 0.78], junge: 1, haut: ['#ffffff', '#f4e4da', '#dfbfa8'], haar: [null, '#33221a', '#c39a58', '#8e3f1d', '#5a3a26'] },
  { name: 'schueler5', stirn: 0.945, ab: [0.12, 0.25], junge: 1, haut: ['#ffffff', '#ead8cc'], haar: [null, '#2a1c17'] },
];
const OBEN = ['#6e2436', '#27365e', '#2f5d4a', '#d8c7a0', '#c08a2e', '#6a4a7c', '#5f8fb0', '#a8483e', '#4a5560', '#e6e0d4', '#8a9a5b', '#c77a8c'], BEIN = ['#cdbfa5', '#2c3550', '#4a6286', '#3a3a40', '#6a5545', '#7b8894', '#54613f'];

// --- Bewegungen, die vorgespielt werden: [Haltung, Tempo, Bilder, Bilder je Sekunde, redet]. Gehen ist ein Kreis, alles andere läuft hin und zurück.
const SPIEL = {
  geht: ['stand', 1.3, 24], rennt: ['stand', 3.9, 20], steht: ['stand', 0, 44, 8], wartet: ['stand', 0, 44, 8], redet: ['stand', 0, 48, 12, 1], lacht: ['lachen', 0, 40, 14], handy: ['phone', 0, 28, 8], sitzt: ['sit', 0, 32, 8], erzaehlt: ['sit', 0, 36, 11, 1], boden: ['boden', 0, 28, 7], winkt: ['wave', 0, 28, 14],
  jubelt: ['cheer', 0, 30, 15], trotzt: ['trotz', 0, 28, 7], verlegen: ['verlegen', 0, 28, 8], tanzt: ['dance', 0, 40, 14], hockt: ['crouch', 0, 28, 8], putzt: ['brush', 0, 32, 13], zeigt: ['zeigen', 0, 26, 8],
};

async function vorspielen(m) { const TAKT = {}, takte = TAKT; // m: Mensch zum Vorspielen; schreibt je Bild eine Zeile mit den Matrizen aller Knochen
  const sk = m.netze[0].skeleton, n = sk.bones.length, gesamt = Object.values(SPIEL).reduce((s, x) => s + x[2], 0), d = new Float32Array(gesamt * n * 12), M = new THREE.Matrix4(), bühne = new THREE.Scene(); bühne.add(m.root); let zeile = 0, uhr = performance.now();
  const luft = async () => { if (performance.now() - uhr > (G.titleOn ? 12 : 5)) { await atmen(); uhr = performance.now(); } }; // im Spiel nur kleine Häppchen, damit nichts ruckelt
  const schreibe = () => { m.root.updateMatrixWorld(true); for (let i = 0; i < n; i++) { const e = M.multiplyMatrices(sk.bones[i].matrixWorld, sk.boneInverses[i]).elements, o = (zeile * n + i) * 12; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) d[o + r * 4 + c] = e[c * 4 + r]; } zeile++; };
  for (const [name, [haltung, v, bilder, takt, redet]] of Object.entries(SPIEL)) {
    m.talk = redet ? 1 : 0; TAKT[name] = { von: zeile, n: bilder, takt, kreis: !!v, v }; m.root.updateMatrixWorld(true); for (let k = 0; k < 70; k++) { m.animate(1 / 30, v, haltung); m.root.updateMatrixWorld(true); await luft(); }
    if (v) { // genau ein Doppelschritt, Bilder gleichmäßig über die Phase verteilt
      let k = 0, alt = m.phase, i = 0; while (m.phase >= alt && i++ < 900) { alt = m.phase; m.animate(1 / 240, v, haltung); if (!(i % 8)) await luft(); } alt = -1; i = 0; while (k < bilder && i++ < 4000) { if (m.phase >= k / bilder && (k < bilder / 2 ? m.phase < .75 : true)) { schreibe(); k++; } m.animate(1 / 240, v, haltung); if (!(i % 8)) await luft(); } while (k++ < bilder) schreibe(); TAKT[name].weg = v / ((.8 + .22 * v) / Math.sqrt(m.s0)); // Meter je Doppelschritt
    } else for (let k = 0; k < bilder; k++) { schreibe(); const s = Math.max(1, Math.round(30 / takt)); for (let j = 0; j < s; j++) m.animate(1 / takt / s, 0, haltung); await luft(); }
    
  }
  bühne.remove(m.root); return { bild: alsBild(d, n, zeile), takt: takte };
}

// Das Vorspielen dauert auf dem Handy eine halbe Minute. Darum liegt das Ergebnis fertig in modelle/schueler.bin (werkzeuge/bewegungen.mjs schreibt es neu,
// nach jeder Änderung an SPIEL, js/mensch.js oder den Modellen). Fehlt die Datei oder passt sie nicht, wird vorgespielt.
// Aufbau, mit gzip gepackt: Länge des Kopfs (4 Byte), Kopf als JSON, dann je Gestalt die Matrizen als Unterschied zum vorigen Bild, erst alle unteren, dann alle oberen Bytes.
const DREH = 16000, ORT = 9000, KENNUNG = JSON.stringify(SPIEL);
export function packe(liste) { // [{ name, takt, d, n, zeilen }]
  const teile = liste.map(({ d, n }) => { const b = n * 12, N = d.length, q = new Int16Array(N), lo = new Uint8Array(N * 2); for (let i = 0; i < N; i++) q[i] = Math.round(clamp(d[i] * (i % 4 === 3 ? ORT : DREH), -32767, 32767)); let k = 0; for (let j = 0; j < b; j++) for (let i = j; i < N; i += b) { const x = (q[i] - (i >= b ? q[i - b] : 0)) << 16 >> 16, z = (x << 1 ^ x >> 15) & 65535; lo[k] = z & 255; lo[N + k++] = z >> 8; } return lo; });
  const kopf = new TextEncoder().encode(JSON.stringify({ kennung: KENNUNG, liste: liste.map(({ name, takt, n, zeilen }) => ({ name, takt, n, zeilen })) })), aus = new Uint8Array(4 + kopf.length + teile.reduce((s, t) => s + t.length, 0)); new DataView(aus.buffer).setUint32(0, kopf.length, true); aus.set(kopf, 4); let o = 4 + kopf.length; for (const t of teile) { aus.set(t, o); o += t.length; } return aus;
}
async function bewegungen() {
  if (globalThis.OHNE_VORAB || typeof DecompressionStream === 'undefined') return null;
  try {
    const a = await fetch(new URL('../modelle/schueler.bin', import.meta.url)); if (!a.ok) throw Error(a.status); const roh = new Uint8Array(await new Response(a.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), l = new DataView(roh.buffer).getUint32(0, true), K = JSON.parse(new TextDecoder().decode(roh.subarray(4, 4 + l))); if (K.kennung !== KENNUNG) throw Error('veraltet'); let o = 4 + l; const aus = {};
    for (const { name, takt, n, zeilen } of K.liste) { const b = n * 12, N = b * zeilen, d = new Float32Array(N); let k = 0; for (let j = 0; j < b; j++) { let w = 0; const f = 1 / (j % 4 === 3 ? ORT : DREH); for (let i = j; i < N; i += b) { const z = roh[o + k] | roh[o + N + k] << 8; k++; w = (w + (z >>> 1 ^ -(z & 1))) << 16 >> 16; d[i] = w * f; } } o += N * 2; aus[name] = { bild: alsBild(d, n, zeilen), takt }; await warte(); } return aus;
  } catch (e) { console.warn('Schüler: Bewegungen werden vorgespielt', e?.message || e); return null; }
}
export const alsBild = (d, n, zeilen) => { const t = new THREE.DataTexture(d, n * 3, zeilen, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };

// --- Netz und Farbmaske: Rot = Haar, Grün = Oberteil, Blau = Hose, Alpha = Haut
export function huelle(netz) {
  const g = netz.geometry, a = g.attributes, n = a.position.count, o = new THREE.InstancedBufferGeometry(), ge = new Float32Array(n * 4), w = new THREE.Vector4(); for (let i = 0; i < n; i++) { w.fromBufferAttribute(a.skinWeight, i); const l = [w.x, w.y, w.z, w.w], s = l[0] + l[1] + l[2] + l[3] || 1; for (let j = 0; j < 4; j++) ge[i * 4 + j] = l[j] / s; }
  o.setAttribute('position', a.position); o.setAttribute('normal', a.normal); o.setAttribute('uv', a.uv); o.setAttribute('aKn', new THREE.BufferAttribute(new Uint8Array(a.skinIndex.array), 4)); o.setAttribute('aGe', new THREE.BufferAttribute(ge, 4)); o.setIndex(g.index); o.boundingSphere = new THREE.Sphere(V(), 1e4); return o;
}
const lin = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }, hell = c => c[0] * .2126 + c[1] * .7152 + c[2] * .0722, L8 = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c < .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }), stufe = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function macheMaske(netz, kopfAb, gesicht, ab) { // kopfAb: Höhe des Kinns; gesicht(x, y, z): liegt der Punkt im Gesicht? Dort bleiben Augen und Brauen, wie sie sind
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d', { willReadFrequently: true }), g = netz.geometry, uv = g.attributes.uv, P = g.attributes.position, I = g.index.array; x.drawImage(netz.material.map.image, 0, 0, N, N); const roh = x.getImageData(0, 0, N, N).data;
  x.fillStyle = '#000'; x.fillRect(0, 0, N, N); x.lineWidth = 3; for (const B of [1, 2]) { x.fillStyle = x.strokeStyle = B === 1 ? 'rgb(120,0,0)' : 'rgb(240,0,0)'; for (let t = 0; t < I.length; t += 3) { let X = 0, Y = 0, Z = 0; for (let j = 0; j < 3; j++) { X += P.getX(I[t + j]) / 3; Y += P.getY(I[t + j]) / 3; Z += P.getZ(I[t + j]) / 3; } if ((Y < kopfAb ? 0 : gesicht(X, Y, Z) ? 2 : 1) !== B) continue; x.beginPath(); for (let j = 0; j < 3; j++) x[j ? 'lineTo' : 'moveTo'](uv.getX(I[t + j]) * N, uv.getY(I[t + j]) * N); x.closePath(); x.fill(); x.stroke(); } }
  const ber = x.getImageData(0, 0, N, N).data, aus = new Uint8Array(N * N * 4), sum = [0, 0, 0], zahl = [0, 0, 0];
  for (let i = 0; i < N * N; i++) { const o = i * 4, r = L8[roh[o]], q = L8[roh[o + 1]], b = L8[roh[o + 2]], L = r * .2126 + q * .7152 + b * .0722, B = ber[o] < 60 ? 0 : ber[o] < 180 ? 1 : 2, gr = stufe(.12, .4, (q - Math.max(r, b)) / (q + .01)), bl = B ? 0 : stufe(.12, .4, (b - Math.max(r, q)) / (b + .01)), warm = stufe(.1, .3, (r - b) / (r + .03)) * stufe(.03, .12, r), ha = B === 1 ? (1 - gr) * (1 - stufe(ab[0], ab[1], r)) : 0, W = [ha, gr, bl]; for (let k = 0; k < 3; k++) if (W[k] > .9) { sum[k] += L; zahl[k]++; } aus[o] = ha * 255; aus[o + 1] = gr * 255; aus[o + 2] = bl * 255; aus[o + 3] = 255 * warm * (1 - gr) * (1 - bl) * (1 - ha); }
  const t = new THREE.DataTexture(aus, N, N); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return { t, mitte: sum.map((s, k) => Math.max(.004, s / (zahl[k] || 1))) };
}

// --- Zeichnen
export const KOPF_V = `uniform highp sampler2D uBild; attribute vec4 aKn, aGe, aLauf; varying float vSicht;
mat4 kn(float i, float z) { ivec2 p = ivec2(int(i + .5) * 3, int(z + .5)); vec4 a = texelFetch(uBild, p, 0), b = texelFetch(uBild, p + ivec2(1, 0), 0), c = texelFetch(uBild, p + ivec2(2, 0), 0); return mat4(a.x, b.x, c.x, 0., a.y, b.y, c.y, 0., a.z, b.z, c.z, 0., a.w, b.w, c.w, 1.); }
mat4 koerper() { mat4 m = aGe.x * (kn(aKn.x, aLauf.x) * (1. - aLauf.z) + kn(aKn.x, aLauf.y) * aLauf.z); if (aGe.y > .01) m += aGe.y * (kn(aKn.y, aLauf.x) * (1. - aLauf.z) + kn(aKn.y, aLauf.y) * aLauf.z); if (aGe.z > .01) m += aGe.z * (kn(aKn.z, aLauf.x) * (1. - aLauf.z) + kn(aKn.z, aLauf.y) * aLauf.z); if (aGe.w > .01) m += aGe.w * (kn(aKn.w, aLauf.x) * (1. - aLauf.z) + kn(aKn.w, aLauf.y) * aLauf.z); return m; }
`, MAX = 72;
function stoff(quelle, maske, bild) {
  const m = new THREE.MeshStandardMaterial({ map: quelle.map, roughness: .95, metalness: 0 }), u = { uBild: { value: bild }, uMaske: { value: maske.t }, uHell: { value: new THREE.Vector3(...maske.mitte) } };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + KOPF_V + 'attribute vec3 aHaar, aHaut, aOben, aBein; varying vec3 vHaar, vHaut, vOben, vBein;').replace('#include <beginnormal_vertex>', 'mat4 kM = koerper(); vec3 objectNormal = mat3(kM) * normal; vSicht = aLauf.w; vHaar = aHaar; vHaut = aHaut; vOben = aOben; vBein = aBein;').replace('#include <begin_vertex>', 'vec3 transformed = (kM * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uMaske; uniform vec3 uHell; varying float vSicht; varying vec3 vHaar, vHaut, vOben, vBein; vec3 faerbe(vec3 c, vec3 z, float h) { return z * clamp(pow(dot(c, vec3(.2126, .7152, .0722)) / h, .85), 0., 2.6); }')
      .replace('#include <map_fragment>', `if (vSicht < .99 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))) >= vSicht) discard;
#include <map_fragment>
vec4 kF = texture2D(uMaske, vMapUv); vec3 k0 = diffuseColor.rgb, k1 = k0 * mix(vec3(1.), vHaut, kF.a); if (vHaar.x >= 0.) k1 = mix(k1, faerbe(k0, vHaar, uHell.x), kF.r); k1 = mix(k1, faerbe(k0, vOben, uHell.y), kF.g); diffuseColor.rgb = mix(k1, faerbe(k0, vBein, uHell.z), kF.b);`); };
  m.customProgramCacheKey = () => 'schueler'; return m;
}
export const schattenStoff = bild => { const t = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); t.onBeforeCompile = s => { s.uniforms.uBild = { value: bild }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + KOPF_V).replace('#include <begin_vertex>', 'vec3 transformed = aLauf.w < .5 ? vec3(0., -90., 0.) : (koerper() * vec4(position, 1.)).xyz;'); }; t.customProgramCacheKey = () => 'schuelerSchatten'; return t; };

const netze = [], nahe = [], ferne = []; // je Gestalt ein feines Netz und eines für die Ferne
function netz(geo, mat, bild) {
  const m = new THREE.InstancedMesh(geo, mat, MAX); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (const [n, z] of [['aLauf', 4], ['aHaar', 3], ['aHaut', 3], ['aOben', 3], ['aBein', 3]]) { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * z), z); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, a); }
  m.name = 'schueler'; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.customDepthMaterial = schattenStoff(bild); m.count = 0; m.visible = false; m.nah = 0; let voll = 0; m.onBeforeShadow = () => { voll = m.count; m.count = m.nah; }; m.onAfterShadow = () => { m.count = voll; }; G.scene.add(m); return m;
}

let fertig = false; export const bereit = () => fertig;
export async function bauen() {
  if (fertig || bauen.lauf) return bauen.lauf; return bauen.lauf = (async () => {
    const beginn = performance.now(), [fertige] = await Promise.all([bewegungen(), figuren.laden(GESTALT.map(g => g.name))]); _pruef.vorab = !!fertige; const da = GESTALT.filter(g => figuren.roh[g.name]); if (da.length < GESTALT.length) return;
    for (const g of GESTALT) { const m = machMensch(g.name, { male: !!g.junge }), q = m && m.netze.find(o => o.name === 'koerper'), w = m && m.netze.find(o => o.name === 'koerper_fern'); if (!q) return; const { bild, takt } = fertige?.[g.name] || await vorspielen(m); g.takt = takt; g.bild = bild; const ort = n => v1.setFromMatrixPosition(q.skeleton.boneInverses[q.skeleton.bones.findIndex(b => b.name === n)]).negate().clone(), kopf = ort('head'), box = (q.geometry.computeBoundingBox(), q.geometry.boundingBox), hoch = box.max.y; g.hoch = hoch; await warte();
      const mk = macheMaske(q, kopf.y - .01 * hoch, (x, y, z) => Math.abs(x) < .052 * hoch && z > kopf.z + .035 * hoch && y < g.stirn * hoch, g.ab); g.haarMitte = mk.mitte[0]; await warte(); const st = stoff(q.material, mk, bild); nahe.push(netz(huelle(q), st, bild)); ferne.push(netz(huelle(w || q), st, bild)); netze.push(nahe.at(-1), ferne.at(-1)); for (const o of m.netze) o.skeleton.dispose(); await warte(); }
    fertig = true; _pruef.dauer = performance.now() - beginn;
  })().catch(e => console.warn('Schüler', e?.message || e));
}

// --- Wer sie sind. Dieselbe Nummer ergibt immer dieselbe Person.
const c3 = h => lin(h), leute = [];
const REIHE = [0, 3, 1, 2, 3, 0, 4, 2, 3, 1, 0]; // so stehen in einer Gruppe verschiedene Leute beisammen
function person(nr) {
  const r = zufall(nr * 7919 + 13), w = l => l[r() * l.length | 0], ge = REIHE[nr % REIHE.length], g = GESTALT[ge], klein = r(), h = w(g.haar);
  return { nr, junge: g.junge, ge, haut: c3(w(g.haut)), haar: h ? c3(h) : [-1, 0, 0], oben: c3(w(OBEN)), bein: c3(w(BEIN)), gr: klein < .3 ? .86 + r() * .05 : .96 + r() * .08, br: .97 + r() * .08, x: 0, y: 0, z: 0, yaw: 0, clip: 'steht', t: r() * 50, alt: 0, misch: 1, sicht: 0, soll: 0, v: 0, ox: 0, oz: 0 };
}

// --- Wo sie sind. Gruppen: [x, z, Zahl, Halbmesser, Art, Blick]; ph: Tageszeiten
const GRUPPEN = [
  { ph: [0], wo: [[-8.5, -27.5, 4, .85, 'kreis'], [8.6, -25.8, 3, .8, 'kreis'], [15.6, -24.6, 4, .85, 'kreis'], [-15.4, -26, 3, .8, 'kreis'], [-20, -30, 2, .5, 'bank', 0], [-4.6, -30.6, 2, .7, 'kreis'], [-23.5, -14.2, 3, .8, 'kreis'], [-24.4, -1.6, 2, .7, 'kreis'], [-10.4, 5.6, 3, .8, 'kreis'], [3.4, -1.5, 2, .5, 'bank', 1.95], [27.4, .9, 2, .7, 'kreis']] },
  { ph: [1], wo: [[6.4, 14.8, 4, .9, 'kreis'], [10.6, 20, 3, .8, 'kreis'], [5.4, 24, 4, 1.05, 'wiese'], [-6, 21.8, 3, .8, 'kreis'], [5, 4.4, 3, .8, 'kreis'], [-5.2, 3.6, 3, .8, 'kreis'], [14.6, 14.4, 2, .7, 'kreis'], [4.6, -14.8, 3, .8, 'kreis'], [-6.2, -17.4, 4, .9, 'kreis'], [-9.6, 7.2, 4, .85, 'kreis'], [9.8, 9.8, 3, .8, 'kreis'], [-11.5, -10.6, 5, 1.05, 'wiese'], [12.6, -13.6, 4, 1, 'wiese'], [-7.4, 15.6, 4, 1.05, 'wiese'], [-3.4, -1.5, 2, .5, 'bank', -1.95], [3.4, -1.5, 2, .5, 'bank', 1.95], [20, -30, 2, .5, 'bank', 0], [-8.8, -25.4, 3, .8, 'kreis'], [7.4, -21.6, 3, .8, 'kreis'], [-23.4, -14.4, 3, .8, 'kreis'], [27.6, 1.2, 3, .8, 'kreis'], [33.2, 18.5, 3, .6, 'zaun', 0], [43.5, 18.5, 3, .6, 'zaun', 0], [17.6, 7.4, 2, .7, 'kreis']] },
  { ph: [2], wo: [[-23.6, -13.4, 3, .8, 'kreis'], [-24.2, -1.4, 2, .7, 'kreis'], [-3.4, -1.5, 2, .5, 'bank', -1.95], [8.9, 10.6, 3, .8, 'kreis'], [-9.4, 6.4, 3, .8, 'kreis'], [-10.6, -11.2, 3, 1, 'wiese'], [26.8, 1.4, 2, .7, 'kreis']] },
];
// Anlässe der Geschichte: Dann stehen alle beisammen, statt über den Hof zu laufen
const bogen = (cx, cz, r, von, bis, n, clips, reihen = 1) => { const l = []; for (let q = 0; q < reihen; q++) for (let k = 0; k < n; k++) { const a = lerp(von, bis, (k + (q % 2) * .5 + .25) / n), R = r + q * 1.05 + (k * 37 % 5) * .07; l.push({ x: cx + Math.sin(a) * R, z: cz + Math.cos(a) * R, yaw: a + PI, clip: clips[(k * 5 + q * 3) % clips.length] }); } return l; };
const ANLASS = {
  brett: () => bogen(7.8, -4.4, 6.2, -1.15, 1.2, 9, ['steht', 'wartet', 'steht', 'trotzt'], 3), // das Schwarze Brett
  runde: () => bogen(0, 7.4, 8.4, -1.5, 1.5, 12, ['steht', 'wartet', 'steht', 'trotzt'], 2),
  fest: () => { const f = ['redet', 'lacht', 'wartet', 'jubelt', 'steht', 'redet'], l = [...bogen(0, 7.4, 11.2, -1.7, 1.7, 11, f), ...bogen(0, 0, 9.6, 2.1, 4.3, 12, f)]; [[-9.4, 9.6], [-7, 15.4], [-2.4, 17.2], [3.6, 16.8], [8.4, 15.6], [10.6, 10.4], [-10.8, 4.2], [-6.4, -6.6], [6.2, -7.6], [9.8, -1.6]].forEach(([x, z], i) => { const t = i * 3.1; for (const s of [0, 1]) l.push({ x, z, yaw: s * PI, clip: 'tanzt', paar: [x, z, s, i], t }); }); return l; },
};
const KN = { heim: [-29.2, -8], a: [-17.5, -6], w: [-8.6, -1], n: [0, -10], ne: [11.6, -9.6], o: [15.4, -1.2], s: [1.6, 9.6], sw: [-7.4, 8.6], m: [0, -20], schule: [0, -33.4], stall: [28.8, -.6], tor: [22.6, 11.8], sued: [0, 23], tiefsued: [.4, 34] };
const WEG = [['heim', 'a'], ['a', 'w'], ['w', 'n'], ['w', 'sw'], ['sw', 's'], ['n', 'ne'], ['ne', 'o'], ['o', 's'], ['n', 'm'], ['m', 'schule'], ['o', 'stall'], ['o', 'tor'], ['s', 'sued'], ['sued', 'tiefsued'], ['stall', 'tor']], NACHBAR = {}; for (const [a, b] of WEG) { (NACHBAR[a] ||= []).push(b); (NACHBAR[b] ||= []).push(a); }
const ENDE = { 0: ['heim', 'schule', 'schule', 'stall'], 1: ['heim', 'schule', 'stall', 'tor', 'tiefsued'], 2: ['heim', 'heim', 'stall', 'schule'] }, TUER = new Set(['heim', 'schule']);
function route(a, b) { const vor = { [a]: null }, q = [a]; while (q.length) { const k = q.shift(); if (k === b) break; for (const n of NACHBAR[k]) if (!(n in vor)) { vor[n] = k; q.push(n); } } const l = []; for (let k = b; k; k = vor[k]) l.unshift(k); return l; }
const LAEUFER = { 0: 18, 1: 20, 2: 7 };
let phase = -1; const extra = {}; // extra: von Szenen gestellte Leute (Tribüne, Fest)

const frei = (p, r) => { const x = p.x, z = p.z; collide(p, r); return Math.hypot(p.x - x, p.z - z) < .03; };
function verteile(ph) {
  phase = ph; leute.length = 0; let nr = 1; if (ANLASS[ph]) { ANLASS[ph]().forEach((o, i) => { const p = person(i + 5); Object.assign(p, o, { anlass: true }); p.ruhe = p.clip; if (!p.paar) collide(p, .28); p.y = ground(p.x, p.z); leute.push(p); }); return; } const g = GRUPPEN.find(g => g.ph.includes(ph)); if (!g) return; const plaetze = g.wo; plaetze.forEach(([x, z, n, r, art, blick = 0], gi) => { const dreh = gi * 1.7; for (let k = 0; k < n; k++) {
    const p = person(nr++ + ph * 3), a = dreh + k / n * PI * 2 + (k % 2) * .15; p.gruppe = gi; p.art = art; p.redeT = zuf(1, 6); p.mitte = [x, z]; if (art === 'bank') { const s = (k - (n - 1) / 2) * .78; p.x = x + Math.cos(blick) * s; p.z = z - Math.sin(blick) * s; p.yaw = blick; p.clip = k ? 'erzaehlt' : 'sitzt'; } else if (art === 'zaun') { p.x = x + (k - (n - 1) / 2) * .8; p.z = z; p.yaw = blick; } else { p.x = x + Math.sin(a) * r; p.z = z + Math.cos(a) * r; p.yaw = a + PI + zuf(-.12, .12); }
    if (art !== 'bank' && art !== 'zaun') collide(p, .28); p.y = ground(p.x, p.z) + (art === 'bank' ? .04 : 0); p.clip = art === 'wiese' ? 'boden' : art === 'bank' ? p.clip : art === 'zaun' ? eins(['steht', 'trotzt', 'wartet']) : eins(['steht', 'wartet', 'steht', 'trotzt']); p.ruhe = p.clip; leute.push(p); } });
  for (let k = 0; k < LAEUFER[ph]; k++) { const p = person(100 + k + ph * 3), L = leute[leute.length - 1]; p.laeufer = true; if (k % 3 === 1 && L?.laeufer && !L.mit) { p.mit = L; p.seite = .72; } else { p.seite = zuf(-.9, .9); neuerWeg(p, true); } leute.push(p); }
}
function neuerWeg(p, irgendwo) {
  const ende = ENDE[phase], a = p.am || eins(ende), b = eins(ende.filter(e => e !== a)); p.weg = route(a, b); p.i = 1; p.am = b; p.eilig = Math.random() < (phase ? .06 : .13); p.tempo = p.eilig ? 3.9 : zuf(1.12, 1.45); const [x, z] = KN[a]; p.x = x + p.seite * .6; p.z = z + zuf(-.4, .4);
  if (irgendwo) { const i = 1 + (Math.random() * (p.weg.length - 1) | 0), A = KN[p.weg[i - 1]], B = KN[p.weg[i]], t = Math.random(); p.i = i; p.x = lerp(A[0], B[0], t); p.z = lerp(A[1], B[1], t); p.yaw = Math.atan2(B[0] - A[0], B[1] - A[1]); } p.pause = 0; p.zu = false;
}
const takte = p => GESTALT[p.ge].takt, spiele = (p, c) => { if (p.clip === c) return; p.alt = zeile(p)[0]; p.misch = 0; p.clip = c; if (!takte(p)[c].kreis) p.t = Math.random() * 9; };
function zeile(p) { const c = takte(p)[p.clip]; if (c.kreis) { const f = (p.t % 1 + 1) % 1 * c.n, a = Math.floor(f) % c.n; return [c.von + a, c.von + (a + 1) % c.n, f - Math.floor(f)]; } const L = c.n - 1; let f = p.t * c.takt % (2 * L); if (f > L) f = 2 * L - f; const a = Math.min(L - 1, Math.floor(f)); return [c.von + a, c.von + a + 1, f - a]; }

function laufe(p, dt) {
  if (p.mit) { const L = p.mit, w = L.yaw, x = L.x + Math.cos(w) * p.seite, z = L.z - Math.sin(w) * p.seite, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); if (d > 6) { p.x = x; p.z = z; } const v = L.v ? clamp(L.v + (d - .1) * 1.2, .6, 4.4) : d > .35 ? 1.2 : 0; if (v && d > .02) { const s = Math.min(d, v * dt); p.x += dx / d * s; p.z += dz / d * s; if (L.v) p.yaw += angDiff(p.yaw, L.yaw) * Math.min(1, dt * 6); else p.yaw += angDiff(p.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 6); } p.v = v; p.zu = L.zu; if (!v && !L.v) p.yaw += angDiff(p.yaw, Math.atan2(L.x - p.x, L.z - p.z)) * Math.min(1, dt * 3); collide(p, .25); return; }
  if (p.pause > 0) { p.v = 0; if ((p.pause -= dt) <= 0) { neuerWegVon(p); } return; } const K = KN[p.weg[p.i]], x = K[0] + p.seite * (TUER.has(p.weg[p.i]) ? .4 : 1), z = K[1] + p.seite * .5, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
  if (d < .5) { if (++p.i >= p.weg.length) { p.v = 0; if (TUER.has(p.am)) { p.zu = true; p.pause = zuf(3, 14); } else p.pause = zuf(5, 14); p.i = p.weg.length - 1; } return; }
  let v = p.tempo; const pl = G.player, H = G.horse; for (const o of [pl.pos, H.pos]) { const ex = o.x - p.x, ez = o.z - p.z, e = Math.hypot(ex, ez), vor = (ex * Math.sin(p.yaw) + ez * Math.cos(p.yaw)); if (e < 1.9 && vor > 0) { const s = ex * Math.cos(p.yaw) - ez * Math.sin(p.yaw) > 0 ? -1 : 1; p.x += Math.cos(p.yaw) * s * dt * .9; p.z -= Math.sin(p.yaw) * s * dt * .9; if (e < 1.1) v = 0; } }
  p.yaw += angDiff(p.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 4.5); p.v = v; p.x += Math.sin(p.yaw) * v * dt; p.z += Math.cos(p.yaw) * v * dt; collide(p, .28);
}
function neuerWegVon(p) { const war = p.am, x = p.x, z = p.z, kam = p.zu; neuerWeg(p); p.zu = false; if (!kam && !TUER.has(war)) { p.x = x; p.z = z; } else p.sicht = 0; }

function feiern(p, dt) {
  if (p.paar) { const [x, z, s, i] = p.paar, a = (p.dreh = (p.dreh ?? i) + dt * .5) + s * PI; p.x = x + Math.sin(a) * .39; p.z = z + Math.cos(a) * .39; p.yaw = a + PI; return; }
  if ((p.redeT = (p.redeT ?? zuf(2, 9)) - dt) < 0) { p.redeT = zuf(4, 10); spiele(p, phase === 'fest' ? eins(['redet', 'lacht', 'wartet', 'jubelt', 'steht', 'winkt']) : p.ruhe); }
}
// Gespräche: In jeder Gruppe redet einer, die anderen hören zu, manchmal lachen alle
const kreise = {}; function reden(p, dt) {
  if (p.art === 'bank' || p.art === 'zaun') { if ((p.redeT -= dt) < 0) { p.redeT = zuf(6, 14); spiele(p, p.art === 'bank' ? eins(['sitzt', 'sitzt', 'erzaehlt']) : eins(['steht', 'trotzt', 'wartet', 'zeigt', 'redet'])); } return; } if (p.art === 'wiese') return;
  const g = kreise[p.gruppe] ||= { t: 0, wer: 0, lacht: 0 }; if (g.bild !== takt) { g.bild = takt; if ((g.t -= dt) < 0) { g.t = zuf(4, 8); g.wer = Math.random() * 5 | 0; g.lacht = Math.random() < .22; } }
  if ((p.redeT -= dt) > 0) return; p.redeT = zuf(.6, 1.6); const l = leute.filter(o => o.gruppe === p.gruppe && !o.laeufer), ich = l.indexOf(p) === g.wer % l.length; spiele(p, g.lacht ? 'lacht' : ich ? 'redet' : p.clip === 'redet' || p.clip === 'lacht' ? p.ruhe = eins(['steht', 'wartet', 'steht', 'trotzt', 'handy']) : p.ruhe);
}

// --- Darf man sie sehen? Weich beim Spielen, sofort beim Kameraschnitt.
let anlass = () => null, still = () => false, ziel = () => null, takt = 0, letzteK = V(), letzterShot = null; export const haken = { set anlass(f) { anlass = f; }, set still(f) { still = f; }, set ziel(f) { ziel = f; } };
function darf(p, cam, shot, z) {
  if (p.zu) return 0; const dk = Math.hypot(p.x - cam.x, p.z - cam.z); if (dk > 85) return 0; const pl = G.player.pos, dp = Math.hypot(p.x - pl.x, p.z - pl.z); if (!shot) { if (dk < 2.4 || dp < 1.5 && p.sicht < .4) return 0; /* niemand taucht direkt neben Merle auf */ if (z && !p.laeufer && Math.hypot(p.x - z.x, p.z - z.z) < 3) return 0; for (const n of Object.values(G.npcs)) if (n.here && !p.laeufer && Math.hypot(n.pos.x - p.x, n.pos.z - p.z) < 1.1) return 0; return 1; }
  if (p.anlass) { if (dk < 2.6 || dp < 1.8) return 0; for (const n of Object.values(G.npcs)) if (n.here && Math.hypot(n.pos.x - p.x, n.pos.z - p.z) < 1.1) return 0; const dx = shot.look.x - cam.x, dz = shot.look.z - cam.z, l2 = dx * dx + dz * dz || 1, q = clamp(((p.x - cam.x) * dx + (p.z - cam.z) * dz) / l2, 0, .85); return Math.hypot(p.x - cam.x - dx * q, p.z - cam.z - dz * q) < .9 ? 0 : 1; }
  if (dk < 4.5 || dp < 3.4) return 0; if (cam.y - p.y > 2.8) return 1; /* von oben verdeckt niemand etwas */ const dx = shot.look.x - cam.x, dz = shot.look.z - cam.z, l2 = dx * dx + dz * dz || 1, q = clamp(((p.x - cam.x) * dx + (p.z - cam.z) * dz) / l2, 0, 1.25); if (Math.hypot(p.x - cam.x - dx * q, p.z - cam.z - dz * q) < 1.5) return 0; for (const n of Object.values(G.npcs)) if (n.here && Math.hypot(n.pos.x - p.x, n.pos.z - p.z) < 1.8) return 0; return 1;
}
const fr = new THREE.Frustum(), PM = new THREE.Matrix4(), kugel = new THREE.Sphere(V(), 1.15), M = new THREE.Matrix4(), q1 = Q(), sk = V(), HOCH = new THREE.Vector3(0, 1, 0), sichtbar = [];
export function aufhoeren() { for (const m of netze) m.visible = false; }
export function update(dt) {
  if (!fertig) return; const ext = Object.values(extra).flat(), an = anlass(), ph = an || G.state.phase, aus = G.auto || G.titleOn || !an && (ph === 3 || G.rain > .15 || still()); if (aus && !ext.length) { if (leute.some(p => p.sicht)) for (const p of leute) p.sicht = 0; aufhoeren(); return; }
  for (const n in extra) if (extra[n].anker && !extra[n].anker.parent) delete extra[n]; if (ph !== phase && ph !== 3) verteile(ph); takt++; const cam = G.camera.position, shot = G.shot, schnitt = cam.distanceTo(letzteK) > 1.6 || shot !== letzterShot; letzteK.copy(cam); letzterShot = shot; const z = shot ? null : ziel(), pl = G.player, fern = Math.hypot(pl.pos.x, pl.pos.z) > 125;
  for (const m of netze) { m.count = m.nah = 0; } sichtbar.length = 0; G.camera.updateMatrixWorld(); fr.setFromProjectionMatrix(PM.multiplyMatrices(G.camera.projectionMatrix, G.camera.matrixWorldInverse));
  if (!aus && !fern) for (const p of leute) {
    if (p.anlass) feiern(p, dt); else if (p.laeufer) { laufe(p, dt); p.y = ground(p.x, p.z); spiele(p, p.v > 2.4 ? 'rennt' : p.v > .1 ? 'geht' : p.mit ? 'redet' : 'handy'); } else { reden(p, dt); weichen(p, dt); }
    p.soll = darf(p, cam, shot, z); if (schnitt) p.sicht = p.soll; else p.sicht = clamp(p.sicht + (p.soll ? dt : -dt) / .45);
    vorruecken(p, dt); if (p.sicht > .01) sehen(p, cam);
  }
  for (const p of ext) { p.sicht = 1; vorruecken(p, dt); sehen(p, cam); }
  sichtbar.sort((a, b) => a.weit - b.weit); const max = ext.length ? 60 : shot && cam.y > 4 ? (G.state.opt.low ? 30 : 56) : G.state.opt.low ? 10 : 28; for (let i = 0; i < sichtbar.length && i < max; i++) zeichne(sichtbar[i], i < (G.state.opt.low ? 4 : 9) && sichtbar[i].weit < 24, i < (G.state.opt.low ? 2 : 5));
  for (const m of netze) { m.visible = m.count > 0; if (!m.count) continue; m.instanceMatrix.needsUpdate = true; for (const n of ['aLauf', 'aHaar', 'aHaut', 'aOben', 'aBein']) m.geometry.attributes[n].needsUpdate = true; }
}
function vorruecken(p, dt) { const c = takte(p)[p.clip]; p.t += c.kreis ? dt * (p.v || c.v) / (c.weg * p.gr) : dt; if (p.misch < 1) p.misch = Math.min(1, p.misch + dt / .32); }
function sehen(p, cam) { kugel.center.set(p.x, p.y + .85, p.z); if (!fr.intersectsSphere(kugel)) { /* der Schatten kann noch ins Bild fallen */ if (Math.hypot(p.x - cam.x, p.z - cam.z) > 5) return; } p.weit = Math.hypot(p.x - cam.x, p.z - cam.z); sichtbar.push(p); }
function zeichne(p, schatten, fein) {
  let [a, b, m] = zeile(p); if (p.misch < 1) { b = m > .5 ? b : a; a = p.alt; m = p.misch * p.misch * (3 - 2 * p.misch); } M.compose(v1.set(p.x, p.y, p.z), q1.setFromAxisAngle(HOCH, p.yaw), sk.set(p.gr * p.br, p.gr, p.gr * p.br));
  { const n = (fein && p.weit < (G.state.opt.low ? 6.5 : 9) ? nahe : ferne)[p.ge], i = n.count++; if (i >= MAX) { n.count = MAX; return; } if (schatten) n.nah = n.count; n.setMatrixAt(i, M); const g = n.geometry.attributes; g.aLauf.setXYZW(i, a, b, m, p.sicht); g.aHaar.setXYZ(i, ...p.haar); g.aHaut.setXYZ(i, ...p.haut); g.aOben.setXYZ(i, ...p.oben); g.aBein.setXYZ(i, ...p.bein); }
}
// Wer herumsteht, macht einem Pferd Platz und kehrt danach zurück
function weichen(p, dt) { if (p.art === 'bank' || p.art === 'zaun') return; p.hx ??= p.x; p.hz ??= p.z; const H = G.horse.pos, r = G.player.mode === 'ride' ? 2 : 1.5, dx = p.x - H.x, dz = p.z - H.z, d = Math.hypot(dx, dz); let bx = 0, bz = 0; if (d < r) { bx = dx / (d || 1); bz = dz / (d || 1); } else { const ex = p.hx - p.x, ez = p.hz - p.z, e = Math.hypot(ex, ez), hd = Math.hypot(p.hx - H.x, p.hz - H.z); if (e > .06 && hd > r + .3) { bx = ex / e; bz = ez / e; } } if (!bx && !bz) { p.v = 0; if (p.clip === 'geht') spiele(p, p.ruhe); p.yaw += angDiff(p.yaw, Math.atan2(p.mitte[0] - p.x, p.mitte[1] - p.z)) * Math.min(1, dt * 3); return; } const v = d < r ? 2.2 : 1.2; p.v = v; p.x += bx * v * dt; p.z += bz * v * dt; collide(p, .28); p.y = ground(p.x, p.z); if (p.clip !== 'geht') spiele(p, 'geht'); p.yaw += angDiff(p.yaw, Math.atan2(bx, bz)) * Math.min(1, dt * 8); }
// Merle läuft um sie herum: main.js fragt nach den Nächsten
export const naheStehende = function* () { if (fertig) for (const p of leute) if (p.sicht > .5 && Math.abs(p.x - G.player.pos.x) < 1.5 && Math.abs(p.z - G.player.pos.z) < 1.5) yield p; };
// Einer, der gerade zu sehen und nah genug für einen Zuruf ist
export function rufer(von = 2, bis = 7.5) { const pl = G.player.pos, l = sichtbar.filter(p => { const d = Math.hypot(p.x - pl.x, p.z - pl.z); return p.sicht > .9 && !p.szene && d > von && d < bis; }); return l.length ? eins(l) : null; }
export const lebt = p => p.sicht > .5 && !p.zu;
// Für Szenen: stelle('tribuene', [{x, z, y, yaw, clip, nr}]) zeigt sie, stelle('tribuene') nimmt sie weg
export function stelle(name, liste, anker) { if (!liste || !fertig) { delete extra[name]; return false; } extra[name] = liste.map((o, i) => { const p = person(o.nr ?? 300 + i); return Object.assign(p, { szene: true, sicht: 1, y: o.y ?? ground(o.x, o.z), x: o.x, z: o.z, yaw: o.yaw || 0, clip: o.clip || 'steht' }, o.setze); }); extra[name].anker = anker; return true; }
export const _pruef = { leute, KN, GRUPPEN, GESTALT, person, netze, verteile };
