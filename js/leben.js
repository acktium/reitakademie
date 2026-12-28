// Der lebendige Hof: kleine Tätigkeiten, Zurufe, eigensinnige Katzen, ein diebisches Pferd. Reine Zierde neben der Handlung.
// Regeln: Die Geschichte hat immer Vorrang. Wen sie stellt, holt oder versteckt, der gehört sofort wieder ihr (siehe init). Wer Ziel des Schritts ist, bleibt stehen.
// Niemand taucht vor Merles Augen auf oder verschwindet dort. Zurufe verraten nichts: Jede Zeile gilt erst ab dem Kapitel, in dem sie wahr ist.
import { _alles as entdeckt } from './schaetze.js';
import * as THREE from 'three';
import { G } from './ctx.js';
import { ground, collide, P } from './world.js';
import { Builder, clamp, lerp, damp, angDiff } from './geo.js';
import { el, ui } from './ui.js';
import { audio } from './audio.js';
import { CAST } from './cast.js';
import { story, S, SPOTS } from './story.js';
import * as schueler from './schueler.js';

const PI = Math.PI, zuf = (a, b) => a + Math.random() * (b - a), eins = l => l[Math.random() * l.length | 0], weg = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), f = k => G.state.flags[k], V = () => new THREE.Vector3(), v1 = V(), v2 = V();
const dieb = () => G.horse.model;

// --- Wer zusätzlich unterwegs sein darf, je Schritt (Kapitel ab 1). Fehlt ein Schritt, leben dort nur die, die die Geschichte selbst hinstellt.
const WER = { '1:adler': '', '1:fiete': 'jule', '1:treffen': 'jule', '1:putzen': 'jule', '1:pruefung': 'jule', '1:abend': 'lemar',
  '2:unterricht': '', '2:petzen': 'jule lemar', '2:rache': 'lemar quast', '2:schweigen': 'jule quast', '2:mittag': 'quast', '2:ueben': 'jule lemar quast', '2:teich': 'jule lemar vicky quast', '2:stern': 'jule lemar vicky', '2:zaun': 'quast', '2:abend': 'jule', '2:koppel': 'jule',
  '3:danach_gut': 'quast jule', '3:danach_petz': 'quast jule', '3:steinkunde': 'jule lemar', '3:trocknen': 'jule quast',
  '4:adler': 'vicky', '4:quast': 'jule vicky', '4:fiete': 'quast jule', '4:nummer': 'quast jule', '4:vicky': 'quast jule', '4:abend': 'jule quast',
  '5:fiete': 'jule lemar vicky quast', '5:sterne': 'vicky jule', '6:tisch': 'jule quast', '6:geschenk': 'jule quast', '6:vicky': 'jule quast' };
// Hier passt kein Geplauder, auch nicht am Rand
const STILL = new Set('3:alarm 3:spuren 3:aufbruch 3:suche_lemar 3:suche_vicky 3:suche_jule 3:steine 3:rueckweg 3:heimweg 3:licht 3:muehle 3:versprechen 4:adler 4:baum 4:vertraut 4:gewartet 4:konfrontiert 4:berger 5:start 5:teich 5:koppel 5:wald 5:weiter 5:muehle 5:steine 5:brief 5:dose_adler 5:dose_runa 5:dose_alle 6:runa 6:fuenf 6:dach 6:messer 6:stern'.split(' '));

// --- Tätigkeiten. wo: Stationen [x, z, Blick]; pose und sek je Station; geh: Haltung unterwegs; ding: was sie dabeihaben; ph: Tageszeiten.
// ruf: Zeilen dazu; plausch: das erste Gespräch dabei; an(n, i): läuft an jeder Station.
const AKT = {
  fiete: [
    { n: 'fegt', wo: [[32.4, -4, -1.9], [32.7, -8.4, -1.3], [32.2, .6, -1.7], [30.2, -9.4, -2.6]], pose: 'brush', sek: [7, 12], ding: 'besen', v: .9, ruf: ['De Besen un ik, wi kennt uns lang.', 'Stroh. Överall Stroh. As wenn dat wasst.', 'So. Rein. Also bet glieks.'], plausch: ['fiete:Fegen is as Meditieren. Bloots mit mehr Stroh.', 'merle:Und wenn du fertig bist?', 'fiete:Fertig? Wo hest du dat Woort her?'] },
    { n: 'trog', ph: [0, 1], wo: [[31, -10.9, PI], [29.7, -13, 1.57]], pose: 'brush', sek: [10, 16], ruf: ['De Trog weer mal gröön. Is he al wedder.', 'Suuber Water, suuber Peerd. Halve Peerd.'] },
    { n: 'bank', ph: [2], wo: [[32.6, -4, -1.57]], pose: 'stand', sek: [30, 50], ruf: ['Fierabend. Seggt de Rüch.', 'Hörst dat? Se kaut. Schönste Musik, wat gifft.'] }],
  quast: [
    { n: 'brille', ph: [0, 1], wo: [[11.4, -29.4, .4], [14.6, -31.4, -.8], [18.2, -28.2, 2.4], [13, -27.2, 1.5]], pose: 'crouch', sek: [5, 9], v: 1.1, ruf: [['quast:Meine Brille! Eben war sie noch da.', 'merle:Auf Ihrer Nase, Herr Quast.', 'quast:Ah. Dort hätte ich zuletzt gesucht.'], 'Eine Büroklammer. Drei Eicheln. Keine Brille.', 'Ohne Brille finde ich meine Brille nie.'], plausch: ['quast:Vorsicht, nicht drauftreten! Meine Brille ist weg.', 'merle:Sie sehen aber ziemlich genau zu mir.', 'quast:Stimmt. Gestochen scharf sogar. Sie sind ein Phänomen, Merle.'] },
    { n: 'denkt', wo: [[-6, -28.4, 1.57], [-13, -27.6, -1.4], [-9, -24.6, .6]], pose: 'stand', sek: [4, 8], v: .8, ruf: ['Siebzehn mal … nein. Siebzehn. Nur siebzehn.', 'Achtung, Denkender. Bitte umfahren.', 'Ich hatte einen Gedanken. Er lief dort entlang.'] },
    { n: 'brett', wo: [[8.6, -3.9, PI]], pose: 'stand', sek: [16, 26], frei: 'board', ruf: ['Wer hat meinen Aushang aufgehängt? Ach. Ich.', 'Drei Rechtschreibfehler. Zwei sind von mir.'] }],
  vicky: [
    { n: 'schritte', ph: [0, 1], wo: [[20.4, 14.6, 1.57], [29, 14.6, -1.57]], pose: 'stand', sek: [2, 4], v: 1.25, ruf: ['Eins, zwei, drei, vier. Absprung.', 'Acht, neun … danke. Jetzt hab ich mich verzählt.', 'Ich gehe den Parcours ab. Im Kopf bin ich schon fertig.'], plausch: ['vicky:Vier Galoppsprünge, dann das Hindernis. Man zählt vorher. Also, ich zähle.', 'merle:Und wenn man sich verzählt?', 'vicky:Dann tut man so, als wäre es Absicht gewesen. Verrat das keinem.'] },
    { n: 'winkt', ph: [0, 1], wo: [[16.2, 12.2, 2.5]], pose: 'wave', sek: [14, 20], scheu: 7.5, ruf: [['vicky:Danke. Danke. Zu gütig …', 'vicky:Da war eine Fliege.'], 'Ich habe gewinkt. Einer Fliege. Ende der Durchsage.'] },
    { n: 'steht', ph: [2], wo: [[18.6, 11.4, -2.2]], pose: 'stand', sek: [25, 40], ruf: ['Schöner Himmel. Das bleibt unter uns.'] }],
  jule: [
    { n: 'kuchen', wo: [[-25, -5.4, 1.4], [-14.5, -1.2, 1.3], [-5.4, 4.6, 1.2], [-13, .6, -1.6]], pose: 'phone', geh: 'phone', ding: 'kuchen', sek: [2, 5], v: 1.15, ruf: ['Nicht rempeln. Der ist noch warm.', 'Das ist kein Kuchen. Das ist ein Beweisstück.', 'Zitrone! Oder Seife. Nein. Zitrone.', 'Halt mal die Luft an. Er soll nicht zusammenfallen.'], plausch: ['jule:Riech mal. Nur riechen. Nicht atmen, sonst ist er weg.', 'merle:Für wen ist der?', 'jule:Für den Notfall. Der Notfall ist um drei.'] },
    { n: 'lauscht', ph: [0, 1, 2], wo: [[-3.6, -7.2, .9], [4.9, -7.4, -1]], pose: 'stand', sek: [8, 14], v: 1.5, ruf: ['Psst. Ich höre nichts. Verdächtig, oder?', 'Ich hab was gehört! … Vergessen. Mist.'] }],
  lemar: [
    { n: 'laterne', wo: [[2.4, 11.6, 2.2], [6.62, 7.38, 2.3], [8.3, 5.2, 2.4], [11, 8.6, -2]], pose: 'phone', geh: 'phone', sek: [2.5, 5], v: 1.15, an(n, i) { if (i !== 1) return; n.pose = 'stand'; laune(n, 'ueberrascht', 4); sprich(['lemar:Oh, Entschuldigung.', 'lemar:… Das war eine Laterne.', eins(['lemar:Nette Laterne.', 'lemar:Sie hat nichts gesagt. Stilvoll.', 'lemar:Wir kennen uns schon.'])], 1); }, ruf: ['Die Enten sind heute unkonzentriert.', 'Ich guck gleich hoch. Gleich. Noch eine Ente.'], plausch: ['lemar:Warte. Bin ich gerade wieder gegen was gelaufen?', 'merle:Nein. Ich bin von selbst stehen geblieben.', 'lemar:Gut. Dann war das heute mein bestes Gespräch mit einem Hindernis.'] },
    { n: 'heu', ph: [0, 1], wo: [[29.2, 5.4, .9], [31.4, 7.3, .7]], pose: 'phone', sek: [6, 12], v: 1.2, ruf: ['Ich mache Pause vom Pausemachen.', 'Heu ist nur Gras mit Berufserfahrung.'] },
    { n: 'enten', ph: [1, 2], wo: [[-20.4, 26.6, -.7]], pose: 'phone', sek: [25, 40], ruf: ['Echte Enten. Grafik eins a.', 'Gerda ignoriert mich. Das ist die Ente links.'], ab: 2 }],
};
// Kleine Szenen zu zweit, die sich beim Vorbeigehen abspielen. an: Platz; ist der Zweite schon irgendwo, kommt der Erste zu ihm.
const PAARE = [
  { a: 'jule', b: 'lemar', an: [-4.4, 8.6], t: ['jule:Probier. Und sag nichts Falsches.', 'lemar:Mmf.', 'jule:Ich werte das als Liebeserklärung an den Teig.'] },
  { a: 'quast', b: 'fiete', an: [29.6, -8.6], t: ['quast:Kollege, wie erzieht man eigentlich Pferde?', 'fiete:Gor nich. De treckt uns op.', 'quast:Faszinierend. Und wie weit sind Sie?'] },
  { a: 'jule', b: 'vicky', an: [-6.2, -3.8], t: ['vicky:Ist da Zimt drin?', 'jule:Wieso? Willst du?', 'vicky:Nein.', 'vicky:… Ein kleines Stück.'], ab: 2 },
  { a: 'lemar', b: 'fiete', an: [29.6, -8.6], t: ['fiete:Dat Enne mit de Tinnen kummt in’t Heu.', 'lemar:Und gestern?', 'fiete:Güstern keem dat in dien Schoh.'] },
  { a: 'jule', b: 'fiete', an: [29.6, -8.6], t: ['jule:Fiete, hast du Eier?', 'fiete:Ik heff Höhner. De Eier hebbt de.', 'jule:Kannst du mit denen reden?'] },
  { a: 'lemar', b: 'quast', an: [-7.4, -25.4], t: ['quast:Lemar, was ist die Wurzel aus 144?', 'lemar:… Irgendwas mit Erde?', 'quast:Botanisch einwandfrei.'] },
  { a: 'vicky', b: 'quast', an: [-7.4, -25.4], t: ['vicky:Herr Quast, Ihr Schal ist in der Tür eingeklemmt.', 'quast:Und ich dachte, der Tag hält mich auf.'] },
];

