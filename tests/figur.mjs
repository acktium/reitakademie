// Figurenstudio ohne Fenster. PW=… node tests/figur.mjs <ausgabe.png> <auftrag.json>   (Aufbau des Auftrags: Kommentar in tests/figur.html)
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), T = { html: 'text/html', js: 'text/javascript', glb: 'model/gltf-binary' }, [, , aus, auf] = process.argv;
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const { chromium } = await import(pathToFileURL(process.env.PW).href), b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
let ok = true; try {
  const p = await b.newPage(); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log(m.type(), m.text()); }); p.on('pageerror', e => { ok = false; console.log('FEHLER', e.stack || e); });
  await p.goto(`http://127.0.0.1:${srv.address().port}/tests/figur.html`); await p.waitForFunction(() => window.bereit, null, { timeout: 20000 });
  for (const i of await p.evaluate(a => window.zeig(a), JSON.parse(fs.readFileSync(auf, 'utf8')))) console.log(JSON.stringify(i));
  const u = await p.evaluate(() => document.getElementById('c').toDataURL('image/png')); fs.writeFileSync(aus, Buffer.from(u.split(',')[1], 'base64'));
} catch (e) { ok = false; console.log('FEHLER', e.message); } finally { await b.close(); srv.close(); }
console.log(ok ? 'FIGUR OK' : 'FIGUR FEHLER'); process.exit(ok ? 0 : 1);
