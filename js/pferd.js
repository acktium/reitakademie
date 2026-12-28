// Sólfaxi und die Pferde des Hofs aus modelle/pferd.glb (erzeugt von werkzeuge/pferd.py). machPferd hat dieselbe Schnittstelle
// wie makeHorse in models.js. Beine laufen über Zielpunkte: Die Zehe steht in der Stützphase fest am Boden und wandert genau mit
// dem Lauftempo nach hinten, der Huf rollt über sie ab, Fessel und Gelenke federn. Drehsinn um x: + kippt nach vorn unten.
import * as THREE from 'three';
import { roh, kopie } from './figuren.js';
import { clamp, lerp, smooth, damp, angDiff, rng } from './geo.js';
import { COATS } from './models.js';
import { melde, naechster } from './mensch.js';

// Erst beim Aufruf lesen: models.js darf dieses Modul seinerseits einbinden
const farbe = id => { const c = COATS[id] || COATS.fuchs; return id === 'palomino' ? { ...c, body: '#d08a45', leg: '#d08a45', belly: '#e2ae72' } : c; };
// Sprung als Zeitplan ab dem Absprung (Sekunden): [Zeit, Wert, …], weich verbunden. main.js liefert nur an/aus und die Höhe; gezeigt wird diese Bahn
const bahn = k => { const n = k.length / 2, m = []; for (let i = 0; i < n; i++) m.push(i && i < n - 1 ? (k[i * 2 + 3] - k[i * 2 - 1]) / (k[i * 2 + 2] - k[i * 2 - 2]) : 0); return t => { if (t <= k[0]) return k[1]; let i = 0; while (i < n - 1 && t > k[i * 2 + 2]) i++; if (i >= n - 1) return k[n * 2 - 1]; const h = k[i * 2 + 2] - k[i * 2], q = (t - k[i * 2]) / h, r = q * q, s = r * q; return (2 * s - 3 * r + 1) * k[i * 2 + 1] + (s - 2 * r + q) * h * m[i] + (3 * r - 2 * s) * k[i * 2 + 3] + (s - r) * h * m[i + 1]; }; };
const SPRUNG = { ende: 1.34, hinten: 1.07, // Hinterhand landet im Galopptakt
  hoehe: bahn([0, 0, .08, -.05, .15, -.005, .23, .22, .32, .69, .46, 1.10, .60, .93, .72, .46, .82, .075, .89, -.045, .98, -.09, 1.12, -.03, 1.34, 0]),
  nick: bahn([0, 0, .06, .02, .15, -.22, .24, -.43, .34, -.30, .46, -.05, .60, .15, .74, .27, .84, .27, .94, .15, 1.07, -.03, 1.2, -.03, 1.34, 0]),
  kruppe: bahn([0, 0, .12, -.16, .22, .02, .3, .12, .5, .02, .7, .06, .9, .0, 1.05, -.12, 1.2, .03, 1.34, 0]),
  hals: bahn([0, 0, .08, -.10, .2, -.12, .34, .16, .5, .26, .66, .06, .82, -.12, .95, .10, 1.06, .14, 1.2, .0, 1.34, 0]),
  // je Bein in der Luft, im Rumpf gemessen: Höhe und Lage der Zehe, Hufwinkel, Beugung
  vy: bahn([0, .05, .1, .36, .2, .50, .34, .54, .45, .46, .56, .33, .67, .19, .80, .06]), vz: bahn([0, .3, .1, .42, .2, .48, .34, .45, .45, .48, .56, .56, .67, .63, .80, .67]), vt: bahn([0, .4, .1, .9, .2, 1.2, .34, 1.35, .46, 1.1, .58, .5, .70, .0, .80, -.05]), vb: bahn([0, .3, .1, 1.15, .2, 1.75, .34, 1.95, .45, 1.6, .56, 1.12, .67, .52, .80, .08]),
  hy: bahn([.2, .0, .29, .10, .38, .28, .52, .40, .68, .36, .84, .24, 1.0, .10]), hz: bahn([.2, -.98, .28, -1.06, .38, -1.02, .52, -.86, .68, -.68, .84, -.42, 1.0, -.10]), ht: bahn([.2, 1.0, .28, 1.35, .38, 1.4, .52, 1.3, .68, 1.0, .84, .6, 1.0, .1]) };
const PI = Math.PI, TAU = PI * 2, C = c => new THREE.Color(c), VA = new THREE.Vector3(), VB = new THREE.Vector3(), VC = new THREE.Vector3(), UNTEN = new THREE.Vector3(0, -1, 0), WI = new THREE.Matrix4();
// Werte für Aufrufer: Sitzhöhe über dem Boden und Höhe des Sitzes in der Gruppe saddle (wie bisher 1.52)
export const PFERD = { sitz: 1.41, sattelY: 1.52, sitzZ: -.09, ruecken: 1.3 };

// --- Vorlage einmal je Datei: alle Gelenke auf Weltachsen stellen, Texturen und Maße merken
const VOR = {};
function vorlage(name) {
  if (VOR[name]) return VOR[name]; const r = roh[name]; if (!r) return null; let haut; r.scene.updateMatrixWorld(true); r.scene.traverse(o => { if (o.isSkinnedMesh) haut = o; });
  const K = haut.skeleton.bones, W = K.map(b => b.getWorldPosition(new THREE.Vector3())), at = {}; K.forEach((b, i) => { at[b.name] = W[i]; });
  K.forEach((b, i) => { b.quaternion.identity(); b.scale.setScalar(1); b.position.copy(W[i]); if (b.parent.isBone) b.position.sub(at[b.parent.name]); haut.skeleton.boneInverses[i].makeTranslation(-W[i].x, -W[i].y, -W[i].z); });
  const m = haut.material, maske = m.emissiveMap; maske.colorSpace = THREE.NoColorSpace; maske.needsUpdate = true; haut.bindMatrix.identity(); haut.bindMatrixInverse.identity();
  return VOR[name] = { haut, at, wurzel: K.find(b => !b.parent.isBone).name, map: m.map, maske };
}