// --- Zurufe: Text oder [Text, Bedingung]. c: ch Kapitel, ph Tageszeit, a Tätigkeit, lauf/reit/dreck/kater nah, rel, nah(id)
const RUFE = {
  fiete: [['Dien Peerd is mehr Acker as Peerd.', c => c.dreck], ['Twee Hofkatten. Jo. Stünn jümmers al so in’t Book.', c => c.kater], ['Sitz liekut, mien Deern. He markt dat.', c => c.reit], ['He kiekt di na. Glööv dat man.', c => !c.reit && c.trust > .4], ['Regen kümmt. Oder nich.', c => c.ph < 2], ['Krümel hett mien Mütz anfreten. He is wedder ganz gesund.', c => c.ch > 3], ['Hest du al eten? Sünst eet wat.', c => c.rel > 2], ['Wat rennst du? De Stall löppt nich weg.', c => c.lauf]],
  quast: [['Wussten Sie, dass Katzen Kurven im Voraus berechnen? Der da nicht.', c => c.kater], ['Merle! Heute ist … welcher Tag ist heute?', c => c.ph < 2], ['Ein Pferd! Von oben noch größer als im Lehrbuch.', c => c.reit], ['Der Flügel ist frisch gestimmt. Ich bin es nicht.', c => c.ch > 1], ['Laufen Sie ruhig. Newton hat es auch nicht geschadet.', c => c.lauf], ['Es hat gegongt. Oder war das mein Magen?', () => 1]],
  vicky: [['Ist das ein Pferd oder ein Gemüsebeet?', c => c.dreck], ['Fersen runter. Ja, du.', c => c.reit && c.rel < 5], ['Guter Sitz. Hast du nicht von mir.', c => c.reit && c.rel > 4], ['Dein Kater starrt mich an. Er soll damit aufhören.', c => c.kater && c.rel < 4], ['Dein Kater darf gucken. Kurz.', c => c.kater && c.rel > 3], ['Keinen Schritt näher mit diesem Apfeldieb.', c => c.ch === 2 && f('streich') === 'rache'], ['Du rennst, als käme gleich der Bus.', c => c.lauf], ['Man grüßt hier. Hallo. So.', c => c.rel > 1]],
  jule: [['Milo. Nein. Mi-lo!', c => c.kater && c.a === 'kuchen'], ['Na, ihr zwei Hofkatzen? Ganz normal gucken!', c => c.kater], ['Locken auf zwei Uhr. Ich sag ja nur.', c => c.nah('lemar') && c.ch < 4], ['Wohin so schnell? Ach, geht mich nichts an. Wohin?', c => c.lauf], ['Winken! Du sitzt oben, du musst winken!', c => c.reit], ['Walzer mit einem Besen. Ich weiß ALLES.', c => c.ch > 1 && f('k2_tanz')], ['Du hast da Heu. Und da. Und … ach, lass.', c => c.dreck || c.trust > .3], ['Vier Bleche fertig. Fehlen nur sieben.', c => c.ch === 6], ['Beste Mitbewohnerin! Also ich. Aber du auch.', c => c.rel > 4]],
  lemar: [['Von hier unten sieht er noch größer aus.', c => c.reit], ['Hat er sich gewälzt? Oder ihr beide?', c => c.dreck], ['Dein Kater hat meinen Schnürsenkel. Schon gut. Behalt ihn.', c => c.kater], ['Hallo, Pferd-ich-meine-Merle.', c => f('lemarErster') === 'verlegen' && c.ch < 4], ['Merle! Ich hab dich zuerst gesehen. Ohne Laterne.', c => c.rel > 3 && c.ch !== 4], ['Rennst du weg oder hin?', c => c.lauf], ['Ich hab Handyverbot. Von mir. Seit vier Minuten.', c => c.ch > 4]],
  adler: [['Gehen, Merle. Nicht rennen.', c => c.lauf], ['Im Schritt über den Hof, bitte.', c => c.reit && c.schnell], ['Hofkatze Nummer zwei. Ich zähle mit.', c => c.kater], ['Ihr Schnürsenkel. Links.', () => 1]],
  runa: [['Er bleibt immer noch stehen, wo er will. Gut so.', c => c.fertig]],
};

// --- Sprechblase über dem Kopf: hält nichts an, weicht Karten und Texten aus und ist weg, sobald die Geschichte spricht
let blase = null, folge = [], ruheT = 6; const gesagt = new Set();
const stil = document.createElement('style'); stil.textContent = '.ruf{left:0;top:0;max-width:min(210px,56vw);width:max-content;padding:6px 13px 8px;border-radius:15px;background:rgba(255,248,234,.96);color:#2a2340;font:17px/1.22 var(--title);text-align:center;text-wrap:balance;box-shadow:0 3px 12px rgba(42,35,64,.32);pointer-events:none;opacity:0;transition:opacity .2s;will-change:transform}.ruf.da{opacity:1}.ruf::after{content:"";position:absolute;left:calc(50% + var(--x,0px));bottom:-7px;margin-left:-7px;border:7px solid transparent;border-top-color:rgba(255,248,234,.96);border-bottom:0}.ruf.tier{font-style:italic;background:rgba(255,240,206,.96)}.ruf.tier::after{border-top-color:rgba(255,240,206,.96)}'; document.head.append(stil);
let schuelerin = null; // wer von den Mitschülern gerade ruft
const kopf = (id, o) => { // Punkt über dem Kopf
  if (id === 'schueler') { const p = schuelerin; return o.set(p.x, p.y + (p.clip === 'boden' ? 1.15 : /sitzt|erz/.test(p.clip) ? 1.5 : 1.86) * p.gr, p.z); }
  if (id === 'merle') { const p = G.player; return o.set(p.pos.x, p.pos.y + (p.mode === 'ride' ? 2.75 : 1.98) - (p.pose === 'crouch' ? .5 : 0), p.pos.z); }
  if (id === 'solfaxi') { dieb().head.getWorldPosition(o); o.y += .42; return o; } const c = G.cats.find(c => c.kind === id); if (c) { o.copy(c.model.root.position); o.y += .55; return o; }
  const n = G.npcs[id]; return n ? o.set(n.pos.x, n.pos.y + (n.mount ? 2.75 : n.model.s0 * 1.72 + .3) - (n.pose === 'crouch' ? .55 : n.pose === 'sit' ? .4 : 0), n.pos.z) : null; };
