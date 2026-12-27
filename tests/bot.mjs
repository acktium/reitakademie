// Bot für die Minispiele. Stufen: gut (folgt der Leitspur sauber), ungeschickt (sieht 0,35 s zu spät, lenkt grob, springt mal zu früh, zu spät oder gar nicht).
// install(page) legt window.B an: B.start(name, optionen, hilfe, stufe, saat), dann B.run(spielsekunden) => {res, t}.
export const install = page => page.evaluate(() => {
  const nap = ms => new Promise(r => setTimeout(r, ms)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), cl = (v, a, b) => Math.max(a, Math.min(b, v));
  const B = window.B = { nap,
    async start(name, o, help = 0, stufe = 'gut', seed = 1) {
      let q = seed * 7919 + 17; const rnd = () => ((q = (q * 16807) % 2147483647) / 2147483647); for (let k = 0; k < 5; k++) rnd();
      G.paused = true; G.busy = 0; G.holds = 0; G.shot = null; G.titleOn = false; G.state.flags.kannReiten = true; if (G.player.mode === 'ride') G.dismount(); G.ui.hud(false); Object.assign(G.state.horse, { clean: .3, food: .3, water: .3, trust: .4 }); G.busy = 1;
      const F = G.input.force = { x: 0, y: 0, run: false, analog: true }; Object.assign(B, { name, o, stufe, rnd, F, t: 0, res: null, hist: [], next: 0, lapse: 0, plan: null, seen: -1, log: [] });
      if (name === 'rennen') B.cx = 0; const lines = o.points ? { ...o, points: o.points.map(p => ({ ...p })) } : o; G.MINIS[name](lines, help).then(r => { B.res = r; }, e => { B.res = { err: String(e.stack) }; }); await nap(700);
    },
    think() {
      const m = G.mini, p = G.player, F = B.F, bad = B.stufe !== 'gut', rnd = B.rnd, name = B.name; if (!m) return;
      if (p.mode === 'ride' && m.live) {
        // Ziel auf der Leitspur, ein Stück voraus
        let aim = m.target; if (m.way?.pts.length) { let bi = 0, bd = 1e9; m.way.pts.forEach(([x, z], k) => { const d = Math.hypot(x - p.pos.x, z - p.pos.z); if (d < bd) { bd = d; bi = k; } }); let acc = 0, k = bi; const L = 2.4 + p.speed * .32; while (k < m.way.pts.length - 1 && acc < L) { acc += Math.hypot(m.way.pts[k + 1][0] - m.way.pts[k][0], m.way.pts[k + 1][1] - m.way.pts[k][1]); k++; } aim = { x: m.way.pts[k][0], z: m.way.pts[k][1] }; }
        if (aim) { let d = wrap(Math.atan2(aim.x - p.pos.x, aim.z - p.pos.z) - p.yaw); B.hist.push([B.t, d]); if (bad) { while (B.hist.length > 1 && B.hist[1][0] <= B.t - .35) B.hist.shift(); d = B.hist[0][1]; if (B.t < B.next) d = null; else B.next = B.t + .12 + rnd() * .2; }
          if (d !== null) { F.x = bad ? cl(-Math.sign(d) * (Math.abs(d) < .12 ? 0 : Math.abs(d) < .5 ? .55 : 1) + (rnd() - .5) * .3, -1, 1) : cl(-d * 1.9, -1, 1); F.y = name === 'toelt' ? (bad ? .8 + rnd() * .2 : .8) : Math.abs(d) > 1.1 ? .55 : 1; } }
        if (name === 'rennen') { F.run = bad ? p.stam > .05 && B.t % 11 > 1.5 : true; }
        if (name === 'springen') { const f = m.fences[m.i]; if (f) { const c = Math.cos(f.r), s = Math.sin(f.r), dx = p.pos.x - f.x, dz = p.pos.z - f.z, lz = dx * s + dz * c, lx = dx * c - dz * s; if (B.seen !== m.i || lz > 1) { B.seen = m.i; B.plan = bad ? (rnd() < .1 ? null : 2.6 + (rnd() + rnd() + rnd() - 1.5) * 2.6) : 2.3; } if (B.plan && lz < 0 && lz > -B.plan - (bad ? p.speed * .05 : 0) && Math.abs(lx) < 2.4) { G.input.jumpHit = true; B.plan = null; } } }
      } else if (p.mode === 'walk' && m.walk) { const g = m.target; if (g) { const L = Math.hypot(g.x - p.pos.x, g.z - p.pos.z); G.cam.yaw = Math.atan2(g.x - p.pos.x, g.z - p.pos.z); F.y = L > 1.6 ? 1 : 0; F.x = 0; } }
      if (m.prompts?.length && !B.hold) m.prompts[0].fn(); if (name === 'suche' && !B.hold) document.querySelector('.dlg')?.click();
      const ring = () => +(document.querySelector('.ring i')?.style.transform.match(/[\d.]+/)?.[0] ?? 0);
      if (name === 'ruhe') { const s = ring(); B.up = s > (B.last ?? 0) ? true : s < B.last ? false : B.up; B.last = s; B.hist.push([B.t, B.up]); while (B.hist.length > 1 && B.hist[1][0] <= B.t - (bad ? .55 : .1)) B.hist.shift(); G.input.pointer = B.hist[0][1] ? { id: 1, x: 0, y: 0, dx: 0, dy: 0 } : null; }
      if (name === 'tanz') { const s = ring(); if (s > (B.last ?? 9)) B.hit = 1 + (bad ? (rnd() + rnd() - 1) * .32 : 0) ; if (B.hit === undefined) B.hit = 1; B.last = s; if (B.hit && s <= B.hit && s > .5) { m.down(1, 1); B.hit = 0; } }
      if (name === 'pflege') { const w = innerWidth, a = w / 2 + Math.sin(B.t * 5) * Math.min(120, w * .16); G.input.pointer = { id: 1, x: a, y: innerHeight * (.43 + .04 * Math.sin(B.t * 1.3)), dx: 14, dy: 3 }; if (B.t > 5 && !B.fed) { B.fed = 1; for (let k = 0; k < 2; k++) [...document.querySelectorAll('.tools button')].filter(b => /Heu|Wasser/.test(b.textContent)).forEach(b => b.click()); } if (B.t > 9) document.querySelector('.tools .btn')?.click(); }
    },
    async run(sec, wall = 50000) { const w0 = performance.now(), t0 = B.t; while (!B.res && B.t - t0 < sec && performance.now() - w0 < wall) { for (let k = 0; k < 12 && !B.res && B.t - t0 < sec; k++) { B.think(); G.step(.033); B.t += .033; } await nap(0); } await nap(30); return { res: B.res, t: +B.t.toFixed(1), i: G.mini?.i }; },
    stop() { G.input.force = null; G.input.pointer = null; G.input.x = G.input.y = 0; G.input.run = false; B.fed = 0; B.up = B.last = B.hit = undefined; const r = { left: document.querySelectorAll('.quit,.mhud,.ring,.tools,.cup,.big,.hint').length, busy: G.busy, mini: !!G.mini }; G.busy = 0; G.paused = false; return r; },
  };
});
export const SPIELE = { aufnahme: ['springen', { course: 'aufnahme', maxFaults: 2 }], training: ['springen', { course: 'training', maxFaults: 2 }], turnier: ['springen', { course: 'turnier', maxFaults: 3 }], toelt: ['toelt', {}], rennen: ['rennen', { place: 2 }], ruhe: ['ruhe', { need: 3 }], suche: ['suche', { title: 'Hufspuren', points: [{ at: [10, 60], text: 'Ein kleiner Huf. Ganz frisch.' }, { at: [14, 66], text: 'Hier hat jemand Klee gefrühstückt.' }] }], tanz: ['tanz', { n: 8 }], pflege: ['pflege', {}] };
