// Tastatur, Maus und Touch. Links ein mitwanderndes Steuerkreuz, sonst Ziehen zum Umsehen.
import { G } from './ctx.js';
import { ui, el } from './ui.js';
import { audio } from './audio.js';

const keys = new Set(), area = document.getElementById('touch');
export const input = { x: 0, y: 0, run: false, jumpHit: false, btn: {}, lookX: 0, lookY: 0, dragT: 9, touch: matchMedia('(pointer: coarse)').matches, pointer: null, stick: null, latch: false, reset: () => {},
  init() {
    document.body.classList.toggle('touch', this.touch);
    const wake = () => audio.init(); for (const n of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(n, wake, true); // das iPhone erlaubt Ton erst beim Loslassen
    addEventListener('click', e => { const b = document.activeElement; if (e.detail && b?.tagName === 'BUTTON') b.blur(); }); // sonst löst die Leertaste später den zuletzt geklickten Knopf aus
    addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault(); if (e.repeat) { if (e.code === 'Enter') e.preventDefault(); return; } if (ui.keyHandler?.(e.code)) { e.preventDefault(); return; } keys.add(e.code); if (G.mini?.key?.(e.code)) { e.preventDefault(); return; } if (G.titleOn || G.busy || G.menuOpen) return;
      if (e.code === 'Space') this.jumpHit = true; const k = e.code.replace('Key', ''), p = ui.current?.find(q => q.key === k); if (p) { e.preventDefault(); p.fn(); } else if (k === 'V') G.nextCam(); else if (k === 'R') G.callHorse(); else if (e.code === 'Escape') ui.menu(); });
    addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => this.reset()); document.addEventListener('visibilitychange', () => { this.reset(); if (document.hidden && G.state && !G.titleOn) G.save?.(); }); addEventListener('pagehide', () => { if (G.state && !G.titleOn) G.save?.(); });
    let st = null, look = null; this.reset = () => { keys.clear(); this.btn = {}; this.latch = false; if (st) { st.el.remove(); st = null; } look = null; this.stick = null; this.pointer = null; this.jumpHit = false; }; const drop = e => { if (st && st.id === e.pointerId) { st.el.remove(); st = null; this.stick = null; } if (look && look.id === e.pointerId) look = null; if (this.pointer && this.pointer.id === e.pointerId) this.pointer = null; };
    area.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !this.touch) { this.touch = true; document.body.classList.add('touch'); } try { area.setPointerCapture(e.pointerId); } catch { /* synthetisch */ } this.pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; if (e.isPrimary && st) { st.el.remove(); st = null; this.stick = null; } if (e.isPrimary) look = null; if (G.mini?.down?.(e.clientX, e.clientY)) return;
      if (this.touch && e.clientX < innerWidth * .5 && !st) { const s = el('div', 'stick', '', ui.root), k = el('i', '', '', s); s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px'; st = { id: e.pointerId, x: e.clientX, y: e.clientY, el: s, k }; this.stick = { x: 0, y: 0 }; } else if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
    area.addEventListener('pointermove', e => { if (this.pointer?.id === e.pointerId) { this.pointer.dx += e.clientX - this.pointer.x; this.pointer.dy += e.clientY - this.pointer.y; this.pointer.x = e.clientX; this.pointer.y = e.clientY; }
      if (st?.id === e.pointerId) { let dx = (e.clientX - st.x) / 52, dy = (e.clientY - st.y) / 52; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } if (l > 1.3) { st.x = e.clientX - dx * 67; st.y = e.clientY - dy * 67; st.el.style.left = st.x + 'px'; st.el.style.top = st.y + 'px'; } // Der Kreis wandert mit: Umlenken geht sofort
        st.k.style.transform = `translate(${dx * 38}px,${dy * 38}px)`; this.stick = { x: dx, y: -dy }; } else if (look?.id === e.pointerId) { this.moved = (this.moved || 0) + Math.abs(e.clientX - look.x); this.lookX += e.clientX - look.x; this.lookY += e.clientY - look.y; look.x = e.clientX; look.y = e.clientY; this.dragT = 0; } });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) area.addEventListener(n, drop); area.addEventListener('wheel', e => { G.cam.dist = Math.max(2.6, Math.min(12, G.cam.dist * (1 + Math.sign(e.deltaY) * .09))); }, { passive: true }); addEventListener('contextmenu', e => e.preventDefault());
  },
  poll(dt) { const h = (...k) => k.some(c => keys.has(c)) ? 1 : 0; this.x = h('KeyD', 'ArrowRight') - h('KeyA', 'ArrowLeft'); this.y = h('KeyW', 'ArrowUp') - h('KeyS', 'ArrowDown'); this.analog = !!this.stick; if (this.stick) { const l = Math.hypot(this.stick.x, this.stick.y), k = l < .12 ? 0 : (l - .12) / .88 / l; this.x = this.stick.x * k; this.y = this.stick.y * k; }
    // Galopp: kurz antippen schaltet um, gedrückt halten gilt, solange man hält.
    const b = !!this.btn.run; if (b && !this.wasRun) { this.runT = 0; this.wasOn = this.latch; this.latch = false; } if (b) this.runT += dt; else if (this.wasRun && this.runT < .35 && !this.wasOn) this.latch = true; this.wasRun = b;
    const P = G.player; if (this.latch && (!P || P.mode !== 'ride' || (this.idleT = Math.hypot(this.x, this.y) < .1 ? (this.idleT || 0) + dt : 0) > (G.mini?.race ? 99 : .7) || this.y < -.4)) this.latch = false;
    this.run = !!(h('ShiftLeft', 'ShiftRight') || b || this.latch); if (this.touch) { this.runEl = this.runEl?.isConnected ? this.runEl : document.querySelector('.ride button'); this.runEl?.classList.toggle('down', b || this.latch); }
    this.dragT += dt; if (this.force) Object.assign(this, this.force); },
  held(c) { return keys.has(c); },
};
