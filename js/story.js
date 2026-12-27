// Erzählmotor: Kapitel sind Listen von Schritten, jeder Schritt ist eine async-Funktion mit dem Helfer S.
import * as THREE from 'three';
import { G, snapshot } from './ctx.js';
import { ui, wait } from './ui.js';
import { audio } from './audio.js';
import { CAST } from './cast.js';
import { P, ground, collide } from './world.js';
import { MINIS } from './mini.js';
import { angDiff, Builder, GLOW, raeume } from './geo.js';

const V = import.meta.url.split('?')[1] || '';
const FILES = [1, 2, 3, 4, 5, 6]; export const CH = [];
// Alle Kapitel zugleich holen, jedes mit einem zweiten Versuch. Fehlt danach eines, startet das Spiel nicht: Sonst endete die Geschichte still mittendrin.
export async function loadChapters() { const hol = n => { const u = `./kapitel${n}.js`; return import(u + (V ? '?' + V : '')).catch(() => new Promise(r => setTimeout(r, 1200)).then(() => import(`${u}?${V}n${Date.now()}`))); }; const m = await Promise.all(FILES.map(hol)); CH.push(...m.map(x => x.default)); }

// Orte: [x, z, Blickrichtung] für Figuren; target ist der Punkt fürs Ziel.
export const SPOTS = { tree: [0, 5.2, 0], school: [0, -31.5, 0], dorm: [-28.5, -8, 1.57], groom: [23.8, -4, 1.57], stable: [32.6, -4, -1.57], arena: [24, 14.5, Math.PI], track: [-5, 78, Math.PI], pond: [-22.8, 30.6, 2.2], mill: [-60.8, -27.4, .8], stones: [-22, -137.4, 0], paddock: [49.6, -28, -1.2], board: [7.8, -3.6, 0], forest: [-6, -90, 0], bench: [-1.6, 5.4, 0] };
export const spot = s => Array.isArray(s) ? s : SPOTS[s] || (P[s] && [...P[s], 0]);

