// Alles Flache: Dialoge, Ziele, Tasten, Menü, Handy-Chat, Tafel. Texte werden nie als HTML eingesetzt.
import { G } from './ctx.js';
import { audio } from './audio.js';
import { P } from './world.js';
import { icon, svg, portrait, idOf, hufeisen, schleife, hofkarte, pfeilMarke, gutbild, zweig } from './bilderbuch.js';
import { rueckblick, LEUTE, stimmung } from './rueckblick.js';

export const el = (tag, cls = '', text = '', parent = null) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; if (parent) parent.appendChild(e); return e; };
export const wait = ms => new Promise(r => G.auto ? r() : setTimeout(r, ms));
const root = document.getElementById('ui'), fadeEl = document.getElementById('fade'), now = () => performance.now();

// Tippschutz: Eine Antwort zählt erst, wenn sie kurz ruhig zu sehen war und der Finger auf genau ihr aufsetzt. Hektisches Weitertippen verlängert die Sperre.
function schutz(box, ms = 450) {
  let t0 = 0, t = Infinity, unten = null; box.classList.add('zu'); const los = () => { if (t === Infinity) { t0 = now(); t = t0 + ms; } }; requestAnimationFrame(() => requestAnimationFrame(los)); setTimeout(los, 1200); // erst ab dem ersten Bild zählen: Ein Ruckler darf die Sperre nicht auffressen
  const iv = setInterval(() => { if (now() >= t || !box.isConnected) { box.classList.remove('zu'); clearInterval(iv); } }, 40);
  const pd = e => { if (!box.isConnected) return removeEventListener('pointerdown', pd, true); const z = Math.min(now(), e.timeStamp || now()); if (z < t) { if (t0) t = Math.min(t0 + 3000, z + ms); unten = null; } else unten = e.target.closest?.('button'); }; addEventListener('pointerdown', pd, true);
  return e => !e || e.detail === 0 || (now() >= t && unten === e.currentTarget); // detail 0: Tastatur oder Test
}

// --- Vollbild und wacher Bildschirm: beides nur ein Angebot, Fehler sind egal
const doc = document.documentElement, IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), alsApp = () => navigator.standalone || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
const voll = { kann: () => !!(doc.requestFullscreen || doc.webkitRequestFullscreen) && (document.fullscreenEnabled ?? document.webkitFullscreenEnabled ?? false), an: () => !!(document.fullscreenElement || document.webkitFullscreenElement), async um() { try { if (voll.an()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document); else await (doc.requestFullscreen || doc.webkitRequestFullscreen).call(doc, { navigationUI: 'hide' }); } catch { /* dann eben mit Leiste */ } } };
let wach = null; async function wachBleiben() { if (wach || document.hidden || !navigator.wakeLock) return; try { wach = await navigator.wakeLock.request('screen'); wach.addEventListener('release', () => { wach = null; }); } catch { wach = null; } }

const hud = {}; let promptSig = '';
// Liegt der linke Daumen auf dem Steuerkreuz, schickt der Browser für den zweiten Finger keinen click. Dann holen wir ihn nach.
{ const auf = new Map(); let zuletzt = null; const weg = e => auf.delete(e.pointerId);
  addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !e.isPrimary && root.contains(e.target)) auf.set(e.pointerId, { z: e.target, x: e.clientX, y: e.clientY }); }, true); addEventListener('pointercancel', weg, true);
  addEventListener('pointerup', e => { const a = auf.get(e.pointerId); weg(e); if (!a || !a.z.isConnected || Math.hypot(e.clientX - a.x, e.clientY - a.y) > 16) return; zuletzt = { z: a.z, t: now() }; a.z.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: e.clientX, clientY: e.clientY })); });
  addEventListener('click', e => { if (e.isTrusted && zuletzt && now() - zuletzt.t < 400 && e.target === zuletzt.z) { e.stopPropagation(); e.preventDefault(); } }, true); }

