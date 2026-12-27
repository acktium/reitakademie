// Minispiele. Jedes ist eine Funktion (optionen, hilfe) => Promise<{ok, score 0..1, medal, why}>.
// hilfe zählt die Fehlversuche: Jeder macht es leichter. Vertrag: G.mini setzen, am Ende wieder null.
import * as THREE from 'three';
import { G } from './ctx.js';
import { ui, el, wait } from './ui.js';
import { audio } from './audio.js';
import { Builder, GLOW, raeume, clamp, lerp, damp, angDiff } from './geo.js';
import { ARENA, ground, collide, trackPos, trackR, P } from './world.js';
import { makeHorse, mensch } from './models.js';
import { CAST } from './cast.js';

export const MINIS = {};
export const medalOf = s => s >= .9 ? 'gold' : s >= .7 ? 'silber' : s >= .45 ? 'bronze' : '';
const mhud = () => { const d = el('div', 'mhud', '', ui.root), a = el('span', '', '', d), b = el('small', '', '', d); return { set(x, y = '') { a.textContent = x; b.textContent = y; }, el: d, end() { d.remove(); } }; };
const zahl = (n, ein, viele) => n === 1 ? ein : `${n} ${viele}`; // "Ein Abwurf", "3 Abwürfe"
export const komma = (x, k = 1) => x.toFixed(k).replace('.', ',');
export const flash = t => { const b = el('div', 'big', t, ui.root); setTimeout(() => b.remove(), 900); };
// Startet ein Minispiel: m = {update(dt), target, down(x,y), clean(), free, count}. m.finish(ergebnis) beendet es, m.end(ergebnis, s) nach einer kurzen Pause.
// count: true zählt 3, 2, 1 herunter; bis dahin ist m.live false. Alles läuft in Spielzeit: Menü, Tab-Wechsel und Abbruch können nichts verschieben.
function run(m) {
  return new Promise(res => {
    const old = G.busy, inner = m.update.bind(m), q = el('button', 'quit', '✕', ui.root); q.setAttribute('aria-label', 'Abbrechen'); let big = null, n = 4, ct = 0, over = null, steht = 0, stups = false;
    G.mini = m; G.busy = m.free ? 0 : 1; m.live = !m.count; const show = t => { big?.remove(); big = t ? el('div', 'big', t, ui.root) : null; if (big) big.style.top = '34%'; }; // unter dem Hinweis
    m.finish = r => { if (G.mini !== m) return; G.mini = null; G.busy = old; q.remove(); show(''); G.hint?.(null); try { m.clean?.(); } catch (e) { console.error(e); } G.player.speed = 0; ui.rideHud(false, 1); ui.arrow(null); ui.prompts([]); res(r); };
    m.end = (r, s = .9) => { if (over) return; m.live = false; over = { r, s }; };
    m.update = dt => {
      if (m.count && n >= 0 && (ct -= dt) <= 0) { n--; if (n > 0) { show(String(n)); audio.play('count'); ct = .62; } else if (n === 0) { show('Los!'); audio.play('go'); m.live = true; ct = .7; } else show(''); }
      q.style.display = m.lock ? 'none' : ''; inner(dt);
      // Wer nicht losreitet, bekommt nach fünf Sekunden den Daumen gezeigt, danach alle vierzehn wieder
      if (m.los && m.live && !over && G.mini === m) { if (Math.abs(G.player.speed) > .6 || G.player.air) { steht = 0; m.geritten = true; if (stups) { stups = false; G.hint?.(null); } } else if ((steht += dt) > 5) { steht = -9; stups = true; G.hint?.('los', m.los, m.race || 'stick'); } } if (over && (over.s -= dt) <= 0) m.finish(over.r);
    };
    q.onclick = () => m.finish({ ok: false, score: 0, abort: true, why: 'Kein Problem. Versuch es, wenn du so weit bist.' });
  });
}
// Leitspur am Boden: kleine Pfeile zeigen den Weg zum nächsten Hindernis oder Tor.
const GN = 26;
function guide() {
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-.42, 0, -.3, 0, 0, .42, 0, 0, 0, .42, 0, -.3, 0, 0, 0, 0, 0, .42], 3)); const mat = new THREE.MeshBasicMaterial({ color: '#c8375d', transparent: true, opacity: .85, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -9, polygonOffsetUnits: -9 });
  const im = new THREE.InstancedMesh(geo, mat, GN), o = new THREE.Object3D(); im.frustumCulled = false; im.renderOrder = 2; G.scene.add(im); let pts = [];
  return { get pts() { return pts; }, hide() { im.visible = false; }, end() { G.scene.remove(im); geo.dispose(); mat.dispose(); },
    // Bogen von (x,z) mit Blick yaw nach (X,Z) mit Ankunftsrichtung r; danach geradeaus weiter bis ext Meter.
    set(x, z, yaw, X, Z, r, ext = 0) { const L = Math.hypot(X - x, Z - z), k = Math.min(9, L * .42), a = [x + Math.sin(yaw) * k, z + Math.cos(yaw) * k], b = [X - Math.sin(r) * k, Z - Math.cos(r) * k]; pts = []; const n = Math.max(6, Math.round(L * 1.2));
      for (let j = 0; j <= n; j++) { const t = j / n, u = 1 - t, A = u * u * u, B = 3 * u * u * t, C = 3 * u * t * t, D = t * t * t; pts.push([A * x + B * a[0] + C * b[0] + D * X, A * z + B * a[1] + C * b[1] + D * Z]); } for (let e = .8; e < ext; e += .8) pts.push([X + Math.sin(r) * e, Z + Math.cos(r) * e]); this.draw(); },
    draw() { im.visible = true; let k = 0, acc = 0; for (let j = 1; j < pts.length && k < GN; j++) { const [x0, z0] = pts[j - 1], [x1, z1] = pts[j]; acc += Math.hypot(x1 - x0, z1 - z0); if (acc < 1.5 || j < 3) continue; acc = 0; o.position.set(x1, ground(x1, z1) + .13, z1); o.rotation.y = Math.atan2(x1 - x0, z1 - z0); o.updateMatrix(); im.setMatrixAt(k++, o.matrix); } im.count = k; im.instanceMatrix.needsUpdate = true; } };
}
// Sanfte Zügelhilfe: zieht das Pferd ein wenig in die gewünschte Richtung, solange nicht bewusst gelenkt wird.
const helpSteer = (yaw, k, dt) => { const H = G.player, x = Math.abs(G.input.x); H.yaw += clamp(angDiff(H.yaw, yaw), -.6, .6) * k * dt * (x < .25 ? 1 : x < .6 ? .5 : .2); };
const LOS = () => G.input.touch ? 'Linken Daumen auflegen und nach vorn schieben, dann geht es los.' : 'Halte W, dann geht es los.';
const ringMesh = c => { const m = new THREE.Mesh(new THREE.TorusGeometry(1.7, .09, 8, 40), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .9 })); m.rotation.x = Math.PI / 2; return m; };