const dabei = id => id === 'schueler' ? !!schuelerin && schueler.lebt(schuelerin) : id === 'merle' || id === 'solfaxi' || G.cats.some(c => c.kind === id && c.here && c.model.root.visible) || !!G.npcs[id]?.here;
function sprich(zeilen, vorrang = 0) { if ((blase || folge.length) && !vorrang) return false; folge = [].concat(zeilen).map(z => { const k = z.indexOf(':'); return [z.slice(0, k), z.slice(k + 1)]; }); if (vorrang && blase) blaseWeg(); return true; }
function blaseWeg() { blase?.e.remove(); blase = null; } const verstumme = () => { blaseWeg(); folge = []; };
let sperr = [], sperrT = 0; function blasen(dt) {
  if (!blase && folge.length && (blasen.pause = (blasen.pause || 0) - dt) <= 0) { const [id, t] = folge.shift(); if (dabei(id)) { const e = el('div', 'ruf' + (CAST[id]?.look || id === 'schueler' ? '' : ' tier'), t, ui.root); e.setAttribute('aria-hidden', 'true'); blase = { e, id, t: 0, d: 1.5 + t.length * .062, b: e.offsetWidth, h: e.offsetHeight }; if (id !== 'merle' && CAST[id]?.look) audio.play('blip', CAST[id].pitch); if (id === 'schueler') audio.play('blip', schuelerin.junge ? .95 : 1.35); } else folge = []; }
  if (!blase) return; const b = blase; if ((b.t += dt) > b.d || !dabei(b.id)) { blaseWeg(); blasen.pause = .35; if (!folge.length) ruheT = zuf(13, 24); return; }
  if ((sperrT -= dt) < 0) { sperrT = .3; sperr = [...ui.root.querySelectorAll('.goal:not(.hide),.top:not(.hide),.map:not(.hide),.care:not(.hide),.acts button,.toast p,.hint,.ride:not(.hide)')].map(e => e.getBoundingClientRect()).filter(r => r.width); }
  const p = kopf(b.id, v1), d = p.distanceTo(G.camera.position); p.project(G.camera); const W = innerWidth, x0 = (p.x + 1) / 2 * W, y0 = (1 - p.y) / 2 * innerHeight - 9, x = clamp(x0, b.b / 2 + 8, W - b.b / 2 - 8), L = x - b.b / 2, O = y0 - b.h; let ok = p.z < 1 && Math.abs(x0 - x) < b.b / 2 - 12 && O > 4 && y0 < innerHeight - 40 && d < 17;
  if (ok) for (const r of sperr) if (L < r.right + 4 && L + b.b > r.left - 4 && O < r.bottom + 4 && y0 > r.top - 4) { ok = false; break; } b.zu = ok ? 0 : (b.zu || 0) + dt; if (b.zu > 1.2) { verstumme(); ruheT = 5; return; }
  b.e.classList.toggle('da', ok && b.t < b.d - .2); b.e.style.setProperty('--x', x0 - x + 'px'); b.e.style.transform = `translate(${Math.round(L)}px,${Math.round(O)}px)`;
}

// --- Dinge in der Hand
const bau = {
  besen() { const b = new Builder().color('#9a6a3e').cyl(0, .82, 0, .014, 1.36, .014, 7).color('#b3863a').loft([[0, .2, 0, .03, .03], [0, .13, 0, .1, .05], [0, .0, 0, .17, .07]], 9, 2).color('#8a4030').box(0, .15, 0, .17, .02, .09); return b.mesh(); },
  kuchen() { const b = new Builder().color('#f6f1e6').cyl(0, 0, 0, .1, .014, .155, 16).color('#d79a45').cyl(0, .045, 0, .112, .075, .105, 16).color('#fff3c9').cyl(0, .086, 0, .108, .014, .1, 16).color('#c8375d'); for (let k = 0; k < 6; k++) b.ball(Math.sin(k * 1.05) * .072, .102, Math.cos(k * 1.05) * .072, .013); return b.mesh(); } };
const buerste = n => n.buersteNetz ??= n.model.bones?.hR?.children.find(o => o.isMesh && o !== n.model.phone && o.visible) || null;
// Nach der Bewegung: Besen und Kuchen folgen den Händen. Wird von npcUpdate gerufen.
function nach(n, dt) {
  const L = n.leben, D = L.ding, m = n.model; if (!D) return; const hd = m.root.userData.hands; m.root.updateMatrixWorld(true);
  if (L.akt.ding === 'besen') { const w = Math.sin(m.t * 3.1), fegt = n.pose === 'brush' && !n.speed; const b = fegt && buerste(n); if (b) b.visible = false; if (hd) { hd[1].getWorldPosition(v1); m.root.worldToLocal(v1); } else v1.set(-.25, .95, .2); if (fegt) v2.set(w * .24, .01, .62 + Math.cos(m.t * 6.2) * .03); else v2.set(-.3, .02, .16); D.position.copy(v2); v1.sub(v2).normalize(); D.quaternion.setFromUnitVectors(OBEN, v1); if (fegt) { L.bt = (L.bt || 0) + dt * 3.1 / PI; if (L.bt > 1) { L.bt--; const p = v1.set(n.pos.x + Math.sin(n.yaw) * .7, n.pos.y + .06, n.pos.z + Math.cos(n.yaw) * .7); if (weg(n.pos, G.camera.position) < 14) { hoer('besen', p); G.puff(p, '#d8c08a', 1); } } } }
  else { if (m.phone) m.phone.visible = false; if (hd) { hd[0].getWorldPosition(v1); hd[1].getWorldPosition(v2); v1.add(v2).multiplyScalar(.5); m.root.worldToLocal(v1); D.position.set(v1.x, v1.y + .045, v1.z + .07); } else D.position.set(0, 1.02, .34); D.rotation.set(0, 0, Math.sin(m.t * 5) * .03 * Math.min(1, n.speed)); }
}
const OBEN = new THREE.Vector3(0, 1, 0);
// Geräusch an einem Ort: leiser mit der Entfernung, links oder rechts zu hören
export function hoer(name, p, k = 1, weit = 16) { const c = G.camera, dx = p.x - c.position.x, dz = p.z - c.position.z, d = Math.hypot(dx, dz); if (d > weit) return; const e = c.matrixWorld.elements; audio.play(name, k * (1 - d / weit) ** 1.4, { pos: p, pan: d > 1 ? clamp((dx * e[0] + dz * e[2]) / d * .8, -.8, .8) : 0 }); }

// --- Sieht Merle diesen Fleck gerade?
const sieht = (x, z) => { const c = G.camera, d = Math.hypot(x - c.position.x, z - c.position.z); if (d > 62) return false; if (d < 5) return true; v1.set(x, ground(x, z) + 1.2, z); v2.copy(v1).project(c); if (v2.z > 1 || Math.abs(v2.x) > 1.12 || Math.abs(v2.y) > 1.3) return false; return G.sicht(c.position, v1) >= .99; };
const frei = (A, B) => G.sicht(v1.set(A[0], ground(A[0], A[1]) + .8, A[1]), v2.set(B[0], ground(B[0], B[1]) + .8, B[1]), .3) >= 1;
const amBrett = () => story.step()?.at === 'board';
const schrittId = () => { const s = story.step(); return s ? `${G.state.ch + 1}:${s.id}` : ''; };
const fertig = () => !story.chapter();
const istZiel = id => story.step()?.at === id;
const laune = (n, m, s) => { if (n.model.mood) return; S.mood(n.id, m); n.launeT = s; };

// --- Figuren. n.leben = { akt, i Station, t Rest, gast: von uns auf den Hof geholt, heim: Platz der Geschichte, zu: soll verschwinden }
const da = () => Object.values(G.npcs).filter(n => n.leben);
function los(n, zurueck = false, geliehen = false) { const L = n.leben; if (!L) return; n.geist = geliehen ? { x: n.pos.x, z: n.pos.z, heim: L.heim, gast: L.gast } : null; L.ding?.removeFromParent(); L.ding?.geometry.dispose(); const b = n.buersteNetz; if (b) b.visible = false; n.leben = null; n.model.look = 0; if (n.launeT) { S.mood(n.id, null); n.launeT = 0; } n.goal = null; n.pose = 'stand'; if (L.gast) { if (zurueck) n.here = false; } else if (zurueck) { n.pos.set(L.heim.x, 0, L.heim.z); n.yaw = L.heim.yaw; n.pose = L.heim.pose; n.snap(); } }
function beginne(n, akt, gast, start = 0) { const heim = n.leben?.heim || { x: n.pos.x, z: n.pos.z, yaw: n.home, pose: n.pose }; if (n.leben) los(n); n.leben = { akt, i: start, t: 0, gast, heim, runden: 0, da: false }; if (akt.ding && bau[akt.ding]) { n.leben.ding = bau[akt.ding](); n.model.root.add(n.leben.ding); } if (gast) { const w = akt.wo[start]; n.pos.set(w[0], 0, w[1]); n.yaw = w[2] ?? 0; n.here = true; n.follow = false; n.fix = false; n.snap(); ankunft(n); } else gehe(n, start); }
function gehe(n, i) { const L = n.leben, w = L.akt.wo[i]; L.i = i; L.da = false; L.t = 14; n.goal = { x: w[0], z: w[1], yaw: w[2], speed: L.akt.v || 1.1, done: () => { if (n.leben === L) ankunft(n); } }; }
function ankunft(n) { const L = n.leben, w = L.akt.wo[L.i]; L.da = true; L.t = zuf(...(L.akt.sek || [6, 10])); n.home = w[2] ?? n.yaw; n.pose = L.akt.pose || 'stand'; L.akt.an?.(n, L.i); }
const passend = (n, ort) => (AKT[n.id] || []).filter(a => (!a.ph || a.ph.includes(G.state.phase)) && !(a.ab > G.state.ch + 1) && !(a.frei === 'board' && amBrett()) && a !== n.zuletzt && (!ort || Math.hypot(a.wo[0][0] - ort.x, a.wo[0][1] - ort.z) < 7) && platzFrei(a.wo, n));
const platzFrei = (wo, n) => { const z = story.target(); for (const w of wo) { const p = { x: w[0], z: w[1] }; if (z && weg(p, z) < 6.5) return false; for (const o of Object.values(G.npcs)) if (o.here && o !== n && !o.follow && (weg(p, o.pos) < 1.6 || o.leben?.akt.wo.some(q => Math.hypot(q[0] - p.x, q[1] - p.z) < 1.6))) return false; if (G.player.mode !== 'ride' && weg(p, G.horse.pos) < 2) return false; } return true; };
const erlaubt = () => { if (G.rain > .15 || G.state.phase === 3) return []; if (fertig()) return ['jule', 'lemar', 'vicky', 'quast', 'fiete']; return (WER[schrittId()] || '').split(' ').filter(Boolean); };