export const ui = {
  root, keyHandler: null, menuSeiten: [], // zusätzliche Seiten im Pausenmenü: {name, titel, neu(), zeig(karte)}
  init() {
    hud.goal = el('div', 'goal hide', '', root); hud.gs = el('small', '', '', hud.goal); hud.gt = el('b', '', '', hud.goal); hud.go = el('button', 'hide', 'Dorthin', hud.goal); hud.go.prepend(icon('weg')); hud.go.onclick = () => { audio.play('tap'); G.story.travel(); };
    hud.top = el('div', 'top hide', '', root); const c = el('button', '', '', hud.top), m = el('button', '', '', hud.top); c.append(icon('cam')); c.setAttribute('aria-label', 'Kamera wechseln'); m.append(icon('menu')); hud.punkt = el('i', 'punkt hide', '', m); m.setAttribute('aria-label', 'Menü'); c.onclick = () => { audio.play('tap'); G.nextCam(); }; m.onclick = () => ui.menu();
    hud.map = el('canvas', 'map hit hide', '', root); hud.map.width = hud.map.height = 192; hud.map.setAttribute('role', 'button'); hud.map.setAttribute('aria-label', 'Karte öffnen'); hud.map.onclick = () => ui.karte(); hud.care = el('div', 'care hide', '', root); hud.bars = {}; for (const [k, n] of [['clean', 'Fell'], ['food', 'Futter'], ['water', 'Wasser'], ['trust', 'Vertrauen']]) { const d = el('div', k, '', hud.care); el('span', '', n, d); hud.bars[k] = el('b', '', '', el('i', '', '', d)); }
    hud.arrow = el('div', 'arrow hide', '', root); hud.as = svg('0 0 40 40', '<path d="M20 4 34 32 20 25 6 32z" fill="#eeb244" stroke="#fff8ea" stroke-width="3" stroke-linejoin="round"/>'); hud.as.setAttribute('width', 40); hud.arrow.append(hud.as); hud.ad = el('span', '', '', hud.arrow);
    const ecke = el('div', 'ecke', '', root); hud.acts = el('div', 'acts', '', ecke); const reit = el('div', 'reit', '', ecke); hud.stam = el('div', 'stam hide', '', reit); el('span', '', 'Kraft', hud.stam); hud.sb = el('b', '', '', el('i', '', '', hud.stam)); hud.ride = el('div', 'ride hide', '', reit);
    const hold = (t, k) => { const b = el('button', '', t, hud.ride); b.onpointerdown = e => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); b.classList.add('down'); G.input.btn[k] = true; if (k === 'jump') G.input.jumpHit = true; }; b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => { b.classList.remove('down'); G.input.btn[k] = false; }; return b; }; hold('Galopp', 'run'); hold('Sprung', 'jump');
    hud.toast = el('div', 'toast', '', root); hud.toast.setAttribute('role', 'status'); karteVorbereiten(); titelSchmuck();
    // Vollbild-Angebot, nur auf dem Titelbild zu sehen (style.css)
    if (G.input?.touch && !alsApp() && (voll.kann() || IOS)) { const v = el('button', 'vollbild', 'Vollbild', root); v.prepend(icon('voll')); v.onclick = () => { audio.play('tap'); if (voll.kann()) voll.um(); else ui.card('Als App spielen', 'Tippe unten im Browser auf „Teilen“ und dann auf „Zum Home-Bildschirm“. Von dort startet das Spiel ohne Browserleiste.', ['Alles klar']); }; }
    const fs = () => doc.classList.toggle('vollbild-an', voll.an()); for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(n, fs); addEventListener('pointerdown', wachBleiben); document.addEventListener('visibilitychange', wachBleiben);
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || /[?&]sw\b/.test(location.search))) (f => document.readyState === 'complete' ? f() : addEventListener('load', f))(() => setTimeout(async () => { try { const r = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }), sw = r.active || r.waiting || r.installing || (await navigator.serviceWorker.ready).active; const da = [location.pathname, ...performance.getEntriesByType('resource').map(e => e.name)]; sw.postMessage({ merken: da }); } catch { /* ohne Offline-Vorrat geht es genauso */ } }, 1500));
  },
  hud(v) { for (const k of ['goal', 'top', 'map']) hud[k].classList.toggle('hide', !v); hud.care.classList.toggle('hide', !v || !G.state?.flags.kannReiten); if (!v) { hud.arrow.classList.add('hide'); ui.prompts([]); hud.ride.classList.add('hide'); hud.stam.classList.add('hide'); } },
  goal(small, text, far) { hud.goal.style.visibility = small || text ? '' : 'hidden'; hud.gs.textContent = small; if (hud.gt.textContent !== text) { if (hud.gt.textContent) { hud.goal.classList.remove('neu'); void hud.goal.offsetWidth; hud.goal.classList.add('neu'); } hud.gt.textContent = text; } hud.go.classList.toggle('hide', !far); },
  // Balken nur, wenn sie etwas sagen: Pflege steht an, am Pferd mit leerem Eimer, oder gerade hat sich etwas getan. „Rufen“ (main.js) bleibt davon frei.
  bars(h) { const su = ['clean', 'food', 'water', 'trust'].map(k => Math.round(h[k] * 20)).join(), nah = G.player && G.player.mode !== 'ride' && G.horse.pos.distanceTo(G.player.pos) < 7, leer = Math.min(h.clean, h.food, h.water) < .3; if (hud.su !== undefined && hud.su !== su) hud.pflegeT = now() + 6000; hud.su = su; hud.care.classList.toggle('ruhe', !(G.story?.needCare?.() || nah && leer || now() < (hud.pflegeT || 0)));
    hud.punkt.classList.toggle('hide', !ui.menuSeiten.some(q => q.neu())); for (const k in hud.bars) { hud.bars[k].style.width = Math.round(h[k] * 100) + '%'; hud.bars[k].classList.toggle('wenig', k !== 'trust' && h[k] < .3); } },
  rideHud(on, stam) { hud.ride.classList.toggle('hide', !on || !G.input.touch); hud.stam.classList.toggle('hide', !on || stam > .995); hud.sb.style.width = stam * 100 + '%'; hud.sb.classList.toggle('wenig', stam < .25); },
  prompts(list) { // [{key, label, fn}]
    list = ui.mehrTasten?.(list) || list; const sig = list.map(p => p.key + p.label + p.main).join('|'); ui.current = list; if (sig === promptSig) return; promptSig = sig; hud.acts.textContent = '';
    list.forEach((p, i) => { const b = el('button', p.fund ? 'two fund' : p.main ?? !i ? '' : 'two', '', hud.acts); if (p.key) el('kbd', '', p.key, b); if (p.fund) b.append(icon('auge')); b.append(p.label); b.onclick = () => { audio.play('tap'); const f = ui.current[i]?.fn; f && f(); }; });
  },
  arrow(x, y, rot, dist) { if (x === null) { hud.arrow.classList.add('hide'); return; } hud.arrow.classList.remove('hide'); hud.arrow.style.left = x + 'px'; hud.arrow.style.top = y + 'px'; hud.as.style.transform = `rotate(${rot}rad)`; hud.ad.textContent = Math.round(dist) + ' m'; },
  toast(t, ms = 2600) { if (G.auto || [...hud.toast.children].some(p => p.textContent === t && !p.classList.contains('geht'))) return; const p = el('p', '', t, hud.toast); while (hud.toast.children.length > 3) hud.toast.firstChild.remove(); setTimeout(() => { p.classList.add('geht'); setTimeout(() => p.remove(), 260); }, Math.max(ms, 1400 + t.length * 45)); },
  fades: 0,
  async fade(on) { ui.fades++; { const l = document.getElementById('laden'); if (l) l.textContent = ''; } /* leer = unsichtbar, main.js füllt es wieder, wenn noch etwas fehlt */ fadeEl.classList.toggle('on', on); root.classList.toggle('dunkel', on); await wait(on ? 480 : 250); },
  // --- Dialog. Tippen geht überall auf dem Bildschirm.
  say(name, color, text, pitch = 1, fertig = null) { // fertig: wird gerufen, sobald der Text ganz dasteht
    if (G.auto) { G.auto.said?.(name, text); return Promise.resolve(); }
    return new Promise(res => {
      const d = el('div', 'dlg', '', root), b = el('div', 'box wait' + (name ? '' : ' narr'), '', d); if (name) { const n = el('span', 'name', name, b); n.style.background = color; if (/denkt/.test(name)) b.classList.add('denkt'); } b.setAttribute('aria-label', text); const t = el('span', '', '', b), rest = el('span', 'rest', text, b); // der Rest steht unsichtbar da, damit nichts springt
      const erste = (G.state?.tips?.dialog || 0) < 3; if (erste) el('small', 'hinweis', 'Tippen zum Weiterlesen', b);
      let i = 0, done = false, tDone = 0; const t0 = now(), speed = G.state?.opt?.fast ? 9 : 22;
      const iv = setInterval(() => { if (!d.isConnected) return clearInterval(iv); const j = Math.min(text.length, Math.floor((now() - t0) / speed) + 1); if (j >> 2 !== i >> 2 && j < text.length && /[\p{L}]/u.test(text[j])) audio.play('blip', pitch); i = j; t.textContent = text.slice(0, i); rest.textContent = text.slice(i); if (i >= text.length) { fin(); tDone = now(); } }, 24);
      const fin = () => { clearInterval(iv); done = true; fertig?.(); t.textContent = text; rest.textContent = ''; b.classList.remove('wait'); };
      const next = () => { if (!done) { if (now() - t0 > 90) fin(); return; } if (now() - t0 < 180 || now() - tDone < 220) return; audio.play('tap'); if (erste && G.state) (G.state.tips ||= {}).dialog = (G.state.tips.dialog || 0) + 1; ui.keyHandler = null; d.remove(); ui.zuletzt = { name, color, text, t: now() }; res(); };
      d.onclick = next; ui.keyHandler = k => { if (['Enter', 'Space', 'KeyE'].includes(k)) { next(); return true; } };
    });
  },
  choose(opts, name = '', text = '', color = '#c8375d') {
    if (G.auto) return Promise.resolve(G.auto.choose(opts));
    return new Promise(res => {
      const d = el('div', 'dlg wahl', '', root), o = el('div', 'opts', '', d), ok = schutz(o), t0 = now(); const z = ui.zuletzt; const knapp = innerHeight <= 560; if (!text && z && now() - z.t < 900) ({ name, color, text } = z); // Der letzte Satz bleibt stehen: Niemand muss sich die Frage merken
      let frage = null; if (text) { const b = frage = el('div', 'box wait' + (name ? '' : ' narr') + (knapp ? ' knapp' : ''), '', d); if (name) { const n = el('span', 'name', name, b); n.style.background = color; if (/denkt/.test(name)) b.classList.add('denkt'); } el('span', '', text, b); }
      const pick = i => { audio.play('tap'); ui.keyHandler = null; d.remove(); res(i); };
      opts.forEach((t, i) => { const b = el('button', '', '', o); b.append(icon('stern')); el('span', '', t, b); b.style.animationDelay = i * 60 + 'ms'; b.onclick = e => { if (ok(e) && now() - t0 > 250) pick(i); }; }); if (knapp && frage && o.lastChild.offsetTop + o.lastChild.offsetHeight > o.offsetTop + o.clientHeight + 2) frage.remove(); /* die Antworten gehen vor */ ui.keyHandler = k => { const n = +k.replace('Digit', '') - 1; if (n >= 0 && n < opts.length && now() - t0 > 250) { pick(n); return true; } };
    });
  },
  card(title, text = '', btns = ['Weiter'], cls = '') {
    if (G.auto) return Promise.resolve(0);
    return new Promise(res => {
      const kap = /^Kapitel (\d)$/.exec(title), ende = /^Ende von Kapitel (\d)/.exec(title), schluss = title === 'Gut Sternentau' ? 6 : 0, medal = /^(Gold|Silber|Bronze)runde/.exec(title), f = el('div', 'full' + (kap ? ' kapitel' : ende || schluss ? ' ende' : ''), '', root), c = el('div', 'card ' + cls + (/Brief\b|Halfter/.test(title) && text.length > 60 ? ' brief' : ''), '', f), ok = schutz(c, 380);
      // Passt die Karte nicht ganz aufs Bild, zeigt ein Pfeil unten: Hier geht es weiter.
      requestAnimationFrame(() => { const k = c.querySelector('.btn'), sicht = () => c.scrollTop + c.clientHeight > c.scrollHeight - 30 || k && k.offsetTop + k.offsetHeight * .6 < c.scrollTop + c.clientHeight; if (kap || c.scrollHeight < c.clientHeight + 12 || sicht()) return; const m = el('div', 'mehr', '', c); m.setAttribute('aria-hidden', 'true'); c.addEventListener('scroll', () => { if (sicht()) m.remove(); }, { passive: true }); });
      if (kap) { const [name, ...sub] = text.split('\n'), z = el('div', 'zeichen', '', c); z.append(hufeisen(+kap[1])); el('b', '', kap[1], z); el('small', '', title, c); el('h2', '', name, c); if (sub.length) el('p', '', sub.join('\n'), c); audio.play('kapitel'); }
      else { if (medal) c.append(schleife(medal[1].toLowerCase())); else if (ende || schluss) c.append(gutbild(ende ? +ende[1] : schluss)); if (ende) { const ab = text.split('\n\n'), sicher = /gesichert/.test(ab.at(-1)) ? ab.pop() : '', name = G.CH?.[ende[1] - 1]?.title, l = ui.kapitelSeiten?.(+ende[1]) || []; el('small', 'vor', title, c); el('h2', '', name || title, c); el('p', '', ab.join('\n\n'), c); if (l.length) { const g = el('div', 'fundreihe', '', c); for (const s of l.slice(-3)) g.append(ui.seitenbild(s)); el('p', 'klein', l.length === 1 ? 'Eine neue Seite in Merles Bilderbuch' : `${l.length} neue Seiten in Merles Bilderbuch`, c); } if (sicher) el('p', 'klein', sicher, c); audio.play('good'); } else { el('h2', '', title, c); if (text) el('p', '', text, c); } }
      const pick = i => { audio.play('tap'); ui.keyHandler = null; f.remove(); res(i); }; btns.forEach((b, i) => el('button', 'btn' + (i ? ' alt' : ''), b, c).onclick = e => ok(e) && pick(i)); ui.keyHandler = k => { if (k === 'Enter' || k === 'Space') { pick(0); return true; } };
    });
  },
  // Handy: Nachrichten sind Strings (von ihm/ihr) oder {me: 'Text'}; ein {ask: [..]} liefert die Antwortnummer.
  async phone(name, msgs) {
    if (G.auto) { let a = 0; for (const m of msgs) { if (m.ask) a = G.auto.choose(m.ask); else G.auto.said?.(m.me ? 'Merle' : name, m.me || m); } return a; }
    const f = el('div', 'full', '', root), p = el('div', 'phone', '', f), h = el('header', '', '', p); h.append(portrait(idOf(name))); const hn = el('div', '', '', h); el('b', '', name, hn); const st = el('small', '', 'online', hn), log = el('div', 'log', '', p), foot = el('footer', '', '', p); let ans = 0, eilig = null; audio.play('phone');
    const kurz = ms => new Promise(r => { const t = setTimeout(r, ms); eilig = () => { clearTimeout(t); r(); }; }), runter = () => { log.scrollTop = 1e5; }; log.onclick = () => eilig?.(); // Antippen holt die nächste Nachricht sofort
    const frage = liste => new Promise(r => { const ok = schutz(foot), pick = i => { audio.play('tap'); ui.keyHandler = null; foot.textContent = ''; r(i); }; liste.forEach((t, i) => el('button', '', t, foot).onclick = e => ok(e) && pick(i)); runter(); ui.keyHandler = k => { const n = liste.length === 1 && (k === 'Enter' || k === 'Space') ? 0 : +k.replace('Digit', '') - 1; if (n >= 0 && n < liste.length) { pick(n); return true; } }; });
    for (const m of msgs) {
      if (m.ask) { ans = await frage(m.ask); el('p', 'me', m.ask[ans], log); }
      else { let dots = null; if (!m.me) { await kurz(260); st.textContent = 'schreibt …'; dots = el('p', 'tippt', '', log); for (let i = 0; i < 3; i++) el('i', '', '', dots); runter(); } await kurz(m.me ? 600 : 650 + Math.min(1100, (m.length || 20) * 14)); dots?.remove(); st.textContent = 'online'; el('p', m.me ? 'me' : '', m.me || m, log); if (!m.me) audio.play('phone'); }
      runter();
    }
    await frage(['Handy weglegen']); f.remove(); return ans;
  },
  // Tafel mit einer Frage; liefert true bei richtiger Antwort. q: {q, a: [..], ok: index, why}
  quiz(head, q) {
    if (G.auto) return Promise.resolve(G.auto.quiz ? G.auto.quiz(q) : true);
    return new Promise(res => {
      const f = el('div', 'full', '', root), b = el('div', 'board', '', f), ok = schutz(b); el('h2', '', head, b); el('p', '', q.q, b); const g = el('div', 'antworten', '', b); let fertig = false;
      const pick = i => { if (fertig) return; fertig = true; bs.forEach((y, j) => { y.classList.add(j === q.ok ? 'ok' : j === i ? 'no' : 'aus'); y.tabIndex = -1; }); audio.play(i === q.ok ? 'good' : 'bad'); el('p', 'why', (i === q.ok ? 'Richtig. ' : 'Knapp daneben. ') + (q.why || ''), b); const w = el('button', 'weiter', 'Weiter', b), t = now(), zu = () => { ui.keyHandler = null; f.remove(); res(i === q.ok); }; w.onclick = e => { if (!e.detail || now() - t > 350) zu(); }; ui.keyHandler = k => { if (k === 'Enter' || k === 'Space') { zu(); return true; } }; b.scrollTo({ top: 1e5, behavior: 'smooth' }); };
      const bs = q.a.map((t, i) => { const x = el('button', '', t, g); x.onclick = e => ok(e) && pick(i); return x; }); ui.keyHandler = k => { const n = +k.replace('Digit', '') - 1; if (n >= 0 && n < bs.length) { pick(n); return true; } };
    });
  },
  // --- Pause: eine Seite nach der anderen, die wichtigste Taste zuerst
  menu(seite) {
    if (G.busy || G.menuOpen) return; G.menuOpen = true; audio.play('seite'); const s = G.state, f = el('div', 'full', '', root), c = el('div', 'card pause', '', f), close = () => { f.remove(); G.menuOpen = false; ui.keyHandler = null; G.save(); };
    const kopf = (t, zurueck) => { c.textContent = ''; c.classList.toggle('haupt', !zurueck); c.scrollTop = 0; if (zurueck) { const b = el('button', 'zurueck', 'Zurück', c); b.prepend(icon('zurueck')); b.onclick = () => { audio.play('seite'); haupt(); }; } el('h2', '', t, c); }, knopf = (t, fn, cls = ' alt') => { const b = el('button', 'btn' + cls, t, c); b.onclick = () => { audio.play(fn === close ? 'tap' : 'seite'); fn(); }; return b; };
    const herzen = (k, p) => { const h = el('span', 'herzen', '', p), n = Math.max(0, Math.min(5, Math.round(((s.rel[k] || 0) + 1) / 3))); h.setAttribute('aria-label', `${n} von 5 Herzen`); for (let i = 0; i < 5; i++) h.append(icon('herz', i < n ? 'an' : '')); return h; };
    const haupt = () => {
      kopf('Pause'); const li = el('div', 'links', '', c), re = el('div', 'tasten', '', c), g = G.story.goalText?.() || ['', '']; if (g[1]) { const z = el('p', 'ziel', '', li); el('small', '', G.CH?.[s.ch] ? `Kapitel ${s.ch + 1} · ${G.CH[s.ch].title}` : g[0], z); z.append(g[1]); } if (G.speicherAus) el('p', 'klein', 'Dein Browser speichert gerade nicht. Lass das Spiel offen, sonst fehlt nachher ein Stück.', li);
      const da = LEUTE.filter(([k]) => s.met[k]); if (da.length) { const l = el('button', 'leute', '', li); l.setAttribute('aria-label', 'Leute ansehen'); l.onclick = () => { audio.play('seite'); leute(); }; for (const [k] of da.slice(0, 5)) l.append(portrait(k)); }
      knopf('Weiterspielen', close, ''); if (ui.menuSeiten.length) el('div', 'zwei', '', c).append(...ui.menuSeiten.map(q => { const b = knopf(q.name, () => { kopf(q.titel, true); q.zeig(c); }); if (q.neu()) el('i', 'punkt', '', b); return b; })); const y = el('div', 'zwei', '', c); y.append(knopf('Was bisher geschah', damals)); if (da.length) y.append(knopf('Leute und Tiere', leute)); else y.classList.add('eins'); const z = el('div', 'zwei', '', c); z.append(knopf('Einstellungen', einst), knopf('Hilfe', hilfe)); knopf('Zum Titelbild', () => { G.save(); location.reload(); }, ' still'); re.append(...[...c.children].filter(x => x.matches('.btn, .zwei')));
    };
    const damals = () => { kopf('Was bisher geschah', true); const l = el('div', 'buch', '', c), kap = rueckblick(s, G.CH || []); for (const k of kap) { el('h3', '', k.titel, l); for (const t of k.text) el('p', '', t, l); } };
    const leute = () => { kopf('Leute und Tiere', true); const l = el('div', 'steck', '', c), zeile = (k, n, t, extra) => { const d = el('div', '', '', l), x = (d.append(portrait(k)), el('div', '', '', d)); el('b', '', n, x); extra?.(x); el('p', '', t, x); }; for (const [k, n] of LEUTE) if (s.met[k]) zeile(k, n, stimmung(k, s), x => herzen(k, x)); if (s.flags.kannReiten) zeile('solfaxi', 'Sólfaxi', stimmung('solfaxi', s)); if (s.flags.katzen !== false) { zeile('momo', 'Momo', stimmung('momo', s)); zeile('milo', 'Milo', stimmung('milo', s)); } };
    const einst = () => {
      kopf('Einstellungen', true); const r = el('div', 'rows', '', c); const range = (k, n) => { const l = el('label', '', n, r), i = el('input', 'hit', '', l); i.type = 'range'; i.min = 0; i.max = 1; i.step = .05; i.value = s.opt[k]; i.oninput = () => { s.opt[k] = +i.value; audio.volume(k, +i.value); }; i.onchange = () => { if (k === 'fx') audio.play('star'); }; }, check = (k, n, fn, an) => { const l = el('label', '', n, r), i = el('input', 'hit', '', l); i.type = 'checkbox'; i.checked = an ? an() : !!s.opt[k]; i.onchange = () => { audio.play('tap'); if (k) s.opt[k] = i.checked; fn && fn(); }; };
      range('music', 'Musik'); range('fx', 'Geräusche'); check('assist', 'Springhilfe (springt von selbst)'); check('fast', 'Texte schneller'); check('low', 'Einfache Grafik (spart Akku)', () => G.applyQuality()); if (voll.kann() && !alsApp()) check('', 'Vollbild', voll.um, voll.an);
    };
    const hilfe = () => { kopf('Hilfe', true); const l = el('div', 'buch', '', c); for (const [t, x] of [['Laufen', G.input.touch ? 'Leg den linken Daumen irgendwo links auf den Bildschirm und schieb ihn. Rechts wischen heißt umsehen.' : 'WASD oder Pfeiltasten, Umschalt zum Rennen. Mit der Maus ziehen zum Umsehen, V wechselt die Kamera.'], ['Wohin jetzt?', 'Dein Ziel steht oben links, der goldene Pfeil zeigt hin. Zu weit? „Dorthin“ bringt dich direkt an den Ort.'], ['Reiten', G.input.touch ? 'Galopp antippen, noch mal tippen heißt langsamer. Sprung antippen, wenn der Ring grün wird. Ist Sólfaxi weit weg, hilft „Rufen“.' : 'Umschalt für Galopp, Leertaste zum Springen. R pfeift Sólfaxi herbei.'], ['Etwas tun', G.input.touch ? 'Die rote Taste unten rechts tut immer das Naheliegende.' : 'E tut immer das Naheliegende, Q das Zweite.'], ['Entdecken', 'Wo etwas funkelt, lohnt sich ein zweiter Blick. Was du findest, malt Merle in ihr Bilderbuch. Du musst nichts davon.'], ['Aufhören', 'Jederzeit. Das Spiel merkt sich nach jeder Szene, wo du bist.']]) { el('h3', '', t, l); el('p', '', x, l); } };
    haupt(); if (seite === 'leute') leute(); const ok = schutz(c, 250); c.addEventListener('click', e => { if (e.detail && !e.target.closest('input,label') && e.target.closest('button') && !ok({ detail: 1, currentTarget: e.target.closest('button') })) { e.stopPropagation(); e.preventDefault(); } }, true); ui.keyHandler = k => { if (k === 'Escape') { close(); return true; } };
  },
  // Zurück-Taste des Handys: eine Ebene schließen (Bilderbuchseite, Unterseite, Karte, Menü)
  zurueck() { const f = [...root.querySelectorAll(':scope > .full')].pop(), z = f?.querySelector('.zurueck'); if (z) z.click(); else ui.keyHandler?.('Escape'); },
  // Große Karte mit Ortsnamen
  karte() {
    if (G.busy || G.menuOpen) return; G.menuOpen = true; audio.play('seite'); const f = el('div', 'full', '', root), c = el('div', 'card karte', '', f), v = el('canvas', '', '', c), zu = () => { removeEventListener('resize', dreh); f.remove(); G.menuOpen = false; ui.keyHandler = null; }, close = () => { audio.play('tap'); zu(); }, breit = innerWidth, dreh = () => { if (innerWidth !== breit) { zu(); ui.karte(); } }; addEventListener('resize', dreh); /* gedreht: neu zeichnen */ const r = 2, quer = innerHeight < 480, H = Math.min(innerHeight - (quer ? 66 : 215), 470), kz = Math.min(H / 262, (innerWidth - 60) / 220), W = Math.min(innerWidth - 60, kz * 250), KX = x => (W / 2 + x * kz) * r, Z = z => (H * .57 + z * kz) * r;
    v.width = W * r; v.height = H * r; v.style.width = W + 'px'; v.style.height = H + 'px'; const g = v.getContext('2d'); hofkarte(g, KX, Z, kz * r, W * r, H * r); g.font = `${Math.max(11, Math.min(15, 12.4 * kz)) * r}px Goudy, Georgia, serif`; g.textAlign = 'center'; g.lineJoin = 'round';
    for (const [n, x, z] of [['Herzbaum', 0, 23], ['Schule', 0, -46], ['Wohnhaus', -38, -20], ['Stall', 40, -8], ['Koppel', 66, -44], ['Springplatz', 38, 44], ['Teich', -38, 39], ['Alte Mühle', -66, -42], ['Rennbahn', 0, 98], ['Wald', 6, -112]]) { g.lineWidth = 4 * r; g.strokeStyle = 'rgba(255,248,234,.9)'; g.fillStyle = '#2a2340'; g.strokeText(n, KX(x), Z(z)); g.fillText(n, KX(x), Z(z)); }
    const punkt = (p, q, s) => { g.beginPath(); g.arc(KX(p.x), Z(p.z), q * r, 0, 7); g.fillStyle = s; g.fill(); g.strokeStyle = '#fff8ea'; g.lineWidth = 2 * r; g.stroke(); }; if (G.player.mode !== 'ride' && G.state.flags.kannReiten) punkt(G.horse.pos, 5, '#b9842f'); const t = G.story.target(); if (t) punkt(t, 7, '#eeb244'); pfeilMarke(g, KX(G.player.pos.x), Z(G.player.pos.z), G.player.yaw, 1.15 * r); el('p', '', (t ? 'Gold: dein Ziel. ' : '') + 'Rot: du.' + (G.player.mode !== 'ride' && G.state.flags.kannReiten ? ' Braun: Sólfaxi.' : ''), c); el('button', 'btn', 'Zuklappen', c).onclick = close; f.onclick = e => { if (e.target === f) close(); }; ui.keyHandler = k2 => { if (['Escape', 'Enter', 'Space'].includes(k2)) { close(); return true; } };
  },
  map() {
    const c = hud.map.getContext('2d'), S = 192, k = S / 2 / 172, X = v => S / 2 + v * k; c.clearRect(0, 0, S, S); c.drawImage(mapImg, 0, 0); const dot = (p, r, f) => { c.fillStyle = f; c.beginPath(); c.arc(X(p.x), X(p.z), r, 0, 7); c.fill(); c.strokeStyle = '#fff8ea'; c.lineWidth = 2.5; c.stroke(); };
    if (G.player.mode !== 'ride') dot(G.horse.pos, 5, '#b9842f'); const t = G.story.target(); if (t) dot(t, 8 + Math.sin(now() / 200) * 1.5, '#eeb244'); pfeilMarke(c, X(G.player.pos.x), X(G.player.pos.z), G.player.yaw, 1.15);
  },
};
let mapImg; function karteVorbereiten() { mapImg = document.createElement('canvas'); mapImg.width = mapImg.height = 192; const k = 96 / 172, X = v => 96 + v * k; hofkarte(mapImg.getContext('2d'), X, X, k, 192, 192); }
// Titelbild: Zweige unter dem Namen und, wenn es einen Spielstand gibt, eine Zeile dazu, wo man war. main.js baut nur das Gerüst.
function titelSchmuck() {
  const o = new MutationObserver(() => { const t = root.querySelector(':scope > .title'); if (!t) return; o.disconnect(); const [oben, unten] = t.children; oben.querySelector('h1')?.after(zweig()); const c = G.CH?.[G.state?.ch]; if (c && unten && /Weiter/.test(unten.textContent)) { const p = el('p', 'stand', ''); el('small', '', 'Zuletzt', p); p.append(c.title); unten.prepend(p); } });
  o.observe(root, { childList: true });
}