// --- Pflege: Bürste über das Pferd ziehen, Hufe antippen, füttern, tränken, kraulen.
MINIS.pflege = o => {
  const h = G.state.horse, H = G.horse, ray = new THREE.Raycaster(), v = new THREE.Vector2(); let tool = 'brush', hooves = new Set(), snd = 0; const w0 = new THREE.Vector3(), w1 = new THREE.Vector3(); if (G.player.mode === 'ride') G.dismount();
  H.speed = 0; const s = Math.sin(H.yaw), c = Math.cos(H.yaw); G.player.pos.set(H.pos.x - c * 1.15 - s * .15, 0, H.pos.z + s * 1.15 - c * .15); G.player.yaw = H.yaw + Math.PI / 2; G.player.visible = false; let port; const frame = () => { const p = innerHeight > innerWidth; if (p === port) return; port = p; const D = port ? 4.9 : 3.3; G.shot = { pos: new THREE.Vector3(H.pos.x - c * D + s * .5, H.pos.y + 1.45, H.pos.z + s * D + c * .5), look: new THREE.Vector3(H.pos.x, H.pos.y + (port ? .75 : .85), H.pos.z), fixed: true }; }; frame(); // auch nach dem Drehen des Handys
  
  const hud = mhud(), bar = el('div', 'tools', '', ui.root), tools = {}; const pct = x => Math.round(x * 100) + '\u202f%';
  const m = { target: null, update(dt) { frame(); const p = G.input.pointer; if (p && (tool === 'brush' || tool === 'pet')) { const mv = Math.hypot(p.dx, p.dy); p.dx = p.dy = 0; if (mv > 1 && hit(p.x, p.y)) { snd -= dt; if (tool === 'brush') { h.clean = Math.min(1, h.clean + mv * .00042 * (H.phaseHappy || 1)); G.puff(m.pt, h.clean > .85 ? '#fff3b0' : '#b99b6b', 1); if (snd < 0) { audio.play('brush'); snd = .16; } } else { h.trust = Math.min(1, h.trust + mv * .00005); if (Math.random() < .12) G.puff(m.pt, '#ff8fb0', 1, true); if (snd < 0) { audio.play('snort'); snd = 2.4; } } H.model.look = damp(H.model.look, .35, 2, dt); } } else H.model.look = damp(H.model.look, 0, 2, dt); H.model.setClean(h.clean); show(); },
    down(x, y) { if (tool === 'hoof') { const k = huf(x, y); if (k >= 0) { H.model.lift = k; setTimeout(() => H.model.lift = -1, 700); if (!hooves.has(k)) { hooves.add(k); audio.play('hoof'); h.clean = Math.min(1, h.clean + .05); if (hooves.size === 4) { ui.toast('Alle vier Hufe sauber'); audio.play('good'); } } } } return true; },
    clean() { hud.end(); bar.remove(); G.shot = null; G.player.visible = true; H.model.lift = -1; H.model.look = 0; for (let k = 0; k < 4; k++) collide(G.player.pos, .36); } };
  // Der nächste Huf zählt, gemessen in Bildpunkten vom Knie bis zum Boden; einer, der noch schmutzig ist, geht vor. So trifft ein zweiter Tipp den hinteren.
  const huf = (x, y) => { G.camera.updateMatrixWorld(); H.model.root.updateMatrixWorld(true); const px = q => { q.project(G.camera); return [(q.x + 1) / 2 * innerWidth, (1 - q.y) / 2 * innerHeight]; }; let best = -1, bd = 46; H.model.legs.forEach((g, i) => { g.lo.getWorldPosition(w0); w1.copy(w0); w1.y = H.pos.y + .04; const [ax, ay] = px(w0), [bx, by] = px(w1), t = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)), d = Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t), e = d + (hooves.has(i) ? 45 : 0); if (d < 46 && (best < 0 || e < bd)) { bd = e; best = i; } }); return best; };
  const hit = (x, y) => { v.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); G.camera.updateMatrixWorld(); H.model.root.updateMatrixWorld(true); ray.setFromCamera(v, G.camera); const r = ray.intersectObject(H.model.root, true)[0]; if (r) m.pt = r.point; return !!r; };
  const TIP = { brush: 'Streich über das Fell', hoof: 'Tippe die Hufe an', pet: 'Streichle ihn', }; const show = () => { const hu = h.food < .9, du = h.water < .9, sauber = h.clean > .97; tools.food.classList.toggle('ruft', sauber && hu); tools.water.classList.toggle('ruft', sauber && du); b.classList.toggle('ruft', sauber && !hu && !du); hud.set(tool === 'brush' && sauber ? hu && du ? 'Blitzblank! Jetzt Heu und Wasser' : hu ? 'Blitzblank! Jetzt noch Heu' : du ? 'Blitzblank! Jetzt noch Wasser' : 'Rundum glücklich. Tippe auf Fertig' : tool === 'hoof' ? hooves.size > 3 ? 'Alle Hufe sauber' : hooves.size ? `Hufe: ${hooves.size} von 4` : TIP.hoof : TIP[tool], `Fell ${pct(h.clean)} · Heu ${pct(h.food)} · Wasser ${pct(h.water)}`); };
  const add = (k, t, fn) => { const b = tools[k] = el('button', '', t, bar); b.onclick = () => { audio.play('tap'); fn ? fn(b) : (tool = k, Object.entries(tools).forEach(([n, x]) => x.classList.toggle('on', n === k))); }; }; add('brush', 'Bürste'); add('hoof', 'Hufkratzer');
  add('food', 'Heu', () => { if (h.food > .97) return ui.toast('Er ist satt'); h.food = Math.min(1, h.food + .35); audio.play('munch'); H.model.graze = .5; }); add('water', 'Wasser', () => { if (h.water > .97) return ui.toast('Kein Durst mehr'); h.water = Math.min(1, h.water + .5); audio.play('water'); H.model.graze = .5; }); add('pet', 'Kraulen'); tools.brush.classList.add('on');
  const b = el('button', 'btn', 'Fertig', bar), p = run(m); b.onclick = () => m.finish({ ok: true, score: h.clean, medal: medalOf(h.clean) }); return p;
};