function figuren(dt) {
  const pl = G.player, still = STILL.has(schrittId()) || G.rain > .15 || G.state.phase === 3, darf = erlaubt();
  // Andere (versteckte Szenen, Fotos) leihen sich Figuren aus und stellen sie danach zurück: Dann gehen sie von hier aus wieder heim
  for (const n of Object.values(G.npcs)) if (n.geist && n.here && !n.leben && !n.fix && Math.hypot(n.pos.x - n.geist.x, n.pos.z - n.geist.z) < .05) { const g = n.geist; n.geist = null; n.leben = { akt: { n: 'geht', wo: [[g.x, g.z, n.yaw]], sek: [3, 3] }, i: 0, t: 3, gast: g.gast, heim: g.heim, runden: 9, da: true, zu: true }; n.pose = 'stand'; if (!g.gast) heim(n); }
  for (const n of da()) {
    const L = n.leben; if (!n.here || n.follow || n.mount) { los(n, false, true); continue; } if (n.launeT > 0 && (n.launeT -= dt) <= 0) { n.launeT = 0; S.mood(n.id, null); }
    if (L.gast && (L.zu || (!darf.includes(n.id) && !L.paar) || (L.paar && still)) && !sieht(n.pos.x, n.pos.z)) { los(n, true); continue; }
    if (!L.gast && (still || istZiel(n.id)) && !L.heimweg) heim(n);
    if (G.talkTo === n.id && G.busy) { n.goal = null; n.pose = 'stand'; L.unterbrochen = true; continue; } if (L.unterbrochen) { L.unterbrochen = false; if (L.heimweg) heim(n, true); else if (L.akt.wo.length > 1) gehe(n, L.i); else ankunft(n); }
    // Ein Blick zu Merle, wenn sie vorbeikommt; wer sie mag, winkt einmal
    const d = weg(n.pos, pl.pos), a = angDiff(n.yaw, Math.atan2(pl.pos.x - n.pos.x, pl.pos.z - n.pos.z)); n.model.look = d < 7.5 && Math.abs(a) < 1.9 && n.pose !== 'crouch' && !L.paar ? clamp(a, -1, 1) : 0;
    if (L.akt.scheu && L.da && n.pose === 'wave' && d < L.akt.scheu) { n.pose = 'verlegen'; laune(n, 'verlegen', 5); if (!still && !G.busy && !G.mini && !gesagt.has('fliege')) { gesagt.add('fliege'); sprich(L.akt.ruf[0], 1); } L.t = 12; }
    if (n.speed && d < 9) { L.st = (L.st || 0) - dt * (1.4 + n.speed * .5); if (L.st < 0) { L.st = 1; hoer('step', n.pos, .55, 10); } }
    if (L.paar) { paar(n, dt, d, still); continue; } if ((L.t -= dt) > 0) continue;
    if (!L.da) { if (L.heimweg) { if (sieht(n.pos.x, n.pos.z)) L.t = 2; else los(n, true); continue; } ankunft(n); continue; } // kam nicht durch: bleibt, wo sie ist
    if (L.heimweg) continue; if (L.i === L.akt.wo.length - 1 && ++L.runden > 1) { n.zuletzt = L.akt; if (L.gast) L.zu = !sieht(n.pos.x, n.pos.z); else { heim(n); continue; } } gehe(n, (L.i + 1) % L.akt.wo.length);
  }
  if ((figuren.t = (figuren.t ?? 2) - dt) > 0 || G.busy || G.mini) return; figuren.t = 1.5;
  const gaeste = da().filter(n => n.leben.gast).length, max = G.state.opt.low ? 2 : 3;
  // Wer schon von der Geschichte hingestellt wurde und nichts zu tun hat, tut etwas in der Nähe
  if (!still) for (const n of Object.values(G.npcs)) if (n.here && !n.leben && !n.follow && !n.mount && !n.goal && !n.fix && n.pose === 'stand' && !istZiel(n.id) && Math.random() < .3) { const a = eins(passend(n, n.pos)); if (a) { beginne(n, a, false); return; } }
  if (gaeste >= max || !darf.length) return; const id = eins(darf), n = G.npcs[id]; if (!n || n.here || n.leben || !G.state.met[id] || istZiel(id)) return; // gebaut wird nur, wer im Kapitel ohnehin vorkommt
  if (Math.random() < .4 && gaeste + 1 < max && paarStellen(id, darf)) return; const a = eins(passend(n)); if (!a) return; const k = a.wo.findIndex(w => !sieht(w[0], w[1]) && weg({ x: w[0], z: w[1] }, pl.pos) > 9); if (k >= 0) beginne(n, a, true, k);
}
function heim(n, neu) { const L = n.leben, h = L.heim; if (L.heimweg && !neu) return; if (L.ding && !G.busy && Math.hypot(n.pos.x - h.x, n.pos.z - h.z) < .3) { los(n, true); return; } L.heimweg = true; n.pose = 'stand'; L.t = 12; L.da = false; n.goal = { x: h.x, z: h.z, yaw: h.yaw, speed: 1.3, done: () => { if (n.leben === L) { los(n, true); } } }; }
// Zwei, die sich unterhalten: Sie reden erst, wenn Merle nah genug ist, um es zu hören
const erzaehlt = new Set();
function paarStellen(id, darf) {
  const p = eins(PAARE.filter(p => p.a === id && !erzaehlt.has(p) && !(p.ab > G.state.ch + 1) && G.state.met[p.b])); if (!p) return false; const A = G.npcs[p.a], B = G.npcs[p.b]; if (!B || istZiel(p.b) || B.follow || B.mount || B.leben) return false; let x, z;
  if (B.here) { if (p.b !== 'fiete' || !A) return false; x = B.pos.x - 1.5; z = B.pos.z - .5; const v = { x, z }; collide(v, .4); if (Math.hypot(v.x - x, v.z - z) > .05) return false; } else { if (!darf.includes(p.b)) return false; [x, z] = p.an; }
  const bx = B.here ? B.pos.x : x + 1.25, bz = B.here ? B.pos.z : z + .3; if (sieht(x, z) || (!B.here && sieht(bx, bz)) || !platzFrei([[x, z]], B.here ? B : A) || Math.hypot(x - G.player.pos.x, z - G.player.pos.z) < 9) return false;
  const yaw = Math.atan2(bx - x, bz - z), stelle = (n, w, gast) => { beginne(n, { n: 'paar', wo: [w], pose: 'stand', sek: [70, 70], ding: n.id === 'jule' && p.b !== 'fiete' ? 'kuchen' : null }, gast); if (n.leben.ding) n.pose = 'phone'; n.leben.paar = p; }; stelle(A, [x, z, yaw], true); if (B.here) stelle(B, [bx, bz, yaw + PI], false); else stelle(B, [bx, bz, yaw + PI], true); return true;
}
function paar(n, dt, d, still) { const L = n.leben, p = L.paar; if (n.id === p.a && !erzaehlt.has(p) && !still && d < 9.5 && !G.busy && !G.mini && sieht(n.pos.x, n.pos.z) && G.npcs[p.b]?.leben?.paar === p && sprich(p.t)) erzaehlt.add(p); if (n.id === p.a && erzaehlt.has(p) && !folge.length && !blase && !L.lacht) { L.lacht = true; for (const id of [p.a, p.b]) if (CAST[id].look && id !== 'vicky' && !G.npcs[id].leben?.ding) { const q = G.npcs[id]; q.pose = 'lachen'; q.lachT = 3.2; } } if ((L.t -= dt) < 0 || (erzaehlt.has(p) && L.t > 25 && !folge.length)) { if (L.t < 0) { if (L.gast) L.zu = true; else heim(n); L.paar = L.gast ? p : null; L.t = 5; } else L.t = 25; } }

