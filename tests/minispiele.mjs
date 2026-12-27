// Ein Bot spielt die Minispiele wirklich: node tests/minispiele.mjs [name] [Läufe des ungeschickten Bots, sonst 3]
// Namen: aufnahme training turnier toelt rennen ruhe suche tanz pflege (springen = alle drei Parcours). Ohne Namen laufen zwei Browser nebeneinander.
// Verlangt: Der gute Bot schafft alles beim ersten Mal; der ungeschickte schafft mit drei Hilfen jedes Spiel. Erfolg: "MINISPIELE OK".
import { open } from './lib.mjs'; import { install, SPIELE } from './bot.mjs';
const only = process.argv[2], runs = +(process.argv[3] ?? 3), names = Object.keys(SPIELE).filter(n => !only || only.split(',').includes(n) || only === 'springen' && SPIELE[n][0] === 'springen'); let bad = 0; if (!names.length) { console.log('Unbekannt: ' + only); process.exit(1); }
const MIN = { aufnahme: 10, training: 14, turnier: 20, toelt: 15, rennen: 40 }; // kürzer wäre ein Zeichen, dass etwas übersprungen wurde
async function lane(list) {
  if (!list.length) return; const g = await open(); await install(g.page); const play = (n, help, stufe, seed) => g.page.evaluate(async ([name, o, help, stufe, seed]) => { await B.start(name, o, help, stufe, seed); const r = await B.run(200); return { ...r, h: G.state.horse.clean, ...B.stop() }; }, [...SPIELE[n], help, stufe, seed]);
  const clean = r => r.res && !r.res.err && !r.left && !r.mini && r.busy === 1, short = r => r.res ? r.res.err || `${r.res.ok ? 'geschafft' : 'nicht geschafft'} ${r.res.medal || '-'} ${r.res.faults !== undefined ? r.res.faults + ' Abwürfe ' : ''}${r.res.place ? 'Platz ' + r.res.place + ' ' : ''}Wert ${r.res.score.toFixed(2)} in ${(r.res.time ?? r.t).toFixed(0)} s` : 'kein Ende nach ' + r.t + ' s, bei ' + r.i;
  for (const n of list) {
    const r = await play(n, 0, 'gut', 1), ok = clean(r) && r.res.ok && (r.res.time ?? 99) >= (MIN[n] || 0) && (n !== 'pflege' || r.h > .6); if (!ok) bad++; const out = [`${ok ? 'ok   ' : 'FEHLT'} ${n}: ${short(r)}${ok ? '' : ' ' + JSON.stringify(r)}`];
    if (!['suche', 'pflege'].includes(n)) for (const help of [0, 1, 2, 3]) { let won = 0; const l = []; for (let s = 1; s <= runs; s++) { const u = await play(n, help, 'ungeschickt', s * 13 + help); if (!clean(u)) { bad++; out.push('FEHLT Aufräumen: ' + JSON.stringify(u)); } if (u.res?.ok) won++; l.push(short(u)); } out.push(`      ungeschickt, Hilfe ${help}: ${won} von ${runs}  (${l.join('; ')})`); if (help === 3 && won < runs) { bad++; out.push('FEHLT auch mit drei Hilfen nicht sicher schaffbar'); } if (help && won === runs) break; }
    console.log(out.join('\n'));
  }
  const err = g.errors.filter(e => !/404/.test(e)); if (err.length) { bad++; console.log('KONSOLE\n' + [...new Set(err)].join('\n')); } await g.close();
}
const half = names.length > 2 ? [names.filter((_, k) => k % 2 === 0), names.filter((_, k) => k % 2)] : [names]; await Promise.all(half.map(lane));
console.log(bad ? 'MINISPIELE FEHLERHAFT' : 'MINISPIELE OK'); process.exit(bad ? 1 : 0);