// Ring neben dem Geschehen: hoch unten in der Mitte, quer rechts
const ringAt = r => { const p = innerHeight > innerWidth; r.style.left = p ? '50%' : '78%'; r.style.top = p ? '70%' : '56%'; };
// --- Beruhigen: Im Takt atmen. Drücken, solange der Ring wächst, loslassen, wenn er schrumpft.
MINIS.ruhe = (o, help) => {
  const need = o.need || 4, tol = .55 - Math.min(.2, help * .07); let t = -.6, good = 0, press = false, cyc = 0, inPhase = 0, tot = 0, miss = 0; const hud = mhud(), r = el('div', 'ring', '', ui.root), f = el('i', '', '', r), T = 4.4 + help * .3;
  // Merle steht vor Sólfaxis Kopf, Stirn an Stirn; der Ring atmet darunter. Ist er weit weg und jemand im Gespräch (oder o.mit), atmen die beiden zusammen.
  const w = G.player, id = o.mit || (w.mode !== 'ride' && G.horse.pos.distanceTo(w.pos) > 8 ? G.talkTo : null), N = G.npcs[id]?.here && G.npcs[id].pos.distanceTo(w.pos) < 9 ? G.npcs[id] : null, q = N ? { pos: new THREE.Vector3(N.pos.x, ground(N.pos.x, N.pos.z), N.pos.z), yaw: Math.atan2(w.pos.x - N.pos.x, w.pos.z - N.pos.z) } : null, H = q || G.horse, fx = Math.sin(H.yaw), fz = Math.cos(H.yaw); if (w.mode === 'ride') G.dismount(); G.horse.speed = 0; if (N) { N.yaw = N.home = H.yaw; w.pos.set(H.pos.x + fx * 1.15, 0, H.pos.z + fz * 1.15); } else w.pos.set(H.pos.x + fx * 1.62 - fz * .12, 0, H.pos.z + fz * 1.62 + fx * .12); w.yaw = H.yaw + Math.PI; w.speed = 0; let port;
  const frame = () => { const p = innerHeight > innerWidth; if (p === port) return; port = p; ringAt(r); const D = p ? 3 : 2.5, v = N ? .58 : 1.15, m = new THREE.Vector3(H.pos.x + fx * v, H.pos.y + (N ? 1.4 : 1.5), H.pos.z + fz * v), at = q => new THREE.Vector3(m.x + fz * D * q + fx * .5, m.y + .1, m.z - fx * D * q + fz * .5), a = at(1), b = at(-1), pos = (G.clear?.(m, a) ?? 1) >= (G.clear?.(m, b) ?? 1) ? a : b, look = m.clone(); look.y -= p ? .55 : .12; G.shot = { pos, look, fixed: true };
    for (const n of Object.values(G.npcs)) if (n.follow && n !== N && n.pos.distanceTo(w.pos) < 9) { const e = pos === a ? -1 : 1, q = { x: m.x + (fz * 3.6) * e - fx * 2.4, z: m.z - (fx * 3.6) * e - fz * 2.4 }; collide(q, .7); n.pos.x = q.x; n.pos.z = q.z; n.speed = 0; n.yaw = H.yaw; } }; frame(); // die Begleitung wartet dahinter, nie vor der Kamera
  const m = { down() { return true; }, clean() { hud.end(); r.remove(); G.shot = null; for (let k = 0; k < 4; k++) collide(w.pos, .36); }, update(dt) { frame(); t += dt; const u = ((t % T) + T) % T / T, grow = u < .5, s = .35 + .65 * (.5 - .5 * Math.cos(u * 6.2832)); f.style.transform = `scale(${s})`; press = !!G.input.pointer || G.input.held('Space'); f.style.background = t > 0 && press === grow ? 'rgba(126,190,120,.75)' : 'rgba(238,178,68,.6)'; hud.set(grow ? 'Einatmen: gedrückt halten' : 'Ausatmen: loslassen', `Ruhig: ${good} von ${need}`); if (t < 0) return; tot += dt; if (press === grow) inPhase += dt;
    if (Math.floor(t / T) > cyc) { cyc++; if (inPhase / tot > tol) { good++; audio.play('star'); } else { miss++; audio.play('snort'); } inPhase = tot = 0; if (good >= need) { G.state.horse.trust = Math.min(1, G.state.horse.trust + .08); m.finish({ ok: true, score: clamp(1 - miss * .2), medal: medalOf(1 - miss * .2) }); } else if (miss >= 4) m.finish({ ok: false, score: 0, why: 'Er spürt, dass du nervös bist. Ganz ruhig: drücken, wenn der Ring wächst. Loslassen, wenn er kleiner wird.' }); } } }; return run(m);
};