// --- Die Mitschüler reden über Merle: [von Kapitel, bis Kapitel, Zeile, Bedingung]
const HOF = [
  [1, 1, 'Ist das die Neue?'], [1, 1, 'Die mit dem Stipendium. Pssst, sie guckt.'], [1, 1, 'Hat der Koffer gerade miaut?', c => c.vorKatzen], [1, 1, 'Zimmer im Dachboden? Da spukt’s. Oder es ist Jule.'], [1, 2, 'Der Isländer? Der steht. Das ist sein Hobby.', c => c.reitet], [1, 2, 'Hallo! Mensa ist links. Immer dem Stöhnen nach.'],
  [2, 2, 'Fünf Sprünge! Mit SÓLFAXI!'], [2, 3, 'Der hat mal meine Mathehausi gefressen. Beste Note des Jahres.', c => c.reit], [2, 3, 'Vicky hat geklatscht. Zweimal. Ich hab’s gesehen.'], [2, 4, 'Schreibst du mit in Pferdekunde? Ich zeichne nur.'], [2, 6, 'Hi Merle!'], [2, 6, 'Oh, die Hofkatzen.', c => c.kater], [2, 6, 'Die Schwarze hat meinen Schuh. Schon den zweiten.', c => c.kater],
  [3, 4, 'Bei Quast hab ich heute was gelernt. Aus Versehen.'], [3, 6, 'Darf ich ihn mal streicheln? Von hier aus?', c => c.reit], [3, 5, 'Jule sagt, es gibt Kuchen. Jule sagt nicht, was drin ist.'], [4, 4, 'Golfplatz? Und wo sollen wir dann hin?', c => c.golf], [4, 5, 'Meine Eltern wollen mich schon ummelden. Ich will nicht.', c => c.golf], [5, 6, 'Wenn einer das Gut rettet, dann der Sture da.', c => c.golf && c.reit], [4, 6, 'Im Schritt, sagt Adler! Schade eigentlich.', c => c.schnell], [2, 6, 'Rennst du? Ist die Mensa schon auf?', c => c.lauf],
  [5, 6, 'Du siehst müde aus. Gute Nacht gehabt?'], [6, 6, 'Du reitest heute, oder? Wir schreien für dich!'], [6, 6, 'Ich hab ein Schild gemalt. Es steht „MERL“ drauf. Der Platz war alle.'], [6, 6, 'Morgen, Merle! Morgen, Sólfaxi!', c => c.reit],
  [1, 6, ['schueler:Wer hat eigentlich dem Pferd die Tür beigebracht?']], [1, 6, 'Noch zehn Minuten. Sag ich seit zehn Minuten.'], [2, 6, 'Zweiundvierzig Pferde, und meins heißt Günther.'], [1, 6, 'Nein, DU fragst sie.'],
];
let hofT = 7; function hofrufe(dt) { if (blase || folge.length || (hofT -= dt) > 0) return; hofT = 1.2; if (STILL.has(schrittId()) || G.state.phase === 3) return; const pl = G.player, z = story.target(); if (z && weg(z, pl.pos) < 4) return; const p = schueler.rufer(1.6, 7); if (!p) return; const ch = G.state.ch + 1, c = { vorKatzen: ch === 1 && f('katzen') === false && G.state.step > 0, reitet: !!f('kannReiten') || G.state.step > 3, reit: pl.mode === 'ride' || !!f('kannReiten') && weg(G.horse.pos, pl.pos) < 4, kater: f('katzen') !== false && G.cats.some(k => k.here && weg(k.pos, p) < 5), golf: ch > 4 || ch === 4 && G.state.step > 6, schnell: pl.mode === 'ride' && pl.speed > 6, lauf: pl.mode !== 'ride' && pl.speed > 4.6 };
  const l = HOF.filter(([a, b, t, w]) => ch >= a && ch <= b && !gesagt.has('hof' + t) && (!w || w(c))); if (!l.length) return; const t = eins(l)[2]; gesagt.add('hof' + t); schuelerin = p; if (sprich('schueler:' + [].concat(t)[0].replace('schueler:', ''))) hofT = zuf(12, 22); }

// --- Zurufe im Vorbeigehen
const HORCH = 8.5;
function rufen(dt) {
  if (blase || folge.length || (ruheT -= dt) > 0) return; ruheT = .6; if (STILL.has(schrittId()) || G.rain > .15 || G.state.phase === 3) return; const pl = G.player, sp = story.target(); if (sp && weg(sp, pl.pos) < 5) return; // am Ziel gehört die Aufmerksamkeit der Geschichte
  const l = Object.values(G.npcs).filter(n => n.here && !n.follow && !istZiel(n.id) && !n.leben?.paar && !n.leben?.heimweg && G.state.met[n.id] && weg(n.pos, pl.pos) < HORCH && weg(n.pos, pl.pos) > 1.6 && sieht(n.pos.x, n.pos.z)); if (!l.length) return; const n = eins(l), L = n.leben, h = G.state.horse, nahPferd = pl.mode === 'ride' || weg(G.horse.pos, n.pos) < 6;
  const c = { ch: G.state.ch + 1, ph: G.state.phase, a: L?.akt.n, lauf: pl.mode !== 'ride' && pl.speed > 4.6, reit: pl.mode === 'ride', schnell: pl.speed > 6, dreck: !!f('kannReiten') && nahPferd && h.clean < .4, kater: f('katzen') !== false && G.cats.some(k => k.here && weg(k.pos, n.pos) < 4.5), rel: G.state.rel[n.id] || 0, trust: h.trust, nah: id => !!G.npcs[id]?.here && weg(G.npcs[id].pos, n.pos) < 14, fertig: fertig() };
  const schluessel = t => n.id + [].concat(t)[0], neu = (L && L.da && !L.akt.scheu ? L.akt.ruf || [] : []).filter(t => !gesagt.has(schluessel(t))), pool = (RUFE[n.id] || []).filter(([t, w]) => !gesagt.has(schluessel(t)) && w(c)).map(r => r[0]); const t = dank(n) || (neu.length && Math.random() < .6 ? eins(neu) : pool[0] && Math.random() < .7 ? pool[0] : eins([...neu, ...pool])); // vorn stehen die Zeilen, die genau jetzt passen
  if (!t) { ruheT = 3; return; } gesagt.add(schluessel(t)); sprich(Array.isArray(t) ? t : n.id + ':' + t); if (c.rel > 2 && n.pose === 'stand' && !n.speed && Math.random() < .5) { n.pose = 'wave'; n.winkT = 2.4; }
}

