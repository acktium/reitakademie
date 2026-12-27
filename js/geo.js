// Kleine Helfer: Zufall, Mathe und ein Geometrie-Baukasten mit Farben je Eckpunkt.
import * as THREE from 'three';

export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const _M = new THREE.Matrix4(), _P = new THREE.Vector3(), _S = new THREE.Vector3(), _Q = new THREE.Quaternion(), _E = new THREE.Euler();
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
const cat = (a, b, c, d, t) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);

export class Builder {
  constructor() { this.p = []; this.c = []; this.i = []; this.n = []; this.col = new THREE.Color('#fff'); this.paint = null; }
  color(c) { this.col = new THREE.Color(c); return this; }
  vert(x, y, z, nx, ny, nz) {
    const c = this.paint ? this.paint(x, y, z) : this.col;
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c.r, c.g, c.b); if (this.uv) this.uv.push(this.U[0], this.U[1]);
    return this.p.length / 3 - 1;
  }
  add(geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const g = geo, e = _M.compose(_P.set(x, y, z), _Q.setFromEuler(_E.set(rx, ry, rz)), _S.set(sx, sy, sz)).elements, o = this.p.length / 3, p = g.attributes.position, n = g.attributes.normal, P = p.array, N = n.array, a = 1 / (sx * sx), b = 1 / (sy * sy), c = 1 / (sz * sz); // ohne Kopie umrechnen: Der Hof besteht aus Tausenden Teilen
    for (let k = 0, i = 0; k < p.count; k++, i += 3) { const X = P[i], Y = P[i + 1], Z = P[i + 2], q = N[i] * a, r = N[i + 1] * b, s = N[i + 2] * c, u = e[0] * q + e[4] * r + e[8] * s, v = e[1] * q + e[5] * r + e[9] * s, w = e[2] * q + e[6] * r + e[10] * s, l = 1 / (Math.sqrt(u * u + v * v + w * w) || 1); this.vert(e[0] * X + e[4] * Y + e[8] * Z + e[12], e[1] * X + e[5] * Y + e[9] * Z + e[13], e[2] * X + e[6] * Y + e[10] * Z + e[14], u * l, v * l, w * l); }
    if (g.index) for (let k = 0; k < g.index.count; k++) this.i.push(o + g.index.getX(k)); else for (let k = 0; k < p.count; k++) this.i.push(o + k);
    return this;
  }
  box(x, y, z, w, h, d, ry = 0, rx = 0, rz = 0) { return this.add(BOX, x, y, z, rx, ry, rz, w, h, d); }
  ball(x, y, z, rx, ry = rx, rz = rx) { return this.add(BALL, x, y, z, 0, 0, 0, rx, ry, rz); }
  cyl(x, y, z, r, h, r2 = r, seg = 10) { return this.add(new THREE.CylinderGeometry(r2, r, h, seg), x, y, z); }
  // Schlauch durch Ringe [x, y, z, rx, ry]; weich interpoliert.
  loft(rings, seg = 12, sub = 3) {
    const R = [];
    for (let k = 0; k < rings.length - 1; k++) {
      const a = rings[Math.max(0, k - 1)], b = rings[k], c = rings[k + 1], d = rings[Math.min(rings.length - 1, k + 2)];
      for (let s = 0; s < sub; s++) R.push(b.map((_, j) => { const v = cat(a[j], b[j], c[j], d[j], s / sub); return j > 2 ? Math.max(0.002, v) : v; }));
    }
    R.push(rings[rings.length - 1]);
    const g = new THREE.BufferGeometry(), pos = [], idx = [], T = new THREE.Vector3(), U = new THREE.Vector3(), N = new THREE.Vector3();
    R.forEach((r, k) => {
      const a = R[Math.max(0, k - 1)], b = R[Math.min(R.length - 1, k + 1)];
      T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      const ref = Math.abs(T.x) > 0.9 ? Z : X;
      U.copy(ref).addScaledVector(T, -T.dot(ref)).normalize(); N.crossVectors(T, U);
      for (let s = 0; s < seg; s++) {
        const an = s / seg * Math.PI * 2, c = Math.cos(an) * r[3], q = Math.sin(an) * r[4];
        pos.push(r[0] + U.x * c + N.x * q, r[1] + U.y * c + N.y * q, r[2] + U.z * c + N.z * q);
      }
    });
    for (let k = 0; k < R.length - 1; k++) for (let s = 0; s < seg; s++) {
      const a = k * seg + s, b = k * seg + (s + 1) % seg; idx.push(a, b, b + seg, a, b + seg, a + seg);
    }
    const e = R[R.length - 1], c0 = pos.length / 3; pos.push(R[0][0], R[0][1], R[0][2], e[0], e[1], e[2]);
    const o = (R.length - 1) * seg;
    for (let s = 0; s < seg; s++) { const q = (s + 1) % seg; idx.push(c0, q, s, c0 + 1, o + s, o + q); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    return this.add(g);
  }
  // --- Erweiterungen für die Welt (alles Vorhandene bleibt, wie es ist)
  // Ab jetzt bekommt jeder Eckpunkt Texturkoordinaten; u, v ist der Standardpunkt (für einfarbige Teile).
  uvOn(u = 0, v = 0) { this.uv = []; this.U = [u, v]; return this; }
  // Viereck aus vier Punkten gegen den Uhrzeigersinn; n = eigene Normale, uv = vier Paare.
  quad(a, b, c, d, n = null, uv = null) {
    if (!n) { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1; n = n.map(q => q / l); }
    const U = this.U, o = [a, b, c, d].map((p, k) => { if (uv) this.U = uv[k]; return this.vert(p[0], p[1], p[2], n[0], n[1], n[2]); }); this.U = U;
    this.i.push(o[0], o[1], o[2], o[0], o[2], o[3]); return this;
  }
  // Quader mit weichen, gefasten Kanten (44 Dreiecke).
  rbox(x, y, z, w, h, d, ry = 0, rx = 0, rz = 0, b = .05) {
    b = Math.min(b, w * .45, h * .45, d * .45); const g = new THREE.BufferGeometry(), p = [], n = [], ix = [], H = [w / 2, h / 2, d / 2];
    const id = (s, ax) => ((s[0] > 0) * 4 + (s[1] > 0) * 2 + (s[2] > 0)) * 3 + ax;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) for (let ax = 0; ax < 3; ax++) { const s = [sx, sy, sz]; for (let k = 0; k < 3; k++) { p.push(s[k] * (H[k] - (k === ax ? 0 : b))); n.push(k === ax ? s[k] : 0); } }
    const face = (l, dir) => { const P = l.map(k => [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]]), u = P[1].map((q, k) => q - P[0][k]), v = P[2].map((q, k) => q - P[0][k]), c = (u[1] * v[2] - u[2] * v[1]) * dir[0] + (u[2] * v[0] - u[0] * v[2]) * dir[1] + (u[0] * v[1] - u[1] * v[0]) * dir[2]; if (c < 0) l.reverse(); for (let k = 1; k < l.length - 1; k++) ix.push(l[0], l[k], l[k + 1]); };
    for (let ax = 0; ax < 3; ax++) { const A = (ax + 1) % 3, B = (ax + 2) % 3; for (const s of [-1, 1]) { const q = (a, c) => { const t = [0, 0, 0]; t[ax] = s; t[A] = a; t[B] = c; return id(t, ax); }, m = [0, 0, 0]; m[ax] = s; face([q(-1, -1), q(1, -1), q(1, 1), q(-1, 1)], m); }
      for (const a of [-1, 1]) for (const c of [-1, 1]) { const q = (s, k) => { const t = [0, 0, 0]; t[ax] = s; t[A] = a; t[B] = c; return id(t, k); }, m = [0, 0, 0]; m[A] = a; m[B] = c; face([q(-1, A), q(1, A), q(1, B), q(-1, B)], m); } }
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) face([0, 1, 2].map(k => id([sx, sy, sz], k)), [sx, sy, sz]);
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix); return this.add(g, x, y, z, rx, ry, rz);
  }
  // Sparsame Kugel (detail 0: 20, 1: 80, 2: 320 Dreiecke), auf Wunsch mit unruhiger Oberfläche für Steine und Moos.
  bead(x, y, z, rx, ry = rx, rz = rx, detail = 0, jag = 0, rot = 0) {
    const g = ico(detail).clone(), p = g.attributes.position; if (jag) { for (let k = 0; k < p.count; k++) { const a = p.getX(k), b = p.getY(k), c = p.getZ(k), q = 1 + jag * (Math.sin(a * 4.1 + x * 3 + 1) * Math.cos(c * 3.7 + z * 2) + .6 * Math.sin(b * 5.3 + x + z)); p.setXYZ(k, a * q, b * q, c * q); } g.computeVertexNormals(); }
    return this.add(g, x, y, z, 0, rot, 0, rx, ry, rz);
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); if (this.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); return g;
  }
  mesh(mat = MAT, shadow = true) { const m = new THREE.Mesh(this.geo(), mat); m.castShadow = shadow; m.receiveShadow = true; return m; }
}
const ICO = {}; // Kugel aus Dreiecken mit gemeinsamen Ecken, damit sie weich schattiert wird
function ico(detail) {
  if (ICO[detail]) return ICO[detail]; const s = new THREE.IcosahedronGeometry(1, detail === 2 ? 3 : detail), p = s.attributes.position, map = new Map(), v = [], ix = [];
  for (let k = 0; k < p.count; k++) { const q = [p.getX(k), p.getY(k), p.getZ(k)], key = q.map(n => Math.round(n * 1e4)).join(); if (!map.has(key)) { map.set(key, v.length / 3); v.push(...q); } ix.push(map.get(key)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); return ICO[detail] = g;
}
export const BOX = new THREE.BoxGeometry(1, 1, 1);
export const BALL = new THREE.SphereGeometry(1, 16, 12);
export const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
// Nimmt etwas endgültig aus der Szene und gibt den Grafikspeicher frei. Figuren (SkinnedMesh) teilen sich ihr Netz, dort geht nur das eigene Skelett.
export const raeume = o => { if (!o) return; o.removeFromParent(); o.traverse(m => { if (m.isSkinnedMesh) m.skeleton.dispose(); else if (m.geometry && m.geometry !== BOX && m.geometry !== BALL) m.geometry.dispose(); }); };
export const GLOW = new THREE.MeshBasicMaterial({ vertexColors: true });