// --- Parcours
export const fences = []; let fgroup;
export const COURSES = {
  // [x, z, Sprungrichtung, Höhe]. Große Bögen, immer rechtsherum, vor jedem Sprung mindestens fünf Meter gerade Strecke. Platz: x 10..62, z 20..56.
  aufnahme: { time: 60, start: [16, 28, 0], list: [[16, 40, 0, .5], [31, 50, 1.57, .55], [46, 50, 1.57, .6], [56, 37, 3.14, .65], [38, 26, -1.57, .7]] },
  training: { time: 70, start: [16, 28, 0], list: [[16, 40, 0, .6], [29, 50, 1.57, .7], [43, 50, 1.57, .75], [56, 38, 3.14, .75], [44, 25.5, -1.57, .8], [30, 25.5, -1.57, .8], [35, 39.5, 1.25, .85]] },
  turnier: { time: 80, start: [15.5, 28, 0], list: [[15.5, 40, 0, .7], [29, 50.5, 1.57, .8], [41, 50.5, 1.57, .8], [57, 38, 3.14, .85], [44, 25.5, -1.57, .85], [22.5, 36, 0, .9], [36, 42.5, 1.57, .9], [39, 32, -1.57, .95], [27.5, 32, -1.57, 1]] },
};
export function buildCourse(list) {
  clearCourse(); fgroup = new THREE.Group(); G.scene.add(fgroup); const cols = ['#c8375d', '#2f7f8c', '#eeb244', '#5b4b9a', '#3f7a5c'];
  list.forEach(([x, z, r, h], i) => { const g = new THREE.Group(); g.position.set(x, .07, z); g.rotation.y = r; const b = new Builder(), c = cols[i % 5]; for (const s of [-1, 1]) { b.color('#fffaf0').box(s * 2, .7, 0, .12, 1.4, .12); b.color(c).box(s * 2.45, .55, 0, .8, .9, .06); b.color('#fffaf0').box(s * 2.45, .55, .035, .6, .12, .02).box(s * 2.45, .8, .035, .6, .12, .02); b.color('#ff8fae').ball(s * 2.35, .16, .28, .16).color('#5c8a3f').ball(s * 2.6, .12, .25, .15); } g.add(b.mesh());
    const rails = []; const n = Math.max(2, Math.round(h / .28)); for (let k = 0; k < n; k++) { const q = new Builder(); for (let j = 0; j < 5; j++) q.color(j % 2 ? '#fffaf0' : c).add(new THREE.CylinderGeometry(.05, .05, .77, 8), -1.54 + j * .77, 0, 0, 0, 0, Math.PI / 2); const m = q.mesh(); m.position.y = h * (k + 1) / n; g.add(m); rails.push(m); }
    const ring = ringMesh('#eeb244'); ring.scale.set(1.25, 1, 1); ring.position.y = .06; ring.scale.set(1.2, .55, 1); ring.position.z = -(2.5 + h); g.add(ring); fgroup.add(g); fences.push({ g, x, z, r, h, rails, ring, down: false, last: null, fall: 0 }); });
}
export function clearCourse() { raeume(fgroup); fgroup = null; fences.length = 0; }
const railsUp = q => { q.fall = 0; q.rails.forEach((r, k) => { r.position.set(0, q.h * (k + 1) / q.rails.length, 0); r.rotation.y = 0; }); };
MINIS.springen = async (o, help) => {
  const C = COURSES[o.course] || COURSES.training, list = C.list.map(l => [l[0], l[1], l[2], Math.max(.45, l[3] - help * .08)]), P0 = o.start || C.start; await ui.fade(true); buildCourse(list); G.teleport(P0[0], P0[1], P0[2]); G.mount(true); G.cam.yaw = P0[2]; G.cam.pitch = .36; ui.fade(false);
  const hud = mhud(), way = guide(), lim = C.time + help * 15, max = (o.maxFaults ?? 2), auto = help >= 2 || G.state.opt.assist; let nah = 0, i = 0, t = 0, faults = 0, wt = 0, note = '', noteT = 0, passed = false;
  const say = (x, s = 2.6) => { note = x; noteT = s; };
  const m = { free: true, count: true, target: null, fences, way, los: LOS(), schwung: () => nah && nah / .68, lahm: () => say('Etwas mehr Schwung!', 1.8), get i() { return i; }, clean() { hud.end(); way.end(); const mine = fgroup; setTimeout(() => { if (fgroup === mine) clearCourse(); }, 400); },
    down(x) { if (G.input.touch && x > innerWidth / 2) G.input.jumpHit = true; return false; }, // rechts irgendwo tippen springt auch
    update(dt) {
      const H = G.player; fences.forEach((q, k) => { q.ring.visible = k === i; if (q.fall > 0 && q.fall < 1) { q.fall = Math.min(1, q.fall + dt * 2.4); q.rails.forEach((r, j) => { if (j >= q.rails.length - 1) { r.position.y = Math.max(.06, q.h * (1 - q.fall * q.fall)); r.position.z = q.fall * .7; r.rotation.y = q.fall * .3; } }); } });
      if (!m.live) { if (i < fences.length) H.speed = 0; else way.hide(); }
      const f = fences[i]; nah = m.tempo = 0; if (f) {
        const c = Math.cos(f.r), s = Math.sin(f.r), dx = H.pos.x - f.x, dz = H.pos.z - f.z, lz = dx * s + dz * c, lx = dx * c - dz * s, face = angDiff(H.yaw, f.r), straight = Math.abs(face) < .75;
        // Wohin? Erst zum Anreitpunkt, dann zum Sprung. Wer vorbei ist, bekommt einen Bogen zurück gezeigt.
        if ((wt -= dt) < 0) { wt = .25; const D = Math.min(7, 5 + H.speed * .25); if (lz < -D + 1.5 || (lz < -1 && Math.abs(lx) < 1.6 && straight)) { const near = lz > -D - 1; way.set(H.pos.x, H.pos.z, H.yaw, near ? f.x : f.x - s * D, near ? f.z : f.z - c * D, f.r, near ? 0 : D - .8); m.target = near || lz < -D - 6 ? f.g.position : { x: f.x - s * D, z: f.z - c * D }; }
          else { const q = lx > 0 ? 5.5 : -5.5, w = lz > -2 && Math.abs(lx) < 9 ? [f.x + c * q - s * 5, f.z - s * q - c * 5, f.r + Math.PI] : [f.x - s * 8, f.z - c * 8, f.r]; w[0] = clamp(w[0], 13, 59); w[1] = clamp(w[1], 23, 53); way.set(H.pos.x, H.pos.z, H.yaw, ...w); m.target = { x: w[0], z: w[1] }; } }
        // Grün heißt: Ein Tipp jetzt gelingt. Bei sachtem Ritt beginnt es näher am Hindernis, und der Absprung holt sich den fehlenden Schwung (G.jump).
        const zone = lz < -Math.max(.6, H.speed * .15) && lz > -Math.min(3.6 + H.speed * .12, H.speed) && Math.abs(lx) < 2 && straight; if (zone) nah = -lz; if (lz < 0 && lz > -11 && Math.abs(lx) < 2.6 && straight) m.tempo = 3.6; f.ring.material.color.set(zone ? '#4fd35a' : '#eeb244'); f.ring.material.opacity = zone ? 1 : .75; f.ring.scale.set(zone ? 1.35 : 1.2, zone ? .68 : .55, 1);
        if (m.live) { if (m.geritten) t += dt; if (lz < 0 && lz > -11 && Math.abs(lx) < 2.6 && straight && !H.air) helpSteer(Math.atan2(f.x + s * 1.5 - H.pos.x, f.z + c * 1.5 - H.pos.z), 1.1 + help * .7, dt);
          if (auto && zone && lz > -(1.5 + H.speed * .17) && !H.air) G.jump();
          if (f.last !== null && f.last < 0 && lz >= 0 && Math.abs(lx) < 2.15) { if (H.y < f.h * (.66 - Math.min(.3, help * .12))) { faults++; f.fall = .01; audio.play('rail'); say(faults > max ? 'Abwurf. Reite ruhig zu Ende' : H.air ? 'Abwurf: zu spät oder zu früh gesprungen' : 'Abwurf: Spring, wenn der Ring grün ist'); } else { audio.play('star'); if (o.lines?.[i]) ui.toast(o.lines[i]); else say(['Sauber!', 'Schön gesprungen!', 'Was für ein Satz!'][i % 3], 1.4); } i++; wt = 0; passed = false; if (fences[i]) { fences[i].last = null; railsUp(fences[i]); } }
          else { if (f.last !== null && f.last < 0 && lz >= 0 && Math.abs(lx) < 6) { say('Vorbei! Folge den Pfeilen zurück', 4); audio.play('bad'); passed = true; }
            // Von der falschen Seite: Er bleibt höflich stehen. Im Sprung zählt es nicht.
            if (f.last !== null && f.last > 0 && Math.abs(lx) < 2.15 && lz < .75 && Math.abs(face) > 1.6) { if (!H.air) { H.pos.x += s * (.8 - lz); H.pos.z += c * (.8 - lz); H.speed = Math.min(0, H.speed); if (noteT < 1) audio.play('snort'); } say('Falsche Seite! Spring in Pfeilrichtung', 4); }
            f.last = lz; } }
      }
      // Andere Hindernisse im Weg: Stange fällt, kostet aber nichts.
      if (m.live) fences.forEach((q, k) => { if (k === i || q.fall || H.y > q.h * .6) return; const c = Math.cos(q.r), s = Math.sin(q.r), dx = H.pos.x - q.x, dz = H.pos.z - q.z; if (Math.abs(dx * s + dz * c) < .35 && Math.abs(dx * c - dz * s) < 1.9) { q.fall = .01; audio.play('rail'); } });
      noteT -= dt; hud.set(i < fences.length ? (noteT > 0 ? note : `Hindernis ${i + 1} von ${fences.length}`) : 'Geschafft!', `${Math.ceil(Math.max(0, lim - t))} s übrig · ${faults ? zahl(faults, '1 Abwurf', 'Abwürfe') : 'fehlerfrei'}${o.once ? '' : ` · erlaubt ${max}`}`);
      if (m.live && i >= fences.length) { const sc = clamp(1 - faults * .13 - Math.max(0, t - lim * .75) / lim * .5), ok = faults <= max; audio.play(ok ? 'fanfare' : 'good'); m.end({ ok, score: sc, medal: ok ? medalOf(sc) : '', faults, time: t, why: ok ? '' : `${zahl(faults, 'Ein Abwurf', 'Abwürfe')}. Erlaubt ${max === 0 ? 'ist keiner' : max === 1 ? 'ist einer' : 'sind ' + max}. Reite gerade an und spring, wenn der Ring grün wird.${help === 1 && !auto && !o.once ? ' Beim nächsten Mal springt Sólfaxi von selbst, du lenkst nur.' : ''}` }); }
      else if (m.live && t > lim) m.finish({ ok: false, score: 0, faults, time: t, why: 'Die Zeit ist um. Folge den Pfeilen am Boden und trau dich, etwas schneller zu reiten.' });
    } };
  const p = run(m); if (G.input.touch) G.hint?.(auto ? 'springen_auto' : 'springen', auto ? 'Links lenken. Sólfaxi springt von selbst.' : 'Links lenken. Rechts tippen zum Springen, sobald der Ring grün wird.'); else G.hint?.('springen', 'W reitet, A und D lenken. Leertaste springt, sobald der Ring grün wird.'); return p;
};

