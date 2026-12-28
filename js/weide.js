// Die Weiden: rund dreißig weitere Pferde, die grasen, umhergehen und an den Zaun kommen, wenn Merle davorsteht. Reine Zierde, die Geschichte weiß nichts davon.
// Gezeichnet wie die Mitschüler: js/pferd.js spielt jede Bewegung einmal vor, die Knochen landen als Bild auf der Grafikkarte. Drei Fassungen je nach Entfernung,
// je ein Zeichenaufruf. Die Fellfarbe rechnet derselbe Schattierer wie bei den großen Pferden, nur aus einer Farbtafel.
import * as THREE from 'three';
import { G } from './ctx.js';
import { machPferd, FELL } from './pferd.js';
import * as figuren from './figuren.js';
import { COATS } from './models.js';
import { ground, collide, WEIDEN } from './world.js';
import { clamp, angDiff, rng } from './geo.js';
import { KOPF_V, huelle, schattenStoff, alsBild } from './schueler.js';

const V = () => new THREE.Vector3(), PI = Math.PI, zuf = (a, b) => a + Math.random() * (b - a), MAX = 40, FARBEN = ['fuchs', 'brauner', 'rappe', 'schimmel', 'schecke', 'palomino', 'dunkelfuchs', 'grau'];
const TON = { ...COATS, dunkelfuchs: { ...COATS.fuchs, body: '#7a3a22', leg: '#6b3220', belly: '#8a472c', mane: '#7d452a', mane2: '#5a3020', sock: '#6b3220', blaze: true }, grau: { ...COATS.schimmel, body: '#a9a6ab', belly: '#c4c1c4', leg: '#6c6870', sock: '#59555c', mane: '#d8d5d8', mane2: '#8e8a92' } };
const SPIEL = { frisst: [0, 1, 48, 8], steht: [0, 0, 64, 8], geht: [1.15, 0, 24] }; // Tempo, grast, Bilder, Bilder je Sekunde
const herde = [], netze = []; let takt = null, fertig = false; export const bereit = () => fertig, _pruef = { herde, netze };

async function vorspielen(h, haut) {
  const sk = haut.skeleton, n = sk.bones.length, zeilen = Object.values(SPIEL).reduce((s, x) => s + x[2], 0), d = new Float32Array(zeilen * n * 12), M = new THREE.Matrix4(), T = {}; let z = 0, uhr = performance.now();
  const luft = async () => { if (performance.now() - uhr > (G.titleOn ? 12 : 5)) { await new Promise(r => G.titleOn || document.hidden ? setTimeout(r, 0) : requestAnimationFrame(() => setTimeout(r, 0))); uhr = performance.now(); } };
  const schreibe = () => { h.root.updateMatrixWorld(true); for (let i = 0; i < n; i++) { const e = M.multiplyMatrices(sk.bones[i].matrixWorld, sk.boneInverses[i]).elements, o = (z * n + i) * 12; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) d[o + r * 4 + c] = e[c * 4 + r]; } z++; };
  for (const [name, [v, gras, bilder, bps]] of Object.entries(SPIEL)) {
    T[name] = { von: z, n: bilder, takt: bps, kreis: !!v }; for (let k = 0; k < 90; k++) { h.animate(1 / 20, v, 0, 0, gras); await luft(); }
    if (v) { const TAU = PI * 2, p0 = h.phase; h.animate(1 / 240, v); const je = (h.phase - p0) * 240, dauer = TAU / je; T[name].weg = v * dauer; for (let k = 0; k < bilder; k++) { schreibe(); for (let j = 0; j < 6; j++) h.animate(dauer / bilder / 6, v); await luft(); } }
    else for (let k = 0; k < bilder; k++) { schreibe(); for (let j = 0; j < 3; j++) h.animate(1 / bps / 3, 0, 0, 0, gras); await luft(); }
  }
  return { bild: alsBild(d, n, z), T };
}