// --- Fell: Falbe zeigt die gemalte Textur, alle anderen Farben entstehen aus Maske und Zeichnung
const KOPF = /* glsl */`
varying vec3 vR; varying vec3 vRN; uniform sampler2D uMaske; uniform vec3 cFell, cBauch, cBein, cSocke, cMaul, cLang, cLang2, cStrich; uniform float uFalbe, uBlesse, uSchecke, uDreck, uGlanz; uniform vec2 uLid; float gAuge, gHaar;
float h3(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1)), f.x), f.y), f.z); }
`, FARBE = /* glsl */`
{ vec3 bild = texture2D(map, vMapUv).rgb, m = texture2D(uMaske, vMapUv).rgb, p = vR; float haar = gHaar = smoothstep(.25, .75, m.r), z = m.g * 2., tief = smoothstep(.092, .078, p.y), huf = mix(smoothstep(.62, .8, m.b), max(smoothstep(.3, .55, m.b), smoothstep(.066, .054, p.y)), tief), maul = smoothstep(.1, .45, m.b) * (1. - huf) * step(1., p.y); // unten zählt auch die Höhe, sonst wird der Huf fleckig
  vec3 e = (vec3(abs(p.x), p.yz) - vec3(.0905, 1.6035, .865)) / .034; float auge = gAuge = smoothstep(1.35, 1.1, length(e * vec3(.5, 1.15, 1.))); // Augapfel samt gemaltem Lidrand
  vec3 f = mix(cFell, cBauch, smoothstep(.1, -.8, vRN.y) * smoothstep(.5, .9, p.y) * .8); f = mix(f, cBein, smoothstep(.72, .46, p.y)); f = mix(f, cSocke, smoothstep(.34, .25, p.y + .03 * n3(p * 40.)));
  float weiss = 0.; if (uSchecke > .5) { float q = n3(p * vec3(2.6, 2.1, 2.3) + 4.7) + .28 * n3(p * 6. + 2.); weiss = smoothstep(.70, .74, q + .55 * smoothstep(.75, .4, p.y)) * smoothstep(1.02, .8, p.z); f = mix(f, vec3(.93, .87, .79), weiss); }
  float bl = uBlesse * smoothstep(.72, .76, p.z) * smoothstep(.0, .35, vRN.z) * smoothstep(.006, -.006, abs(p.x) - mix(.012, .03, smoothstep(1.40, 1.62, p.y)) - .01 * n3(p * 30.)) * smoothstep(1.36, 1.40, p.y) * smoothstep(1.70, 1.66, p.y);
  f = mix(f, cMaul, maul * .85); f = mix(f, vec3(.95, .91, .85), bl * (1. - haar)); f *= mix(1., z, .75); vec3 l = mix(cLang2, cLang, smoothstep(.62, 1.1, z)) * mix(1., z, .8) * .87;
  vec3 neu = mix(f, l, haar) * (1. - 1.1 * haar * (1. - haar)); neu = mix(neu, vec3(.115, .085, .07) * mix(.6, 1.3, m.g), huf); vec3 alt = mix(bild, bild * vec3(1.03, 1.02, .98), haar);
  float str = uFalbe * smoothstep(.021, .015, abs(p.x) + .004 * n3(p * 25.)) * smoothstep(1.2, 1.24, p.y) * smoothstep(.25, .15, p.z) * smoothstep(-.76, -.70, p.z) * (1. - haar); alt = mix(alt, cStrich, str * .8);
  vec3 c = mix(mix(neu, alt, uFalbe), bild, auge * (1. - (1. - uFalbe) * smoothstep(.02, .06, bild.r) * smoothstep(.45, .65, 1. - bild.b / max(bild.r, .001)))); // Augen bleiben immer die gemalten
  // Augen selbst gemalt und spiegelgleich: tiefbraune Iris, weiche Pupille, zwei Glanzpunkte. Das gemalte Weiß verschwindet, Lidrand und Wimpern bleiben
  { float sat = 1. - bild.b / max(bild.r, .001), hell = smoothstep(.80, .70, sat) * smoothstep(.02, .06, bild.r), dunkel = smoothstep(.12, .06, bild.r), r = length((e.zy - vec2(.15, -.05)) * vec2(.85, 1.)), kern = auge * max(hell * step(e.y, .95), max(dunkel, smoothstep(1.0, .85, length((e.zy - vec2(.0, -.12)) * vec2(1.2, 1.15)))) * smoothstep(.85, .7, e.y)) * smoothstep(1.42, 1.34, length(e * vec3(.4, 1., .85)));
    vec3 iris = mix(vec3(.006, .004, .004), mix(vec3(.05, .018, .007), vec3(.20, .075, .022), smoothstep(.5, -.8, e.y)), smoothstep(.42, .8, r)) * mix(1., .45, smoothstep(.95, 1.25, r));
    float glanz = smoothstep(.17, .10, length((e.zy - vec2(.2, .24)) * vec2(1., .85))) + .45 * smoothstep(.13, .05, length(e.zy - vec2(-.18, -.34))); c = mix(c, mix(iris, vec3(.95, .93, .9), min(1., glanz)), kern); }
  float lid = p.x > 0. ? uLid.x : uLid.y; vec3 lf = mix(cFell * .55, vec3(.42, .155, .035), uFalbe); float naht = e.y - .95 + 2.0 * lid + .3 * e.z * e.z, innen = smoothstep(1.12, 1.0, length(e * vec3(.5, 1., .92))) * smoothstep(.04, .2, lid) * smoothstep(1.1, .9, e.z); // Lidspalte gewölbt und nur auf dem Auge, sonst schaut er streng
  c = mix(c, lf * (.75 + .35 * smoothstep(0., 1., e.y)), auge * smoothstep(-.03, .06, naht) * smoothstep(.02, .1, lid)); c = mix(c, vec3(.03, .018, .012), innen * smoothstep(.13, .05, abs(naht)));
  if (uDreck > .002) { float n = n3(p * 9.) * .55 + n3(p * 24.) * .3 + n3(p * 60.) * .15, h = smoothstep(1.55, .15, p.y); float d = smoothstep(.0, .22, uDreck * (.62 + h * .75) + n * .62 - .70) * (1. - auge); c = mix(c, mix(vec3(.13, .07, .033), vec3(.27, .165, .085), n3(p * 14. + 3.)) * (.7 + .5 * z * .6), d * .92); c *= 1. - .18 * uDreck * (1. - auge); }
  diffuseColor.rgb = c; }`;
export const FELL = { kopf: KOPF, farbe: FARBE }; // auch für die Weiden
function fell(V, coat, fern) {
  const c = coat, u = { uMaske: { value: V.maske }, cFell: { value: C(c.body) }, cBauch: { value: C(c.belly) }, cBein: { value: C(c.leg) }, cSocke: { value: C(c.sock) }, cMaul: { value: C(c.muzzle) }, cLang: { value: C(c.mane) }, cLang2: { value: C(c.mane2) }, cStrich: { value: C(c.stripe || '#6b4a2c') }, uFalbe: { value: +(c.pat === 'falbe') }, uBlesse: { value: +!!c.blaze }, uSchecke: { value: +(c.pat === 'schecke') }, uDreck: { value: 0 }, uGlanz: { value: 0 }, uLid: { value: new THREE.Vector2() }, uAtem: { value: 0 } };
  const m = new THREE.MeshStandardMaterial({ map: V.map, roughness: .7, metalness: 0 }); m.userData.u = u; m.customProgramCacheKey = () => 'pferdefell';
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
    s.vertexShader = 'varying vec3 vR; varying vec3 vRN; uniform float uAtem;\n' + s.vertexShader.replace('#include <begin_vertex>', 'vR = position; vRN = normal; vec3 transformed = position; { float a = uAtem * smoothstep(-.5, -.15, position.z) * smoothstep(.3, .05, position.z) * smoothstep(.62, .85, position.y) * smoothstep(1.34, 1.15, position.y); transformed += normal * a * vec3(1., .6, 0.); }');
    s.fragmentShader = KOPF + s.fragmentShader.replace('#include <map_fragment>', FARBE).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(roughness, .62, gHaar * .5), .22, gAuge * (1. - step(.5, max(uLid.x, uLid.y))));'); };
  return m;
}