// --- Tölt mit Kakaobecher: weich lenken, gleichmäßig reiten, Tore der Reihe nach.
const TOELT = [[17.5, 35], [22, 45], [31, 50.5], [43, 50], [54, 45], [56.5, 34], [48, 26.5], [36, 26.5], [27, 32], [31, 41], [42, 41.5], [46, 34]];
MINIS.toelt = async (o, help) => {
  const pts = o.path || TOELT, st = o.start || (o.path ? null : [16.5, 25, .05]); await ui.fade(true); const g = new THREE.Group(), way = guide(), dirs = pts.map((p, k) => { const a = pts[k - 1] || st || p, b = pts[k + 1] || p; return Math.atan2(b[0] - a[0], b[1] - a[1]); });
  const gates = pts.map((p, k) => { const r = ringMesh('#eeb244'), u = new THREE.Group(), b = new Builder(); u.position.set(p[0], ground(p[0], p[1]), p[1]); u.rotation.y = dirs[k]; for (const q of [-1, 1]) b.color('#fffaf0').cyl(q * 1.9, .55, 0, .06, 1.1, .05).color('#c8375d').ball(q * 1.9, 1.15, 0, .13); u.add(b.mesh()); r.position.y = .18; r.scale.setScalar(.95); u.add(r); u.ring = r; g.add(u); return u; }); G.scene.add(g);
  if (st) G.teleport(st[0], st[1], st[2]); else { const d = Math.atan2(pts[0][0] - G.player.pos.x, pts[0][1] - G.player.pos.z); G.teleport(G.player.pos.x, G.player.pos.z, d); } G.mount(true); G.cam.yaw = G.player.yaw; G.cam.pitch = .4; ui.fade(false);
  const hud = mhud(), cup = el('div', 'cup', '', ui.root); cup.innerHTML = '<svg viewBox="0 0 80 80"><path d="M12 14h48v40a14 14 0 0 1-14 14H26a14 14 0 0 1-14-14z" fill="#fff8ea" stroke="#2a2340" stroke-width="4"/><path d="M60 24h8a8 8 0 0 1 0 22h-8" fill="none" stroke="#2a2340" stroke-width="5"/><clipPath id="cc"><path d="M15 17h42v37a11 11 0 0 1-11 11H26a11 11 0 0 1-11-11z"/></clipPath><g clip-path="url(#cc)"><rect class="k" x="-20" y="20" width="110" height="70" fill="#7a4526"/></g></svg>'; const cocoa = cup.querySelector('.k');
  let i = 0, fill = 1, sl = 0, sv = 0, t = 0, wt = 0, warn = 0, py = G.player.yaw, ps = 0; const lim = .52 + help * .14, max = 150 + help * 30;
  const m = { free: true, count: true, toelt: true, target: null, way, los: LOS(), get i() { return i; }, clean() { hud.end(); cup.remove(); way.end(); raeume(g); }, update(dt) {
      const H = G.player; if (!m.live) { if (i < pts.length) H.speed = 0; else way.hide(); py = H.yaw; ps = H.speed; } else if (m.geritten) t += dt;
      const turn = angDiff(py, H.yaw) / Math.max(dt, .001), acc = (H.speed - ps) / Math.max(dt, .001); py = H.yaw; ps = H.speed; const force = clamp(turn * H.speed * .125, -1.5, 1.5) + clamp(acc * .06, -.8, .8); sv += (force * 9 - sl * 15 - sv * 2.6) * dt; sl += sv * dt; const over = m.live ? Math.max(0, Math.abs(sl) - lim) : 0; if (over > 0) { fill = Math.max(0, fill - over * dt * .8); if (warn <= 0) { audio.play('water'); warn = .5; } } warn -= dt; cup.style.transform = Math.abs(sl) > lim * .75 ? `rotate(${clamp(-sl * 9, -12, 12)}deg) scale(1.12)` : `rotate(${clamp(-sl * 9, -12, 12)}deg)`;
      cocoa.setAttribute('transform', `rotate(${clamp(sl * 26, -34, 34)} 36 40)`); cocoa.setAttribute('y', 20 + (1 - fill) * 46); gates.forEach((r, k) => { r.visible = k >= i && k < i + 2; r.ring.material.opacity = k === i ? .95 : .3; });
      const p = pts[i]; m.target = p ? gates[i].position : null; if (p) { if ((wt -= dt) < 0) { wt = .25; way.set(H.pos.x, H.pos.z, H.yaw, p[0], p[1], dirs[i], 2); } if (m.live && Math.hypot(H.pos.x - p[0], H.pos.z - p[1]) < 2.6 + help * .3) { i++; wt = 0; audio.play('star'); } }
      hud.set(`Kakao: ${Math.round(fill * 100)} %`, i >= pts.length ? 'Geschafft!' : warn > 0 ? 'Hoppla! Weicher lenken' : `Tor ${i + 1} von ${pts.length} · weich lenken`);
      if (m.live && i >= pts.length) { audio.play('fanfare'); const sc = clamp(fill * 1.03); m.end({ ok: true, score: sc, medal: medalOf(sc), time: t }, .8); } else if (m.live && fill < .25) m.finish({ ok: false, score: 0, time: t, why: 'Der Kakao ist jetzt überall, nur nicht im Becher. Lenk in großen Bögen und gib nicht ruckartig Tempo.' }); else if (m.live && t > max) m.finish({ ok: false, score: 0, time: t, why: 'Der Kakao ist kalt geworden. Ein bisschen flotter darf es sein.' }); } };
  const p = run(m); G.hint?.('toelt', G.input.touch ? 'Daumen links ganz ruhig führen. Kleine Bewegungen, große Bögen.' : 'W halten, mit A und D nur kurz antippen. Große Bögen.'); return p;
};

