// Das lebendige Gesicht aller Menschen aus modelle/*.glb. Die Haut kommt als eigene Karte von vorn (werkzeuge/gesicht.py); der Shader verschiebt
// darin Brauen und Lippen und zeichnet Augen, Lider, Wimpern und Mundinneres dazu. Alles rechnet in Tausendsteln der Rohhöhe ("te").
//   const g = machGesicht(teile, { root }); in jedem Bild g.schritt(dt, { mood, talk, look, pose }); dazu g.blinzle(), g.helm(an), g.fest = 0..1 (Lider halten)
import * as THREE from 'three';
import { damp } from './geo.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, k) => a + (b - a) * k;
// Ruhe und Stimmungen: lach Mundwinkel, auf Mund, breit Mundbreite, brH/brN Brauen hoch/Neigung (+ innen hoch), weit Oberlid, tief Unterlid hoch, gx/gy Blick, aussen Pupillen auseinander
const RUHE = { lach: .22, auf: 0, breit: 0, brH: 0, brN: 0, weit: 1, tief: .12, gx: 0, gy: 0, rot: .3, wange: 0, aussen: 0 };
const MOODS = {
  froh: { lach: 1.5, auf: .5, breit: .8, brH: .7, brN: .15, weit: .97, tief: .95, rot: .6, wange: .7 },
  lachen: { lach: 1.9, auf: 1.3, breit: 1, brH: .95, brN: .3, weit: .8, tief: 1.5, rot: .85, wange: 1.15 },
  traurig: { lach: -2.5, breit: -.35, brH: .35, brN: 1.9, weit: .8, tief: .3, gy: -.3 },
  ernst: { lach: -1.35, breit: -.15, brH: -.95, brN: -1, weit: .84, tief: .5 },
  verlegen: { lach: 1, breit: .15, brH: .6, brN: 1.1, weit: .86, tief: .7, gx: .26, gy: -.35, rot: 1.1, wange: .4 },
  ueberrascht: { lach: .1, auf: .85, breit: -.68, brH: 1.9, brN: .35, weit: 1.24, tief: 0 },
};
// Eigenes je Figur, wo das gemalte Gesicht mehr oder anderes braucht (Fietes Bart lächelt, Jule und Quast haben von Natur aus freundliche Züge)
const ART = {
  merle: { ueberrascht: { auf: .8, breit: -.6 } },
  lemar: { ueberrascht: { auf: .7, breit: -.3, brH: 2.1, lach: .5 } },
  jule: { traurig: { lach: -3.1, brN: 2.6, brH: .6, weit: .76, aussen: 1.1 }, verlegen: { aussen: 1.1 }, ernst: { lach: -1.8, brN: -1.35, brH: -1.05, weit: .8, aussen: .9 }, ueberrascht: { auf: 1.2, breit: -.42, lach: 0, brH: 2.3 } },
  vicky: { ernst: { brN: -.62, brH: -.7 }, ueberrascht: { auf: .5, breit: -.45, brH: 1.5, brN: -.2 } },
  adler: { froh: { brN: -.35, brH: .8 }, lachen: { brN: -.3 }, ueberrascht: { auf: .6, breit: -.55, brH: 2.1, lach: -.3 } },
  fiete: { traurig: { lach: -6, brN: 2.4 }, ernst: { lach: -5.5, brN: -1.3, brH: -.8 }, ueberrascht: { auf: 1.15, breit: -.45, lach: -1.4, brH: 2.3 } },
  quast: { traurig: { lach: -3.9, brN: 2.5, brH: .5, weit: .76 }, ernst: { lach: -1.8, brN: -1.6, brH: -1.15 }, ueberrascht: { auf: 1.1, breit: -.6, brH: 2.3 } },
  berger: { ueberrascht: { auf: .85, breit: -.45, brH: 1.9, lach: -.6 } },
  runa: { ueberrascht: { auf: .75, breit: -.5, brH: 1.6, lach: .5 } },
}, REDE = { fiete: 1.6 }, FLINK = { brH: 11, brN: 11, weit: 12, tief: 7, lach: 7, breit: 6.5, wange: 6, rot: 2.5 }; // wie zügig etwas folgt: Augen und Brauen zuerst, dann der Mund