const LATER = { later: true }; // wird geworfen, wenn Merle ein Minispiel auf später verschiebt: Der Schritt beginnt dann von vorn
const black = () => document.getElementById('fade').classList.contains('on');
const who = id => CAST[id] || { name: id, color: '#54495c', pitch: 1 };
const wo = id => id === 'merle' ? G.player : id === 'solfaxi' ? G.horse : id === 'momo' ? G.cats[0] : id === 'milo' ? G.cats[1] : Array.isArray(id) ? { pos: { x: id[0], z: id[1] }, yaw: id[2] || 0 } : G.npc(id), hoch = () => innerWidth < innerHeight;
// Kleine Dinge für die Hand: [Bau, Haltung]. Sie nehmen den Platz des Handys ein.
const DING = {
  prospekt: () => new Builder().color('#f7f1e2').box(0, .06, 0, .21, .29, .014).color('#b9433f').box(0, .17, .009, .17, .035, .002).color('#7fae62').box(0, .07, .009, .17, .12, .002).color('#e79ab0').ball(-.02, .1, .01, .035, .03, .003), brief: () => new Builder().color('#fbf4e0').box(0, .05, 0, .17, .24, .006).color('#6b5a4a').box(0, .12, .004, .12, .006, .002).box(0, .09, .004, .12, .006, .002).box(0, .06, .004, .12, .006, .002).box(-.02, .03, .004, .08, .006, .002),
  becher: () => new Builder().color('#f1e6d2').cyl(0, .02, .02, .043, .1).color('#c8553d').cyl(0, .045, .02, .0445, .016).color('#6b3d2a').cyl(0, .068, .02, .037, .008), zweibecher: () => { const b = new Builder(); for (const x of [-.03, .065]) b.color('#f1e6d2').cyl(x, .02, .02, .043, .1).color('#c8553d').cyl(x, .045, .02, .0445, .016).color('#6b3d2a').cyl(x, .068, .02, .037, .008); return b; }, dose: () => new Builder().color('#b8432f').box(0, .05, .06, .27, .18, .14).color('#e8c15a').box(0, .05, .14, .29, .2, .03).color('#fbf4e0').box(0, -.041, .06, .13, .004, .08), halfter: () => { const b = new Builder().color('#8a5a34'); for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2; b.ball(Math.sin(a) * .12, .02 - Math.cos(a) * .15, .02, .024, .024, .014); } return b.color('#d8b46a').ball(.12, .02, .02, .026, .026, .02).ball(-.12, .02, .02, .026, .026, .02); },
  fernrohr: () => new Builder().color('#8a6a34').cyl(0, .02, .03, .036, .3).color('#d8b46a').cyl(0, .15, .03, .044, .04).cyl(0, -.1, .03, .042, .03).color('#e8f2ff').cyl(0, .172, .03, .03, .006), messer: () => new Builder().color('#7a4b34').box(0, -.02, 0, .022, .09, .018).color('#d5dae0').box(0, .06, 0, .016, .08, .006), nagel: () => { const b = new Builder().color('#6b6f78'); for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2, q = k % 2 ? .03 : .065; b.ball(Math.sin(a) * q, .05 + Math.cos(a) * q, .01, .013, .013, .009); } return b.color('#8a5a34').box(0, .15, .01, .008, .1, .004); },
  laterne: () => new Builder().color('#3b3f46').cyl(0, -.2, .05, .075, .03).cyl(0, -.02, .05, .06, .03, .03).color('#ffd27a').cyl(0, -.11, .05, .05, .15).color('#fff3c8').ball(0, -.11, .05, .056, .05, .056).color('#3b3f46').box(-.055, -.11, .05, .008, .17, .008).box(.055, -.11, .05, .008, .17, .008),
  stift: () => new Builder().color('#23386b').cyl(0, .03, .01, .012, .17).color('#d8b46a').cyl(0, .06, .01, .0135, .012).cyl(0, -.065, .01, .003, .03, .011), kuchen: () => new Builder().color('#fffdf6').box(0, .02, 0, .14, .14, .006).color('#e3b45c').box(0, .02, .032, .1, .075, .05).color('#fff4d6').box(0, .02, .062, .102, .077, .014).color('#c8485a').ball(.02, .02, .078, .015),
  kaesebrot: () => new Builder().color('#8a5a30').rbox(0, .05, .01, .155, .125, .02, 0, 0, 0, .012).color('#e2bd86').rbox(0, .05, .022, .138, .108, .012, 0, 0, 0, .006).color('#ffcf3f').rbox(.004, .052, .033, .15, .118, .011, 0, 0, .09, .004).color('#8a5a30').rbox(0, .056, .05, .15, .12, .02, 0, 0, -.05, .012), megafon: () => new Builder().color('#f4efe4').add(new THREE.CylinderGeometry(.1, .03, .24, 18, 1, true), 0, .13, .02).color('#7d3a30').add(new THREE.CircleGeometry(.092, 18), 0, .235, .02, -Math.PI / 2, 0, 0).color('#c8475d').cyl(0, .25, .02, .102, .018, .102, 18).color('#3b3f46').cyl(0, 0, .02, .03, .03, .034).box(0, .05, -.03, .024, .09, .03),
  zettel: () => new Builder().color('#fbf4e0').box(0, .03, 0, .13, .16, .006),
};
const steht = {}; // gestellte Dinge der laufenden Szene, siehe S.stell
export const S = {
  get g() { return G; }, get state() { return G.state; },
  f: k => G.state.flags[k], flag(k, v = true) { G.state.flags[k] = v; }, rel(id, n = 0) { const r = G.state.rel; if (n) { r[id] = (r[id] || 0) + n; if (n > 0) { G.hearts(id, n); audio.play('star'); } else audio.play('bad'); } return r[id] || 0; },
  // Dialog. Zeilen: S.say('jule', 'Text') oder mehrere: S.say('jule', 'a', 'b')
  async say(id, ...lines) { G.state.met[id] = true; if (id !== 'merle') G.talkTo = id; G.speaker?.(id); const n = id === 'merle' ? G.player : G.npcs[id]; for (const t of lines) { if (n) n.model.talk = true; const still = () => { if (n) n.model.talk = false; }; try { await ui.say(who(id).name, who(id).color, t, who(id).pitch, still); } finally { still(); } } },
  // Stimme aus dem Off: Die Einstellung bleibt stehen, auch wenn die Figur nicht zu sehen ist
  async stimme(id, ...lines) { const r = G.speaker; G.speaker = null; try { await S.say(id, ...lines); } finally { G.speaker = r; } },
  async narr(...lines) { G.backToShot?.(); for (const t of lines) await ui.say('', '', t); }, async think(...lines) { G.shotOn('merle'); for (const t of lines) await ui.say('Merle (denkt)', '#8a5f78', t, 1.3); },
  // Auswahl: ['Text', ...] oder [{t:'Text', if: bool}]. Liefert den Index in der übergebenen Liste.
  async choose(opts, id = '', text = '') { const l = opts.map((o, i) => typeof o === 'string' ? { t: o, i } : { ...o, i }).filter(o => o.if === undefined || o.if); if (id) G.shotOn(id); const k = await ui.choose(l.map(o => o.t), id ? who(id).name : '', text, id ? who(id).color : ''); return l[k].i; },
  phone: (id, msgs) => ui.phone(who(id).name, msgs), quiz: (h, q) => ui.quiz(h, q), card: (t, x, b, c) => ui.card(t, x, b, c), toast: t => ui.toast(t), wait, sound: n => audio.play(n), music(m) { G.moodOverride = m ?? null; audio.mood(m ?? story.stimmung()); },
  // Gefühl im Gesicht und Feststimmung: beides freiwillig, fehlt es im Modell oder in der Welt, passiert nichts.
  mood(id, m = null) { try { const M = id === 'merle' ? G.player.model : id === 'solfaxi' ? G.horse.model : G.npc(id).model; if (typeof M.mood === 'function') M.mood(m); else if (typeof M.setMood === 'function') M.setMood(m); else M.mood = m; } catch (e) { console.warn('mood', id, m, e.message); } },
  fest(v = 1) { try { G.world.fest?.(v); } catch (e) { console.warn('fest', e.message); } },
  // Tölt außerhalb der Minispiele: weiche Gangart, begrenztes Tempo. S.toelt(false) schaltet ab.
  toelt(on = true) { G.toelt = !!on; },
  // Regie
  place(id, s, pose) { const p = spot(s), n = G.npc(id); n.pos.set(p[0], 0, p[1]); n.yaw = p[2] ?? 0; n.goal = null; n.pose = pose || 'stand'; n.here = true; n.snap(); }, hide(id) { G.npc(id).here = false; }, pose(id, p) { if (id === 'merle') G.player.pose = p; else G.npc(id).pose = p; },
  walk(id, s, speed = 1.7) { const p = spot(s), n = G.npc(id); if (G.auto) { S.place(id, s); return Promise.resolve(); } return new Promise(r => { const g = n.goal = { x: p[0], z: p[1], yaw: p[2], speed, done: r }; setTimeout(() => { if (n.goal === g) { n.goal = null; n.pos.set(p[0], 0, p[1]); if (p[2] !== undefined) n.yaw = p[2]; n.snap(); } r(); }, 9000); }); },
  async go(s, yaw) { const p = spot(s); await ui.fade(true); G.teleport(p[0], p[1], yaw ?? (p[2] !== undefined ? p[2] + Math.PI : 0)); await ui.fade(false); }, // Merle steht vor dem Ort
  // Wer mitläuft, steht im Spielstand (flags._mit): Nach dem Laden ist die Begleitung wieder da.
  follow(id, coat) { (G.state.flags._mit ||= {})[id] = coat || ''; G.follow(id, coat); }, unfollow(id) { if (G.state.flags._mit) delete G.state.flags._mit[id]; G.follow(id, null); }, rain(v) { G.rain = v; },
  horseTo(s, yaw = 0) { const p = spot(s); if (G.player.mode === 'ride') G.dismount(); G.horse.pos.set(p[0], ground(p[0], p[1]), p[1]); G.horse.yaw = yaw || p[2] || 0; G.horse.call = false; G.safeHorse?.(); }, mount: () => G.mount(), dismount: () => G.dismount(),
  phase(n) { G.state.phase = n; if (G.moodOverride == null) audio.mood(story.stimmung()); }, async time(n, text) { await ui.fade(true); S.phase(n); if (text) await ui.say('', '', text); await ui.fade(false); },
  async sleep(text) { await ui.fade(true); const st = G.state, h = st.horse; st.day++; h.clean = Math.max(.1, h.clean - .45); h.food = Math.max(.15, h.food - .45); h.water = Math.max(.15, h.water - .45); S.phase(0); if (text) await ui.say('', '', text); await ui.fade(false); },
  // Kamera: feste Einstellung [x, y, z] schaut auf [x, y, z] (Höhen über dem Boden); ohne Angabe wieder frei.
  cam(from, to) { G.wide = null; G.shot = from ? { pos: new THREE.Vector3(from[0], from[1] + ground(from[0], from[2]), from[2]), look: new THREE.Vector3(to[0], to[1] + ground(to[0], to[2]), to[2]), fixed: true } : null; },
  // Dieselbe Einstellung in Bewegung: gleitet in sek Sekunden von (von, auf) nach (von2, auf2). Ohne die ersten beiden ab der laufenden Einstellung.
  fahrt(von, auf, von2, auf2, sek = 7) { if (von) S.cam(von, auf); const s = G.shot; if (G.auto || !s) return; const p = s.pos.clone(), l = s.look.clone(), a = new THREE.Vector3(von2[0], von2[1] + ground(von2[0], von2[2]), von2[2]), b = new THREE.Vector3(auf2[0], auf2[1] + ground(auf2[0], auf2[2]), auf2[2]); let t = 0, vor = performance.now(); const f = j => { if (G.shot !== s && G.wide !== s) return; t += Math.min(.05, Math.max(0, (j - vor) / 1000)); vor = j; const k = Math.min(1, t / sek), q = k * k * (3 - 2 * k); s.pos.lerpVectors(p, a, q); s.look.lerpVectors(l, b, q); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); },
  // Langsam näher heran (teil .2 = ein Fünftel des Wegs), für Momente, in denen es leise wird
  heran(teil = .2, sek = 7) { const s = G.shot; if (G.auto || !s) return; const g = (v, u = v.clone().lerp(s.look, teil)) => [u.x, u.y - ground(u.x, u.z), u.z], l = s.look; S.fahrt(null, null, g(s.pos), [l.x, l.y - ground(l.x, l.z), l.z], sek); },
  // Bild auf eine Figur (auch Pferd und Katzen): w Winkel zu ihrer Blickrichtung (0 = von vorn, + = von ihrer linken Seite), d Abstand, h Höhe der Kamera, y Höhe des Ziels
  nah(id, { w = .5, d, h, y, sek = 0, teil = .18 } = {}) { const o = wo(id), tier = id === 'momo' || id === 'milo', ross = id === 'solfaxi', v = ross ? 1.05 : 0, x = o.pos.x + Math.sin(o.yaw) * v, z = o.pos.z + Math.cos(o.yaw) * v, D = d ?? (tier ? 1.25 : ross ? 2.3 : 1.7), a = o.yaw + w, l = y ?? (tier ? hoch() ? .12 : .2 : ross ? 1.3 : hoch() ? 1.2 : 1.32); const tief = { boden: .62, baumeln: .62, crouch: .4 }[o.pose] || 0; S.cam([x + Math.sin(a) * D, h ?? (tier ? .5 : 1.55 - tief), z + Math.cos(a) * D], [x, y ?? l - tief, z]); if (sek) S.heran(teil, sek); },
  // Zwei zusammen im Bild, von der Seite: seite 1 oder -1, dreh schiebt die Kamera zum ersten (+) oder zweiten (-) hin
  zwei(a, b, { seite = 1, d, h = 1.55, y, dreh = 0, sek = 0, teil = .15 } = {}) { const p = wo(a).pos, q = wo(b).pos, x = (p.x + q.x) / 2, z = (p.z + q.z) / 2, l = Math.hypot(q.x - p.x, q.z - p.z), w = Math.atan2(q.x - p.x, q.z - p.z) + (Math.PI / 2 + dreh) * seite, D = d ?? (hoch() ? Math.max(2.6, (l / 2 + .42) / .29) : Math.max(2.1, (l / 2 + .6) / .85)); S.cam([x + Math.sin(w) * D, h, z + Math.cos(w) * D], [x, y ?? (hoch() ? .95 : 1.15), z]); if (sek) S.heran(teil, sek); },
  // Schnitt auf eine Figur wie beim Reden, ohne dass sie spricht
  // Kamera folgt einer Figur, solange die Einstellung gilt; mit steh bleibt sie auf der Stelle und schwenkt nur
  folge(id, { w = .8, d = 4.5, h = 1.6, y = 1.1, steh } = {}) { const o = wo(id), a = o.yaw + w, setz = s => { const p = o.pos; if (!steh) { const x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d; s.pos.set(x, h + ground(x, z), z); } s.look.set(p.x, y + ground(p.x, p.z), p.z); }; S.cam(steh || [o.pos.x + 1, h, o.pos.z], [o.pos.x, y, o.pos.z]); const s = G.shot; setz(s); if (G.auto) return; const f = () => { if (G.shot !== s) return; setz(s); requestAnimationFrame(f); }; requestAnimationFrame(f); },
  auf(id) { G.wide = G.shot = null; G.shotOn(id); },
  // Merle und eine Figur umarmen sich, von schräg vorn gesehen; danach stehen beide wieder frei
  async umarmen(id, text) { const n = G.npc(id), p = G.player.pos, w = Math.atan2(p.x - n.pos.x, p.z - n.pos.z), d = (k, a = 0) => [n.pos.x + Math.sin(w + a) * k, n.pos.z + Math.cos(w + a) * k]; await ui.fade(true); G.teleport(...d(.62), w + Math.PI); n.yaw = w; n.fix = true; S.pose(id, 'hug'); S.pose('merle', 'hug'); S.mood(id, 'froh'); const [x, z] = d(3.1, .95), [a, b] = d(.3); S.cam([x, 1.7, z], [a, hoch() ? 1.05 : 1.2, b]); S.heran(.22, 6); await ui.fade(false); await S.narr(text); S.pose(id, 'stand'); S.pose('merle', null); S.mood(id, null); n.fix = false; G.teleport(...d(1.7), w + Math.PI); S.cam(); },
  // Figur schaut fest auf eine andere (oder [x, z]) statt von selbst zu Merle; ohne Ziel wieder frei. Gilt höchstens bis zum Ende des Schritts.
  schau(id, ziel) { const n = wo(id); if (!ziel) { n.fix = false; return; } const q = wo(ziel).pos; n.yaw = Math.atan2(q.x - n.pos.x, q.z - n.pos.z); n.home = n.yaw; if (id !== 'merle') n.fix = true; },
  // Ein gebautes Ding in die Szene stellen (bau liefert ein Object3D) oder ohne bau wieder wegnehmen. Verschwindet von selbst am Ende des Schritts.
  stell(name, bau) { raeume(steht[name]); delete steht[name]; if (!bau || G.auto) return; G.scene.add(steht[name] = bau()); },
  // Sólfaxi läuft ohne Reiterin von selbst zu einem Punkt
  lauf: (x, z, v = 5) => G.auto ? (G.horse.pos.set(x, ground(x, z), z), Promise.resolve()) : new Promise(fertig => { const H = G.horse, alt = G.onUpdate; let t = 0; const ende = () => { G.onUpdate = alt; H.speed = 0; fertig(); }; G.onUpdate = dt => { alt?.(dt); t += dt; const dx = x - H.pos.x, dz = z - H.pos.z, l = Math.hypot(dx, dz); if (l < .2 || t > 9) { H.pos.set(x, ground(x, z), z); return ende(); } H.yaw += angDiff(H.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 5); H.speed = Math.min(v, .6 + l * 1.4); const s = Math.min(l, H.speed * dt); H.pos.x += dx / l * s; H.pos.z += dz / l * s; H.pos.y = ground(H.pos.x, H.pos.z); }; }),
  // Etwas in die Hände geben (DING) oder mit null wieder wegnehmen. Haltung dazu ist phone.
  halten(id, was) { const n = wo(id), H = n.model.phone; if (n.ding) { raeume(n.ding); n.ding = null; H?.scale.setScalar(1); } if (n.haelt) { n.haelt = false; if (n.pose === 'phone') n.pose = id === 'merle' ? null : 'stand'; } if (!was || !H || G.auto) return; const m = n.ding = was === 'laterne' ? DING[was]().mesh(GLOW, false) : DING[was]().mesh(); m.position.copy(H.position); m.quaternion.copy(H.quaternion); if (/becher|laterne/.test(was)) m.quaternion.multiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-.6, -.39, .7).normalize())); /* steht aufrecht in der Hand */ H.scale.setScalar(.001); H.parent.add(m); n.haelt = true; n.pose = 'phone'; },
  // Minispiel. Nach Scheitern: noch einmal, jedes Mal leichter. Liefert {ok, score, medal, ...}.
  async mini(name, o = {}) {
    const st = G.state, key = o.key || name;
    for (;;) {
      const help = st.fails[key] || 0; let r; if (G.auto) r = G.auto.mini ? await G.auto.mini(name, o, () => MINIS[name](o, help)) : { ok: true, score: 1, medal: 'gold' };
      else { G.wide = G.shot = null; try { r = await MINIS[name](o, help); } catch (e) { console.error('Minispiel', name, e); G.mini?.finish?.({}); r = { ok: true, score: .5, medal: 'bronze', broken: true }; } }
      if (r.ok || o.once && !(r.abort && G.snap)) { /* G.snap: mitten in der Geschichte. Dort fragt ✕ auch bei einer Übung erst nach. */ st.fails[key] = 0; if (r.score > (st.best[key] || 0)) st.best[key] = r.score; G.save(); return r; }
      st.fails[key] = help + 1; G.save(); const again = r.abort ? 'Weiter versuchen' : 'Noch mal, etwas leichter', skip = o.once ? 'Überspringen' : o.skippable && help > 1 ? 'Weiter in der Geschichte' : '', later = G.canPause ? 'Später' : '', bs = [again, skip, later].filter(Boolean);
      const k = bs[await ui.card(r.abort ? 'Kurze Pause' : o.failTitle || 'Fast!', r.why || 'Das war knapp. Einmal durchatmen.', bs)]; if (k === skip && skip) return { ...r, ok: false, score: 0, skipped: true }; if (k === later && later) throw LATER;
    }
  },
};