// --- Rennen: eine Runde um das Gut. Gegner reiten auf der Bahn; Möhren geben Kraft.
MINIS.rennen = async (o, help) => {
  audio.mood('rennen'); const A0 = Math.PI / 2, ids = o.rivals || [['vicky', 'rappe', 11.4], ['jule', 'fuchs', 10.3], ['quast', 'schimmel', 9.4]], total = Math.PI * 2 * (o.laps || 1); await ui.fade(true); const lane = (a, d) => { const r = trackR(a) + d; return [Math.cos(a) * r, Math.sin(a) * r]; }; const st = lane(A0 + .01, -2.4), nx = lane(A0 + .06, -2.4), yaw = Math.atan2(nx[0] - st[0], nx[1] - st[1]); G.teleport(st[0], st[1], yaw); G.mount(true); G.cam.yaw = yaw;
  const g = new THREE.Group(); G.scene.add(g); const riv = ids.map(([id, coat, v], k) => { const h = makeHorse(coat, { pad: CAST[id].color }), u = mensch(id, CAST[id].look); u.helm(true); h.saddle.add(u.root); u.root.position.set(0, 1.52 - .87 * u.s0, 0); g.add(h.root); return { id, h, u, a: .01, d: k * 1.7 - .6, v: v * 1.07 - help * .5, w: k * 2.1 }; });
  const car = []; for (let k = 1; k < 9; k++) { const p = lane(A0 + k * .69, (k * 37 % 5) - 2), b = new Builder().color('#ee7a2b').loft([[0, .35, 0, .01, .01], [0, .7, 0, .06, .06], [0, .95, 0, .085, .085]], 8, 2).color('#4f9c3c').ball(0, 1.05, 0, .06, .14, .06).mesh(); b.scale.setScalar(1.7); b.position.set(p[0], ground(p[0], p[1]), p[1]); g.add(b); car.push(b); }
  ui.fade(false); const hud = mhud(); let lowT = 0, note = '', noteT = 0, prog = .01, pa = A0 + .01, t = 0; const place = () => 1 + riv.filter(r => r.a > prog).length;
  const cats = G.cats.map(c => c.here); G.cats.forEach(c => { c.here = false; }); // Momo und Milo schauen lieber zu
  const m = { free: true, count: true, target: null, race: true, los: G.input.touch ? 'Tippe auf Galopp, dann geht es los.' : 'Umschalt halten, dann geht es los.', get prog() { return prog / total; }, clean() { hud.end(); raeume(g); G.cats.forEach((c, k) => { c.here = cats[k]; c.snap(k); }); }, update(dt) {
      const H = G.player, live = m.live; for (const r of riv) {
        if (live) { const gap = r.a - prog, rb = gap > .12 ? .93 : gap < -.12 ? 1.07 : 1; r.sp = r.v * rb * (1 + .07 * Math.sin(t * .6 + r.w)) * Math.min(1, t / 1.5); r.a += r.sp / trackR(A0 + r.a) * dt; }
        // Ausweichen: Niemand reitet durch Merle hindurch
        const my = Math.hypot(H.pos.x, H.pos.z) - trackR(Math.atan2(H.pos.z, H.pos.x)), along = (r.a - prog) * 100, side = r.d - my; if (live && Math.abs(along) < 3 && Math.abs(side) < 1.9) r.d = clamp(r.d + (side >= 0 ? 1 : -1) * dt * 2.6, -3.4, 3.4);
        const p = lane(A0 + r.a, r.d), q = lane(A0 + r.a + .02, r.d); r.h.root.position.set(p[0], ground(p[0], p[1]) + .14, p[1]); r.h.root.rotation.y = Math.atan2(q[0] - p[0], q[1] - p[1]); r.h.animate(dt, live ? r.sp : 0); r.u.animate(dt, 0, 'ride', live ? .8 : 0); }
      const q = trackPos(pa + .16); m.target = prog >= total ? null : { x: q[0], z: q[1] }; if (!live) { if (prog < total) H.speed = 0; return hud.set(prog < total ? 'Einmal um das Gut' : `Platz ${place()} von ${riv.length + 1}`, prog < total ? `Platz ${o.place ?? 2} oder besser` : 'Im Ziel!'); } t += dt; noteT -= dt;
      const a = Math.atan2(H.pos.z, H.pos.x), d = angDiff(pa, a), rr = Math.hypot(H.pos.x, H.pos.z) - trackR(a); if (Math.abs(d) < .3) prog += d; pa = a; m.slow = Math.abs(rr) > 5.4;
      // Die Bahn ist rund: Sólfaxi hält sie von selbst ungefähr, Merle lenkt nur noch zu den Möhren und um die anderen herum.
      const w = lane(a + .11, clamp(rr, -3, 3) * .8); if (Math.abs(rr) < 9) helpSteer(Math.atan2(w[0] - H.pos.x, w[1] - H.pos.z), 1.5 + help * .3, dt);
      const back = angDiff(H.yaw, Math.atan2(w[0] - H.pos.x, w[1] - H.pos.z)); if (Math.abs(back) > 1.9 && H.speed > 1) { note = 'Andersherum! Folge dem Zeichen'; noteT = 1; }
      for (const c of car) { c.rotation.y += dt * 2; if (c.visible && c.position.distanceTo(H.pos) < 2.3) { c.visible = false; H.stam = Math.min(1, H.stam + .4); H.tired = false; audio.play('munch'); note = 'Möhre! Kraft für den Fliegenden Pass'; noteT = 2; } }
      lowT = H.speed < 9 && H.stam > .3 ? lowT + dt : 0;
      hud.set(`Platz ${place()} von ${riv.length + 1}`, `${Math.round(clamp(prog / total) * 100)} % · ${m.slow ? 'zurück auf die Bahn!' : noteT > 0 ? note : H.tired ? 'kurz verschnaufen' : G.pass ? 'Fliegender Pass!' : lowT > 1.5 ? 'jetzt Galopp!' : 'Möhren geben Kraft'}`);
      if (prog >= total) { const pl = place(), need = o.place ?? 2; audio.play(pl <= need ? 'fanfare' : 'good'); m.end({ ok: pl <= need, score: [1, .75, .5, .2][pl - 1] ?? .2, medal: ['gold', 'silber', 'bronze'][pl - 1] || '', place: pl, time: t, why: pl <= need ? '' : `Platz ${pl}. Heb dir Kraft für den Schluss auf und nimm die Möhren mit.` }); }
      else if (t > 150) m.finish({ ok: false, score: 0, place: riv.length + 1, time: t, why: 'Die anderen trinken schon Kakao. Schalte Galopp ein und bleib auf der Bahn.' }); } };
  const p = run(m).finally(() => audio.mood(G.moodOverride ?? G.story.stimmung())); G.hint?.('rennen', G.input.touch ? 'Galopp antippen: an und aus. Links lenken und Möhren einsammeln.' : 'Umschalt halten: Galopp. Mit A und D zu den Möhren lenken.'); return p;
};

