# Jules Rohmodell ausbessern: graue Spitze am Hinterkopf glätten, blasses und graues Haar kupferrot färben.
# blender -b --factory-startup -P werkzeuge/jule_haar.py -- original.glb ziel.glb
import bpy, sys, json, struct, os, tempfile
import numpy as np
src, ziel = sys.argv[sys.argv.index('--') + 1:][:2]; b = open(src, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + n]); B = bytearray(b[28 + n:])
P = J['meshes'][0]['primitives'][0]
def feld(i):
    a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; t = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}[a['componentType']]; k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]; assert 'byteStride' not in v or v['byteStride'] == k * t().itemsize
    o = v.get('byteOffset', 0) + a.get('byteOffset', 0); return np.frombuffer(B, t, a['count'] * k, o).reshape(-1, k).copy(), o
pos, po = feld(P['attributes']['POSITION']); nor, no = feld(P['attributes']['NORMAL']); uv, _ = feld(P['attributes']['TEXCOORD_0']); F = feld(P['indices'])[0].reshape(-1, 3).astype(int)
hi, lo = pos.max(0), pos.min(0); H = hi[1] - lo[1]; px = .36 * H / 780; cx, cz = (hi[0] + lo[0]) / 2, (hi[2] + lo[2]) / 2
hoch = lambda p: 390 + (p[..., 1] - (hi[1] - .13 * H)) / -px   # Bildzeile der Kopfansicht: 110 Scheitel, 300 Brauen, 385 Ohrmitte
vor, seit = lambda p: (p[..., 0] - cx) / px, lambda p: (p[..., 2] - cz) / px
# Spitze: weit abstehende Punkte rechts hinten mit den Nachbarn glätten
u, inv = np.unique(np.round(pos, 6), axis=0, return_inverse=True); inv = inv.ravel(); G = inv[F]; q = u.astype(float).copy(); E = np.concatenate([G[:, [0, 1]], G[:, [1, 2]], G[:, [2, 0]]]); E = np.concatenate([E, E[:, ::-1]])
kand = (np.abs(hoch(q) - 248) < 45) & (vor(q) < -60); s = 1 if seit(q)[kand].max() > -seit(q)[kand].min() else -1; r = np.hypot(vor(q) + 100, seit(q)); r[~kand] = 0; tip = q[r.argmax()]; d = np.linalg.norm(q - tip, axis=1); w = np.clip(1.5 - d / (.055 * H), 0, 1)[:, None]; print('SPITZE', tip, 'Punkte', int((w > 0).sum()))
for _ in range(80):
    m = np.zeros_like(q); c = np.zeros(len(q)); np.add.at(m, E[:, 0], q[E[:, 1]]); np.add.at(c, E[:, 0], 1); q += w * .7 * (m / np.maximum(c, 1)[:, None] - q)
neu = q[inv]; fn = np.cross(q[G[:, 1]] - q[G[:, 0]], q[G[:, 2]] - q[G[:, 0]]); vn = np.zeros_like(q)
for k in range(3): np.add.at(vn, G[:, k], fn)
vn /= np.maximum(np.linalg.norm(vn, axis=1), 1e-12)[:, None]; an = (w[inv] > 0).ravel(); pos[an] = neu[an]; nor[an] = vn[inv][an]
B[po:po + pos.nbytes] = pos.astype(np.float32).tobytes(); B[no:no + nor.nbytes] = nor.astype(np.float32).tobytes()
# Farbe: Lage jedes Texels am Kopf bestimmen, Haarbereich auf Kupfer ziehen und die Strähnen behalten
mat = J['materials'][P['material']]['pbrMetallicRoughness']; bi = J['textures'][mat['baseColorTexture']['index']]['source']; bv = J['images'][bi]['bufferView']; v = J['bufferViews'][bv]; tmp = os.path.join(tempfile.mkdtemp(), 'f.jpg'); open(tmp, 'wb').write(B[v['byteOffset']:v['byteOffset'] + v['byteLength']])
im = bpy.data.images.load(tmp); W, h = im.size; A = np.empty(W * h * 4, np.float32); im.pixels.foreach_get(A); A = A.reshape(h, W, 4)
lage = np.full((h, W, 3), np.nan, np.float32)
for t in F[(hoch(pos[F]) < 540).all(1)]:
    a = np.c_[uv[t, 0] * W - .5, (1 - uv[t, 1]) * h - .5]; x0, y0 = np.floor(a.min(0)).astype(int) - 2; x1, y1 = np.ceil(a.max(0)).astype(int) + 3; x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, W), min(y1, h); D = (a[1, 0] - a[0, 0]) * (a[2, 1] - a[0, 1]) - (a[2, 0] - a[0, 0]) * (a[1, 1] - a[0, 1])
    if abs(D) < 1e-9 or x1 <= x0 or y1 <= y0: continue
    X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)); l1 = ((X - a[0, 0]) * (a[2, 1] - a[0, 1]) - (a[2, 0] - a[0, 0]) * (Y - a[0, 1])) / D; l2 = ((a[1, 0] - a[0, 0]) * (Y - a[0, 1]) - (X - a[0, 0]) * (a[1, 1] - a[0, 1])) / D; l0 = 1 - l1 - l2; rand = 2 / max(np.sqrt(abs(D)), 2); ok = (np.minimum(np.minimum(l0, l1), l2) > -rand); T = lage[y0:y1, x0:x1]; innen = np.minimum(np.minimum(l0, l1), l2) >= 0; ok &= innen | np.isnan(T[..., 0]); T[ok] = (l0[..., None] * pos[t[0]] + l1[..., None] * pos[t[1]] + l2[..., None] * pos[t[2]])[ok]
st = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
y, x, z = hoch(lage), vor(lage), np.abs(seit(lage)); m = np.maximum(st(340, 315, y) * st(45, 10, x), st(-74, -90, x) * st(545, 500, y)); m = np.maximum(m, st(205, 175, y)); ohr = np.hypot((x + 40) / 40, (y - 400) / 58); m = np.maximum(m, st(.9, 1.02, ohr) * np.maximum(st(-50, -60, x) * st(600, 560, y), st(-10, -30, x) * st(385, 360, y))); m = np.maximum(m, st(85, 115, z) * st(310, 280, y)); nacken = st(405, 430, y) * st(95, 75, z); m = np.nan_to_num(m * (1 - nacken))
lum = A[..., :3] @ np.array([.3, .59, .11], np.float32); hsat = A[..., :3].max(-1) - A[..., :3].min(-1); k = (m > .9); vorbild = (y < 260) & (y > 150) & (x > 60) & (hsat > .3); kupfer = np.median(A[vorbild][:, :3], 0); lk = lum[vorbild].mean(); print('KUPFER', kupfer, 'Texel', int(k.sum()))
import itertools
def weich(q, r):
    c = np.cumsum(np.pad(q, ((r + 1, r), (0, 0)), 'edge'), 0); q = (c[2 * r + 1:] - c[:-2 * r - 1]) / (2 * r + 1); c = np.cumsum(np.pad(q, ((0, 0), (r + 1, r)), 'edge'), 1); return (c[:, 2 * r + 1:] - c[:, :-2 * r - 1]) / (2 * r + 1)
mw = (m > .02).astype(np.float64); basis = weich(lum * mw, 24) / np.maximum(weich(mw, 24), 1e-3); fein = np.clip(lum - basis, -.16, .16); neuf = kupfer * np.clip(1 + 1.05 * fein / lk + .16 * (basis - lum[k].mean()), .45, 1.5)[..., None]
A[..., :3] = np.clip(A[..., :3] * (1 - m[..., None]) + neuf * m[..., None], 0, 1); im.pixels.foreach_set(A.astype(np.float32).ravel()); im.filepath_raw = tmp; im.file_format = 'JPEG'; bpy.context.scene.render.image_settings.quality = 92; im.save(quality=92); neu = open(tmp, 'rb').read()
teile, o = [], 0
for i, vv in enumerate(J['bufferViews']):
    dd = neu if i == bv else bytes(B[vv.get('byteOffset', 0):vv.get('byteOffset', 0) + vv['byteLength']]); vv['byteOffset'], vv['byteLength'] = o, len(dd); dd += b'\0' * (-len(dd) % 4); teile.append(dd); o += len(dd)
dat = b''.join(teile); J['buffers'][0]['byteLength'] = len(dat); js = json.dumps(J, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(ziel, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(dat)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(dat), b'BIN\0') + dat); print('FERTIG', ziel)