// --- Katzen mit eigenem Kopf. c.eigen = { art, x, z, t, v, haltung, hoch }; ohne eigen laufen sie Merle nach (main.js)
const koffer = (() => { const b = new Builder().color('#c8553d').rbox(0, .1, 0, .62, .18, .44, 0, 0, 0, .05).rbox(0, .36, -.27, .62, .44, .09, 0, -.2, 0, .04).color('#8f3526').box(0, .1, .222, .56, .02, .012).color('#e9d5b0').rbox(0, .185, .01, .55, .03, .37, 0, 0, 0, .012).color('#f2c14e').rbox(.14, .2, .08, .2, .035, .16, .5, 0, 0, .015).color('#8fc7c4').rbox(-.17, .2, -.04, .18, .03, .2, -.3, 0, 0, .012).color('#2f3639').cyl(-.24, .03, -.2, .035, .06).cyl(.24, .03, -.2, .035, .06), m = b.mesh(); m.visible = false; m.position.set(-31.1, 0, -4.05); m.rotation.y = 1.25; return m; })(); // Merles roter Rollkoffer aus Kapitel 1, seither zum Lüften vor dem Haus
const falter = (() => { const g = new THREE.BufferGeometry().setFromPoints([[0, 0, .03], [.07, 0, .075], [.085, 0, .01], [.05, 0, -.06], [0, 0, -.03]].map(p => new THREE.Vector3(...p))); g.setIndex([0, 1, 2, 0, 2, 4, 2, 3, 4]); const m = new THREE.MeshBasicMaterial({ color: '#ffcf4a', side: THREE.DoubleSide }), o = new THREE.Group(), l = new THREE.Mesh(g, m), r = new THREE.Mesh(g, m); r.scale.x = -1; o.add(l, r); o.visible = false; o.scale.setScalar(1.5); return Object.assign(o, { l, r, t: 0 }); })();
const vorMerle = (r, w) => { const a = G.cam.yaw + w, p = { x: G.player.pos.x + Math.sin(a) * r, z: G.player.pos.z + Math.cos(a) * r }, x = p.x, z = p.z; collide(p, .3); return Math.hypot(p.x - x, p.z - z) < .1 ? p : null; };
let falterFrei = 20; const hinweis = {}; const einmal = (k, t) => { if (hinweis[k]) return; hinweis[k] = 1; ui.toast(t); };
const pferdRuht = () => !!f('kannReiten') && G.player.mode !== 'ride' && !G.horse.call && G.horse.speed < .05 && !G.horse.y;
const milo = c => c.kind === 'milo';
const IDEEN = {
  sonne(c) { if (G.state.phase > 1) return; const p = vorMerle(zuf(2, 3.4), zuf(-.55, .55)); if (p) return { ...p, v: 1.3, t: zuf(14, 26), haltung: milo(c) ? 'lieg' : 'sitz', dann: 'schlaf', nach: milo(c) ? 5 : 8 }; },
  putzen(c) { return { x: c.pos.x, z: c.pos.z, v: 1, t: zuf(7, 11), haltung: 'putz' }; },
  strecken(c) { return { x: c.pos.x, z: c.pos.z, v: 1, t: 4.3, haltung: 'streck' }; },
  falter(c) { if (G.state.phase > 1 || falter.visible || falterFrei > 0 || weg(c.pos, G.player.pos) > 5) return; const p = vorMerle(2.6, 0); if (!p) return; falter.visible = true; falter.t = 0; falter.m = p; falter.position.set(p.x, G.player.pos.y + .7, p.z); return { ...p, v: 3.4, t: milo(c) ? 13 : 8, jagt: true }; },
  pferd(c) { if (!pferdRuht() || G.horse.model.graze > .2 || G.state.horse.trust < .2 || istZiel('horse') || weg(G.horse.pos, G.player.pos) > 11 || G.cats.some(k => k.eigen?.hoch)) return; const H = G.horse, s = milo(c) ? 1 : -1, x = H.pos.x + Math.cos(H.yaw) * s, z = H.pos.z - Math.sin(H.yaw) * s; return { x, z, v: 2, t: zuf(24, 40), haltung: 'sitz', dann: milo(c) ? 'lieg' : 'putz', nach: 8, hoch: true }; },
  koffer(c) { if (!koffer.visible || G.cats.some(k => k.eigen?.koffer) || weg(koffer.position, G.player.pos) > 13) return; return { x: koffer.position.x, z: koffer.position.z, v: 2, t: zuf(16, 28), haltung: milo(c) ? 'lieg' : 'sitz', koffer: true }; },
  kuchen(c) { if (!milo(c)) return; const n = G.npcs.jule; if (!n?.here || n.leben?.akt.ding !== 'kuchen' || weg(n.pos, c.pos) > 9) return; return { wer: n, x: n.pos.x, z: n.pos.z, v: 2.2, t: 14 }; },
  muehle(c) { if (milo(c) || G.state.phase !== 2 || G.state.ch < 1) return; return { x: c.pos.x, z: c.pos.z, v: 1, t: zuf(9, 14), haltung: 'sitz', blick: Math.atan2(P.mill[0] - c.pos.x, P.mill[1] - c.pos.z) }; },
};
function genug(c, sofort) { const e = c.eigen; if (!e) return; c.eigen = null; c.model.zwang = null; c.warte = zuf(9, 20); if (e.oben) { const H = G.horse, s = milo(c) ? 1.1 : -1.1; c.pos.set(H.pos.x + Math.cos(H.yaw) * s, 0, H.pos.z - Math.sin(H.yaw) * s); collide(c.pos, .15); c.hopp = sofort ? null : { t: 0, y0: RUECKEN, vx: H.pos.x, vz: H.pos.z }; } else if (e.koffer) { c.pos.x += .7; c.hopp = null; } if (e.jagt && falter.visible) falter.weg = true; }
const RUECKEN = 1.29; // Kruppe hinter der Satteldecke
// Liefert main.js das Ziel der Katze oder null: dann läuft sie Merle nach
function katze(c, dt) {
  const pl = G.player; c.warte ??= zuf(8, 16) + (milo(c) ? 0 : 5); let e = c.eigen; if (!e) { if (G.busy || G.mini || G.auto || G.titleOn || c.pet > 0 || c.sp > .1 || Math.abs(pl.speed) > 2 || pl.mode === 'ride' || G.rain > .2 || (c.warte -= dt) > 0) return null; c.warte = zuf(5, 12); const k = eins(milo(c) ? ['kuchen', 'falter', 'sonne', 'pferd', 'koffer', 'koffer', 'strecken', 'falter'] : ['sonne', 'putzen', 'pferd', 'pferd', 'koffer', 'muehle', 'strecken', 'falter']); e = IDEEN[k](c); if (!e) { c.warte = 1.2; return null; } e.art = k; c.eigen = e; }
  if (e.lx !== undefined && Math.hypot(c.pos.x - e.lx, c.pos.z - e.lz) > .6) { c.eigen = c.hopp = null; c.model.zwang = null; return null; } // eine Szene hat sie woanders hingesetzt
  if (weg(c.pos, pl.pos) > (e.hoch || e.koffer ? 15 : 11) || pl.mode === 'ride' || !c.here || G.rain > .2 || (e.hoch && (G.mini || !pferdRuht())) || G.horse.call) { genug(c); return null; } if (c.pet > 0) return e;
  if (e.jagt) { e.x = falter.position.x; e.z = falter.position.z; e.nah = .25; if (weg(c.pos, falter.position) < .6 && !c.hopp && Math.random() < dt * 2.2) { c.hopp = { t: 0, y0: 0, h: zuf(.3, .5) }; hoer('pfote', c.pos, 1.4); } if (!falter.visible) { genug(c); return null; } }
  if (e.wer) { e.x = e.wer.pos.x - Math.sin(e.wer.yaw) * .9; e.z = e.wer.pos.z - Math.cos(e.wer.yaw) * .9; e.nah = .5; if (!e.wer.here || !e.wer.leben?.ding) { genug(c); return null; } }
  const am = Math.hypot(e.x - c.pos.x, e.z - c.pos.z) < .28; if (am && !e.am && !e.jagt && !e.wer) { e.am = true; e.seit = 0; if (e.hoch) { e.oben = true; c.hopp = { t: 0, y0: 0, y1: RUECKEN, vx: c.pos.x, vz: c.pos.z, dauer: .5 }; hoer('pfote', c.pos, 1.6); setTimeout(() => { if (c.eigen === e) { dieb().flick?.fill(1); dieb().schnauben?.(); einmal('pferd' + c.kind, milo(c) ? 'Milo hat jetzt ein Pferd. Sólfaxi hat jetzt einen Milo.' : 'Momo sitzt auf Sólfaxi. Endlich Übersicht.'); } }, 700); } if (e.koffer) { c.pos.set(koffer.position.x, 0, koffer.position.z); e.lx = c.pos.x; e.lz = c.pos.z; einmal('koffer' + c.kind, milo(c) ? 'Milo passt noch genau in den Koffer. Fast.' : 'Momo bewacht den Koffer. Falls ihr wieder auszieht.'); } }
  if (e.am) { e.seit += dt; c.model.zwang = e.dann && e.seit > (e.nach || 6) ? e.dann : e.haltung; } else { c.model.zwang = null; if ((e.weg = (e.weg || 0) + dt) > 7 && !e.jagt && !e.wer) { genug(c); return null; } } if ((e.t -= dt) < 0) { genug(c); return null; }
  return e;
}
// Höhe und Platz einer Katze, die springt oder oben sitzt; main.js setzt sie danach hin
function katzenPlatz(c, o, dt) {
  const e = c.eigen, H = G.horse; if (e?.oben) { c.pos.x = H.pos.x - Math.sin(H.yaw) * .47; c.pos.z = H.pos.z - Math.cos(H.yaw) * .47; c.yaw = H.yaw + (milo(c) ? .5 : -.35); o.set(c.pos.x, H.pos.y + RUECKEN, c.pos.z); } else { o.set(c.pos.x, ground(c.pos.x, c.pos.z), c.pos.z); if (e?.koffer && e.am) { o.y += .235; c.yaw = koffer.rotation.y; } if (e?.blick !== undefined && e.am) c.yaw += angDiff(c.yaw, e.blick) * Math.min(1, dt * 4); }
  if (e) { e.lx = c.pos.x; e.lz = c.pos.z; } const h = c.hopp; if (!h) return; h.t += dt / (h.dauer || .42); const t = Math.min(1, h.t); if (h.vx !== undefined) { o.x = lerp(h.vx, o.x, t); o.z = lerp(h.vz, o.z, t); } if (h.y1) o.y = lerp(ground(h.vx, h.vz), o.y, 1 - (1 - t) ** 2) + Math.sin(PI * t) * .22; else o.y += h.y0 * (1 - t * t) + Math.sin(PI * t) * (h.h || .1); if (t >= 1) { c.hopp = null; hoer('pfote', c.pos, 1.5); }
}
function falterFlug(dt) {
  falterFrei -= dt; if (!falter.visible) return; const F = falter, t = F.t += dt, pl = G.player; if (F.weg || t > 13) { F.position.y += dt * 1.6; F.position.x += dt * .8; if (F.position.y > pl.pos.y + 6 || t > 24) { F.visible = F.weg = false; F.auf = null; falterFrei = zuf(60, 110); } }
  else { if (!F.auf && t > 7 && Math.random() < dt * .4) F.auf = pferdRuht() && weg(G.horse.pos, F.position) < 7 ? 'solfaxi' : eins(['merle', 'momo']); const a = t * 1.15; let x = F.m.x + Math.sin(a) * 1.25 + Math.sin(t * 2.7) * .3, y = pl.pos.y + .62 + Math.sin(t * 3.1) * .24, z = F.m.z + Math.cos(a * 1.1) * 1.1; if (F.auf) { const p = kopf(F.auf, v1); if (p) { x = p.x; y = p.y - (F.auf === 'solfaxi' ? .22 : F.auf === 'momo' ? .24 : .3); z = p.z; } if (F.auf && weg(F.position, { x, z }) < .12) { F.sitzt = (F.sitzt || 0) + dt; if (F.sitzt > 2.6) { if (F.auf === 'solfaxi') { dieb().schnauben?.(); audio.play('snort'); sprich('solfaxi:Hatschi.'); } else if (F.auf === 'momo') sprich('milo:…?'); else G.puff(v1.set(x, y, z), '#ffd257', 5, true); F.weg = true; F.sitzt = 0; } } }
    const k = 1 - Math.exp(-dt * (F.auf ? 3 : 4)); v2.set(x, y, z).sub(F.position).multiplyScalar(k); F.position.add(v2); if (v2.lengthSq() > 1e-6) F.rotation.y = Math.atan2(v2.x, v2.z); }
  const fl = F.sitzt ? .7 + .5 * Math.sin(t * 4) : Math.sin(t * 26) * .95 + .15; F.l.rotation.z = fl; F.r.rotation.z = -fl;
}
// Streicheln: Jede Katze antwortet auf ihre Art, je nach Laune und danach, wie oft Merle schon da war. Liefert { text, dauer, ton }
const STREICHELN = { momo: ['Momo tut, als wäre das ihre Idee gewesen', 'Momo prüft deine Hand. Bestanden, knapp', 'Momo schnurrt, als wäre nichts gewesen', 'Momo dreht sich weg. Und hält das andere Ohr hin', 'Momo legt dir eine Pfote aufs Knie. Das ist ein Vertrag'], milo: ['Milo wirft sich gegen dich. Mit Anlauf', 'Milo prüft, ob deine Hand essbar ist', 'Milo schnurrt so laut, dass er sich selbst erschreckt', 'Milo hat Kuchenkrümel im Schnurrbart. Keine Fragen', 'Milo vergisst mitten im Schnurren, was er wollte'] };
function streicheln(c) { const s = c.streich = (c.streich ?? Math.random() * 5 | 0) + 1, e = c.eigen; let text = STREICHELN[c.kind][s % 5]; if (e?.oben) text = milo(c) ? 'Milo schnurrt. Sólfaxi hält still und zählt bis zehn' : 'Momo nimmt oben Audienzen entgegen'; else if (e?.koffer) text = milo(c) ? 'Milo rührt sich nicht. Der Koffer könnte weg sein' : 'Momo erlaubt eine Hand. Nicht zwei'; else if (e?.dann === 'schlaf' && e.seit > e.nach) text = milo(c) ? 'Milo blinzelt mit einem Auge. Das andere schläft weiter' : 'Momo seufzt im Schlaf und rückt näher'; if (e) e.t = Math.max(e.t, 5); return { text, hoehe: e?.oben ? 1.75 : .5, zeigt: s % 2 === 0 || !!e?.am }; }