// --- Suchen: Punkte der Reihe nach finden. o.points: [{at:[x,z], text, label}]
MINIS.suche = async o => { let i = 0; o = { ...o, points: o.points.map(p => { const v = { x: p.at[0], z: p.at[1] }; for (let k = 0; k < 4; k++) collide(v, .5); return { ...p, at: [v.x, v.z] }; }) }; const g = new THREE.Group(); G.scene.add(g); const mk = o.points.map(p => { const b = new Builder().color('#ffe9a8'); if (p.kind === 'stern') b.add(new THREE.OctahedronGeometry(.3), 0, 1.1, 0); else for (const [x, z] of [[.12, 0], [-.12, .5], [.14, 1], [-.1, 1.5]]) b.add(new THREE.TorusGeometry(.13, .045, 6, 14, 4.6), x, .06, z, Math.PI / 2, 0, 2.3); const m = b.mesh(GLOW, false), n = o.points[o.points.indexOf(p) + 1]; m.position.set(p.at[0], ground(...p.at), p.at[1]); if (n) m.rotation.y = Math.atan2(n.at[0] - p.at[0], n.at[1] - p.at[1]); g.add(m); return m; }); const hud = mhud();
  const m = { free: true, walk: true, clean() { hud.end(); raeume(g); }, update(dt) { const p = o.points[i]; if (!p) return; mk.forEach((x, k) => { x.visible = k <= i; }); m.target = p.hint === false ? null : { x: p.at[0], z: p.at[1] }; hud.set(o.title || 'Spuren suchen', `${i} von ${o.points.length} gefunden`); const d = Math.hypot(G.player.pos.x - p.at[0], G.player.pos.z - p.at[1]); m.prompts = d < 3.6 && !m.lock ? [{ key: 'E', label: p.label || 'Ansehen', fn: async () => { m.lock = true; m.prompts = []; audio.play('star'); if (p.text) await ui.say(p.who ? CAST[p.who].name : '', p.who ? CAST[p.who].color : '', p.text); try { if (p.run) await p.run(); } catch (e) { console.error('Suche', e); } G.shot = null; if (G.mini !== m) return; i++; m.lock = false; if (i >= o.points.length) m.finish({ ok: true, score: 1, medal: 'gold' }); } }] : []; } }; return run(m); };