// --- Zeug: Satteldecke und Halfter bekommen ihre Farbe statt Magenta; je Farbe einmal
const ZEUG = {}, LEDER = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72, side: THREE.DoubleSide });
function zeug(name, farbe) {
  const k = name + farbe; if (ZEUG[k]) return ZEUG[k].clone(); let q; roh.pferd.scene.traverse(o => { if (o.isMesh && o.name === name) q = o; }); if (!q) return null; q.updateWorldMatrix(true, false);
  const g = q.geometry.clone().applyMatrix4(q.matrixWorld), a = g.attributes.color, n = a.count, f = new Float32Array(n * 3), c = C(farbe); for (let i = 0; i < n; i++) { const m = a.getX(i) > .9 && a.getY(i) < .1; f.set(m ? [c.r, c.g, c.b] : [a.getX(i), a.getY(i), a.getZ(i)], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(f, 3));
  const m = new THREE.Mesh(g, LEDER); m.castShadow = m.receiveShadow = true; m.raycast = () => {}; ZEUG[k] = m; return m.clone();
}
const TAST = new THREE.IcosahedronGeometry(1, 1), TASTM = new THREE.MeshBasicMaterial(), LANG = 9;
// Tastkörper zum Antippen und Bürsten: Knochen, Mitte, Halbachsen
const KUGELN = [['rumpf', 0, 1.06, -.1, .26, .27, .36], ['becken', 0, 1.08, -.45, .25, .27, .25], ['brust', 0, 1.05, .27, .24, .3, .26], ['hals2', 0, 1.36, .4, .17, .22, .22], ['hals4', 0, 1.6, .55, .17, .22, .2], ['kopf', 0, 1.6, .8, .12, .17, .15], ['kopf', 0, 1.42, .92, .09, .12, .12]];

// Bein als Kette im Längsschnitt [y, z]. k: wohin die Gelenke beim Beugen drehen
const dreh = (o, y, z, a) => { const c = Math.cos(a), s = Math.sin(a); o[0] = y * c - z * s; o[1] = y * s + z * c; return o; };
const LINIE = { 0: ['oberarm', 'unterarm', 'roehreV', 'fesselV', 'hufV'], 1: ['schenkel', 'unterschenkel', 'roehreH', 'fesselH', 'hufH'] };

export function machPferd(fellId = 'falbe', o = {}) { const fern = !!o.fern;
  const name = o.fern && roh.pferd_fern ? 'pferd_fern' : 'pferd', V = vorlage(name); if (!V) return null; const kop = kopie(name), T = kop.teile, A = V.at, coat = farbe(fellId), rnd = rng(fellId.length * 31 + Math.floor(Math.random() * 1e6));
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body); let haut; kop.root.traverse(q => { if (q.isSkinnedMesh) haut = q; });
  const rumpf = T[V.wurzel]; body.add(rumpf, haut); haut.position.set(0, 0, 0); haut.quaternion.identity(); haut.scale.setScalar(1); const mat = haut.material = fell(V, coat); haut.castShadow = haut.receiveShadow = true; haut.frustumCulled = false; haut.raycast = () => {}; const u = mat.userData.u;
  const an = (k, m) => { if (m) { const p = A[k]; m.position.sub(p); T[k].add(m); } return m; };
  for (const [k, x, y, z, a, b, c] of KUGELN) { const m = new THREE.Mesh(TAST, TASTM); m.visible = false; m.position.set(x, y, z); m.scale.set(a, b, c); an(k, m); }
  const legs = [0, 1, 2, 3].map(i => { const s = i % 2 ? 'R' : 'L', hind = i > 1 ? 1 : 0, K = LINIE[hind].map(n => T[n + s]), P = LINIE[hind].map(n => A[n + s]), q = P.map(p => [p.y, p.z]), zehe = [0, P[4].z + (hind ? .062 : .07)];
    for (const k of [1, 2, 3]) { const m = new THREE.Mesh(TAST, TASTM), l = P[k].distanceTo(P[k + 1] || P[k]); m.visible = false; m.position.set(0, -l / 2, (P[k + 1].z - P[k].z) / 2); m.scale.set(.06, l / 2 + .03, .07); K[k].add(m); }
    return { K, q, zehe, hind, x: P[2].x, lo: K[2], up: K[0], mid: K[1], hoof: K[3], sch: hind ? null : T['schulter' + s], schq: hind ? null : [A['schulter' + s].y, A['schulter' + s].z], d1: [q[1][0] - q[0][0], q[1][1] - q[0][1]], d2: [q[2][0] - q[1][0], q[2][1] - q[1][1]], d3: [q[3][0] - q[2][0], q[3][1] - q[2][1]], d4: [q[3][0] - q[4][0], q[3][1] - q[4][1]], d5: [q[4][0] - zehe[0], q[4][1] - zehe[1]], off: 0, hub: 0, feder: 0, ez: 0, px: 0, zv: null, frei: 1, hx: 0, hz: 0, hy: 0, ht: 0, st: 1, sa: null, dz: (rnd() - .5) * .05 }; });

  // Zeug
  const saddle = new THREE.Group(); saddle.position.set(0, PFERD.sitz - PFERD.sattelY - A.rumpf.y, PFERD.sitzZ - A.rumpf.z); rumpf.add(saddle); const buegel = [];
  if (o.bare && (o.halter || !o.fern)) an('kopf', zeug('halfter', o.halter || '#b8434f'));
  // Sattel, Trense, Bügel und Zügel sind ein einziges Netz: je Teil ein Gelenk, die Zügel schreibt animate jedes Bild neu
  if (!o.bare) for (const s of [1, -1]) { const b = new THREE.Object3D(); b.position.set(s * .272, 1.52 - .16, .1); b.p0 = b.position.clone(); saddle.add(b); buegel.push(b); }
  let zg = null, zg0 = 0; if (!o.bare) { const g = geschirr(o.pad || '#b8325a'); zg0 = g.userData.zuegel; zg = new THREE.SkinnedMesh(g, LEDER); const M4 = v => new THREE.Matrix4().makeTranslation(-v.x, -v.y, -v.z), E = new THREE.Vector3(); body.add(zg); zg.bind(new THREE.Skeleton([T.rumpf, T.kopf, ...buegel, body], [M4(A.rumpf), M4(A.kopf), M4(E), M4(E), M4(E)]), new THREE.Matrix4()); zg.frustumCulled = false; zg.castShadow = zg.receiveShadow = true; zg.raycast = () => {}; zg.name = 'geschirr'; Object.defineProperty(zg, 'visible', { get: () => true, set() {} }); /* bleibt auch auf dem fernen Pferd */ const sk = zg.skeleton, weg = sk.dispose; sk.dispose = () => { weg.call(sk); g.dispose(); }; } // raeume() gibt bei Figuren nur das Skelett frei, dieses Netz gehört aber dem Pferd allein
  const seats = saddle.children.length; if (o.scale) root.scale.setScalar(o.scale); if (o.scale < .7) { T.kopf.scale.setScalar(1.14); T.schopf.scale.setScalar(.72); T.schweif1.scale.set(.8, .62, .8); for (const n in T) if (/^maehne\d/.test(n)) T[n].scale.set(.9, .58, .8); } /* Fohlen: großer Kopf, kurzes Langhaar */ const mass = o.scale || 1;

  // Federn: Mähne, Schopf, Schweif schwingen gedämpft nach. [Knochen, Steife, Dämpfung]
  const fed = (k, st, da) => ({ b: T[k], st, da, x: 0, z: 0, vx: 0, vz: 0 }), maehne = [1, 2, 3, 4].flatMap(i => [fed('maehne' + i + 'L', 70 + i * 9, 7), fed('maehne' + i + 'R', 78 + i * 7, 7.5)]), schopf = fed('schopf', 95, 8), schweif = [1, 2, 3, 4, 5].map(i => fed('schweif' + i, 66 - i * 9, 6.4 - i * .65));
  const federn = (f, zx, zz, dt) => { const n = Math.ceil(dt / .017), h = dt / n; for (let i = 0; i < n; i++) { f.vx += ((zx - f.x) * f.st - f.vx * f.da) * h; f.vz += ((zz - f.z) * f.st - f.vz * f.da) * h; f.x += f.vx * h; f.z += f.vz * h; } };
  const H = ['hals1', 'hals2', 'hals3', 'hals4', 'kopf'].map(k => T[k]), ohren = [T.ohrL, T.ohrR], D = [0, 0], E = [0, 0], F = [0, 0], G = [0, 0];

  const h = { root, body, neck: T.hals1, head: T.kopf, legs, tail: T.schweif1, saddle, mat, ears: ohren, mood: null, phase: rnd() * 6, t: rnd() * 40, graze: 0, clean: 1, lift: -1, look: 0, sway: 0, flick: [0, 0], fly: 0, sitz: PFERD.sitz,
    mv: 0, duty: .6, luft: 0, ruh: [0, 0], ruhT: 6 + rnd() * 9, ruhB: rnd() < .5 ? 0 : 1, gier: 0, yaw0: null, vy: 0, by0: 0, hoehe: 0, sp: 0, schnaub: 0, schnaubT: 5 + rnd() * 9, stirn: new THREE.Vector3(), kus: 0, wen: { t: 0 }, lid: 0, fancy: 0, tt: 0,
    setClean(v) { this.clean = v; const g = clamp(v * 1.15); u.uDreck.value = 1 - g; mat.roughness = lerp(.95, .7, g); },
    schnauben() { this.schnaub = 1; },
    animate(dt, speed, air = 0, fancy = 0, grazing = 0, gait = '') {
      if (dt <= 0) return; dt = Math.min(dt, .1); this.t += dt; melde(this, 'pferd'); const wen = this.wen; if ((wen.t -= dt) < 0) { wen.t = .3; const ab = speed || fern ? 0 : 3.4 * mass; wen.o = ab && naechster(this, ab, o => o.art === 'mensch' && o.haltung !== 'ride'); wen.k = wen.o?.haltung === 'kuscheln' || naechster(this, 2.4, o => o.haltung === 'kuscheln'); } const ku = this.kus = damp(this.kus, wen.k && !speed ? 1 : 0, 2.2, dt), t = this.t, v = Math.abs(speed) / mass, tt = gait === 'toelt', pass = gait === 'pass', sgn = Math.sign(speed || 1);
      const gal = gait ? 0 : clamp((v - 7.5) / 2.5), walk = gait ? 0 : 1 - clamp((v - 2.1) / 1.1), rate = v < .1 ? 0 : tt ? 6.4 + v * .95 : pass ? 6.5 + v * .75 : lerp(lerp(3.2 + v * 1.55, 5.6 + v * .72, 1 - walk), 5 + v * .7, gal); this.phase += dt * rate * sgn;
      const mv = this.mv = damp(this.mv, clamp(v / .5), v > .1 ? 7 : 5, dt), la = this.luft = damp(this.luft, air, air > this.luft ? 9 : 12, dt), fa = this.fancy = damp(this.fancy, tt ? Math.max(fancy, .8) : fancy, 5, dt), T1 = this.tt = damp(this.tt, +tt, 5, dt), HP = PI / 2, lauf = 1 - walk * (1 - gal);
      // Phasenversatz: a = 0 ist die Mitte des Vorschwingens, a = PI die Mitte der Stütze
      const ziel = tt ? [0, PI, HP, -HP] : pass ? [0, PI, .3, PI + .3] : [lerp(0, .24, gal), lerp(PI, 1.49, gal), lerp(PI - walk * HP, 1.79, gal), lerp(-walk * HP, gal ? PI : 0, gal)];
      const umlauf = rate ? TAU / rate : 1, weit = lerp(tt ? .98 : pass ? 1.2 : lerp(1.08, .95, walk), 1.22, gal), dz = Math.min(tt ? .47 : pass ? .42 : lerp(lerp(.41, .62, walk), .3, gal), weit / Math.max(.01, v * umlauf)); this.duty = damp(this.duty, dz, 9, dt);
      const S = v * this.duty * umlauf, hoch = (gal ? lerp(.12, .2, gal) : lerp(.12, .075, walk)) + fa * .13;

      // Sprung: eigene Uhr, läuft nach dem Aufsetzen weiter, bis der Galopp wieder trägt. Solange die Beine frei sind, wird der Takt so gestellt, dass die Hinterhand passend landet
      if (air && !this.inLuft) this.sp = 1e-4; else if (this.sp) { this.sp += dt; if (!air && this.sp < .7 || this.sp > SPRUNG.ende) this.sp = 0; } this.inLuft = !!air; const sp = this.sp, sw = sp ? smooth(0, .07, sp) * (1 - smooth(1.02, SPRUNG.ende, sp)) : 0, bv = clamp(v, 2, 11);
      if (sp > .3 && sp < SPRUNG.hinten) { this.duty = dz; legs.forEach((l, i) => { l.off = ziel[i]; }); this.phase = PI - ziel[3] - dz * PI - rate * (SPRUNG.hinten - sp); }

      const p = this.phase;
      // Körper: Schwebe, Nicken, Rollen, Kurve
      const yaw = root.rotation.y; let dy = this.yaw0 === null ? 0 : angDiff(this.yaw0, yaw) / dt; this.yaw0 = yaw; if (Math.abs(dy) > 6) dy = 0; const gi = this.gier = damp(this.gier, clamp(dy, -2.2, 2.2), 5, dt);
      const atem = Math.sin(t * lerp(1.9, 4.2, clamp(this.fly))) , trab = (1 - walk) * (1 - gal) * (1 - T1) * mv, senk = -mv * lerp(.022, .045, gal) - T1 * .012;
      const by0 = senk + trab * (pass ? .012 : -.034) * Math.cos(p * 2) + gal * mv * .072 * Math.cos(p - 4.6) + T1 * mv * .007 * Math.sin(p * 4) + walk * mv * .013 * Math.cos(p * 2) + atem * .0015 * (1 - mv), by = by0 * (1 - sw) + (sp ? SPRUNG.hoehe(sp) - this.hoehe : -this.hoehe * air); this.vy = damp(this.vy, (by + this.hoehe - this.by0) / dt, 30, dt); this.by0 = by + this.hoehe;
      // Ruhen auf drei Beinen: Ein Hinterbein steht auf der Zehenspitze, die Hüfte dieser Seite sinkt
      this.ruhT -= dt; if (this.ruhT < 0) { this.ruhT = 9 + Math.random() * 13; this.ruhB = this.ruhB === 0 ? 1 : this.ruhB === 1 ? (Math.random() < .35 ? 2 : 0) : (Math.random() < .5 ? 0 : 1); } const darf = mv < .05 && la < .05 && this.lift < 0; for (const k of [0, 1]) this.ruh[k] = damp(this.ruh[k], darf && this.ruhB === k ? 1 : 0, darf ? 1.5 : 7, dt); const rl = this.ruh[0] - this.ruh[1], rs = this.ruh[0] + this.ruh[1];
      body.position.y = by - rs * .008; const wiege = (1 - mv) * (1 - la) * (.013 * Math.sin(t * .47) + .006 * Math.sin(t * .83 + 1)); body.position.x = -wiege * A.rumpf.y; // Gewicht wandert von Seite zu Seite, die Hufe bleiben stehen
      const nick = gal * mv * .105 * Math.cos(p - 2.75) - T1 * .03 + T1 * mv * .009 * Math.sin(p * 2 + .8) + trab * .012 * Math.sin(p * 2) + walk * mv * .014 * Math.sin(p * 2), graz = this.graze = damp(this.graze, grazing, 1.9, dt);
      rumpf.rotation.set(nick * (1 - sw) + (sp ? SPRUNG.nick(sp) : 0) + graz * .06, clamp(gi * .03 * mv, -.06, .06) + walk * mv * .018 * Math.sin(p) + (T1 + trab) * mv * .012 * Math.sin(p + .6), (1 - gal) * mv * lerp(lerp(.016, .026, walk), .014, T1) * Math.sin(p) + rl * -.012 + wiege - clamp(gi * v * .021, -.2, .2) * (1 - sw));
      const bn = (gal * mv * .145 * Math.cos(p - .1) + (trab * .03 + T1 * mv * .024) * Math.sin(p * 2 + 1.2)) * (1 - sw) + (sp ? SPRUNG.kruppe(sp) : 0); T.becken.rotation.set(bn, -gi * .05 * mv, rl * -.05 + (walk * .05 + T1 * .032 + trab * .025) * mv * Math.sin(p - HP) - wiege * .6); T.brust.rotation.set(-gal * mv * (1 - sw) * .07 * Math.cos(p - .1) + graz * .16, gi * .05 * mv, (walk * .02 + T1 * .02) * mv * Math.sin(p + .5) * -1);
      u.uAtem.value = (atem * .5 + .5) * lerp(.015, .014, clamp(this.fly)) + this.schnaub * .004;

      // Beine
      const rw = rumpf.rotation.x, bew = [rw + T.brust.rotation.x, rw + bn], roll = [rumpf.rotation.z + T.brust.rotation.z, rumpf.rotation.z + T.becken.rotation.z], vs = speed / mass, steht = v < .1 && !sp, om = dy; // vs, om: Bewegung des Bodens unter dem Pferd
        if (steht && !this.steht) { this.zug = 0; legs.forEach(l => { l.hz = l.zv; l.hx = l.px; l.hy = l.yv || 0; l.ht = l.tv || 0; l.st = 1; l.sa = null; }); } else if (!steht && this.steht) legs.forEach(l => { l.neu = 1; }); this.steht = steht;
        if (steht) { const lf = legs.filter(l => l.sa).length; if (lf < (Math.abs(om) > .5 ? 2 : 1)) { let w = null, m = .035; for (const l of legs) if (!l.sa) { const d = Math.hypot((l.hz ?? 0) - (l.hz === null ? 0 : l.zs ?? l.hz), l.hx) + l.hy * 3; if (d > m) { m = d; w = l; } } if (w) { w.sa = [w.hz, w.hx, w.hy, w.ht]; w.st = 0; } } }
      legs.forEach((l, i) => {
        l.off += angDiff(l.off, ziel[i]) * (1 - Math.exp(-7 * dt)); const d = this.duty, w = (((p + l.off - PI) / TAU + d / 2) % 1 + 1) % 1, zm = l.zehe[1] + (l.hind ? .065 : -.03) * mv; let z, y = 0, th = 0, last = 0, beug = 0; // Zehe, Hufwinkel, Last, Beugung des Karpus
        if (w < d) { const q = w / d; z = zm + S * (.5 - q); last = Math.sin(PI * clamp(q * 1.08)); const r = smooth(.62, 1, q); th = r * r * lerp(.55, .95, lauf) * (l.hind ? 1.15 : 1); }
        else { const q = (w - d) / (1 - d), q2 = q * q, q3 = q2 * q, m = -S * (1 - d) / d * .45; z = zm + (2 * q3 - 3 * q2 + 1) * -S / 2 + (q3 - 2 * q2 + q) * m + (3 * q2 - 2 * q3) * S / 2 + (q3 - q2) * m; const b = Math.sin(PI * Math.pow(q, .82)); y = b * hoch * (l.hind ? .72 : 1); th = lerp(lerp(.55, .95, lauf) * (l.hind ? 1.15 : 1), 0, smooth(.35, .93, q)) + Math.sin(PI * Math.min(1, q * 1.25)) * (l.hind ? .3 : .55) * (q < .8 ? 1 : 0); beug = Math.pow(Math.sin(PI * Math.min(1, q * 1.12)), 1.3) * (l.hind ? 0 : lerp(.55, 1.05, lauf) + fa * .35); }
        const st = l.zehe[1] + l.dz, rk = l.hind ? this.ruh[i - 2] : 0; y = y * mv + Math.sin(PI * clamp(mv)) * .02 * (v < .1) + rk * .008; z = lerp(st + rk * .12, z, mv); th = th * mv + rk * .62; beug *= mv; last *= mv; if (graz > .01 && !l.hind) z += graz * (i ? -.13 : .16) * (1 - mv);
          l.zs = st + rk * .12 + (l.hind ? 0 : graz * (i ? -.13 : .16));
          if (steht) { l.hz ??= l.zs; // letzte Schritte einzeln absetzen, danach stehen die Hufe, auch wenn sich das Pferd auf der Stelle dreht
            if (l.sa) { l.st = Math.min(1, l.st + dt / (Math.abs(om) > .5 ? .22 : .3)); const q = smooth(0, 1, l.st), a = l.sa; l.hz = lerp(a[0], l.zs, q); l.hx = lerp(a[1], 0, q); l.hy = lerp(a[2], 0, q) + Math.sin(PI * l.st) * clamp(Math.abs(a[0] - l.zs) * .3, .025, .07); l.ht = lerp(a[3], 0, q) + Math.sin(PI * l.st) * .35; if (l.st >= 1) l.sa = null; }
            else { const n = om * dt; l.hx -= n * l.hz; l.hz += n * l.hx; } z = l.hz; y = l.hy + rk * .008; l.px = l.hx; th = l.ht + rk * .62; beug = l.hind ? 0 : clamp(l.hy * 6, 0, .5); last = 0; }
          else { const stand = w < d; if (l.neu) { l.ez = (l.zv ?? z) - z; l.neu = 0; } l.zv ??= z; if (stand) { const n = om * dt; if (l.frei) l.frei = 0; else { l.ez = clamp(l.zv - vs * dt + n * l.px - z, -.22, .22); l.px = clamp(l.px - n * l.zv, -.2, .2); } } else { l.frei = 1; const n = (w - d) / (1 - d); l.ez *= Math.exp(-(6 + 14 * n) * dt); l.px = damp(l.px, clamp(om * zm * d * umlauf * .5, -.12, .12), 6 + 12 * n, dt); } z += l.ez; }
          l.zv = z; l.yv = y; l.tv = th;
        if (sp) { const S = SPRUNG, wo = (yy, zz) => { dreh(G, yy - A.rumpf.y, zz - A.rumpf.z, rw); G[0] += A.rumpf.y + body.position.y; G[1] += A.rumpf.z; }, bo = -this.hoehe; y += bo; let k = 0; // k: wie viel der Sprung statt der Gangart bestimmt
          if (l.hind) { const an = .125 + (i % 2) * .02, ab = .25, z0 = l.zehe[1] + Math.min(.52, bv * .06); k = 1 - smooth(.90, 1.04, sp); if (sp < 1e-3 || !l.v0) l.v0 = [z, Math.max(0, y - bo), th];
            const steh = z0 - bv * (sp - an), q = clamp(sp / an), hx = smooth(.16, ab, sp) * 1.05; let yb, zb, tb; if (sp < an) { yb = bo + lerp(l.v0[1], 0, smooth(0, 1, q)) + .09 * Math.sin(PI * q); zb = lerp(l.v0[0], z0, .5 * q + .5 * smooth(0, 1, q)); tb = lerp(l.v0[2], 0, q) + .4 * Math.sin(PI * q); } else { yb = bo; zb = steh; tb = hx; }
            const f = smooth(ab - .01, ab + .10, sp); if (f) { wo(S.hy(sp) + (i % 2) * .025, S.hz(sp) - (i % 2) * .03); const an2 = l.zehe[1] - .02 + z0 - l.zehe[1] - bv * (ab - an); if (f < 1) zb = Math.max(zb, an2 - .35); yb = lerp(Math.max(yb, bo), Math.max(G[0], bo), f); zb = lerp(zb, G[1], f); tb = lerp(tb, S.ht(sp), f); } y = lerp(y, yb, k); z = lerp(z, zb, k); th = lerp(th, tb, k); last = lerp(last, sp < ab ? Math.sin(PI * clamp((sp - an) / (ab - an))) * 1.2 : 0, k); if (sp > .8) y = Math.max(y, bo); }
          else { const an = i % 2 ? .82 : .872, ds = Math.min(.13, 1 / bv), ab = an + ds, z0 = l.zehe[1] + Math.min(.42, bv * .06); k = smooth(0, .09, sp) * (1 - smooth(ab + .02, ab + .19, sp)); const lu = smooth(.05, .2, sp) * (1 - smooth(.7, .82, sp)), v2 = sp - (i % 2 ? -.035 : .03) * lu; wo(S.vy(v2) + (i % 2 ? .055 : -.03) * lu, S.vz(v2) + (i % 2 ? .05 : -.04) * lu); let yb = Math.max(G[0], bo), zb = G[1], tb = S.vt(v2), gb = S.vb(v2) + (i % 2 ? .12 : -.18) * lu; const f = smooth(an - .08, an, sp); if (f) { const q = clamp((sp - an) / (ab - an)), nach = clamp((sp - ab) / .17); yb = lerp(yb, bo + .20 * smooth(0, 1, nach), f); zb = lerp(zb, z0 - bv * Math.min(sp - an, ds + (sp - ab) * .4), f); tb = lerp(tb, q * q * .8 + nach * .5, f); gb = lerp(gb, nach * .9, f); }
            y = lerp(y, yb, k); z = lerp(z, zb, k); th = lerp(th, tb, k); beug = lerp(beug, gb, k); last = lerp(last, sp > an && sp < ab ? Math.sin(PI * (sp - an) / (ab - an)) * 1.5 : 0, k); } }
        const lf = l.hub = damp(l.hub, this.lift === i ? 1 : 0, 6, dt); if (lf > .001) { y = lerp(y, l.hind ? .40 : .43, lf); z = lerp(z, l.zehe[1] - (l.hind ? .2 : .36), lf); th = lerp(th, l.hind ? 1.15 : 1.75, lf); beug = lerp(beug, l.hind ? 0 : 1.5, lf); }
        l.feder = damp(l.feder, last * lerp(.14, .34, clamp(v / 9)), 26, dt); const ps = th * .62 - l.feder; // Fessel federt durch
        dreh(D, l.d5[0], l.d5[1], th); dreh(E, l.d4[0], l.d4[1], ps); let ty = y + D[0] + E[0] - body.position.y, tz = z + D[1] + E[1];
        // Wurzel des Beins nach Rumpf- und Beckenkippung; Gegenrechnung ins Längsschnitt-System
        const pk = l.hind ? A.becken : A.brust; dreh(F, pk.y - A.rumpf.y, pk.z - A.rumpf.z, rw); const oy = A.rumpf.y + F[0], oz = A.rumpf.z + F[1], wb = bew[l.hind]; let sig = 0, ay, az;
        if (l.sch) { sig = clamp(-(z - l.zehe[1]) * .42, -.3, .26) - la * .1; l.sch.rotation.x = sig; dreh(F, l.schq[0] - pk.y, l.schq[1] - pk.z, wb); dreh(G, l.q[0][0] - l.schq[0], l.q[0][1] - l.schq[1], wb + sig); ay = oy + F[0] + G[0]; az = oz + F[1] + G[1]; } else { dreh(F, l.q[0][0] - pk.y, l.q[0][1] - pk.z, wb); ay = oy + F[0]; az = oz + F[1]; } ay += l.x * roll[l.hind];
        const R2 = (ty - ay) ** 2 + (tz - az) ** 2, k2 = l.hind ? 1 : -1, k3 = l.hind ? -.92 : .12, form = f => { dreh(D, l.d2[0], l.d2[1], k2 * f); dreh(E, l.d3[0], l.d3[1], (k2 + k3) * f + beug); F[0] = l.d1[0] + D[0] + E[0]; F[1] = l.d1[1] + D[1] + E[1]; return F[0] * F[0] + F[1] * F[1]; };
        let a = l.hind ? -.42 : -.42, b = l.hind ? 1.9 : 1.38; const Rm = Math.sqrt(form(a)) - .018, R1 = Math.sqrt(R2), R3 = R1 > Rm ? (Rm + .018 * (1 - Math.exp((Rm - R1) / .018))) ** 2 : R2; /* kurz vor der Streckung weich auslaufen, sonst schnappen Ellenbogen und Knie durch */ for (let n = 0; n < 15; n++) { const m = (a + b) / 2; if (form(m) > R3) a = m; else b = m; } const f = (a + b) / 2; l.rest = Math.sqrt(R2) - Math.sqrt(form(f)); l.w = w / d; const w1 = Math.atan2(tz - az, ty - ay) - Math.atan2(F[1], F[0]), a1 = Math.atan2(Math.sin(w1), Math.cos(w1)), a2 = a1 + k2 * f, a3 = a2 + k3 * f + beug;
        l.K[0].rotation.x = a1 - wb - sig; l.K[0].rotation.z = clamp(-roll[l.hind] + (l.px * (1 - la) - body.position.x + roll[l.hind] * (ay + body.position.y * 0 - A.rumpf.y)) / Math.max(.6, ay - ty), -.3, .3) * (1 - lf); l.K[1].rotation.x = a2 - a1; l.K[2].rotation.x = a3 - a2; l.K[3].rotation.x = ps - a3; l.K[4].rotation.x = th - ps; });

      // Hals und Kopf
      const md = this.mood, brumm = md === 'ernst' || md === 'traurig' ? 1 : 0, wach = md === 'froh' || md === 'ueberrascht' ? 1 : 0; this.br = damp(this.br || 0, brumm, 3, dt); this.wa = damp(this.wa || 0, wach, 3, dt);
      const nick2 = walk * mv * Math.sin(p * 2 + .6) * .075 + gal * mv * (1 - sw) * Math.sin(p - 1.1) * .1 + (T1 * mv * .042 + trab * .026) * Math.sin(p * 2 + .4) + T1 * mv * .014 * Math.sin(p - .5), ruhe = Math.sin(t * .55) * .024 + (1 - mv) * (atem * .008 + ku * (.016 * Math.sin(t * 1.9 - .5) + .022 * Math.sin(t * .62))) + rs * .03;
      this.schnaubT -= dt; if (this.schnaubT < 0) { this.schnaubT = 14 + Math.random() * 22; if (mv < .3 && graz < .3) this.schnaub = 1; } this.schnaub = Math.max(0, this.schnaub - dt * .85); const sn = Math.sin(PI * this.schnaub), zit = sn * Math.sin(this.schnaub * 34);
      const heb = -fa * .16 + gal * .17 - this.wa * .1 + this.br * .16 + (sp ? SPRUNG.hals(sp) : 0) + walk * mv * .05, sicht = clamp(this.look || (wen.o ? (() => { VA.copy(wen.o.hier).applyMatrix4(WI.copy(root.matrixWorld).invert()); const a = Math.atan2(VA.x, VA.z - .5); return Math.abs(a) < 2.3 ? a * (ku > .3 || Math.sin(t * .4) > -.35 ? 1 : .2) : 0; })() : 0), -1.3, 1.3) * .5 * (1 - ku * .4) + gi * .1 * mv, L = this.blick = damp(this.blick || 0, sicht + (1 - mv) * (1 - graz) * (1 - ku * .8) * .15 * Math.sin(t * .43) * Math.sin(t * .17 + 1) + T1 * mv * .035 * Math.sin(p + .3), 4, dt), kau = graz * Math.sin(t * 5.6);
      const GR = [1.3, .42, .14, -.22, -1.16], RU = [nick2 + ruhe + heb, nick2 * .4 + heb * .5, -nick2 * .2 - fa * .05, -nick2 * .4 + fa * .06, -nick2 * lerp(.7, .25, T1) + .02 + fa * .26 - gal * .16 + this.br * .08 - this.wa * .05 - (sp ? SPRUNG.hals(sp) * .7 + SPRUNG.nick(sp) * .45 : 0) + sn * .1]; if (ku > .001) [.34, .14, .06, 0, .1].forEach((x, k) => { RU[k] += x * ku; }); H.forEach((b, k) => { const g = graz * graz * (3 - 2 * graz); b.rotation.set(lerp(RU[k], GR[k] + (k === 4 ? kau * .03 : k === 0 ? Math.sin(t * .8) * .03 : 0), g) , L * [.2, .22, .22, .2, .32][k] * (1 - g * .5) + (k === 4 ? zit * .05 : 0), (k === 4 ? Math.sin(t * .43) * (.02 + ku * .03) * (1 - mv) - L * .1 + zit * .05 : 0)); });
      if (ku > .01 || wen.o) { T.kopf.updateWorldMatrix(true, false); this.stirn.set(-A.kopf.x, 1.6 - A.kopf.y, .925 - A.kopf.z).applyMatrix4(T.kopf.matrixWorld); }
      T.kiefer.rotation.set(Math.max(0, kau) * .07 + sn * .06, 0, graz * Math.cos(t * 5.6) * .03);
      ohren.forEach((e, k) => { const s = k ? -1 : 1; if (Math.random() < dt * lerp(.42, .15, mv)) this.flick[k] = 1; this.flick[k] = Math.max(0, this.flick[k] - dt * 3.6); const fl = Math.sin(this.flick[k] * TAU) * .3 * this.flick[k], horch = smooth(-.15, .35, Math.sin(t * lerp(.5, .7, k) + k * 2.6)) * .5 * (1 - gal) * (1 - this.wa), back = gal * .35 + this.br * .6 + T1 * .06; e.rotation.set(damp(e.rotation.x, -back * .8 + this.wa * .14 + fl * .3 + la * .1, 9, dt), damp(e.rotation.y, s * (horch * 1.3 + back * .7) + L * .3, 7, dt) + fl * .5, -s * (back * .22) + fl * .35); });
      // Lider: beide Augen schließen immer gleich
      const bz = q => { const r = q % 1; return r < .03 ? Math.sin(r / .03 * PI) : 0; }, bl = Math.max(bz(t * .21), bz(t * .083 + .4)), ld = Math.max(bl, ku * .72, graz * .38, this.br * .26, rs * .16 * (1 - this.wa), sn * .5); u.uLid.value.set(ld, ld);

      // Langhaar: Fahrtwind, Schwerkraft und Trägheit
      const fl = this.fly = damp(this.fly, clamp(v / 12), 3, dt), hx = rw + T.brust.rotation.x, stoss = clamp(-this.vy * .55, -.5, .5), wind = Math.sin(t * 1.3) * .035 + Math.sin(t * 2.9) * .014; let hs = hx;
      maehne.forEach((f, k) => { const j = k >> 1, s = k % 2 ? -1 : 1; if (!(k % 2)) hs += H[j].rotation.x; const wl = Math.sin(t * (6 + fl * 6) - j * .9 + k) * fl * .07; federn(f, -fl * .5 - hs * lerp(.42, .66, graz) - nick2 * 1.5 + wl, s * (fl * .13 + stoss * .55 + graz * (j < 2 ? .34 : .12)) + wind - L * .12 + wl * s - rumpf.rotation.z * .8, dt); f.b.rotation.set(clamp(f.x, -1.6, .5), 0, s > 0 ? clamp(f.z, -.05, .5) : clamp(f.z, -.5, .05)); });
      const kw = hs + H[4].rotation.x; federn(schopf, -clamp(kw, -.2, 1.1) * .3 - fl * .42 - stoss * .5 + sn * .1, wind * .8 + zit * .2 - L * .1, dt); schopf.b.rotation.set(clamp(schopf.x, -.75, .06), 0, clamp(schopf.z, -.2, .2));
      const trag = T1 * .3 + la * .25 + fa * .06, wed = Math.sin(t * 1.15) * .07 * (1 - gal) * (.4 + .6 * Math.max(0, Math.sin(t * .21))) + walk * mv * .075 * Math.sin(p + .4) + trab * .05 * Math.sin(p); schweif.forEach((f, k) => { const nach = k ? schweif[k - 1] : null; federn(f, [.42, .3, .1, -.04, -.08][k] * fl * 1.25 + trag * [1, .25, -.25, -.3, -.2][k] - (k ? 0 : (rw + bn) * .8) + (k ? clamp(nach.vx, -4, 4) * -.055 : 0) - clamp(this.vy, -.8, .8) * .16 * (k + 1) * .5 + Math.sin(t * (5 + fl * 5) - k * .9) * fl * .05 + gal * mv * (1 - sw) * [.05, .07, .10, .13, .15][k] * Math.sin(p - 1 - k * .75), (k ? nach.z * .6 - nach.vz * .085 : wed * 1.35 + (trab * .03 + T1 * mv * .07) * Math.sin(p) - rl * .03) + gi * .06 * mv + wind * .35 * k, dt); f.b.rotation.set(clamp(f.x, -.6, 1), 0, clamp(f.z, -.5, .5)); });

      // Zügel und Steigbügel folgen Händen und Füßen der Reiterin
      const reiter = saddle.children[seats]?.userData; if (zg && dt) { T.kopf.updateWorldMatrix(true, false); /* nicht root.updateMatrixWorld: das ruht außer Sicht (figuren.js), dann hingen die Zügel am alten Ort */ const P = zg.geometry.attributes.position; for (let s = 0; s < 2; s++) { const x = s ? -1 : 1; VA.set(x * .085 - A.kopf.x, 1.36 - A.kopf.y, .92 - A.kopf.z).applyMatrix4(T.kopf.matrixWorld); body.worldToLocal(VA); if (reiter?.hands) { reiter.hands[s].getWorldPosition(VB); body.worldToLocal(VB); const w = smooth(1.12, 1.4, VA.distanceTo(VB)); if (w) VB.lerp(VC.set(x * .06, 1.40 + body.position.y, .16), w); /* Hände noch zu weit weg: Zügel liegen auf dem Hals */ } else VB.set(x * .06, 1.40 + body.position.y, .16); const lg = VA.distanceTo(VB), sack = clamp(.07 + (reiter?.hands ? 0 : .06) - (lg - .8) * .2, .015, .2);
        for (let i = 0; i < LANG; i++) { const q = i / (LANG - 1), k = Math.sin(PI * q), X = lerp(VA.x, VB.x, q) + x * k * .1 * (1 - graz * .4), Y = lerp(VA.y, VB.y, q) - k * sack, Z = lerp(VA.z, VB.z, q); for (let j = 0; j < 4; j++) { const n = zg0 + (s * LANG + i) * 4 + j, a = j === 1 ? 1 : j === 3 ? -1 : 0, b = j === 0 ? 1 : j === 2 ? -1 : 0; P.setXYZ(n, X + a * .003, Y + b * .0085, Z); } } } P.clearUpdateRanges(); P.addUpdateRange(zg0 * 3, 2 * LANG * 4 * 3); P.needsUpdate = true; }
      buegel.forEach((b, i) => { const s = i ? -1 : 1; VB.set(s * .01, -.505, -.01); let nah = 0; if (reiter?.feet) { reiter.feet[i].getWorldPosition(VA); saddle.worldToLocal(VA); VA.y -= .045; VA.z += .055; VA.sub(b.p0); const l = VA.length(); nah = (1 - smooth(.09, .17, Math.abs(l - .525))) * smooth(.12, .3, -VA.y) * (1 - smooth(.12, .24, Math.abs(VA.x))); } // Riemen hat feste Länge: Der Bügel folgt dem Fuß nur in Reichweite, sonst hängt er am Sattel
        b.an = reiter?.feet ? b.an === undefined || nah < b.an ? nah : damp(b.an, nah, 9, dt) : 0; if (b.an > .001) VA.lerp(VB, 1 - b.an); else VA.copy(VB); const lr = VA.length(), l = clamp(lr, .47, .585); VA.multiplyScalar(l / lr); b.scale.y = l / .335; b.quaternion.setFromUnitVectors(UNTEN, VA.divideScalar(l)); });
    } };
  h.setClean(1); return h;
}
// Steigbügel mit Riemen; hängt am Punkt (0, 0, 0) nach unten
let BG; function BUEGEL() {
  if (!BG) { const teile = [[new THREE.BoxGeometry(.008, .285, .026).translate(0, -.14, 0), '#33190d'], [new THREE.TorusGeometry(.052, .0075, 6, 16, PI * 1.2).rotateZ(-PI * .1).translate(0, -.302, 0), '#cfccc4'], [new THREE.BoxGeometry(.088, .01, .036).translate(0, -.337, 0), '#cfccc4']]; BG = teile.map(([g, f]) => { const n = g.attributes.position.count, q = C(f); return { p: g.attributes.position.array, n: g.attributes.normal.array, c: Float32Array.from({ length: n * 3 }, (_, i) => [q.r, q.g, q.b][i % 3]), i: g.index.array }; }); }
  return BG;
}
// Das ganze Geschirr als ein Netz mit Gelenknummern: 0 Rumpf, 1 Kopf, 2 und 3 Bügel, 4 Zügel. Die Vorlage je Farbe bleibt, jedes Pferd bekommt eine eigene Kopie
const GESCHIRR = {};
function geschirr(pad) {
  const V = GESCHIRR[pad] ??= (() => {
    const p = [], n = [], c = [], b = [], ix = [], dazu = (t, k) => { const v = p.length / 3; for (const x of t.p) p.push(x); for (const x of t.n) n.push(x); for (const x of t.c) c.push(x); for (let i = 0; i < t.p.length / 3; i++) b.push(k, 0, 0, 0); for (const i of t.i) ix.push(i + v); }, aus = m => { const a = m.geometry.attributes, N = a.position.count, f = q => { const o = new Float32Array(N * 3); for (let i = 0; i < N; i++) o.set([q.getX(i), q.getY(i), q.getZ(i)], i * 3); return o; }; return { p: f(a.position), n: f(a.normal), c: f(a.color), i: m.geometry.index?.array ?? Uint32Array.from({ length: N }, (_, i) => i) }; };
    dazu(aus(zeug('sattel', pad)), 0); dazu(aus(zeug('trense', '#fff')), 1); for (const k of [2, 3]) for (const t of BUEGEL()) dazu(t, k); const zuegel = p.length / 3;
    { const N = 2 * LANG * 4, t = { p: new Float32Array(N * 3), n: new Float32Array(N * 3), c: new Float32Array(N * 3).fill(.05), i: [] }; for (let q = 0; q < N; q++) { const j = q % 4; t.n[q * 3] = j === 1 ? 1 : j === 3 ? -1 : 0; t.n[q * 3 + 1] = j === 0 ? 1 : j === 2 ? -1 : 0; } for (let s = 0; s < 2; s++) for (let i = 0; i < LANG - 1; i++) for (let j = 0; j < 4; j++) { const a = (s * LANG + i) * 4 + j, b = (s * LANG + i) * 4 + (j + 1) % 4; t.i.push(a, b, b + 4, a, b + 4, a + 4); } dazu(t, 4); }
    const g = new THREE.BufferGeometry(), F = (k, a) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); F('position', p); F('normal', n); F('color', c); g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(b, 4)); g.setAttribute('skinWeight', new THREE.Uint8BufferAttribute(b.map((_, i) => i % 4 ? 0 : 255), 4, true)); g.setIndex(ix); g.userData.zuegel = zuegel; return g;
  })();
  const g = V.clone(); g.userData = { zuegel: V.userData.zuegel }; g.attributes.position.setUsage(THREE.DynamicDrawUsage); return g;
}