// --- Sólfaxi: grüßt, stupst, schmollt und klaut
const BEUTE = { jule: ['Jules Kochlöffel', 'loeffel', 'Mein Kochlöffel! Der ist ja … feucht.'], lemar: ['Lemars Müsliriegel', 'riegel', 'Mein Riegel! War der vorher auch schon gebissen?'], quast: ['Herrn Quasts Notizbuch', 'buch', 'Mein Notizbuch! Seite drei fehlt. War ohnehin die schwächste.'], vicky: ['Vickys Handschuh', 'handschuh', 'Mein Handschuh. Ich frage nicht. Danke.'], fiete: ['Fietes Butterbrot', 'brot', 'Mien Bodderbroot. Na, he hett tominnst nich de Gurk nahmen.'], adler: ['Frau Adlers Klemmbrett', 'buch', 'Mein Klemmbrett. Mit Zahnabdruck. Ich hefte es ab.'], merle: ['deinen Müsliriegel', 'riegel', ''] };
const DINGE = { loeffel: b => b.color('#b98a55').cyl(0, 0, 0, .011, .3, .011, 7).ball(0, .17, 0, .035, .045, .014), riegel: b => b.color('#c8375d').rbox(0, 0, 0, .05, .16, .025, 0, 0, 0, .01).color('#eeb244').box(0, 0, 0, .052, .05, .027), buch: b => b.color('#2f6f73').rbox(0, 0, 0, .15, .2, .03, 0, 0, 0, .01).color('#fff8ea').box(.008, 0, 0, .14, .185, .022), handschuh: b => b.color('#30365c').ball(0, 0, 0, .05, .065, .022).box(0, -.08, 0, .07, .07, .03).ball(.045, .02, 0, .016, .035, .014).ball(-.02, .07, 0, .015, .035, .014).ball(.012, .075, 0, .015, .035, .014), brot: b => b.color('#c98f4a').rbox(0, 0, 0, .15, .12, .05, 0, 0, 0, .02).color('#fdf3dc').box(0, 0, 0, .14, .115, .018) };
const VERSTECK = [[12.15, 3.4, .98, 'Am Brunnenrand. Er wollte es wohl waschen.'], [3.4, -1.5, .56, 'Auf der Bank. Ordentlich hingelegt. Unheimlich.'], [7.8, -5.3, .06, 'Unter dem Schwarzen Brett. Als Fundsache.'], [0, 3.4, .56, 'Auf der Bank am Herzbaum. Angesabbert, aber ganz.'], [22.6, 1.1, .06, 'Hinter der Laterne. Sein Versteck ist nicht sehr gut.'], [30.2, -10.4, .06, 'Neben dem Trog. Der Fall ist gelöst.']];
let beute = null, beuteT = zuf(50, 90), dankbar = null; const Hz = { fern: 0, still: 0, stups: 12, blick: 0, gruss: 0 };
const dank = n => { if (dankbar?.id !== n.id) return null; const t = dankbar.text; dankbar = null; return t; };
function klaue() {
  const H = G.horse, l = Object.values(G.npcs).filter(n => n.here && BEUTE[n.id] && !n.mount && weg(n.pos, H.pos) < 6.5 && G.state.met[n.id]), id = l.length ? eins(l).id : weg(H.pos, G.player.pos) < 3 ? 'merle' : null; if (!id) return false; const [name, art] = BEUTE[id], m = DINGE[art](new Builder()).mesh(); m.scale.setScalar(1.25); G.scene.add(m); beute = { id, name, m, maul: true, t: 0 }; audio.play('snort'); dieb().flick?.fill(1); ui.toast(id === 'merle' ? 'Sólfaxi hat deinen Müsliriegel. Er schaut in die Ferne.' : `Sólfaxi hat ${name} im Maul. Er tut unschuldig.`); if (id !== 'merle' && G.npcs[id]) laune(G.npcs[id], 'ueberrascht', 3); return true;
}
function beuteWeg() { if (!beute) return; beute.m.removeFromParent(); beute.m.geometry.dispose(); beute = null; beuteT = zuf(110, 190); }
function gefunden(t) { const fl = G.state.flags; fl.leben_beute = (fl.leben_beute || 0) + 1; audio.play('star'); ui.toast(t); G.puff(v1.copy(beute.m.position), '#ffd257', 6, true); if (beute.id !== 'merle') { dankbar = { id: beute.id, text: BEUTE[beute.id][2] }; ruheT = Math.min(ruheT, 2.5); } beuteWeg(); }
function pferd(dt) {
  const H = G.horse, h = H.model, pl = G.player, st = G.state.horse, d = weg(H.pos, pl.pos), ruhig = pferdRuht() && !G.busy && !G.mini, nacht = G.state.phase === 3, k = Math.atan2(pl.pos.x - H.pos.x, pl.pos.z - H.pos.z), a = angDiff(H.yaw, k); let blick = 0; const muffig = st.clean < .32 || st.food < .25; // schmutzig oder hungrig: beleidigt
  if (ruhig && d < 11) blick = muffig && d < 4 ? -Math.sign(a || 1) * .9 : clamp(a, -1.2, 1.2); if (!G.titleOn) h.look = Hz.blick = damp(Hz.blick, blick, 2.6, dt);
  if (h.mood === 'froh' && Hz.froh > 0 && (Hz.froh -= dt) <= 0) h.mood = null; if (!ruhig) { Hz.still = 0; if (beute?.maul && (pl.mode === 'ride' || G.mini)) beuteWeg(); } if (H.call) { Hz.fern = 0; }
  // Begrüßung, wenn Merle lange weg war
  if (d > 30) Hz.fern += dt; else if (ruhig && d < 13 && Hz.fern > 12 && sieht(H.pos.x, H.pos.z)) { Hz.fern = 0; if (nacht || istZiel('horse') && st.trust < .15) audio.play('snort'); else { audio.play('neigh'); if (!h.mood) { h.mood = 'froh'; Hz.froh = 5; } if (st.trust > .3) sprich(eins(['solfaxi:Hühühü!', 'solfaxi:Brrrmm.', 'solfaxi:Hü?'])); } }
  if (ruhig && d < 2.7 && Math.abs(pl.speed) < .2) Hz.still += dt; else if (d > 3.4) Hz.still = 0; Hz.stups -= dt;
  // Stups: Merle steht lange da oder dreht ihm den Rücken zu
  if (ruhig && Hz.still > 4.5 && Hz.stups < 0 && !istZiel('horse') && d > .9) { Hz.stups = zuf(26, 45); Hz.still = 0; if (muffig) { h.schnauben?.(); audio.play('snort'); sprich(eins(['solfaxi:Pfff.', 'solfaxi:Hmpf.'])); einmal('muffig', 'Sólfaxi schmollt. Eine Bürste könnte helfen. Oder zwei.'); }
    else if (Math.abs(a) < 1.5) { stoss = .32; stossA = k; h.schnauben?.(); audio.play('snort'); const weit = Math.abs(angDiff(pl.yaw, k)) < 1.2; sprich(weit ? eins(['merle:Hey! … Ja, ich bin noch da.', 'merle:Uff. Ich hab dich auch lieb.']) : eins(['merle:Das ist meine Schulter.', 'merle:Nein, da ist nichts drin. Ehrlich.']), 1); if (st.trust > .5) G.puff(v1.set(H.pos.x + Math.sin(H.yaw) * .9, H.pos.y + 1.9, H.pos.z + Math.cos(H.yaw) * .9), '#ff7fa6', 2, true); }
    else { h.schnauben?.(); audio.play('snort'); } }
  if (stoss > 0 && ruhig) { const s = Math.min(stoss, dt * 1.1); stoss -= s; pl.pos.x += Math.sin(stossA) * s; pl.pos.z += Math.cos(stossA) * s; collide(pl.pos, .35); }
  // Beute: erst im Maul, dann irgendwo auf dem Hof
  if (!beute) { if (f('kannReiten') && ruhig && !nacht && G.rain < .15 && G.state.ch > 0 && !STILL.has(schrittId()) && !istZiel('horse') && d < 12 && d > 1.5 && (beuteT -= dt) < 0 && sieht(H.pos.x, H.pos.z)) { if (!klaue()) beuteT = 6; } return; }
  beute.t += dt; if (beute.maul) { h.head.updateWorldMatrix(true, false); h.head.getWorldPosition(v1); h.head.getWorldDirection(v2); const w = h.head.getWorldQuaternion(q1), o = v2.set(0, -.25, .27).applyQuaternion(w); beute.m.position.copy(v1).add(o); beute.m.quaternion.copy(w).multiply(QUER); if (beute.t > 1.5 && beute.t < 60 && ruhig && d < 1.9 && Math.abs(a) < 1.35) return gefunden(beute.id === 'merle' ? 'Er gibt ihn zurück. Also das Papier.' : `Er gibt ${beute.name} her. Nass, aber ganz.`); if (beute.t > 14 && (d > 20 || !sieht(H.pos.x, H.pos.z))) { const v = eins(VERSTECK.filter(v => !sieht(v[0], v[1]) && Math.hypot(v[0] - pl.pos.x, v[1] - pl.pos.z) > 7)); if (!v || beute.id === 'merle') return beute.id === 'merle' ? beuteWeg() : undefined; beute.maul = false; beute.v = v; beute.m.position.set(v[0], ground(v[0], v[1]) + v[2], v[1]); beute.m.rotation.set(-PI / 2, 0, zuf(0, 6)); } }
  else { if (Math.random() < dt * 1.4 && weg(beute.m.position, pl.pos) < 22) G.puff(v1.copy(beute.m.position), '#ffe9a0', 1, true); if (!G.busy && !G.mini && pl.mode !== 'ride' && weg(beute.m.position, pl.pos) < 2.1) gefunden(`${beute.name}! ${beute.v[3]}`); }
}
let stoss = 0, stossA = 0; const q1 = new THREE.Quaternion(), QUER = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), PI / 2);

