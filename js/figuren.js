// Lädt die fertigen 3D-Figuren (modelle/*.glb) und gibt unabhängige Kopien heraus. Fehlt eine Datei, bleibt roh[name] leer
// und js/models.js zeichnet die alte Figur aus Code: Das Spiel läuft immer.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';
import { clone } from '../vendor/addons/utils/SkeletonUtils.js';
import { G } from './ctx.js';

export const roh = {}; // name -> { scene, animations }
export const haken = {}; // geladen(namen): models.js wärmt dann vor
const lader = new GLTFLoader(), basis = new URL('../modelle/', import.meta.url).href;

// Kommt zwanzig Sekunden lang von keiner Datei mehr etwas an, gilt der Rest als fehlend: Eine hängende Verbindung darf den Start nicht aufhalten.
const GEDULD = 20000; let lebt = 0; const zeichen = () => { lebt = performance.now(); };
const holen = (u, melde) => new Promise((ja, nein) => { zeichen(); const iv = setInterval(() => { if (performance.now() - lebt > GEDULD) { clearInterval(iv); nein(new Error('keine Antwort')); } }, 1000), aus = f => x => { clearInterval(iv); zeichen(); f(x); }; lader.load(u, aus(ja), e => { zeichen(); if (e.total) melde(Math.min(.95, e.loaded / e.total)); }, aus(nein)); });
export async function laden(namen, melde = () => {}) {
  const teil = {}, stand = (n, f) => { teil[n] = Math.max(teil[n] || 0, f); melde(Object.values(teil).reduce((a, b) => a + b, 0) / namen.length, n); };
  await Promise.all(namen.map(async n => {
    if (!roh[n]) try { const hol = () => holen(basis + n + '.glb', f => stand(n, f)), g = await hol().catch(e => { if (e?.message === 'keine Antwort') throw e; return new Promise(r => setTimeout(r, 600)).then(hol); }); einrichten(g.scene); roh[n] = g; vorab?.then(() => bilderHoch(g.scene)); } catch (e) { console.warn('Figur fehlt: ' + n, e?.message || e); }
    stand(n, 1);
  }));
  haken.geladen?.(namen);
}
function einrichten(s) {
  s.traverse(o => {
    if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = true;
    if (o.isSkinnedMesh) o.frustumCulled = false; // die Hülle der Ruhehaltung stimmt in Bewegung nicht
    for (const m of [o.material].flat()) { m.metalness = 0; if (m.name === 'haut') m.roughness = .95; /* Haut und Wolle matt, nichts glänzt speckig */ if (m.map) m.map.anisotropy = 4; }
  });
}
// Eine eigene Kopie mit eigenem Skelett; Netz, Texturen und Material werden geteilt. teile: Name -> Objekt (Knochen und Netze)
export function kopie(name) {
  if (!roh[name]) return null;
  const root = clone(roh[name].scene), teile = {}; root.traverse(o => { if (o.name) teile[o.name] = o; });
  return { root, teile };
}