const KOPF_V = /* glsl */`
#ifndef USE_UV1
attribute vec2 uv1;
#endif
uniform float uKiefer, uWange; uniform vec3 uNull; uniform vec4 uAuge[2]; varying vec3 vRuh; varying vec2 vAnteil;
#include <common>`;
const KOPF_F = /* glsl */`
uniform sampler2D uKarte; uniform vec4 uRand, uAuge[2], uLinie, uMund; uniform vec3 uIris[2], uNull, uIrisD, uIrisH; uniform vec2 uHoehe[2], uBraue[2], uZu, uBlick, uBr; uniform vec4 uWimper; uniform vec3 uLid; uniform vec3 uLippe; uniform float uRot, uWange;
varying vec3 vRuh; varying vec2 vAnteil; vec3 gGlanz; float gNass;
#include <common>
float mundLinie(float s) { s = clamp(s, -1.25, 1.25); return uLinie.x + s * (uLinie.y + s * (uLinie.z + s * (uMund.z + s * uLinie.w))); }
vec3 karte(vec2 q) { return texture2D(uKarte, vec2((q.x - uRand.x) / (uRand.y - uRand.x), 1. - (q.y - uRand.z) / (uRand.w - uRand.z))).rgb; }
vec3 gesicht(vec2 p) {
  vec2 q = p; gGlanz = vec3(0.); gNass = 0.; float px = max(fwidth(p.y), fwidth(p.x)) * .75 + .02;
  // Brauen: das Feld ist um die Braue herum starr und läuft zu Lid und Stirn weich aus
  for (int i = 0; i < 2; i++) { float s = i == 0 ? 1. : -1.; vec2 d = p - uBraue[i]; d.y += pow(max(0., d.x * s), 2.) * .014; float w = smoothstep(32., 20., abs(d.x)) * (d.y > 0. ? smoothstep(20., 6., d.y) : smoothstep(-13.5, -4.5, d.y)); q.y -= w * (uBr.x * 3. - uBr.y * clamp(d.x * s, -13., 13.) * .17); }
  // Mund: Winkel ziehen, dann an der Lippenlinie öffnen
  float hb = uMund.y, s = (p.x - uMund.x) / hb, ab0 = clamp(-uLippe.x - 1.4, 0., 1.), f = smoothstep(2. + .55 * ab0, .95 + .3 * ab0, abs(s)), t0 = p.y - mundLinie(s), g = smoothstep(17., 3., t0) * smoothstep(-22., -4., t0), s2 = min(s * s, 1.3);
  q.y -= f * g * uLippe.x * (s2 * 2.7 - .55); float rund = clamp(-uLippe.y * 1.7, 0., 1.4) * smoothstep(.25, .6, uLippe.z); q.x += f * g * s * hb * .26 * min(rund, 1.); q.x -= f * g * uLippe.y * s * (2.2 + 1.3 * step(uLippe.y, 0.) * -uLippe.y * uLippe.z) * smoothstep(1.9, .8, abs(s));
  float sq = (q.x - uMund.x) / hb, t = q.y - mundLinie(sq), br = 1. - uLippe.z * .12 * (1. - clamp(uLippe.y, 0., 1.)) - rund * .26, k = sqrt(max(0., 1. - pow(abs(sq / br), 2.3))), a = uLippe.z * (8.6 + 2.4 * rund) * k, oben = a * (.22 + .2 * rund), unten = oben - a, innen = 0.;
  innen = smoothstep(-px, px, oben - t) * smoothstep(-px, px, t - unten) * smoothstep(.15, .9, a);
  if (t > 0.) q.y -= oben * smoothstep(11., 3., t); else q.y += min(-t, -unten) * smoothstep(-31., -9., t);
  vec3 c = karte(q);
  // Staunen: Der gemalte Mund weicht der Haut ringsum, an seine Stelle tritt ein kleines rundes O mit weichen Lippen
  float staun = smoothstep(.7, 1.3, -uLippe.y);
  if (staun > .001) {
    float dx = p.x - uMund.x, m0 = mundLinie(0.), ry = 2.8 + 6. * uLippe.z, rx = 4.4 + 3.4 * uLippe.z; vec2 e = vec2(dx, p.y - m0 + 1.5);
    vec3 glatt = mix(karte(vec2(p.x, m0 - 11.5)), karte(vec2(p.x, m0 + 9.5)), smoothstep(-8., 7., e.y)); float weg = smoothstep(1.7, 1.4, abs(s)) * smoothstep(12., 8.5, abs(e.y));
    c = mix(karte(p), glatt, weg); float r = length(e / vec2(rx, ry)), lippe = length(e / vec2(rx + 2.4, ry + 2.5)), a0 = px / rx;
    vec3 rot = mix(karte(vec2(uMund.x, m0 - 2.6)), karte(vec2(uMund.x, m0 + 1.6)), smoothstep(-2., 3., e.y)); c = mix(c, rot, smoothstep(1. + .12, .94, lippe) * .92);
    c = mix(c, mix(vec3(.17, .035, .03), vec3(.5, .16, .15), smoothstep(.1, 1., -e.y / ry)) * smoothstep(1.05, .55, r * (.6 + .4 * step(0., e.y))), smoothstep(1. + a0, 1. - a0, r)); c = mix(karte(q), c, staun); innen *= 1. - staun;
  }
  // Wangenröte
  for (int i = 0; i < 2; i++) { vec2 d = (p - vec2(uAuge[i].x * .35 + uAuge[i].z * .75, uAuge[i].y - 21.)) / vec2(14., 9.); c = mix(c, c * vec3(1.06, .72, .7), uRot * .55 * exp(-dot(d, d))); }
  if (innen > .001) { float h = oben - t, zahn = smoothstep(-px, px, min(3.1 + max(uWange, 0.) * 1.3, a * .5) * (1. - rund * .6) * (1. - .35 * sq * sq) - h) * smoothstep(.96, .7, abs(sq)) * (1. - min(rund, 1.)); vec3 m = mix(vec3(.19, .035, .03), vec3(.62, .2, .18), smoothstep(-px, 1.6, .42 * a * (1. - sq * sq * 1.6) - (t - unten))); m = mix(m, vec3(.86, .8, .72) * (.72 + .28 * smoothstep(0., 1.5, h)), zahn); c = mix(c, m * mix(.62, 1., smoothstep(0., 1.2, min(h, t - unten))), innen); }
  // Lachfalte vom Nasenflügel um den Mundwinkel und die Kante unter der gehobenen Wange
  if (uWange > .01) { float ax = abs(p.x - uMund.x), hoch = p.y - mundLinie(0.), h = clamp(hoch / 19., -.35, 1.), bx = mix(hb * 1.34 + 3., 10.5, h * h * .75 + h * .25), fa = exp(-pow((ax - bx) / 1.7, 2.)) * smoothstep(-6., 3., hoch) * smoothstep(20., 12., hoch), hi = exp(-pow((ax - bx - 6.) / 5., 2.)) * smoothstep(3., 10., hoch) * smoothstep(24., 14., hoch); c *= mix(vec3(1.), vec3(.74, .6, .57), fa * uWange * .55); c *= 1. + .07 * hi * uWange; }
  // Augen
  for (int i = 0; i < 2; i++) {
    vec2 A = uAuge[i].xy, B = uAuge[i].zw, H = uHoehe[i]; float zu = uZu[i], L = B.x - A.x, u = (p.x - A.x) / L * 2. - 1.; if (abs(u) > 1.6 || abs(p.y - A.y) > 22.) continue;
    float v = p.y - mix(A.y, B.y, (u + 1.) * .5), K = clamp(1. - u * u, 0., 1.), zuK = -H.y * .5 * pow(K, .8), U0 = H.x * pow(K, .72) * (1. + .12 * u), up = mix(U0 * uLid.x, zuK, zu), lo = mix(-H.y * pow(K, .8) * (1. + .1 * u) * (1. - .36 * uLid.y), zuK, zu), offen = (1. - zu) * uLid.x;
    vec3 haut = c, lin = uWimper.yzw;
    // Lidfalte: wandert mit dem Lid ein Stück mit und wird beim Schließen glatter
    float falte = up * .25 + U0 * .75 * mix(.94, uLid.x, .5) + 2.5 - zu * .8; haut = mix(haut, haut * vec3(.6, .46, .42), .5 * exp(-pow((v - falte) / .62, 2.)) * smoothstep(1.02, .72, abs(u)) * mix(.45, 1., offen)); haut *= 1. + .1 * exp(-pow((v - mix(up, falte, .5)) / 1.2, 2.)) * K;
    if (abs(u) < 1.) {
      float w = smoothstep(-px, px, up - v) * smoothstep(-px, px, v - lo);
      if (w > 0.) {
        vec2 ic = uIris[i].xy + uBlick * vec2(5.2, 3.6), d = (p - ic) / uIris[i].z; float r = length(d), e = px / uIris[i].z, an = atan(d.y, d.x);
        vec3 auge = vec3(.83, .8, .77) * mix(vec3(1.), vec3(.84, .68, .64), smoothstep(.55, 1., abs(u)));
        float strahl = .5 + .22 * sin(an * 23. + sin(an * 7.) * 2.) + .16 * sin(an * 41. + 1.7);
        vec3 ir = mix(uIrisD, uIrisH, smoothstep(.7, -.85, d.y) * (.62 + .5 * strahl * smoothstep(.4, .8, r))); ir = mix(ir, uIrisD * .35, smoothstep(.74, .97, r)); ir = mix(vec3(.006, .004, .004), ir, smoothstep(.45 - e, .52 + e, r));
        auge = mix(auge, ir, smoothstep(1. + e, .95 - e, r)); auge *= mix(.42, 1., smoothstep(-.3, 3.6 + H.x * .15, up - v)); auge *= mix(.8, 1., smoothstep(0., 1.4, v - lo));
        vec2 g1 = (p - uIris[i].xy - uBlick * vec2(4.2, 2.8)) / uIris[i].z - vec2(.34, .4), g2 = d - vec2(-.36, -.42); float gl = smoothstep(.2 + e, .15 - e, length(g1)) + .22 * smoothstep(.2, .04, length(g2)); gGlanz += vec3(gl * w * .8); gNass += w;
        haut = mix(haut, auge, w);
      }
    }
    // Unterlid fein, Wimpernkranz oben nach außen kräftiger, bei Bedarf mit kleinem Schwung über den Winkel hinaus
    haut = mix(haut, haut * vec3(.55, .4, .36), .62 * exp(-pow((v - lo + .25) / .42, 2.)) * smoothstep(1.03, .8, abs(u)));
    float dick = uWimper.x * mix(.35, 1., smoothstep(-1., .55, u)) * smoothstep(-1.06, -.75, u), aus = max(u - .8, 0.), fl = uLid.z; dick *= u > .82 ? smoothstep(1. + fl, .82, u) : 1.; float lk = up + aus * aus * fl * 26. * (1. - zu * 1.4);
    haut = mix(haut, lin, smoothstep(-px, px, v - lk + .25) * smoothstep(-px, px, lk + dick - v) * step(-1.06, u) * step(u, 1. + fl) * smoothstep(0., .35, dick)); c = haut;
  }
  return c;
}`;