function stoff(V0, bild) {
  const pal = FARBEN.flatMap(f => { const c = TON[f]; return [c.body, c.belly, c.leg, c.sock, c.muzzle, c.mane, c.mane2].map(x => { const k = new THREE.Color(x); return new THREE.Vector4(k.r, k.g, k.b, 0); }).map((v, i) => { v.w = i === 0 ? +!!c.blaze : i === 1 ? +(c.pat === 'schecke') : 0; return v; }); });
  const m = new THREE.MeshStandardMaterial({ map: V0.map, roughness: .78, metalness: 0 }), u = { uBild: { value: bild }, uMaske: { value: V0.maske }, uPal: { value: pal } };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + KOPF_V + 'attribute float aFell; flat varying int vFell; varying vec3 vR; varying vec3 vRN;').replace('#include <beginnormal_vertex>', 'mat4 kM = koerper(); vec3 objectNormal = mat3(kM) * normal; vSicht = aLauf.w; vFell = int(aFell + .5) * 7; vR = position; vRN = normal;').replace('#include <begin_vertex>', 'vec3 transformed = (kM * vec4(position, 1.)).xyz;');
    const kopf = FELL.kopf.replace(/uniform vec3 [^;]*;/, `uniform vec4 uPal[${pal.length}]; flat varying int vFell; varying float vSicht;`).replace(/uniform float [^;]*;/, '').replace(/uniform vec2 [^;]*;/, '');
    const farbe = `if (vSicht < .99 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))) >= vSicht) discard;
{ vec3 cFell = uPal[vFell].rgb, cBauch = uPal[vFell + 1].rgb, cBein = uPal[vFell + 2].rgb, cSocke = uPal[vFell + 3].rgb, cMaul = uPal[vFell + 4].rgb, cLang = uPal[vFell + 5].rgb, cLang2 = uPal[vFell + 6].rgb, cStrich = vec3(.1); float uBlesse = uPal[vFell].a, uSchecke = uPal[vFell + 1].a, uFalbe = 0., uDreck = 0.; vec2 uLid = vec2(0.);
${FELL.farbe} }`;
    s.fragmentShader = kopf + s.fragmentShader.replace('#include <map_fragment>', farbe); };
  m.customProgramCacheKey = () => 'weide'; return m;
}
function netz(geo, mat, bild) {
  const m = new THREE.InstancedMesh(geo, mat, MAX); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (const [n, z] of [['aLauf', 4], ['aFell', 1]]) { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * z), z); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, a); }
  m.name = 'weide'; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.customDepthMaterial = schattenStoff(bild); m.count = 0; m.visible = false; m.nah = 0; let voll = 0; m.onBeforeShadow = () => { voll = m.count; m.count = m.nah; }; m.onAfterShadow = () => { m.count = voll; }; G.scene.add(m); netze.push(m); return m;
}
export async function bauen() {
  if (bauen.lauf) return bauen.lauf; return bauen.lauf = (async () => {
    await figuren.laden(['pferd_fern', 'pferd_weit']); if (!figuren.roh.pferd_fern || !figuren.roh.pferd_weit) return; const h = machPferd('brauner', { bare: true, fern: true }); if (!h) return; let haut; h.root.traverse(o => { if (o.isSkinnedMesh && !haut) haut = o; }); const bild = await vorspielen(h, haut), st = stoff({ map: h.mat.map, maske: h.mat.userData.u.uMaske.value }, bild.bild), namen = haut.skeleton.bones.map(b => b.name); takt = bild.T;
    netz(huelle(haut), st, bild.bild); for (const n of ['weit', 'winzig']) { let q; figuren.roh.pferd_weit.scene.traverse(o => { if (o.isSkinnedMesh && o.name === n) q = o; }); const g = q.geometry, tausch = q.skeleton.bones.map(b => namen.indexOf(b.name)); if (tausch.includes(-1)) throw Error('Knochen'); const I = g.attributes.skinIndex; for (let i = 0; i < I.count; i++) for (let k = 0; k < 4; k++) I.setComponent(i, k, tausch[I.getComponent(i, k)]); netz(huelle(q), st, bild.bild); }
    haut.skeleton.dispose(); let nr = 0; for (const [i, W] of WEIDEN.entries()) for (let k = 0; k < W.n; k++) { const r = rng(nr * 97 + 11), p = { nr, w: W, i, fell: (nr * 5 + (nr >> 3)) % FARBEN.length, gr: .93 + r() * .13, br: .96 + r() * .08, yaw: r() * PI * 2, clip: r() < .7 ? 'frisst' : 'steht', t: r() * 40, alt: 0, misch: 1, warte: 3 + r() * 22, sicht: 0, v: 0, x: 0, z: 0 }; nr++; for (let v = 0; v < 40; v++) { ort(p, r); if (herde.every(o => o.w !== W || Math.hypot(o.x - p.x, o.z - p.z) > 3.4)) break; } p.y = ground(p.x, p.z); herde.push(p); }
    fertig = true;
  })().catch(e => console.warn('Weide', e?.message || e));
}
const ort = (p, r = Math.random) => { const [x, z, w, d] = p.w.platz; for (let k = 0; k < 9; k++) { p.x = x + (r() - .5) * (w - 3.6); p.z = z + (r() - .5) * (d - 3.6); const a = p.x, b = p.z; collide(p, 1.1); if (Math.hypot(a - p.x, b - p.z) < .02) return; } };
const spiele = (p, c) => { if (p.clip === c) return; p.alt = zeile(p)[0]; p.misch = 0; p.clip = c; if (!takt[c].kreis) p.t = Math.random() * 9; };
function zeile(p) { const c = takt[p.clip]; if (c.kreis) { const f = (p.t % 1 + 1) % 1 * c.n, a = Math.floor(f) % c.n; return [c.von + a, c.von + (a + 1) % c.n, f - Math.floor(f)]; } const L = c.n - 1; let f = p.t * c.takt % (2 * L); if (f > L) f = 2 * L - f; const a = Math.min(L - 1, Math.floor(f)); return [c.von + a, c.von + a + 1, f - a]; }

