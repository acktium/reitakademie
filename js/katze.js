// Momo und Milo als bewegte 3D-Figuren (modelle/momo.glb, modelle/milo.glb; gebaut von werkzeuge/katze.py).
// Jede Haltung liefert einen Satz Zahlen (Rumpf, Hals, Kopf, Schwanz, Lider, vier Pfoten); die Sätze werden weich gemischt und erst
// am Ende in Knochen umgerechnet. Pfoten sind Ziele im Raum (Beine folgen), darum rutscht im Schritt nichts.
import * as THREE from 'three';
import { roh, kopie } from './figuren.js';
import { melde, naechster } from './mensch.js';
import { clamp, lerp, smooth, damp, angDiff } from './geo.js';

const PI = Math.PI, sin = Math.sin, cos = Math.cos, V3 = THREE.Vector3, Q4 = THREE.Quaternion, X = new V3(1, 0, 0), Y = new V3(0, 1, 0);
// Zahlen einer Haltung. Rumpf: x y z Versatz der Rückenmitte, rx ry rz Neigung/Drehung/Rollen, bu Buckel (+) oder Hohlkreuz (-), se seitliche Biegung, tw Verwindung.
// nx Hals, kx ky kz Kopf (gegen die Figur, nicht gegen den Hals). te td Schwanz: Höhe der Wurzel und Zunahme je Glied, ta tb dasselbe zur Seite, tg Schwanz auf den Boden legen.
// zu Zunge heraus (0..1), ni Nicken beim Lecken (die Pfote macht es nicht mit). ma linke Vorderpfote folgt dem Kopf, mx my mz Stelle dort.
// lo lu Lider zu (0..1), fr Lidspalte beim Schließen: 0 tief (ruhig, schläfrig) bis 1 hoch gewölbt (zufrieden), oh Ohren zurück, oa Ohren nach aussen. Pfote i: x y z Ballen, p Handgelenk/Mittelfuss kippen, d Knie nach aussen, s Schulter/Hüfte vor, w Pfote gedreht.
const N = ['x', 'y', 'z', 'rx', 'ry', 'rz', 'bu', 'se', 'tw', 'nx', 'kx', 'ky', 'kz', 'te', 'td', 'ta', 'tb', 'lo', 'lu', 'oh', 'oa', 'at', 'tg', 'fr', 'ma', 'mx', 'my', 'mz', 'ni']; N.push('zu'); for (let i = 0; i < 4; i++) for (const k of 'xyzpdsw') N.push('f' + i + k);
const RUECKEN = ['becken', 'ws1', 'ws2', 'ws3', 'brust'], BEINE = [['obeL', 'ellL', 'vpfL'], ['obeR', 'ellR', 'vpfR'], ['hueL', 'knieL', 'sprL', 'zehL'], ['hueR', 'knieR', 'sprR', 'zehR']];
const HALB = [['gob', 'obe'], ['gel', 'ell'], ['gvp', 'vpf'], ['ghu', 'hue'], ['gkn', 'knie'], ['gsp', 'spr']].flatMap(([g, c]) => ['L', 'R'].map(s => [g + s, c + s])); // halbe Gelenke: drehen sich halb mit und halten Ellbogen, Knie und Pfotengelenk dick
const ART = {
  momo: { schritt: .225, lauf: .33, takt: 5.4, renntakt: 3.1, buck: .52, fall: .022, duck: .017, spur: .6, wiege: .035, roll: .03, hub: .036, renhub: .022, lid: .2, wach: 1, sitz: 2.6, liegt: 1e9, schlaf: 46, traege: 1 },
  milo: { schritt: .2, lauf: .285, takt: 5.4, renntakt: 2.75, buck: .36, fall: .03, duck: .012, spur: .9, wiege: .05, roll: .085, hub: .03, renhub: .004, lid: .24, wach: .5, sitz: 1.8, liegt: 10, schlaf: 26, traege: .72 },
};
const _v = new V3(), _w = new V3(), _d = new V3(), _h = new V3(), _f = new V3(), _a = new V3(), _b = new V3(), _q = new Q4(), _r = new Q4(), _e = new THREE.Euler(), _m = new THREE.Matrix4();
const eul = (q, x, y, z) => q.setFromEuler(_e.set(x, y, z, 'YXZ'));
const rahmen = (q, d, h) => { _a.copy(h).addScaledVector(d, -h.dot(d)).normalize(); _b.crossVectors(_a, d); return q.setFromRotationMatrix(_m.makeBasis(_a, d, _b)); }; // Richtung d und Gelenkachse h -> Drehung