// --- Hufe und Pfoten in der Nähe: jeder Schritt klingt dort, wo er ist
function schritte(dt) {
  const H = G.horse; if (G.player.mode !== 'ride' && H.speed > .5 && !H.y) { schritte.h = (schritte.h || 0) - dt * (2.2 + H.speed * .55); if (schritte.h < 0) { schritte.h = 1; hoer('hoof', H.pos, .5 + H.speed * .04, 40); } }
  for (const n of Object.values(G.npcs)) if (n.here && n.mount && n.speed > .5) { n.hufT = (n.hufT || 0) - dt * (2.2 + n.speed * .55); if (n.hufT < 0) { n.hufT = 1; hoer('hoof', n.pos, .4 + n.speed * .03, 24); } }
  for (const c of G.cats) if (c.sp > 1.4 && c.model.root.visible && !(G.player.mode === 'ride')) { c.hufT = (c.hufT || 0) - dt * (3 + c.sp * .8); if (c.hufT < 0) { c.hufT = 1; hoer('pfote', c.pos, .55 + c.sp * .06, 9); } }
}

export const leben = {
  an: true, nach, beginne, falterBald() { falterFrei = 0; }, katze, katzenPlatz, streicheln, hoer, sprich, da, IDEEN, AKT, PAARE, RUFE, RUHE: () => { ruheT = 0; }, get beute() { return beute; }, get blase() { return blase; }, klaue, falter, koffer, STILL, WER,
  update(dt) {
    if (G.auto || !this.an) { if (da().length || beute || blase || falter.visible) this.raeumen(); return; } if (G.titleOn) return; for (const n of Object.values(G.npcs)) { if (n.winkT > 0 && (n.winkT -= dt) <= 0) { n.winkT = 0; if (n.pose === 'wave') n.pose = 'stand'; } if (n.lachT > 0 && (n.lachT -= dt) <= 0) { n.lachT = 0; if (n.pose === 'lachen') n.pose = 'stand'; } }
    koffer.visible = f('katzen') === true && (G.state.ch > 0 || G.state.step > 2); schritte(dt); figuren(dt); pferd(dt); falterFlug(dt); if (G.busy || G.menuOpen || G.mini) { if (blase || folge.length) verstumme(); ruheT = Math.max(ruheT, 4); } else { rufen(dt); hofrufe(dt); }
  },
  blasen(dt) { if (blase || folge.length) blasen(dt); },
  raeumen() { for (const n of da()) los(n, true); G.cats.forEach(c => genug(c, true)); verstumme(); beuteWeg(); falter.visible = false; },
  // Eine Szene beginnt: Wer mitspielt oder im Weg stünde, ist sofort wieder da, wo die Geschichte ihn vermutet. Die anderen verschwinden erst, wenn man nicht hinsieht.
  szene(s) { // Versteckte Szenen (schaetze.js) geben ausgeliehene Figuren sofort zurück, sonst fehlen sie hier
    for (const l of entdeckt.leihe?.l || []) { const q = l.n; if (weg(q.pos, { x: l.da[0], z: l.da[1] }) > .2) continue; q.lift = 0; q.fix = false; Object.assign(q, { here: l.here, yaw: l.yaw, home: l.home, pose: l.pose }); q.pos.copy(l.pos); q.snap(); S.mood(l.id, null); }
    verstumme(); for (const n of Object.values(G.npcs)) n.lachT = 0; for (const n of Object.values(G.npcs)) if (n.winkT > 0) { n.winkT = 0; if (n.pose === 'wave') n.pose = 'stand'; } const t = String(s.run), alle = /ALLE|partner|trainer|wer\(|Object\.(values|keys)/.test(t), z = story.target(); for (const n of da()) { const nah = weg(n.pos, G.player.pos) < 7 || z && weg(n.pos, z) < 7; if (alle || nah || new RegExp(`\\b${n.id}\\b`).test(t)) los(n, true); else if (n.leben.gast) n.leben.zu = true; else heim(n); }
    G.cats.forEach((c, i) => { const e = c.eigen; genug(c, true); if (e && weg(c.pos, G.player.pos) > 5) c.snap(i); }); if (beute?.maul && (s.at === 'horse' || /horse|solfaxi|Sólfaxi/.test(t))) beuteWeg(); if (falter.visible) falter.weg = true; stoss = 0; },
  init() {
    schueler.haken.still = () => STILL.has(schrittId()); schueler.haken.ziel = () => story.target(); schueler.haken.anlass = () => { const id = schrittId(); return id === '5:dose_alle' && G.state.phase === 1 ? 'brett' : id === '6:fuenf' ? 'runde' : ['6:fest', '6:vickyende', '6:tanz'].includes(id) ? 'fest' : null; }; G.scene.add(koffer, falter); koffer.position.y = ground(koffer.position.x, koffer.position.z);
    // Die Geschichte greift zu: Ihre Helfer lösen eine Figur zuerst aus dem Hofleben. So muss kein Kapitel davon wissen.
    const vorher = (o, k, fn) => { const alt = o[k]; o[k] = function (...a) { fn(...a); return alt.apply(this, a); }; }, nimm = (zurueck, geliehen) => id => { const n = G.npcs[id]; if (n?.leben) los(n, zurueck, geliehen); }; let plausch = false;
    vorher(S, 'place', nimm(false, true)); vorher(story, 'arrange', () => { for (const n of Object.values(G.npcs)) n.geist = null; }); vorher(S, 'hide', nimm(false)); vorher(S, 'walk', nimm(true)); vorher(S, 'follow', nimm(true)); vorher(S, 'say', id => { if (!plausch) nimm(true)(id); });
    vorher(S, 'cam', (von, zu) => { if (von) for (const n of da()) { const dx = zu[0] - von[0], dz = zu[2] - von[2], q = clamp(((n.pos.x - von[0]) * dx + (n.pos.z - von[2]) * dz) / (dx * dx + dz * dz || 1)); if (Math.hypot(n.pos.x - von[0] - dx * q, n.pos.z - von[2] - dz * q) < 1.3) los(n, true); } }); // niemand steht vor der Linse
    vorher(S, 'mini', name => { verstumme(); if (name !== 'pflege') for (const n of da()) los(n, true); G.cats.forEach(c => genug(c, true)); });
    const run = story.run; story.run = function () { const s = story.step(); if (G.idle() && s && !G.auto) leben.szene(s); return run.call(story); };
    // Wer gerade etwas tut, erzählt beim ersten Ansprechen davon
    const chat = story.chat; story.chat = async function (id) { const a = G.npcs[id]?.leben?.akt, k = id + a?.n; verstumme(); plausch = true; try { if (!a?.plausch || gesagt.has(k) || !G.idle()) return await chat.call(story, id); gesagt.add(k); ui.hud(false); G.faceEachOther(id); try { await G.hold(async () => { for (const z of a.plausch) { const i = z.indexOf(':'); await S.say(z.slice(0, i), z.slice(i + 1)); } }); } finally { G.shot = null; ui.hud(true); } } finally { plausch = false; ruheT = 12; } };
  },
};