// --- Sparen: Jede Figur meldet sich mit ihren nahen und fernen Netzen an. Je Bild gilt: außer Sicht wird gar nicht gezeichnet, klein im Bild die ferne
// Fassung, und den Schatten wirft immer die ferne; das sieht man ihm nicht an. gross = Höhe in Metern, reich = Halbmesser der Hülle um die Mitte.
const da = [], weg = [], ort = new THREE.Vector3(); let spar = false;
export function anmelden(f, art, nah, fern, gross, reich) {
  const e = { f, art, nah, fern, gross, reich, kugel: new THREE.Sphere(new THREE.Vector3(), reich), weit: false }; da.push(new WeakRef(e)); f.root.userData.spar = e;
  // Wer nicht zu sehen ist, bewegt sich seltener und rechnet seine Knochen nicht nach
  const an = f.animate, up = f.root.updateMatrixWorld; let rest = 0, n = 0; e.takt = 1; e.ruht = false; e.wecken = () => { e.ruht = false; up.call(f.root, true); };
  if (an) f.animate = function (dt, ...r) { if (e.takt > 1 && dt > 0) { rest += dt; if (++n % e.takt) return; dt = rest; } rest = 0; return an.call(this, dt, ...r); };
  f.root.updateMatrixWorld = function (force) { if (!this.visible) return; if (!e.ruht) return up.call(this, force); this.updateMatrix(); if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix); };
  for (const m of [...nah, ...fern]) if (m) { m.frustumCulled = true; m.intersectsFrustum = fr => fr.intersectsSphere(e.kugel); } for (const m of fern) m.visible = false; return e;
}
const imBild = (o, s) => { for (; o; o = o.parent) { if (o === s) return true; if (!o.visible) return false; } return false; }, liste = [];
export function waehle(R, szene, cam, sicht) { // vor jedem Bild
  spar = !!G.state?.opt.low; const e5 = cam.projectionMatrix.elements[5], hoch = R.domElement.height; liste.length = 0;
  for (let i = da.length; i--;) { const e = da[i].deref(); if (!e) { da.splice(i, 1); continue; } e.hier = imBild(e.f.root, szene); if (!e.hier) continue; const M = e.f.root.matrixWorld.elements, q = Math.hypot(M[4], M[5], M[6]); ort.setFromMatrixPosition(e.f.root.matrixWorld); ort.y += e.gross * .5 * q; e.kugel.center.copy(ort); e.kugel.radius = e.reich * q; e.weg = ort.distanceTo(cam.position); e.px = e.gross * q * e5 * hoch / 2 / Math.max(.3, e.weg);
    const da2 = sicht.intersectsSphere(e.kugel); e.takt = da2 ? e.px < 70 ? 2 : 1 : e.weg < 8 ? 2 : 5; if (da2 || e.weg < 34) { if (e.ruht) e.wecken(); liste.push(e); } else { e.ruht = true; e.f.root.visible = false; weg.push(e.f.root); } }
  liste.sort((a, b) => b.px - a.px); let platz = spar ? G.mini?.race ? 3 : 4 : 5; // so viele Große dürfen zugleich fein sein
  for (const e of liste) { const g = GRENZE[e.art][+spar] * (e.weit ? 1.12 : 1), rede = e.f.talk || e.art === 'mensch' && G.shot?.id && G.npcs[G.shot.id]?.model === e.f; e.weit = !!e.fern.length && !rede && (e.px < g || e.art !== 'katze' && platz <= (e.weit ? 0 : -1)); if (e.art !== 'katze' && !e.weit) platz--; zeige(e, e.weit); }
}
export const zurueck = () => { for (const o of weg) o.visible = true; weg.length = 0; }; // nach dem Bild
const GRENZE = { mensch: [150, 205], pferd: [165, 235], katze: [48, 62] }; // Bildpunkte: gut, Sparmodus
const zeige = (e, weit) => { for (const m of e.nah) m.visible = !weit; for (const m of e.fern) m.visible = weit; };
const nix = new THREE.Sphere(new THREE.Vector3(0, -1e6, 0), 0); // jenseits von 34 Metern kein Schatten
// Kleinkram wie Enten oder Hocker wirft nur in der Nähe Schatten; gesucht wird er alle paar Sekunden neu
const klein = [], still = []; let such = 0; const sp = new THREE.Vector3(), KLEIN = 18;
function kleinkram() { if (!such--) { such = 150; klein.length = 0; G.scene?.traverse(o => { if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || !o.castShadow) return; const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); const e = o.matrixWorld.elements; if (g.boundingSphere.radius * Math.hypot(e[0], e[1], e[2]) < .65 && (g.index?.count || 0) > 300) klein.push(o); }); }
  const c = G.camera?.position; if (c) for (const o of klein) if (o.castShadow && sp.copy(o.geometry.boundingSphere.center).applyMatrix4(o.matrixWorld).distanceToSquared(c) > KLEIN * KLEIN) { o.castShadow = false; still.push(o); } }
export const schattenAn = () => { kleinkram(); for (const e of liste) { if (e.weg > 34) { e.echt = e.kugel; e.kugel = nix; } else if (e.fern.length && !e.weit) zeige(e, true); } }, schattenAus = () => { for (const o of still) o.castShadow = true; still.length = 0; for (const e of liste) if (e.echt) { e.kugel = e.echt; e.echt = null; } else if (!e.weit) zeige(e, false); };

// --- Vorarbeit: Programme der Grafikkarte im Hintergrund bauen und Bilder hochladen, bevor das erste Bild kommt. Sonst steht das Handy beim Start sekundenlang.
const pause = ms => new Promise(r => setTimeout(r, ms)), hoch = new Set();
async function bilderHoch(o) { const R = G.renderer, l = []; if (!R) return; o.traverse(m => { for (const q of [m.material].flat()) if (q) for (const t of [q.map, q.normalMap, q.roughnessMap, q.emissiveMap, q.userData.u?.uMaske?.value]) if (t?.image && !hoch.has(t)) { hoch.add(t); l.push(t); } }); for (const t of l) { R.initTexture(t); await pause(8); } }
let vorab = null; export const nachStart = f => vorbereiten().then(f); export const offen = { an: true }; // an = false: noch nichts zeichnen
export function vorbereiten() {
  return vorab ||= (async () => { const R = G.renderer; if (!R || !G.scene || !G.camera) return; try { await Promise.race([Promise.all([R.compileAsync(G.scene, G.camera), bilderHoch(G.scene)]), pause(9000)]); } catch (e) { console.warn('Vorarbeit', e?.message || e); } })().finally(() => { offen.an = true; if (G.renderer) G.renderer.domElement.style.opacity = 1; for (const n in roh) bilderHoch(roh[n].scene); });
}