const RIDE_AT = new Set(['arena', 'track']);
// Musik, die zu einem Schritt gehört, solange er selbst nichts anderes verlangt (Kapitel 6)
const KLINGT = { fest: 'fest', vickyende: 'fest', tanz: 'fest', epilog: 'epilog' };
export const story = {
  // Grundstimmung: der Schritt darf mit music: '…' selbst bestimmen; nachts zu Pferd klingt der Sternenritt, sonst die Tageszeit. Nach dem letzten Schritt läuft das Festlied zum Abspann.
  stimmung() { const c = story.chapter(), s = story.step(); if (c && !s && G.state.ch === CH.length - 1) return 'fest'; return s?.music ?? (G.state.ch === 5 && KLINGT[s?.id] || (s?.ride && G.state.phase === 3 ? 'sternenritt' : G.state.phase)); },
  chapter() { return CH[G.state.ch]; }, step() { return story.chapter()?.steps[G.state.step]; },
  needCare() { const h = G.state.horse, s = story.step(); return s?.care && (h.clean < .6 || h.food < .5 || h.water < .5); },
  // Wo liegt das aktuelle Ziel?
  target() {
    if (G.mini) return G.mini.target || null; const s = story.step(); if (!s || s.auto) return null; if (story.needCare()) return G.horse.pos; if (s.ride && G.player.mode !== 'ride') return G.horse.pos;
    if (s.at === 'horse') return G.horse.pos; if (CAST[s.at] && G.npc(s.at).here) return G.npc(s.at).pos; const p = spot(s.at); return p ? { x: p[0], z: p[1] } : null;
  },
  // Beim Laden oder Weitergehen: alle place-Angaben bis hierher anwenden.
  arrange(full = false) { const c = story.chapter(); if (!c) return; const upto = G.state.step; if (full) { for (const n of Object.values(G.npcs)) { if (n.follow) G.follow(n.id, null); n.here = false; if (n.model.mood) S.mood(n.id, null); } G.rain = 0; G.toelt = false; S.fest(0); G.foal.follow = false; } for (let k = full ? 0 : upto; k <= upto; k++) { const s = c.steps[k]; if (s?.place && (!s.when || s.when(S))) for (const [id, p] of Object.entries(typeof s.place === 'function' ? s.place(S) : s.place)) { if (p) S.place(id, p); else S.hide(id); } } const s = c.steps[upto]; if (s?.phase !== undefined) S.phase(s.phase); G.moodOverride = null; audio.mood(story.stimmung()); },
  goalText() { const s = story.step(); if (!s) return ['', '']; if (story.needCare()) return ['Zuerst', 'Mach Sólfaxi fertig: putzen, füttern, tränken']; if (s.ride && G.player.mode !== 'ride') return ['Zuerst', 'Steig auf Sólfaxi']; return [story.chapter().title, typeof s.goal === 'function' ? s.goal(S) : s.goal || '']; },
  // Prompt am Ziel
  prompt() {
    const s = story.step(); if (!s || s.auto || story.needCare() || (s.ride && G.player.mode !== 'ride')) return null; const t = story.target(); if (!t) return null;
    const d = Math.hypot(t.x - G.player.pos.x, t.z - G.player.pos.z); if (d > (s.r || (s.at === 'horse' || CAST[s.at] ? 3.4 : 4.6))) return null; return { key: 'E', label: s.label || (CAST[s.at] ? `Mit ${CAST[s.at].name.replace('Dr. ', '').replace('Herr ', 'Herrn ')} reden` : 'Los'), fn: () => story.run() };
  },
  async run() {
    if (!G.idle()) return; const s = story.step(); if (!s) return; if (!s.ride && G.player.mode === 'ride' && !s.mounted) G.dismount(); G.player.speed = 0; ui.hud(false); G.talkTo = null; let next, later = false, broken = null; G.snap = snapshot(); G.canPause = !s.auto;
    await G.hold(async () => {
      // stuck löst aus, wenn ein Schritt sich verheddert (siehe watch): lieber weiter als für immer hängen.
      try { if (CAST[s.at] && G.npc(s.at).here) G.faceEachOther(s.at); next = await Promise.race([s.run(S), new Promise((_, no) => { G.stuck = no; })]); }
      catch (e) { if (e === LATER) later = true; else { broken = e; if (!G.auto) console.error('Schritt', s.id, e); G.mini?.finish?.({}); if (!G.auto) await ui.card('Kleiner Stolperer', 'Hier ist etwas schiefgegangen. Dein Spielstand ist sicher, die Geschichte geht weiter.'); } }
    });
    G.stuck = null; G.wide = G.shot = null; for (const k of Object.keys(steht)) S.stell(k); for (const id of ['merle', ...Object.keys(G.npcs)]) { S.halten(id, null); if (id !== 'merle') G.npcs[id].fix = false; } G.player.pose = null; G.player.visible = true; const old = G.snap; G.snap = null; if (broken && G.auto) throw broken;
    if (later) { Object.assign(G.state, old); story.arrange(); G.save(); ui.hud(true); return; }
    await story.advance(typeof next === 'string' ? next : null);
  },
  // Netz gegen Hänger: Ist das Spiel belegt, obwohl nichts zu sehen und nichts zu tun ist, wird es wieder frei.
  watch(dt) {
    if (!G.busy || G.mini || G.auto || document.querySelector('.dlg, .full')) { story.quiet = 0; return; } story.quiet = (story.quiet || 0) + dt;
    if (!G.holds && story.quiet > 3) { console.warn('Sperre gelöst'); story.quiet = 0; G.busy = 0; G.shot = null; ui.hud(true); if (black()) ui.fade(false); } else if (G.stuck && story.quiet > 25) { story.quiet = 0; G.stuck(new Error('Schritt antwortet nicht')); }
  },
  async advance(id) {
    const st = G.state, c = story.chapter(); let k = id ? c.steps.findIndex(x => x.id === id) : st.step + 1; if (k < 0) { console.error('Schritt fehlt:', id); k = st.step + 1; }
    while (c.steps[k] && c.steps[k].when && !c.steps[k].when(S)) k++;
    if (!c.steps[k]) { st.step = c.steps.length; G.save(); await story.nextChapter(); return; }
    st.step = k; story.arrange(); G.save(); ui.hud(true); if (c.steps[k].auto) await story.run(); else if (black() && !G.auto) await ui.fade(false);
  },
  async nextChapter() {
    const st = G.state; ui.hud(false); G.snap = snapshot(); G.canPause = false;
    await G.hold(async () => {
      const c = story.chapter(); try { if (c?.end) await c.end(S); } catch (e) { if (G.auto) { G.snap = null; throw e; } console.error('Kapitelende', e); } st.ch++; st.step = 0; G.snap = null; G.wide = G.shot = null; G.save();
      if (!CH[st.ch]) { st.done = true; G.save(); await ui.fade(true); await ui.card('Danke fürs Spielen', 'Das Gut steht dir weiter offen: reiten, Katzen kraulen, üben. Und beim nächsten Mal könntest du dich ja anders entscheiden.', ['Weiter umsehen']); }
    });
    await story.begin(!!CH[st.ch]);
  },
  async begin(fresh) {
    const c = story.chapter(); if (!c) { S.phase(G.state.phase); CH.at(-1).frei?.(S); for (const [id, p] of [['lemar', 'tree'], ['jule', 'board'], ['vicky', 'arena'], ['fiete', 'stable'], ['adler', [-3.6, -29.4, .3]], ['runa', [-1.8, -29.8, -.3]], ['quast', [9.4, -30, -.7]]]) S.place(id, p); await ui.fade(false); ui.hud(true); return; }
    // Der Name des Schritts zählt mehr als seine Nummer: So passt ein Spielstand auch nach eingefügten Schritten noch.
    const st = G.state; if (!fresh && st.schritt && c.steps[st.step]?.id !== st.schritt) { const k = c.steps.findIndex(s => s.id === st.schritt); if (k >= 0) st.step = k; } delete st.schritt; const mit = fresh ? null : st.flags._mit && { ...st.flags._mit }; if (fresh) delete st.flags._mit;
    while (c.steps[G.state.step]?.when && !c.steps[G.state.step].when(S)) G.state.step++;
    story.arrange(true); if (mit) { for (const [id, f] of Object.entries(mit)) if (CAST[id] && !G.npcs[id]?.follow) S.follow(id, f || undefined); for (const n of Object.values(G.npcs)) if (n.follow && !(n.id in mit)) S.unfollow(n.id); }
    if (!c.steps[G.state.step]) return story.nextChapter(); if (fresh) G.save(); await G.hold(async () => { if (fresh || G.state.step === 0) { await ui.fade(true); const p = spot(c.start || 'dorm'); G.teleport(p[0], p[1], p[2]); if (!G.state.ch) audio.mood('titel'); const k = ui.card('Kapitel ' + (G.state.ch + 1), c.title + (c.sub ? '\n' + c.sub : ''), ['Los geht’s']); await story.cast(c); await k; audio.mood(story.stimmung()); } else await story.cast(c); });
    const auto = story.step()?.auto; ui.hud(!auto); if (!auto || G.auto) { await ui.fade(false); if (auto) await story.run(); return; }
    const n = ui.fades, r = story.run(); if (ui.fades === n) ui.fade(false); await r; // erst die Szene einrichten, dann aufblenden
  },
  // Alle Figuren des Kapitels schon hinter der Kapitelkarte bauen, sonst ruckelt es bei jedem ersten Auftritt.
  async cast(c) { if (G.auto) return; const t = c.steps.map(s => `${s.at} ${typeof s.place === 'function' ? s.place : Object.keys(s.place || {})} ${s.run}`).join(' '); for (const id of ['adler', 'jule', 'fiete', 'vicky', 'lemar', 'quast', 'berger', 'runa']) if (!G.npcs[id] && new RegExp(`\\b${id}\\b`).test(t)) { await new Promise(r => setTimeout(r, 60)); G.npc(id); } },
  async travel() {
    const t = story.target(); if (!t || !G.idle()) return; await G.hold(async () => { await ui.fade(true); const ride = G.player.mode === 'ride', near = ride ? 5 : 2.6, out = Math.atan2(-t.x, -t.z); let best = null;
      // Ankommen, wo Platz ist: rund ums Ziel die freieste Stelle auf der Hofseite suchen.
      for (const d of [0, .5, -.5, 1, -1, 1.7, -1.7, 2.5, -2.5, 3.1]) { const a = (t === G.horse.pos ? G.horse.yaw + Math.PI / 2 : out) + d, v = { x: t.x + Math.sin(a) * near, z: t.z + Math.cos(a) * near }, x = v.x, z = v.z; collide(v, ride ? .8 : .4); const e = Math.hypot(v.x - x, v.z - z); if (!best || e < best.e - .05) best = { e, x: v.x, z: v.z }; if (e < .05) break; }
      G.teleport(best.x, best.z, Math.atan2(t.x - best.x, t.z - best.z)); await ui.fade(false); });
  },
  // Beiläufiges Geplauder, wenn die Figur gerade nicht das Ziel ist
  async chat(id) { if (!G.idle()) return; ui.hud(false); G.faceEachOther(id); const c = story.chapter(), pool = c?.talk?.[id], l = typeof pool === 'function' ? pool(S) : pool; const lines = l?.length ? l : DEFAULT[id] || ['Hallo.']; const k = G.chatN = (G.chatN || 0) + 1; const line = lines[k % lines.length]; try { await G.hold(() => S.say(id, ...(Array.isArray(line) ? line : [line]))); } finally { G.shot = null; ui.hud(true); } },
};
const DEFAULT = { lemar: ['Moment, nur noch dieses Level. Okay. Jetzt. Hallo.', 'Dein Pferd guckt schon wieder auf meine Hosentasche.'], jule: ['Ich hab Kuchen. Frag nicht, woher.', 'Hast du schon das Neueste gehört? Ich auch nicht. Schlimm.'], vicky: ['Ja? Ich trainiere.', 'Absätze tief. Immer.'], fiete: ['Moin.', 'Die Pferde wissen dat meiste besser als wi.'], adler: ['Auf dem Hof wird nicht gerannt.'], quast: ['Wussten Sie, dass Pferde im Stehen dösen? Beneidenswert.'], runa: ['Es riecht noch genau wie früher.'], berger: ['Schönes Fleckchen, wirklich.'] };