// Merle am Zaun: Das nächste Pferd kommt neugierig herüber und bleibt, solange sie dort steht
function amZaun(W) { const p = G.player.pos, [x, z, w, d] = W.platz, dx = clamp(p.x, x - w / 2, x + w / 2), dz = clamp(p.z, z - d / 2, z + d / 2), weg = Math.hypot(p.x - dx, p.z - dz); if (weg > 3.2 || weg < .1) return null; return [clamp(p.x, x - w / 2 + 1.5, x + w / 2 - 1.5), clamp(p.z, z - d / 2 + 1.5, z + d / 2 - 1.5)]; }
function lebe(p, dt) {
  const gast = p.w.gast; if (gast && p.w.wer === p) { p.ziel = gast; p.besuch = true; } else if (p.besuch) { p.besuch = false; p.ziel = null; p.warte = zuf(2, 6); spiele(p, 'steht'); }
  if (p.ziel) {
    const dx = p.ziel[0] - p.x, dz = p.ziel[1] - p.z, d = Math.hypot(dx, dz); let soll = Math.atan2(dx, dz); if (d < (p.besuch ? .5 : .35)) { p.v = 0; if (!p.besuch) { p.ziel = null; p.warte = zuf(9, 30); spiele(p, Math.random() < .78 ? 'frisst' : 'steht'); return; } spiele(p, 'steht'); soll = Math.atan2(G.player.pos.x - p.x, G.player.pos.z - p.z); p.yaw += clamp(angDiff(p.yaw, soll), -dt * .7, dt * .7); return; }
    const q = angDiff(p.yaw, soll); p.yaw += clamp(q, -dt * 1.1, dt * 1.1); p.v = 1.15 * (Math.abs(q) > 1 ? .55 : 1); spiele(p, 'geht'); p.x += Math.sin(p.yaw) * p.v * dt; p.z += Math.cos(p.yaw) * p.v * dt; p.lauf = (p.lauf || 0) + dt; for (const o of herde) if (o !== p && o.w === p.w) { const ex = p.x - o.x, ez = p.z - o.z, e = Math.hypot(ex, ez); if (e < 2 && e > .01) { p.x += ex / e * dt * .9; p.z += ez / e * dt * .9; } } collide(p, .8); p.y = ground(p.x, p.z); if (p.lauf > 25 && !p.besuch) p.ziel = null, p.warte = 5, spiele(p, 'frisst'); return;
  }
  p.v = 0; if ((p.warte -= dt) < 0) { if (Math.random() < .4) { p.warte = zuf(8, 24); spiele(p, p.clip === 'frisst' ? 'steht' : 'frisst'); return; } const a = p.x, b = p.z, l = { w: p.w }; for (let k = 0; k < 8; k++) { ort(l); if (Math.hypot(l.x - a, l.z - b) > 3 && Math.hypot(l.x - a, l.z - b) < 9 && herde.every(o => o === p || o.w !== p.w || Math.hypot(o.x - l.x, o.z - l.z) > 3 && (!o.ziel || Math.hypot(o.ziel[0] - l.x, o.ziel[1] - l.z) > 3))) { p.ziel = [l.x, l.z]; p.lauf = 0; return; } } p.warte = 4; }
}
const fr = new THREE.Frustum(), PM = new THREE.Matrix4(), kugel = new THREE.Sphere(V(), 1.7), M = new THREE.Matrix4(), q1 = new THREE.Quaternion(), v1 = V(), v2 = V(), HOCH = new THREE.Vector3(0, 1, 0), da = []; let letzteK = V();
export function update(dt) {
  if (!fertig) return; for (const m of netze) m.count = m.nah = 0; da.length = 0; const cam = G.camera.position, low = G.state.opt.low, WEIT = low ? 92 : 125, schnitt = cam.distanceTo(letzteK) > 1.6; letzteK.copy(cam); G.camera.updateMatrixWorld(); fr.setFromProjectionMatrix(PM.multiplyMatrices(G.camera.projectionMatrix, G.camera.matrixWorldInverse));
  for (const W of WEIDEN) { const g = !G.busy && !G.shot && G.player.mode === 'walk' ? amZaun(W) : null; if (g && !W.gast) { let b = 1e9; W.wer = null; for (const p of herde) if (p.w === W) { const d = Math.hypot(p.x - g[0], p.z - g[1]); if (d < b) { b = d; W.wer = p; } } } W.gast = g; }
  for (const p of herde) {
    const d = Math.hypot(p.x - cam.x, p.z - cam.z); if (d > WEIT + 4) { p.sicht = 0; continue; } lebe(p, dt); const c = takt[p.clip]; p.t += c.kreis ? dt * p.v / (c.weg * p.gr) : dt; if (p.misch < 1) p.misch = Math.min(1, p.misch + dt / (p.clip === 'geht' ? .5 : 1.1));
    const soll = d < WEIT && !(G.shot && d < 4) ? 1 : 0; p.sicht = schnitt ? soll : clamp(p.sicht + (soll ? dt : -dt) / .7); if (p.sicht < .01) continue; kugel.center.set(p.x, p.y + .9, p.z); if (!fr.intersectsSphere(kugel)) continue; p.weit = d; da.push(p);
  }
  da.sort((a, b) => a.weit - b.weit); da.forEach((p, i) => { const n = netze[p.weit < (low ? 11 : 17) && i < (low ? 2 : 4) ? 0 : p.weit < (low ? 30 : 46) ? 1 : 2], k = n.count++; if (p.weit < 26 && i < (low ? 4 : 8)) n.nah = n.count; let [a, b, m] = zeile(p); if (p.misch < 1) { b = m > .5 ? b : a; a = p.alt; m = p.misch * p.misch * (3 - 2 * p.misch); } n.setMatrixAt(k, M.compose(v1.set(p.x, p.y, p.z), q1.setFromAxisAngle(HOCH, p.yaw), v2.set(p.gr * p.br, p.gr, p.gr))); const g = n.geometry.attributes; g.aLauf.setXYZW(k, a, b, m, p.sicht); g.aFell.setX(k, p.fell); });
  for (const m of netze) { m.visible = m.count > 0; if (m.count) { m.instanceMatrix.needsUpdate = true; m.geometry.attributes.aLauf.needsUpdate = m.geometry.attributes.aFell.needsUpdate = true; } }
}
// Wer über den Zaun springt, reitet um sie herum
export const nahe = function* () { if (fertig) for (const p of herde) if (Math.abs(p.x - G.player.pos.x) < 2.5 && Math.abs(p.z - G.player.pos.z) < 2.5) yield p; };