const farbe = h => new THREE.Color(h);
function lies(name) { const t = name.split(' ').slice(1), z = t.map(Number); let i = 0; const n = k => z.slice(i, i += k); // Reihenfolge wie in gesicht.py
  const [k, x, y] = n(3), auge = [n(9), n(9)], braue = [n(2), n(2)], mund = n(2), linie = n(5), wimper = [...n(2), t[i + 2]]; return { k: k / 1000, null: [x, y], rand: [-58, 58, 318, 434], auge, braue, mund, linie, wimper, iris: [t[i], t[i + 1]] }; }
function mitGesicht(mat, karte, D) {
  const m = mat.clone();
  const V2 = a => new THREE.Vector2(...a), w = farbe(D.wimper[2]), L = D.linie, u = {
    uKarte: { value: karte }, uRand: { value: new THREE.Vector4(...D.rand) }, uNull: { value: new THREE.Vector3(...D.null, D.k) }, uAuge: { value: D.auge.map(a => new THREE.Vector4(...a.slice(0, 4))) }, uHoehe: { value: D.auge.map(a => V2(a.slice(4, 6))) }, uIris: { value: D.auge.map(a => new THREE.Vector3(...a.slice(6, 9))) },
    uIrisD: { value: farbe(D.iris[0]) }, uIrisH: { value: farbe(D.iris[1]) }, uWimper: { value: new THREE.Vector4(D.wimper[0], w.r, w.g, w.b) }, uBraue: { value: D.braue.map(V2) }, uMund: { value: new THREE.Vector4(...D.mund, L[3], 0) }, uLinie: { value: new THREE.Vector4(L[0], L[1], L[2], L[4]) },
    uZu: { value: new THREE.Vector2() }, uBlick: { value: new THREE.Vector2() }, uBr: { value: new THREE.Vector2() }, uLid: { value: new THREE.Vector3(1, 0, D.wimper[1]) }, uLippe: { value: new THREE.Vector3() }, uRot: { value: 0 }, uKiefer: { value: 0 }, uWange: { value: 0 } };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', KOPF_V).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize(mix(objectNormal, normalize(vec3((position.xy - uNull.xy) / uNull.z - vec2(0., 383.), 55.) * vec3(1., .62, 1.)), .6 * uv1.x));\nvec2 gW = ( position.xy - uNull.xy ) / uNull.z; float gS = gW.x < 0. ? 1. : 0.; vec4 gA = gS > .5 ? uAuge[1] : uAuge[0]; gW -= vec2( gA.x * .3 + gA.z * .7, gA.y - 23. ); float gE = exp( -dot( gW, gW ) / 150. ) * uv1.x * uWange; objectNormal = normalize( objectNormal + vec3( gW * .045 * gE, 0. ) );').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRuh = position; vAnteil = uv1; transformed.y -= uKiefer * uv1.y; transformed += vec3( 0., 1.9, 2.6 ) * gE * uNull.z;')
      // Schatten von Brille und Strähnen aus nächster Nähe werden auf dem Gesicht nur zu Flecken: Das Gesicht fragt den Schatten 7 cm weiter zum Licht hin ab
      .replace('#include <shadowmap_vertex>', '#include <shadowmap_vertex>\n#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0\nvec2 gOrt = ( position.xy - uNull.xy ) / uNull.z; vDirectionalShadowCoord[ 0 ].z -= .07 * smoothstep( 62., 42., abs( gOrt.x ) ) * smoothstep( 312., 326., gOrt.y ) * smoothstep( 455., 440., gOrt.y ) * smoothstep( .05, .35, normal.z ) * length( vec3( directionalShadowMatrix[ 0 ][ 0 ].z, directionalShadowMatrix[ 0 ][ 1 ].z, directionalShadowMatrix[ 0 ][ 2 ].z ) );\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', KOPF_F).replace('#include <map_fragment>', '#include <map_fragment>\nif (vAnteil.x > .003) { vec3 gf = gesicht((vRuh.xy - uNull.xy) / uNull.z); diffuseColor.rgb = mix(diffuseColor.rgb, gf, vAnteil.x); }')
      .replace('#include <normal_fragment_maps>', 'vec3 nGlatt = normal;\n#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nGlatt, vAnteil.x * .92));').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gGlanz * vAnteil.x;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .6, clamp(gNass, 0., 1.) * vAnteil.x);');
  };
  m.customProgramCacheKey = () => 'gesicht'; return { m, u, k: D.k, y: D.null[1] };
}