// --- Tanz: Im Takt tippen, wenn der Ring den Kreis trifft.
MINIS.tanz = (o, help) => { const n = o.n || 12, T = 1.35 + help * .15; let t = -1.4, k = 0, pts = 0, done = false; const hud = mhud(), r = el('div', 'ring', '', ui.root), f = el('i', '', '', r); f.style.background = 'none'; f.style.border = '6px solid #eeb244';
  // Mit Partner (o.mit, sonst wer gerade da ist): Die beiden drehen sich langsam im Takt
  const w = G.player, id = [o.mit, G.talkTo, 'lemar'].find(i => i && G.npcs[i]?.here && G.npcs[i].pos.distanceTo(w.pos) < 12), L = id && G.npcs[id], old = L && { p: L.pos.clone(), yaw: L.yaw, home: L.home, pose: L.pose, fix: L.fix }, C = w.pos.clone(); let ang = w.yaw, port, sway = 0; if (w.mode === 'ride') G.dismount();
  const frame = () => { const p = innerHeight > innerWidth; if (p === port) return; port = p; ringAt(r); const y = ground(C.x, C.z), D = p ? 4.3 : 3.4, m = new THREE.Vector3(C.x, y + 1.2, C.z); let best = null; for (let k = 0; k < 8; k++) { const a = G.cam.yaw + Math.PI + k * .785 * (k % 2 ? 1 : -1), q = new THREE.Vector3(C.x + Math.sin(a) * D, y + 1.5, C.z + Math.cos(a) * D), c = G.clear?.(m, q) ?? 1; if (!best || c > best.c + .01) best = { c, q }; if (c >= 1) break; } G.shot = { pos: best.q, look: new THREE.Vector3(C.x, y + (p ? .75 : .95), C.z), fixed: true }; };
  const turn = dt => { frame(); ang += dt * .45; sway += dt; const d = L ? .46 : 0, b = Math.sin(sway / T * Math.PI) * .07, cx = C.x + Math.cos(ang) * b, cz = C.z - Math.sin(ang) * b; w.pos.x = cx - Math.sin(ang) * d; w.pos.z = cz - Math.cos(ang) * d; w.yaw = ang; w.pose = L ? 'dance' : 'stand'; if (L) { L.pos.set(cx + Math.sin(ang) * d, 0, cz + Math.cos(ang) * d); L.yaw = L.home = ang + Math.PI; L.pose = 'dance'; L.fix = true; } };
  const tap = () => { if (done || t < -.4) return true; done = true; const e = Math.abs(t); if (e < .2 + help * .04) { pts++; audio.play('star'); G.heartsAt?.(); r.style.borderColor = '#7fce7a'; } else { audio.play('tap'); r.style.borderColor = '#d98a8a'; } return true; };
  const m = { down: tap, key: c => c === 'Space' && tap(), clean() { hud.end(); r.remove(); G.shot = null; w.pose = null; w.pos.x = C.x; w.pos.z = C.z; if (L) { L.pos.copy(old.p); L.yaw = old.yaw; L.home = old.home; L.pose = old.pose; L.fix = old.fix; } }, update(dt) { turn(dt); t += dt; f.style.transform = `scale(${Math.max(.1, 1 - t * .9)})`; hud.set('Tippe, wenn die Ringe sich treffen', `${zahl(pts, '1 schöner Schritt', 'schöne Schritte')} · ${Math.min(k + 1, n)} von ${n}`); G.danceBeat = (G.danceBeat || 0) + dt / T; if (t > .36) { t -= T; done = false; k++; r.style.borderColor = ''; if (k >= n) m.finish({ ok: o.nofail || pts >= n * .4, score: pts / n, medal: medalOf(pts / n), why: 'Ein paar Füße wurden getreten. Noch ein Lied?' }); } } }; if (G.story.stimmung() === 'fest') audio.mood('fest'); return run(m); };
