// Gemeinsame Testhelfer: kleiner Webserver und unsichtbarer Browser.
// Einrichten: npm i playwright-core (irgendwo) und PW=<Ordner>/node_modules/playwright-core/index.mjs setzen. Nutzt das installierte Chrome.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(process.env.STAND || path.dirname(fileURLToPath(import.meta.url)) + '/..'), T = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', webmanifest: 'application/json', glb: 'model/gltf-binary', png: 'image/png' };
export async function open({ w = 390, h = 844, touch = true, query = '?test', warten = true, punkte = 1 } = {}) {
  const { chromium } = await import(pathToFileURL(process.env.PW).href);
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${srv.address().port}/`;
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] }), ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, deviceScaleFactor: punkte }), page = await ctx.newPage(), errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', e => errors.push(String(e.stack || e))); if (warten) { await page.goto(url + query); await page.waitForFunction(() => window.G?.ready, null, { timeout: 60000 }); }
  return { page, ctx, errors, url, close: async () => { await b.close(); srv.close(); } };
}