function haarStoff(mat, uSchwung, uHelm) {
  const m = Object.assign(mat.clone(), { transparent: false, alphaTest: .4, alphaToCoverage: true, side: THREE.DoubleSide, depthWrite: true });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, { uSchwung, uHelm }); s.fragmentShader = s.fragmentShader.replace('#include <common>', 'uniform float uHelm; varying float vHoch;\n#include <common>').replace('#include <map_fragment>', 'if (vHoch > uHelm) discard;\n#include <map_fragment>'); s.vertexShader = s.vertexShader.replace('#include <common>', 'uniform vec3 uSchwung; varying float vHoch;\n#include <common>').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHoch = position.y; transformed += uSchwung * (.55 + .45 * sin(position.x * 71. + position.y * 53. + position.z * 97.));'); };
  m.customProgramCacheKey = () => 'locken'; return m;
}

export function machGesicht(teile, o = {}) {
  const alle = new Set(Object.values(teile)), stoffe = new Map(); o.root?.traverse(x => alle.add(x)); let S = null, traeger = null; for (const x of alle) if (x.isMesh && x.material.name?.startsWith('gesicht ')) traeger = x;
  if (traeger) { traeger.removeFromParent(); const D = lies(traeger.material.name); S = []; for (const x of alle) if (x.isMesh && x !== traeger && x.geometry.attributes.uv1) { let s = stoffe.get(x.material); if (!s) { s = mitGesicht(x.material, traeger.material.map, D); stoffe.set(x.material, s); S.push(s); } x.material = s.m; } if (!S.length) S = null; else { for (const s of S) Object.assign(s.u, S[0].u); S = S[0]; } }
  // Haare: scharfe Deckung statt Mischung; die Locken schwingen dem Kopf ein wenig nach
  const uSchwung = { value: new THREE.Vector3() }, uHelm = { value: 99 }, kopf = teile.head; let haar = null; for (const x of alle) if (x.isMesh && x.material.name === 'haare') x.material = haar ||= haarStoff(x.material, uSchwung, uHelm);
  const w0 = new THREE.Vector3(), w1 = new THREE.Vector3(), v0 = new THREE.Vector3(), aus = new THREE.Vector3(), tempo = new THREE.Vector3(), dreh = new THREE.Quaternion(); let neu = true;
  const F = { ...RUHE }, auge = { x: 0, y: 0, tx: 0, ty: 0, t: 1 }; let T = Math.random() * 40, zu = 0, naechst = 1 + Math.random() * 3, lauf = -1, dauer = .2, doppelt = false, rede = 0, silbe = 0, laut = 0;
  const zuck = { h: 0, n: 0, m: 0, th: 0, tn: 0, tm: 0, t: 2 }; let vokal = 0, vorher, ruhig = 0; const eigen = ART[o.name], redet = REDE[o.name] || 1, iris0 = S?.u.uIris.value.map(v => v.x);
  const g = {
    aktiv: !!S, werte: F, haar: !!haar, helm(an, hoehe = S ? S.y + 414 * S.k : 1.6) { uHelm.value = an ? hoehe : 99; }, // unter dem Helm verschwinden die Locken oberhalb dieser Höhe (Ruhelage, Meter)
    blinzle() { if (lauf < 0 && (T > ruhig || doppelt)) { ruhig = T + 1.1; doppelt = false; lauf = 0; dauer = .17 + Math.random() * .06; } },
    schritt(dt, { mood = null, talk = 0, look = 0, pose = '', lacht = null } = {}) {
      if (haar && kopf && dt > 0) { // Feder gegen die Bewegung des Kopfes, höchstens 9 mm; bei Sprüngen (Versetzen) neu beginnen
        kopf.updateWorldMatrix(true, false); w1.setFromMatrixPosition(kopf.matrixWorld); if (neu || w1.distanceTo(w0) > .6) { neu = false; w0.copy(w1); v0.set(0, 0, 0); } const h = Math.min(dt, .04); w0.subVectors(w1, w0).divideScalar(dt); tempo.addScaledVector(w0.clone().sub(v0), -.55).addScaledVector(aus, -260 * h).multiplyScalar(Math.exp(-9 * h)); v0.copy(w0); w0.copy(w1);
        aus.addScaledVector(tempo, h).clampLength(0, .009); uSchwung.value.copy(aus).applyQuaternion(kopf.getWorldQuaternion(dreh).invert());
      }
      if (!S) return; T += dt; const Z = MOODS[mood], handy = pose === 'phone'; for (const n in F) F[n] = damp(F[n], eigen?.[mood]?.[n] ?? Z?.[n] ?? RUHE[n], FLINK[n] || 8, dt); if (mood !== vorher) { if (vorher !== undefined && Z) { zuck.th = .45; zuck.t = .22; if (Math.random() < .5) g.blinzle(); } vorher = mood; }
      // Kleine Regungen: Alle paar Sekunden hebt sich eine Spur Braue oder Mundwinkel, bei jeder Figur zu anderer Zeit; beim Reden öfter
      if ((zuck.t -= dt) < 0) { const an = Math.random() < (talk ? .75 : .5), k = talk ? 1 : .6; zuck.t = an ? .35 + Math.random() * .7 : talk ? .3 + Math.random() * .8 : 1.2 + Math.random() * 3; zuck.th = an ? (Math.random() * .9 - .2) * k : 0; zuck.tn = an ? (Math.random() - .5) * .5 * k : 0; zuck.tm = an ? (Math.random() * .4 - .1) * k : 0; } for (const n of ['h', 'n', 'm']) zuck[n] = damp(zuck[n], zuck['t' + n], 9, dt);
      // Sprechen: Silben mit wechselnder Weite, weich gefedert, am Satzrhythmus auch einmal geschlossen
      rede = damp(rede, talk ? +talk || 1 : 0, 10, dt); if ((silbe -= dt) < 0) { silbe = .075 + Math.random() * .09; laut = laut > .3 ? Math.random() * .2 : .45 + Math.random() * .6; vokal = Math.random() * 1.3 - .75; if (Math.random() < .08) { laut = 0; silbe = .22; } } g.mund = damp(g.mund || 0, laut * Math.min(rede, 1) * 1.2 * redet, 24, dt); g.form = damp(g.form || 0, vokal * Math.min(rede, 1), 14, dt);
      // Blick: kleine Sprünge, dazwischen Ruhe; am Handy liest er, sonst schaut er voraus, wohin sich der Kopf dreht
      if ((auge.t -= dt) < 0) { const weit = Math.random() < .28; auge.t = .6 + Math.random() * (weit ? 1.2 : 2.6); auge.tx = (Math.random() - .5) * (handy ? .5 : weit ? .9 : .16); auge.ty = (Math.random() - .5) * (handy ? .14 : weit ? .3 : .08); if (weit && !handy && Math.random() < .45) g.blinzle(); }
      auge.x = damp(auge.x, auge.tx, 26, dt); auge.y = damp(auge.y, auge.ty, 26, dt); const gx = clamp(auge.x + F.gx + (look || 0) * .5, -.6, .6), gy = clamp(auge.y + F.gy - (handy ? .62 : 0) - (g.tief = damp(g.tief || 0, pose === 'crouch' ? .45 : 0, 5, dt)), -.85, .6);
      if ((naechst -= dt) < 0) { g.blinzle(); doppelt = lauf === 0 && Math.random() < .13; naechst = 1.8 + Math.random() * 3.6; }
      if (lauf >= 0) { lauf += dt / dauer; const q = lauf; zu = q < .38 ? q / .38 : q < .5 ? 1 : 1 - (q - .5) / .5; zu = clamp(zu); zu = zu * zu * (3 - 2 * zu); if (q >= 1) { lauf = -1; zu = 0; if (doppelt) g.blinzle(); } } if (g.fest != null) zu = g.fest;
      const stoss = lacht == null ? 0 : lacht; const u = S.u, z = Math.max(zu, clamp(-gy * .42, 0, .3), g.innig = damp(g.innig || 0, pose === 'hug' ? 1 : 0, pose === 'hug' ? 3 : 7, dt)); /* in der Umarmung gehen die Augen zu */ for (let i = 0; i < 2; i++) u.uIris.value[i].x = iris0[i] + (i ? -1 : 1) * Math.max(F.aussen, name === 'jule' ? .75 : 0); u.uZu.value.set(z, z); u.uBlick.value.set(gx, gy); u.uLid.value.x = F.weit + gy * .12 * (gy > 0); u.uLid.value.y = F.tief; g.handy = damp(g.handy || 0, handy ? 1 : 0, 5, dt); u.uBr.value.set(F.brH + zuck.h + g.mund * .16 + g.handy * .5 + gy * .15 + stoss * .15, F.brN + zuck.n + g.handy * .3);
      const auf = clamp(F.auf * (lacht == null ? 1 : .62 + .5 * stoss) * (1 - .45 * Math.min(rede, 1)) + g.mund * (1 - Math.min(F.auf, 1) * .4), 0, 1.5), spitz = F.breit > -.5 ? Math.max(-.6, F.breit + g.form * .8 - g.mund * .1) : F.breit; u.uLippe.value.set(F.lach + zuck.m + g.handy * .3, rede > .02 ? spitz : F.breit, auf); u.uKiefer.value = auf * (mood === 'ueberrascht' ? 5.6 : 3.6) * Math.min(redet, 1.4) * S.k; u.uWange.value = F.wange * (.9 + .15 * stoss) + Math.max(0, zuck.m) * .3; u.uLid.value.y = F.tief + stoss * .2; u.uRot.value = F.rot;
    } };
  return g;
}