const TIEF = new Set(['sitz', 'putz', 'lehn', 'lieg', 'schlaf']);
const ZU = { wer: null }; // wer zuletzt geblinzelt hat
export function machKatze(kind) {
  const k = kopie(kind); if (!k) return null;
  const { root, teile: T } = k, A = ART[kind] || ART.momo, milo = kind === 'milo', B = {}, daten = T.becken.userData || {};
  // Knochen in Reihenfolge vom Becken nach aussen, mit Ruheort; g = Drehung gegen die Figur, o = Ort in der Figur
  T.becken.updateMatrixWorld(true); T.becken.traverse(b => { if (b.isBone) { const ort = b.getWorldPosition(new V3()); B[b.name] = { b, ruh: ort, v: b.position.clone(), g: new Q4(), o: ort.clone(), e: B[b.parent?.name] || null }; } });
  const R = n => B[n].ruh, beine = BEINE.map((n, i) => { const j = n.map(q => B[q]), hin = i > 1, ball = hin ? j[3].ruh.clone() : j[2].ruh.clone().add(_v.set(0, .014 - j[2].ruh.y, .026)), s = i % 2 ? -1 : 1;
    const r = j.slice(0, 2).map((q, m) => { const d = j[m + 1].ruh.clone().sub(q.ruh), l = d.length(); d.normalize(); return { l, inv: rahmen(new Q4(), d, X).invert() }; }); return { j, hin, s, ball, auf: j[2].ruh.clone().sub(ball), r }; });
  for (let i = 0; i < 4; i += 2) { const a = beine[i].ball, b = beine[i + 1].ball, x = (a.x - b.x) / 2, z = (a.z + b.z) / 2; a.x = x; b.x = -x; a.z = b.z = z; }
  const schwanz = [1, 2, 3, 4, 5, 6, 7, 8].map(i => B['sw' + i]); schwanz.forEach((s, i) => { s.d = (i < 7 ? schwanz[i + 1].ruh.clone() : new V3(...(daten.schwanz?.[0] || [0, 0, -1]))).sub(s.ruh).normalize(); s.y = s.yv = s.x = s.xv = 0; });
  const vz = beine[0].ball.z, hz = beine[2].ball.z, vx = beine[0].ball.x, hx = beine[2].ball.x, sy = R('obeL').y, LID = daten.lid || { auf: 45, ab: -40 }, psi = daten.psi || 0, achse = [1, -1].map(s => new V3(cos(psi), 0, -s * sin(psi)));

  const grund = () => { const o = {}; for (const n of N) o[n] = 0; beine.forEach((b, i) => { o[`f${i}x`] = b.ball.x; o[`f${i}y`] = b.ball.y; o[`f${i}z`] = b.ball.z; }); o.te = .5; o.td = .1; o.lo = A.lid; o.lu = .1; o.at = 1; return o; }, GR = grund();
  // Ferse flach auf dem Boden: Kippwinkel, bei dem das Sprunggelenk dicht Ã¼ber dem Gras liegt
  const FL = (() => { const a = beine[2].auf; let p = 0; while (p > -1.3 && a.y * cos(p) - a.z * sin(p) > (milo ? .012 : .007)) p -= .02; return p; })();
  const pf = (o, i, x, y, z, p = 0, d = 0, s = 0, w = 0) => { const a = 'f' + i; o[a + 'x'] = x; o[a + 'y'] = y; o[a + 'z'] = z; o[a + 'p'] = p; o[a + 'd'] = d; o[a + 's'] = s; o[a + 'w'] = w; };
  const zug = u => { return [cos(2 * PI * (u - .03)) * .5 + .5, smooth(.06, .22, u) * (1 - smooth(.56, .76, u))]; }; // ein Leckzug: Kopf tief und Zunge heraus, nach oben ziehen, Zunge zurück

  // --- Haltungen: (o, t, m) t = Zeit in dieser Haltung, m = die Katze
  const H = {
    steh(o, t, m) { const w = sin(m.t * .7); o.x = w * .005; o.rz = w * .02; o.y = -.002; o.kx = -.05; o.te = .75; o.td = .12; o.f0x = vx * .85; o.f1x = -vx * .85;
      const g = smooth(.1, .5, t) * (1 - smooth(2.6, 3.4, t)); o.te = lerp(.75, 1.35, g); o.td = lerp(.12, .06, g); }, // Schwanz hoch zur Begrüßung
    gang(o, t, m) {
      const v = m.v, r = m.renn, tr = m.trab, p = m.phase, be = m.stand, ex = Math.min(v * be / m.f, lerp(A.schritt, A.lauf, r)), VS = [lerp(lerp(.25, .5, tr), .56, r), lerp(lerp(.75, 1, tr), .68, r), lerp(0, .02, r), lerp(.5, .12, r)], schl = 1 - smooth(.5, 1.6, v);
      for (let i = 0; i < 4; i++) {
        const b = beine[i]; let u = (p + VS[i]) % 1, z, y = 0, pi; const hin = b.hin;
        if (u < be) { const t = u / be; z = ex * (.5 - t); pi = hin ? lerp(-.28, .42, t) + .25 * smooth(.6, 1, t) : .75 * smooth(.62, 1, t); }
        else { const t = (u - be) / (1 - be), t2 = t * t, t3 = t2 * t, st = -ex * (1 - be) / be * .55; z = (6 * t2 - 4 * t3 - 1) * ex * .5 + (2 * t3 - 3 * t2 + t) * st; const bo = sin(PI * Math.pow(t, .8)); y = bo * (A.hub * (hin ? .8 : 1.1) + r * A.renhub);
          pi = hin ? lerp(.67, -.28, smooth(.15, 1, t)) + .55 * sin(PI * t) * (1 - .4 * t) : lerp(.75, -.05, smooth(.3, 1, t)) + 1.0 * sin(PI * Math.pow(t, .85)); }
        pf(o, i, b.ball.x * lerp(A.spur, .8, r), b.ball.y + y, b.ball.z + z + (hin ? .012 : .004), pi * smooth(0, .12, ex), hin ? 0 : .05, clamp(z / .1, -1, 1) * (hin ? .02 : .028));
      }
      const a = p * 2 * PI, q = 1 - r, s = sin(a + .5), g = a + 2.4;
      o.y = -A.duck * (1 + schl * .5) - .004 + (cos(2 * a + .8) * lerp(.003, .008, tr) * q) + sin(g) * A.fall * r + r * .006; o.x = -s * A.roll * .16 * q; o.rz = s * A.roll * q; o.se = -cos(a + .5) * A.wiege * 4 * q * (1 - tr * .5); o.tw = -s * A.roll * 1.6 * q; o.ry = cos(a + .5) * A.wiege * .3 * q;
      o.bu = .12 * schl + r * (.12 + A.buck * sin(a + 2.39)); o.rx = r * .13 * sin(a + 3.6) + .02;
      o.nx = lerp(.45 * schl * (milo ? .45 : 1) + .06, .3, r); o.kx = lerp(.02, -.05, r) + .04 * cos(2 * a - .5) * q + .05 * sin(a + 3.2) * r; o.kz = -s * A.roll * .3 * q; o.z = 0;
      const ho = (1 - schl) * q; o.te = lerp(lerp(.12, 1.25, ho), .3, r); o.td = lerp(lerp(.09, .03, ho), .03, r); o.ta = cos(a) * .1 * q; o.tb = .03 * sin(a - 1); o.oh = r * .7 + schl * -.1; o.lo = A.lid * (1 - .5 * r); },
    sitz(o, t, m) { o.rx = SITZ.rx; o.bu = SITZ.bu; o.y = SITZ.y; o.z = SITZ.z; o.nx = -.02; o.kx = .02;
      pf(o, 0, vx * .62, beine[0].ball.y, SITZ.vz, 0, .06); pf(o, 1, -vx * .62, beine[0].ball.y, SITZ.vz - .006, 0, .06); for (const i of [2, 3]) { const s = beine[i].s; pf(o, i, s * hx * (milo ? 1.35 : 1.15), beine[i].ball.y, SITZ.hz, FL, milo ? .5 : .38); }
      const w = sin(m.t * 1.1) * .06; o.tg = 1; o.te = -.5; o.ta = .55; o.tb = .36 + w * .4; o.oh = 0; },
    putz(o, t, m) { H.sitz(o, t, m); const z = (t + .45 * sin(t * .73)) % 5.2, ohr = smooth(2.3, 2.8, z) * (1 - smooth(4.6, 5.1, z)), [tief, zu] = zug(Math.min(1, m.leck.t / m.leck.d)), l = 1 - ohr, w = sin(m.t * 5.2); // Pfote lecken, dann über das Ohr streichen
      o.kx = lerp(.52, .62 + w * .1, ohr); o.nx = .22; o.ky = lerp(.28, .1, ohr); o.kz = lerp(-.1, -.5 + w * .1, ohr); o.ni = (tief - .5) * .3 * l * m.leck.k; o.zu = zu * l; o.lo = .72; o.lu = .3; o.rz = -.05; o.x = -.006; if (milo) { o.y -= .012; o.f1z = SITZ.vz + .012; }
      o.ma = 1; o.mx = lerp(.005, (milo ? .066 : .062) + w * .004, ohr); o.my = lerp(MAUL.y - (milo ? .001 : .009) + (.5 - tief) * .006, MAUL.y + .062 + w * .022, ohr); o.mz = lerp(MAUL.z + .006, MAUL.z - .022 - w * .012, ohr); o.f0p = lerp(-.15 + (.5 - tief) * .22 * m.leck.k, .5 + w * .1, ohr); o.f0d = .5; o.f0s = .02; o.f1x = -vx * .35; },
    streck(o, t, m) { const a = smooth(0, .9, t) * (1 - smooth(2.3, 3, t)), b = smooth(2.4, 3.1, t) * (1 - smooth(3.9, 4.5, t)); // erst vorn lang, dann nach vorn ziehen und ein Hinterbein strecken
      o.rx = .47 * a - .06 * b; o.bu = -.62 * a - .3 * b; o.y = (milo ? -.03 : -.045) * a - .004 * b; o.z = -.035 * a + .04 * b; o.nx = -.35 * a - .2 * b; o.kx = -.3 * a - .22 * b; o.te = lerp(.7, 1.5, a); o.td = lerp(.12, -.1, a); o.lo = lerp(A.lid, .9, Math.max(a, b)); o.lu = .3 * a; o.oh = .3 * a;
      pf(o, 0, vx * .9, beine[0].ball.y, vz + (milo ? .055 : .085) * a, 0, .1, .03 * a); pf(o, 1, -vx * .9, beine[0].ball.y, vz + (milo ? .05 : .078) * a, 0, .1, .03 * a); o.f2z = hz - .004; o.f3z = hz - .075 * b; o.f3p = .75 * b; o.f3y += .004 * b; },
    lieg(o, t, m) { o.y = LIEG.y; o.rx = LIEG.rx; o.bu = LIEG.bu; o.z = LIEG.z; o.nx = .16; o.kx = .03; // Sphinx: Unterarme nach vorn, Bauch am Boden
      const l = milo ? .082 : .108; pf(o, 0, vx * .8, beine[0].ball.y, vz + l, 0, 1.1); pf(o, 1, -vx * .8, beine[0].ball.y, vz + l - .012, 0, 1.1); for (const i of [2, 3]) { const s = beine[i].s; pf(o, i, s * hx * (milo ? 1.42 : 1.4), beine[i].ball.y, SITZ.hz - .006, FL, .65); }
      o.tg = 1; o.te = -.45; o.ta = .7; o.tb = .3 + sin(m.t * .9) * .02; o.lo = lerp(A.lid, .55, smooth(2, 6, t)); },
    schlaf(o, t, m) { H.lieg(o, t, m); const c = milo ? 1.75 : 2.1, z0 = R('ws2').z; // eingerollt: Rücken als Bogen nach links, Pfoten drehen mit, Kopf auf den Schwanz
      o.se = c; o.rz = milo ? -.05 : .12; o.bu = .3; o.y = liegY - (milo ? .022 : .01); o.rx = -.05; o.z = 0; o.nx = milo ? 2.1 : 2.3; o.kx = milo ? .3 : .42; o.ky = c * .5 + (milo ? .45 : .75); o.kz = .3; o.lo = 1; o.fr = .3; o.lu = .5; o.oh = .2; o.at = 1.9; o.ta = c * .5 + .1; o.tb = .3; o.te = -.5;
      for (let i = 0; i < 4; i++) { const a = 'f' + i, w = c * (i < 2 ? .5 : -.5), x = o[a + 'x'] * (i < 2 ? .8 : .85), z = o[a + 'z'] - z0 - (i < 2 ? .035 : 0); o[a + 'x'] = x * cos(w) + z * sin(w); o[a + 'z'] = z0 + z * cos(w) - x * sin(w); o[a + 'w'] = w; } },
    schmus(o, t, m) { const w = sin(m.t * 2.3), c = cos(m.t * 2.3 + .4); // Momo reibt den Kopf an der Hand, Schwanz senkrecht mit Haken
      o.x = w * .012; o.y = .001; o.rx = -.05; o.bu = -.1; o.se = c * .22; o.rz = w * .05; o.nx = -.22 + c * .06; o.kx = -.3 + .1 * c; o.ky = w * .3; o.kz = -w * .34; o.te = 1.45; o.td = .02; o.tb = .05 * w; o.lo = o.fr = 1; o.lu = .42; o.oh = .28; o.oa = .1;
      o.f0x = vx * .7; o.f1x = -vx * .7; const a = Math.max(0, sin(m.t * 2.3)), b = Math.max(0, -sin(m.t * 2.3)); o.f0y += a * .014; o.f0p = a * .5; o.f1y += b * .014; o.f1p = b * .5; },
    lehn(o, t, m) { H.sitz(o, t, m); const w = sin(m.t * 1.7); o.x = .008 + w * .006; o.rz = -.08 + w * .03; o.nx = -.14; o.kx = -.22 + .05 * sin(m.t * 3.4); o.ky = .16 + w * .14; o.kz = .26 + w * .14; o.lo = o.fr = 1; o.lu = .42; o.oh = .25; o.tb = .27 + sin(m.t * 2) * .07; }, // Milo lehnt sich im Sitzen in die Hand
  };
  const rumpf = o => { eul(_q, o.rx, o.ry, o.rz); RUECKEN.forEach((n, i) => { const b = B[n], j = (i - 2) / 4; b.g.copy(_q).multiply(eul(_r, o.bu * j, o.se * j, o.tw * j)); if (i) b.o.copy(b.v).applyQuaternion(b.e.g).add(b.e.o); else b.o.set(0, 0, 0); }); _v.copy(B.ws2.ruh).add(_w.set(o.x, o.y, o.z)).sub(B.ws2.o); for (const n of RUECKEN) B[n].o.add(_v); };
  // Haltung aus Maßen: Becken auf Höhe by, Schultergelenk auf Höhe oy; Neigung und Versatz ergeben sich
  const passe = (bu, by, oy) => { const o = grund(); o.bu = bu; let a = -1.4, b = .4; for (let n = 0; n < 24; n++) { o.rx = (a + b) / 2; o.y = 0; rumpf(o); o.y = by - B.becken.o.y; const h = _v.copy(B.obeL.v).applyQuaternion(B.brust.g).add(B.brust.o).y + o.y; if (h > oy) a = o.rx; else b = o.rx; }
    o.z = (vz + B.becken.ruh.z) / 2 - (_v.z + B.becken.o.z) / 2 + .02; return { rx: o.rx, bu, y: o.y, z: o.z, vz: _v.z + o.z - .024, hz: B.becken.o.z + o.z + SH }; };
  const SR = milo ? .03 : .024, SH = milo ? .1 : .1, SITZ = passe(milo ? .5 : .42, milo ? .108 : .088, sy + (milo ? .004 : .002)), LIEG = passe(milo ? .12 : .2, milo ? .138 : .112, sy - (milo ? .08 : .124)), liegY = milo ? -.075 : -.128, MAUL = milo ? new V3(0, .002, .125) : new V3(0, -.045, .115);

  const SCHEITEL = milo ? new V3(0, .110, .040) : new V3(0, .103, .022), fy = [0, 0, 0, 0];
  const o = grund(), z = grund(), G = {}; for (const h in H) G[h] = h === 'steh' ? 1 : 0;
  const naechste = h => { if (m.jetzt !== h) { m.jetzt = h; m.seit = 0; } };
  const m = { root, body: T.ws2, head: T.kopf, legs: beine.map(b => ({ up: b.j[0].b, lo: b.j[1].b, s: b.s, hind: b.hin ? 1 : 0 })), tail: schwanz.map(s => s.b), ears: [T.ohrL, T.ohrR], t: Math.random() * 9, phase: Math.random(), kind, mood: null, flick: [0, 0], rest: 0,
    gd: new Q4(), v: 0, f: 2, stand: .6, renn: 0, trab: 0, jetzt: 'steh', seit: 9, pet: 0, zwang: null, haltungen: Object.keys(H), pfoten: beine, blinzel: { t: 0, d: 0, n: (milo ? 1.1 : 2.2) + Math.random() * 1.4 }, auge: { x: 0, y: 0, zx: 0, zy: 0, n: 0 }, schau: { y: 0, x: 0, zy: 0, zx: 0, n: 0 }, gier: root.rotation.y, wende: 0, fuss: beine.map(() => ({ da: 0, x: 0, z: 0, h: 0, s: 1, ax: 0, az: 0, weit: 0, dx: 0, dz: 0 })), G, GA: { ...G }, leck: { t: 0, d: .55, p: 0, k: 1 }, vorher: 0, setz: 9, teS: .5, tdS: .1, vS: 0, nah: 0,
    stirn: root.localToWorld(SCHEITEL.clone().add(B.kopf.ruh)), stirnHoch: new V3(0, 1, 0), // Kopfoberseite zwischen den Ohren und ihre Richtung in der Welt, nach jedem animate frisch: dort liegt die streichelnde Hand
    fern(an) { // ferne Fassung am selben Skelett (modelle/<kind>_fern.glb muss geladen sein)
      if (an && !this.netzFern) { let q; roh[kind + '_fern']?.scene.traverse(x => { if (x.isSkinnedMesh) q = x; }); if (!q) return; const f = this.netzFern = new THREE.SkinnedMesh(q.geometry, q.material), nah = T.fell; f.bind(nah.skeleton, nah.bindMatrix); f.castShadow = f.receiveShadow = true; f.frustumCulled = false; root.add(f); }
      if (this.netzFern) { this.netzFern.visible = !!an; T.fell.visible = T.augen.visible = !an; } },
    animate(dt, speed = 0, pet = 0) {
      dt = Math.min(dt, .1); this.t += dt; const t = this.t; melde(this, 'katze'); // so findet die streichelnde Hand sie
      // Gangart: Takt folgt aus Tempo und Schrittlänge, damit die Standpfote genau mit dem Boden zurückläuft; schnell heißt kürzer am Boden, länger in der Luft
      const v = speed, tief = speed < .05; if (!tief) this.v = speed; // beim Anhalten bleibt der letzte Schritt stehen und blendet aus
      this.trab = damp(this.trab, smooth(.9, 1.7, v), 6, dt); this.renn = damp(this.renn, smooth(2.5, 3.8, v), 5, dt); const ex = lerp(A.schritt, A.lauf, this.renn), be = this.stand = Math.min(lerp(lerp(.64, .45, this.trab), .28, this.renn), ex * lerp(A.takt, A.renntakt + clamp((v - 4) / 8) * 2.2, this.renn) / Math.max(v, .01)); if (!tief) this.f = clamp(v * be / ex, 1.15, 7.5); this.phase = (this.phase + dt * (tief ? 0 : this.f)) % 1;
      // Was tut sie gerade?
      this.seit += dt; this.rest = tief && !pet ? this.rest + dt : 0; this.pet = pet ? this.pet + dt : 0; const r = this.rest;
      if (this.zwang) naechste(this.zwang); else if (!tief) naechste('gang');
      else if (pet) naechste(this.pet < 4 ? (milo ? 'lehn' : 'schmus') : milo ? 'lieg' : 'sitz');
      else if (this.schlief && r < 4.4) naechste('streck'); else { if (r > 4.5) this.schlief = false; const s = r - A.sitz, zy = s % 23; naechste(s < 0 ? 'steh' : r > A.schlaf ? 'schlaf' : s > A.liegt ? 'lieg' : s > 4 && zy > 5 && zy < 15.4 ? 'putz' : 'sitz'); }
      if (this.jetzt === 'schlaf') this.schlief = true; if (!tief) this.schlief = false;
      const K = this.leck; if ((K.t += dt) > K.d + K.p) { K.t = 0; K.d = .46 + Math.random() * .26; K.p = Math.random() < .3 ? .12 + Math.random() * .35 : 0; K.k = .75 + Math.random() * .45; } // kein Leckzug wie der andere
      // Vor dem Hinsetzen oder Hinlegen kommen erst die Hinterpfoten unter den Bauch, dann sinkt der Rumpf
      const tiefe = TIEF.has(this.jetzt); if (tiefe && G.steh + G.gang + G.schmus + G.streck > .6 && this.fuss[2].da) { if (this.seit <= dt) this.vorher = .6; } else this.vorher = 0; if (this.vorher > 0) { this.vorher -= dt; if (this.seit > .1 && [2, 3].every(i => this.fuss[i].s >= 1 && this.fuss[i].fern < .014)) this.vorher = 0; this.setz = 0; } else this.setz += dt;
      const halt = this.vorher > 0;
      const eile = (this.jetzt === 'gang' ? 9 : this.jetzt === 'schmus' || this.jetzt === 'lehn' ? 5.5 : this.jetzt === 'schlaf' || this.jetzt === 'lieg' ? 2.2 : 4) * (this.jetzt === 'gang' ? 1 : A.traege); let su = 0; for (const h in G) { if (!halt) this.GA[h] = damp(this.GA[h], h === this.jetzt ? 1 : 0, eile * 1.8, dt); G[h] = damp(G[h], this.GA[h], eile * 1.8, dt); /* zweistufig: weich an, weich aus */ if (h === this.jetzt) G[h] = Math.max(G[h], halt ? 1e-5 : .002); else if (G[h] < .002) G[h] = 0; su += G[h]; }
      for (const n of N) o[n] = 0; fy.fill(0); let akt = null, og = 0; for (const h in G) if (G[h]) { for (const n of N) z[n] = GR[n]; H[h](z, h === this.jetzt ? this.seit : 1e3, this); const g = G[h] / su; for (const n of N) o[n] += z[n] * g; if (h !== 'gang') { og += g; for (let i = 0; i < 4; i++) fy[i] += (z[`f${i}y`] - beine[i].ball.y) * g; } if (h === this.jetzt) { akt = akt || {}; for (let i = 0; i < 4; i++) { akt['x' + i] = z[`f${i}x`]; akt['z' + i] = z[`f${i}z`]; } } }
      const dg = angDiff(this.gier, root.rotation.y); this.setze(o, akt, dg, og, dt);
      // Kurve: Körper legt und biegt sich hinein, Schwanz schwingt nach
      const vb = this.last = damp(this.last || 0, halt ? 1 : 0, 9, dt), sb = sin(PI * clamp(this.setz / .75)) * (this.setz < .75), nb = this.setz < 1.6 && this.setz > .5 ? sin((this.setz - .5) * 7) * Math.exp(-(this.setz - .5) * 3.5) : 0; o.z += vb * .010; o.kx += vb * .07 + sb * .13 - nb * .05; o.nx += vb * .08 + sb * .14; o.rx += sb * .035; o.y -= sb * .006 + nb * .003; // Brust und Kopf gehen mit und federn nach
      const gi = clamp(dg / Math.max(dt, .001), -6, 6); this.gier = root.rotation.y; this.wende = damp(this.wende, gi, 7, dt); const wd = this.wende, bw = clamp(v / 2); o.se += wd * .1 * bw; o.rz += -wd * .035 * bw; o.ky += wd * .1 * bw;
      // Umschauen, Blick, Blinzeln, Ohren
      const S = this.schau, E = this.auge, wach = (1 - G.schlaf / su) * (1 - o.lo * .8) * (tief ? 1 : .35); if ((S.n -= dt) < 0) { S.n = 1.3 + Math.random() * (milo ? 3.4 : 3.8); const q = Math.random() < .35; S.zy = q ? 0 : (Math.random() - .5) * 1.3; S.zx = q ? 0 : (Math.random() - .6) * .3; E.zx = clamp(S.zy, -.3, .3) * .8; E.zy = S.zx * .5; E.n = .5; if (Math.random() < .45) this.blinzel.n = Math.min(this.blinzel.n, .05); /* beim Umschauen wird oft geblinzelt */ }
      if ((E.n -= dt) < 0) { E.n = .35 + Math.random() * 1.5; E.zx = (Math.random() - .5) * .46; E.zy = (Math.random() - .5) * .18; } S.y = damp(S.y, S.zy * wach, 3.5 * A.traege, dt); S.x = damp(S.x, S.zx * wach, 3.5, dt); o.ky += S.y; o.kx += S.x; o.kz += S.y * .12; E.x = damp(E.x, E.zx * wach, 22, dt); E.y = damp(E.y, E.zy * wach, 22, dt);
      const L = this.blinzel; if ((L.n -= dt) < 0 && ZU.wer && ZU.wer !== L && ZU.wer.t > 0) L.n = .4 + Math.random() * .7; /* nie beide Katzen zugleich */ if (L.n < 0) { ZU.wer = L; L.n = (milo ? 2.3 : 2.1) + Math.random() * (milo ? 3 : 4.2); L.d = L.t = tief && Math.random() < .3 ? .9 : .2; } L.t = Math.max(0, L.t - dt); const bl = L.t > 0 ? Math.pow(sin(PI * L.t / L.d), .7) : 0, lo = Math.max(o.lo, bl), lu = Math.max(o.lu, bl * .4);
      // Streichelt jemand länger oder während sie liegt, sitzt oder schläft: Kopf hebt sich in die Hand
      const hand = pet && (this.zwang || this.pet > 3.6) && tief && naechster(this, 1.5, q => q.art === 'mensch' && q.fn === 'crouch'); this.nah = damp(this.nah, hand ? 1 : 0, 4, dt); const nh = this.nah; if (nh > .01) { const w = sin(t * 2.1), sl = G.schlaf / su; o.kx -= nh * (.13 - .05 * sin(t * 3.4)) * (1 - sl * .5); o.nx -= nh * .1; o.ky += nh * w * .12; o.kz += nh * w * .15; o.fr = lerp(o.fr, 1, nh * (1 - sl)); o.oh += nh * .2; o.ni *= 1 - nh; o.zu *= 1 - nh; }
      this.teS = damp(this.teS, o.te, 5, dt); this.tdS = damp(this.tdS, o.td, 4, dt); const schub = clamp((v * !tief - this.vS) * 1.2, -1, 1); this.vS = damp(this.vS, tief ? 0 : v, 5, dt); o.te = lerp(this.teS, o.te, o.tg) - schub * .22 * (1 - o.tg); o.td = lerp(this.tdS, o.td, o.tg) + schub * .03; // Schwanz bleibt beim Anlaufen zurück und schwingt beim Anhalten nach vorn über
      this.bau(o, Math.max(lo, nh), Math.max(lu, nh * .42), wd, dt); B.kopf.b.updateWorldMatrix(true, false); this.stirn.copy(SCHEITEL).applyMatrix4(B.kopf.b.matrixWorld); this.stirnHoch.set(0, 1, .12).transformDirection(B.kopf.b.matrixWorld);
    },
    // Pfoten im Stand: Jede bleibt stehen, wo sie steht, und wird einzeln in einem kleinen Bogen umgesetzt, wenn die neue Haltung oder eine Drehung sie woanders braucht
    setze(o, akt, dg, og, dt) {
      const F = this.fuss, gang = this.jetzt === 'gang', c = cos(dg), s = sin(dg), sprung = Math.abs(dg) > .5; let los = -1, best = .013, unruhe = 0, tw = 0, gs = 0; for (const h in this.G) { gs += this.G[h]; if (TIEF.has(h)) tw += this.G[h]; } tw /= gs; const hoch = !TIEF.has(this.jetzt); // tw: wie tief das Becken noch ist
      F.forEach((f, i) => { const x = `f${i}x`, z = `f${i}z`, y = `f${i}y`, b = beine[i].ball.y;
        if (gang) { if (f.da === 1) { f.dx = f.x - o[x]; f.dz = f.z - o[z]; } const a = Math.exp(-14 * dt); f.dx *= a; f.dz *= a; o[x] += f.dx; o[z] += f.dz; f.x = o[x]; f.z = o[z]; f.h = o[y] - b; f.s = 1; f.da = 2; return; }
        const frei = this.jetzt === 'streck' && i === 3 && this.seit > 2.2; if (!f.da || sprung) { f.x = akt['x' + i]; f.z = akt['z' + i]; f.h = 0; f.s = 1; } f.da = 1; if (frei) { f.x = damp(f.x, o[x], 14, dt); f.z = damp(f.z, o[z], 14, dt); return; }
        if (dg && !sprung) { const q = f.x * c - f.z * s; f.z = f.x * s + f.z * c; f.x = q; }
        if (f.s < 1) unruhe += 1 - f.s; else { const w = Math.hypot(akt['x' + i] - f.x, akt['z' + i] - f.z) + (f.h > .003 ? .1 : 0) + (this.vorher > 0 && i > 1 ? .5 : 0); f.fern = Math.hypot(akt['x' + i] - f.x, akt['z' + i] - f.z); if (f.fern + (f.h > .003) > .013 && w > best && !(F[i ^ 1].s < 1) && !(hoch && i > 1 && tw > .3) /* beim Aufstehen erst hoch, dann die Hinterpfoten zurück */) { best = w; los = i; } } });
      if (gang) return; if (los >= 0 && unruhe < .45) { const f = F[los]; f.s = 0; f.eil = this.vorher > 0 ? .72 : 1; f.ax = f.x; f.az = f.z; f.weit = Math.hypot(akt['x' + los] - f.x, akt['z' + los] - f.z); }
      F.forEach((f, i) => { let h = f.h *= Math.exp(-13 * dt); if (f.s < 1) { f.s = Math.min(1, f.s + dt / ((.2 + Math.min(.12, f.weit)) * f.eil)); const k = smooth(0, 1, f.s), q = sin(PI * f.s); f.x = lerp(f.ax, akt['x' + i], k); f.z = lerp(f.az, akt['z' + i], k); h += q * Math.min(.026, .011 + f.weit * .16) * (i > 1 ? 1 - .85 * tw : 1); /* tief gefaltet kaum heben, sonst stoßen die Zehen durch den Schenkel */ o[`f${i}p`] += q * (i < 2 ? .5 : .15); o.x -= beine[i].s * q * .004; o.rz += beine[i].s * q * .012; } // Gewicht geht auf die andere Seite
        o[`f${i}x`] = f.x; o[`f${i}z`] = f.z; o[`f${i}y`] = beine[i].ball.y + h + fy[i] / Math.max(og, .3); });
    },
    bau(o, lo, lu, wd, dt) {
      const t = this.t, at = 1 / o.at, br = sin(t * 2.1 * at) * .5 + .5;
      rumpf(o);
      const kette = (n, g) => { const b = B[n]; b.g.copy(g); b.o.copy(b.v).applyQuaternion(b.e.g).add(b.e.o); return b; }, br0 = B.brust.g;
      // Hals und Kopf
      const qp = eul(new Q4(), o.kx, o.ky, o.kz), qk = o.ni ? eul(new Q4(), o.kx + o.ni, o.ky, o.kz) : qp, qh = eul(new Q4(), o.nx, o.ky * .5, o.kz * .35); kette('hals', _q.copy(br0).slerp(qh, .5)); kette('hals2', _q.copy(br0).slerp(qh, .9).slerp(qp, .25)); kette('kopf', qk); if (B.zunge) { const zu = Math.max(.001, o.zu); kette('zunge', _q.copy(qk).multiply(eul(_r, .5 + o.ni * 2.5, 0, 0))).b.scale.set(Math.min(1, zu * 1.4), Math.min(1, zu * 1.4), zu); }
      // Schwanz: Richtung je Glied, dazu eine träge Feder, die der Bewegung nachläuft
      const ns = Math.ceil(dt / .017), hs = ns ? dt / ns : 0, sb = B.becken.g, mu = [this.jetzt === 'gang' ? .5 : 1, A.wach]; const gs = this.G.gang * (1 - this.renn * .5), gp = this.phase * 2 * PI; schwanz.forEach((s, i) => {
        const f = i / 7, lg = i < 7 ? schwanz[i + 1].v.length() : .035, pa = i ? schwanz[i - 1] : B.becken, by = _w.copy(s.v).applyQuaternion(pa.g).add(pa.o).y, bo = Math.asin(clamp((SR - by) / lg, -.95, .95)), el = lerp(o.te + o.td * i * (1 + f) + gs * sin(gp * 2 - i * .5) * .07 * f, Math.max(bo, i < 2 ? o.te - .3 : -1.2), o.tg), az = o.ta + o.tb * i + sin(t * 1.5 - i * .65) * .05 * f * mu[0] + (milo ? 0 : Math.max(0, sin(t * .61)) * sin(t * 6 - i) * .1 * f * f) + gs * sin(gp - i * .55) * .16 * f * f; for (let n = 0; n < ns; n++) { s.yv += ((az - s.y) * lerp(150, 45, f) - s.yv * lerp(20, 9, f) - wd * 7 * f) * hs; s.y += s.yv * hs; s.xv += ((el - s.x) * lerp(150, 60, f) - s.xv * lerp(20, 10, f)) * hs; s.x += s.xv * hs; if (i && s.x < bo) { s.x = bo; s.xv = Math.max(0, s.xv); } }
        _d.set(sin(s.y) * cos(s.x), sin(s.x), -cos(s.y) * cos(s.x)); const vg = i ? schwanz[i - 1].g : sb; _f.copy(s.d).applyQuaternion(vg); _r.setFromUnitVectors(_f, _d); _q.copy(_r).multiply(vg); if (!i) _q.slerp(sb, .3); kette('sw' + (i + 1), _q); });
      // Beine: Pfote -> Handgelenk/Sprunggelenk -> zwei Knochen dazwischen
      beine.forEach((b, i) => { const [a, c, e, h] = b.j, k = 'f' + i, bal = _v.set(o[k + 'x'], o[k + 'y'], o[k + 'z']); let p = o[k + 'p']; if (!i && o.ma) bal.lerp(_w.set(o.mx, o.my, o.mz).applyQuaternion(qp).add(B.kopf.o), o.ma), bal.z += sin(PI * clamp(o.ma)) * .06; // im Bogen vor der Brust hoch
       
        a.o.copy(a.v).applyQuaternion(a.e.g).add(a.e.o); a.o.z += o[k + 's']; if (!b.hin) a.o.y += Math.abs(o[k + 's']) * -.15; const l1 = b.r[0].l, l2 = b.r[1].l, mx = (l1 + l2) * .995;
        const yw = o[k + 'w'], gd = yw ? this.gd.setFromAxisAngle(Y, yw) : null; const setz = w => { _r.setFromAxisAngle(X, w); if (yw) _r.premultiply(gd); return e.o.copy(b.auf).applyQuaternion(_r).add(bal).distanceTo(a.o) - mx; }, zu = setz(p);
        if (zu > 0) { if (!b.hin) p += Math.min(.35, zu * 10); else { let u = 0, w = .72; for (let n = 0; n < 8; n++) { const h = (u + w) / 2; if (setz(p + h) > 0) u = h; else w = h; } p += w; } setz(p); } // zu weit weg: Ferse gerade so weit heben, dass das Bein reicht
        _d.copy(e.o).sub(a.o); let d = _d.length(); _d.divideScalar(d); if (d > mx) { d = mx; e.o.copy(a.o).addScaledVector(_d, d); } const mi = b.hin ? Math.abs(l1 - l2) * 1.05 + .002 : (l1 + l2) * (milo ? .5 : .36); if (d < mi) { d = mi; if (!b.hin) e.o.copy(a.o).addScaledVector(_d, d); } // nie ganz zusammenklappen, sonst schlägt der Ellbogen um
        _f.set(0, _d.z, -_d.y); if (yw) { const l = _d.x * sin(yw) + _d.z * cos(yw); _f.set(-_d.y * sin(yw), l, -_d.y * cos(yw)); } _h.crossVectors(_f, _d).normalize(); if (o[k + 'd']) _h.applyAxisAngle(_d, (b.hin ? -b.s : b.s) * o[k + 'd']); const q = (l1 * l1 - l2 * l2 + d * d) / (2 * d), w = Math.sqrt(Math.max(0, l1 * l1 - q * q)) * (b.hin ? 1 : -1); _f.crossVectors(_d, _h); c.o.copy(a.o).addScaledVector(_d, q).addScaledVector(_f, w);
        const h0 = _w.copy(_h); rahmen(a.g, _f.copy(c.o).sub(a.o).normalize(), h0).multiply(b.r[0].inv); rahmen(c.g, _f.copy(e.o).sub(c.o).normalize(), h0).multiply(b.r[1].inv); e.g.copy(_r); if (h) { h.o.copy(bal); h.g.setFromAxisAngle(X, p > 0 ? p * .55 * smooth(.012, .035, bal.y) : 0); if (yw) h.g.premultiply(gd); } });
      for (const [n, c] of HALB) { const h = B[n]; if (h) { const e = B[c], a = e.e.g; h.o.copy(e.o); _q.copy(a).invert().multiply(e.g); if (n[1] === 'v' && _q.w < .45 && _q.x < 0 || _q.w < -.1 && n[1] !== 'v') _q.set(-_q.x, -_q.y, -_q.z, -_q.w); /* das Pfotengelenk beugt sich nur nach hinten, auch weiter als 180 Grad */ _q.w += 1; h.g.copy(a).multiply(_q.normalize()); h.b.scale.setScalar(1 / Math.max(.7, cos(a.angleTo(e.g) / 4))); } }
      // Ohren, Augen, Lider
      const kq = B.kopf.g, sf = [1, -1]; sf.forEach((s, i) => { const S = i ? 'R' : 'L'; if (Math.random() < dt * .16 * A.wach) this.flick[i] = 1; const f = this.flick[i] = Math.max(0, this.flick[i] - dt * 4.5), zu = sin(f * PI * 2) * .22; kette('ohr' + S, _q.copy(kq).multiply(eul(_r, -o.oh * .55 + zu * .4, s * (o.oh * .7 + zu + this.schau.y * s * .15), -s * (o.oa + o.oh * .3 + zu * .5))));
        kette('auge' + S, _q.copy(kq).multiply(eul(_r, -this.auge.y, this.auge.x, 0))); const au = LID.auf, zuO = lerp(LID.ab * .5, au * .5, o.fr); kette('lido' + S, _q.copy(kq).multiply(_r.setFromAxisAngle(achse[i], lerp(0, au - zuO, lo) * PI / 180))).b.scale.setScalar(1 + .07 * lo * lo); kette('lidu' + S, _q.copy(kq).multiply(_r.setFromAxisAngle(achse[i], lerp(0, LID.ab - zuO, lu / .4 > 1 ? 1 : lu / .4) * PI / 180))).b.scale.setScalar(1 + .06 * lo * lo); }); // geschlossen wölben sich die Lider über den dunklen Rand
      // Drehungen gegen die Figur -> gegen den Elternknochen
      for (const n in B) { const b = B[n]; if (b.e) { b.b.quaternion.copy(_q.copy(b.e.g).invert()).multiply(b.g); b.b.position.copy(b.o).sub(b.e.o).applyQuaternion(_q); } else { b.b.quaternion.copy(b.g); b.b.position.copy(b.o); } }
      const atem = 1 + (br - .5) * .022; T.ws3.scale.set(atem, 1 + (br - .5) * .012, 1); T.brust.scale.set(1 / atem, 1 / (1 + (br - .5) * .012), 1);
    } };
  return m;
}
