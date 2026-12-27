# Sólfaxi: aus dem Rohmodell wird das Spielpferd (Skelett, Gewichte, Masken, nahe und ferne Fassung).
# blender -b --factory-startup -P werkzeuge/pferd.py -- <pferd_roh.glb> <Ausgabeordner> [Zwischenordner für Prüfstände]
# Achsen wie im Spiel: x = links, y = oben, z = vorn. Das Rohmodell steht leicht schräg und dreht den Kopf zur Seite:
# Rumpf gerade richten, Hals zurückdrehen, dann die linke Hälfte spiegeln. So sind beide Augen frei, Beine und Gewichte gleich.
import bpy, bmesh, sys, os, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index('--') + 1:]; QUELLE, ZIEL, ZWISCHEN = a[0], a[1], a[2] if len(a) > 2 else None
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
def ry(w): c, s = np.cos(w), np.sin(w); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def rz(w): c, s = np.cos(w), np.sin(w); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
def lesen(me): v = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3); return np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
def schreiben(me, P): me.vertices.foreach_set('co', np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1).ravel()); me.update()
def flut(P, nb, oben=1.1):   # Schweif: alles, was unterhalb der Rübe mit der Spitze zusammenhängt
    a = int(np.where(P[:, 1] < 1, -P[:, 2], -9).argmax()); da = np.zeros(len(P), bool); da[a] = True; st = [a]
    while st:
        for j in nb[st.pop()]:
            if not da[j] and P[j, 1] < oben: da[j] = True; st.append(j)
    return da
def stand(name):
    if ZWISCHEN: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ZWISCHEN, name + '.blend'), check_existing=False)

# --- 1. Laden, gerade richten
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=QUELLE)
ob = [o for o in bpy.data.objects if o.type == 'MESH'][0]; me = ob.data; ob.name = me.name = 'pferd'
P = lesen(me); P[:, 1] -= P[:, 1].min()
P = P @ ry(np.radians(-16.4)).T; P[:, 0] += .0267 - .002          # Rumpf: Spiegelebene x = 0
d = (P[:, 1] - .66) * .8 + (P[:, 2] - .25) * .6; t = np.clip((d + .025) / .135, 0, 1); t = t * .6 + .4 * smooth(0, 1, t)
Q = P - [0, .8, .309]; w = -np.radians(30.4) * t; c, s = np.cos(w), np.sin(w)   # Hals und Kopf um die Halsmitte zurückdrehen
Q = np.stack([Q[:, 0] * c + Q[:, 2] * s, Q[:, 1], -Q[:, 0] * s + Q[:, 2] * c], 1); r = np.radians(1.2) * t; Q[:, 0], Q[:, 1] = Q[:, 0] * np.cos(r) - Q[:, 1] * np.sin(r), Q[:, 0] * np.sin(r) + Q[:, 1] * np.cos(r)
P = Q + [0, .8, .309]; schreiben(me, P); stand('p1')

# --- 2. Formen: Schweif in die Mitte, Rumpf schlanker, Bauchlinie höher, Beine länger; dann echte Größe
M = 1.885
def formen(P):
    P = P.copy(); x, y, z = P.T
    sw = smooth(-.375, -.44, z) * smooth(.66, .6, y) + smooth(-.375, -.40, z) * smooth(.36, .3, y); sw = np.clip(sw, 0, 1); x -= .034 * sw
    rumpf = smooth(.34, .46, y) * (1 - smooth(.6, .78, y) * smooth(.1, .22, z)) * (1 - sw)
    x *= 1 - .085 * rumpf * smooth(.24, .1, z) - .05 * rumpf * smooth(-.12, -.28, z)
    bauch = smooth(-.34, -.13, z) * smooth(.2, .03, z) * smooth(.56, .39, y) * smooth(.3, .34, y); y += .04 * bauch * (1 + .35 * smooth(.02, -.14, z))
    y[:] = np.where(y < .4, y * 1.065, y + .026)
    P *= M
    q = P - [.0905, 1.6035, .865]; w = np.linalg.norm(q, axis=1); w = smooth(.085, .03, w) * (P[:, 0] > 0); a = -.42 * w; g = 1 + .08 * w; gy = 1 + .24 * w   # Auge etwas größer, innerer Winkel höher: freundlicher Blick
    P[:, 1], P[:, 2] = P[:, 1] + w * ((q[:, 1] * np.cos(a) - q[:, 2] * np.sin(a)) * gy - q[:, 1]), P[:, 2] + w * ((q[:, 1] * np.sin(a) + q[:, 2] * np.cos(a)) * g - q[:, 2])
    return P
P = formen(P); schreiben(me, P)

# --- 3. Linke Hälfte behalten, neue UV, Farbe umbacken, spiegeln
bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(1, 0, 0), dist=.0012, clear_inner=True)
rand = [v for v in bm.verts if v.is_boundary]
for v in rand: v.co.x = 0
los, best = set(bm.verts), []                                       # lose Krümel der anderen Seite entfernen
while los:
    st = [los.pop()]; n = list(st)
    while st:
        for e in st.pop().link_edges:
            for o in e.verts:
                if o in los: los.discard(o); st.append(o); n.append(o)
    if len(n) > len(best): n, best = best, n
    if len(n): bmesh.ops.delete(bm, geom=n, context='VERTS')
print('HÄLFTE', len(bm.verts), 'Rand', len(rand)); bm.to_mesh(me); bm.free(); stand('p2h')
def spiegeln(me):
    b = bmesh.new(); b.from_mesh(me); g = bmesh.ops.duplicate(b, geom=b.verts[:] + b.edges[:] + b.faces[:])['geom']
    for v in [q for q in g if isinstance(q, bmesh.types.BMVert)]: v.co.x *= -1
    bmesh.ops.reverse_faces(b, faces=[q for q in g if isinstance(q, bmesh.types.BMFace)]); bmesh.ops.remove_doubles(b, verts=[v for v in b.verts if abs(v.co.x) < 1e-6], dist=1e-5); b.to_mesh(me); b.free(); me.update()

# Zusatzlocken: decken die Spiegelnaht auf Mähnenkamm, Stirn und Schweif zu und machen das Langhaar links und rechts verschieden.
voll = me.copy(); spiegeln(voll); VP = lesen(voll); baum = BVHTree.FromPolygons([tuple(p) for p in VP], [tuple(p.vertices) for p in voll.polygons])
def aussen(c, d, weit=.6):   # äußerster Treffer von c in Richtung d
    c, d = Vector(c), Vector(d).normalized(); h = baum.ray_cast(c + d * weit, -d, weit); return np.array(h[0] if h[0] else c)
LV, LF, LU = [], [], []
def locke(pfad, mitte, breit, dick, seg=8):
    pfad = np.array(pfad, float); n = len(pfad); o = len(LV)
    for k in range(n):
        u = k / (n - 1); T = pfad[min(k + 1, n - 1)] - pfad[max(k - 1, 0)]; T /= np.linalg.norm(T); N = pfad[k] - mitte(pfad[k]); N -= T * (N @ T); N /= np.linalg.norm(N); B = np.cross(T, N)
        f = (.45 + .55 * min(1, u / .25)) * (1 - max(0, (u - .35) / .65) ** 1.7) + .03
        for j in range(seg): w = 2 * np.pi * j / seg; LV.append(pfad[k] + B * np.cos(w) * breit * f + N * (np.sin(w) * dick * f)); LU.append((u, abs(j / seg * 2 - 1)))
    for k in range(n - 1):
        for j in range(seg): q = (j + 1) % seg; LF.append((o + k * seg + j, o + k * seg + q, o + k * seg + seg + q, o + k * seg + seg + j))
    LF.append(tuple(o + j for j in range(seg))[::-1]); LF.append(tuple(o + (n - 1) * seg + j for j in range(seg)))
rnd = np.random.RandomState(11)
for i in range(11):                                                   # Kamm: abwechselnd nach links und rechts
    z = .17 + .54 * (i + .3 * rnd.rand()) / 10; s = 1 if i % 2 else -1; lang = (.62 + .5 * rnd.rand()) * (1.5 - .35 * z); kamm = aussen((0, 1.0 + .55 * z, z), (0, 1, 0), 1.2); pf = []
    for k in range(8):
        u = k / 7; w = s * (-.22 + 1.45 * lang * u ** .9); zz = z - .10 * u * u + .012 * np.sin(5 * u + i); c = np.array([0, kamm[1] - .13, zz]); tief = .11 * max(0, u - .55) * lang; c[1] -= tief
        p = aussen(c, (np.sin(w), np.cos(w), 0)); v = p - c; pf.append(c + v * (1 + (.013 if k else -.02) / np.linalg.norm(v)))
    for _ in range(2): pf[1:-1] = [(pf[q - 1] + 2 * pf[q] + pf[q + 1]) / 4 + .0015 * (pf[q] - np.array([0, kamm[1] - .13, pf[q][2]])) for q in range(1, 7)]
    locke(pf, lambda p, y=kamm[1] - .13: np.array([0, min(y, p[1]), p[2]]), .05 + .014 * rnd.rand(), .02)
STIRN = np.array([0, 1.66, .74])
for x0, x1, l, b in ((.02, -.022, .93, .05), (-.022, .03, .66, .04)):   # Schopf
    pf = []
    for k in range(8):
        u = k / 7; w = -.45 + 1.72 * l * u; c = STIRN + [x0 + (x1 - x0) * u ** 1.3 + .008 * np.sin(4 * u), 0, 0]; p = aussen(c, (0, np.cos(w), np.sin(w)), .5); v = p - c; pf.append(c + v * (1 + (.013 if k > 1 else -.004 if k else -.045) / np.linalg.norm(v)))
    for _ in range(2): pf[1:-1] = [(pf[q - 1] + 2 * pf[q] + pf[q + 1]) / 4 for q in range(1, 7)]
    locke(pf, lambda p: STIRN * [0, 1, 1] + [p[0], 0, 0], b, .014)
for x0, x1, y1, b in ((0, .03, .62, .042), (.022, -.045, .44, .038), (-.024, .012, .30, .036), (-.03, -.06, .78, .032)):   # Schweif
    pf = []
    for k in range(10):
        u = k / 9; y = 1.262 + (y1 - 1.262) * u; x = x0 * (1 - u) + x1 * u + .013 * np.sin(6 * u + x0 * 90); p = aussen((x, y, -.79), (0, .25 * (1 - u), -1), .4); pf.append(p + [0, 0, -.008 if k else .03])
    for _ in range(3): pf[1:-1] = [(pf[q - 1] + 2 * pf[q] + pf[q + 1]) / 4 for q in range(1, 9)]
    locke(pf, lambda p: p + [0, -.05, .3], b, .018)
LV, LU = np.array(LV), np.array(LU)

# --- 4. Neue UV: vorhandene Inseln der linken Hälfte dichter packen, Locken teilen sich einen Streifen
nh = len(me.vertices); bm = bmesh.new(); bm.from_mesh(me); q0 = bm.loops.layers.uv[0]; q1 = bm.loops.layers.uv.new('neu'); art = bm.faces.layers.int.new('locke')
for f in bm.faces:
    for l in f.loops: l[q1].uv = l[q0].uv
vs = [bm.verts.new((p[0], -p[2], p[1])) for p in LV]; bm.verts.index_update()
for f in LF:
    g = bm.faces.new([vs[i] for i in f]); g[art] = 1; g.smooth = True
    for l, i in zip(g.loops, f): u, v = LU[i]; l[q0].uv = (.735 + .105 * u, .155 + .05 * v); l[q1].uv = (2 + .11 * u, .06 * v)
bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if f[art]]); bm.to_mesh(me); bm.free(); me.uv_layers.active = me.uv_layers['neu']; me.uv_layers['neu'].active_render = True
bpy.context.view_layer.objects.active = ob; ob.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.pack_islands(rotate=True, scale=True, merge_overlap=True, shape_method='CONVEX', margin_method='FRACTION', margin=.0022); bpy.ops.object.mode_set(mode='OBJECT')
stand('p3')

# --- 5. Farbe umbacken (1024) und Maske: R Langhaar, G Zeichnung (128 = neutral), B Maul .5 / Huf 1. Der Aalstrich kommt im Spiel aus dem Shader.
N = 1024
def feld(me):
    me.calc_loop_triangles(); T = np.array([t.vertices[:] for t in me.loop_triangles]); L = np.array([t.loops[:] for t in me.loop_triangles])
    def uv(n): u = np.empty(len(me.loops) * 2); me.uv_layers[n].data.foreach_get('uv', u); return u.reshape(-1, 2)
    return T, uv(me.uv_layers[0].name)[L], uv('neu')[L]
im = [i for i in bpy.data.images if i.name.startswith('Color')][0]; W, H = im.size; px = np.empty(W * H * 4, np.float32); im.pixels.foreach_get(px); px = px.reshape(H, W, 4)[..., :3]
def lies(uv):
    x, y = np.clip(uv[..., 0] * W - .5, 0, W - 1.001), np.clip(uv[..., 1] * H - .5, 0, H - 1.001); i, j = x.astype(int), y.astype(int); a, b = (x - i)[..., None], (y - j)[..., None]
    return (px[j, i] * (1 - a) + px[j, i + 1] * a) * (1 - b) + (px[j + 1, i] * (1 - a) + px[j + 1, i + 1] * a) * b
P = lesen(me); nv = len(P); T, UA, UN = feld(me); lock = np.arange(nv) >= nh
vc = np.zeros((nv, 3)); vc[T.ravel()] = lies(UA).reshape(-1, 3)
def art(c, p):   # Langhaar und graue Flächen an Farbe und Ort erkennen
    mx, mn = c.max(-1), c.min(-1); S = (mx - mn) / np.maximum(mx, .01); y, z = p[..., 1], p[..., 2]
    kopf = smooth(.80, .86, z) * smooth(1.52, 1.46, y); hell_ = (z < -.55) | (y < 1.46) & (z < .16); haar = np.where(hell_, smooth(.50, .40, S), smooth(.6, .48, S)) * smooth(.2, .34, mx) * (1 - kopf) * smooth(.62, .72, np.where(z < -.66 - .07 * (y < .5), 1, y)) * np.where((z > -.6) & (z < 0), 0, 1)
    haar = haar * (1 - smooth(.80, .84, z) * smooth(1.59, 1.565, y) * smooth(.085, .07, abs(p[..., 0])))   # heller Nasenrücken ist kein Langhaar
    return haar, smooth(.62, .42, S) * kopf, smooth(.56, .4, S) * smooth(.135, .1, y)
nb = [set() for _ in range(nv)]
for e in me.edges: i, j = e.vertices; nb[i].add(j); nb[j].add(i)
KI = np.concatenate([[i] * len(n) for i, n in enumerate(nb)]); KJ = np.concatenate([list(n) for n in nb if n]); KN = np.bincount(KI, minlength=nv).astype(float)
def glatt(w, mal, k=.5):
    for _ in range(mal): m = np.stack([np.bincount(KI, w[KJ, c], nv) for c in range(w.shape[1])], 1) / KN[:, None]; w = w * (1 - k) + m * k
    return w
hv = art(vc, P)[0]; hv[flut(P, nb)] = 1; hv = np.clip(glatt(hv[:, None], 3)[:, 0] * 1.5 - .25, 0, 1); hv[lock] = 1
stv = (smooth(.075, .045, abs(P[:, 0])) * smooth(1.2, 1.24, P[:, 1]) * smooth(.2, .15, P[:, 2]) * smooth(-.76, -.72, P[:, 2]) * ~lock)[:, None]; q = np.concatenate([vc * (1 - stv), 1 - stv], 1) * (1 - hv[:, None]); q = glatt(q, 25); fvc = q[:, :3] / np.maximum(q[:, 3:], 1e-3)   # Fellfarbe ohne Aalstrich
hell = vc @ [.3, .59, .11]; hg = np.stack([hell * hv, hv, hell * (1 - hv), 1 - hv], 1); hg = glatt(hg, 14); hellH, hellF = hg[:, 0] / np.maximum(hg[:, 1], .02), hg[:, 2] / np.maximum(hg[:, 3], .02)
bild, mask, wo = np.zeros((N, N, 3)), np.zeros((N, N, 3)), np.zeros((N, N), bool)
for t in range(len(T)):
    q = UN[t] * N - .5; lo, hi = np.floor(q.min(0)).astype(int), np.ceil(q.max(0)).astype(int) + 1; lo, hi = np.maximum(lo, 0), np.minimum(hi, N)
    if (hi <= lo).any(): continue
    X, Y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1])); D = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (q[1, 1] - q[0, 1])
    if abs(D) < 1e-9: continue
    b1 = ((X - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (Y - q[0, 1])) / D; b2 = ((q[1, 0] - q[0, 0]) * (Y - q[0, 1]) - (X - q[0, 0]) * (q[1, 1] - q[0, 1])) / D; b0 = 1 - b1 - b2; e = -1.2 / max(3, np.sqrt(abs(D)))
    ok = (b0 >= e) & (b1 >= e) & (b2 >= e)
    if not ok.any(): continue
    B = np.stack([b0[ok], b1[ok], b2[ok]], 1); c = lies(B @ UA[t]); p = B @ P[T[t]]; J, I = Y[ok], X[ok]
    ist = lock[T[t][0]]; h, m, f = art(c, p) if not ist else (np.ones(len(c)), np.zeros(len(c)), np.zeros(len(c))); h = np.clip(h * .7 + (B @ hv[T[t]]) * .9 - .3, 0, 1)
    st = (smooth(.056, .04, abs(p[:, 0])) * smooth(1.2, 1.24, p[:, 1]) * smooth(.2, .16, p[:, 2]) * smooth(-.75, -.72, p[:, 2]) * (1 - np.clip(B @ hv[T[t]], 0, 1)) * (not ist))[:, None]; c = c * (1 - st) + (B @ fvc[T[t]]) * st
    bo = (smooth(.036, .046, p[:, 1] - 1.6035) * smooth(.12, .09, p[:, 1] - 1.6035) * smooth(.075, .05, abs(p[:, 2] - .865)) * (h < .5) * (p[:, 0] > .02))[:, None] * .85; c = c * (1 - bo) + (B @ fvc[T[t]]) * bo   # Brauenstriche mildern
    if ist: c = c * .5 + .5 * np.array([.93, .83, .68]) * (c.mean(1, keepdims=True) / c.mean())
    g = c @ [.3, .59, .11]; ref = np.where(h > .5, B @ hellH[T[t]], B @ hellF[T[t]]); bild[J, I] = c; mask[J, I] = np.stack([h, np.clip(.5 * g / np.maximum(ref, .03), 0, 1), np.clip(m * .5 + f, 0, 1)], 1); wo[J, I] = True
for _ in range(10):                                                   # Ränder auffüllen
    S, C, Z = np.zeros_like(bild), np.zeros_like(mask), np.zeros((N, N))
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)): w = np.roll(wo, (dy, dx), (0, 1)); S += np.roll(bild, (dy, dx), (0, 1)) * w[..., None]; C += np.roll(mask, (dy, dx), (0, 1)) * w[..., None]; Z += w
    n = ~wo & (Z > 0); bild[n] = S[n] / Z[n][:, None]; mask[n] = C[n] / Z[n][:, None]; wo |= n
bild[~wo] = bild[wo].mean(0)
import tempfile; TMP = ZWISCHEN or tempfile.mkdtemp()
def bildweg(n, A, k=1):
    A = A.reshape(N // k, k, N // k, k, 3).mean((1, 3)); i = bpy.data.images.new(n, N // k, N // k); i.pixels.foreach_set(np.concatenate([A, np.ones((N // k, N // k, 1))], 2).astype(np.float32).ravel()); i.filepath_raw = os.path.join(TMP, n + '.png'); i.file_format = 'PNG'; i.save(); return i
B1, B2 = bildweg('fell', bild), bildweg('maske', mask); print('HAAR', hv.sum(), nv)

# --- 6. Spiegeln, Skelett, weiche Gewichte
bm = bmesh.new(); bm.from_mesh(me); art_ = bm.faces.layers.int['locke']; b2 = bm.copy(); a2_ = b2.faces.layers.int['locke']; bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[art_]], context='FACES'); bmesh.ops.delete(b2, geom=[f for f in b2.faces if not f[a2_]], context='FACES')
lm = me.copy(); b2.to_mesh(lm); bm.to_mesh(me); bm.free(); b2.free(); spiegeln(me); nk = len(me.vertices)
bm = bmesh.new(); bm.from_mesh(me); bm.from_mesh(lm); bm.to_mesh(me); bm.free(); me.uv_layers.remove(me.uv_layers[0]); P = lesen(me); nv = len(P); lock = np.arange(nv) >= nk
B_ = {}                                                               # Name -> (Eltern, Gelenkpunkt)
def kn(n, e, *p): B_[n] = (e, np.array(p, float))
kn('rumpf', None, 0, 1.10, -.05); kn('becken', 'rumpf', 0, 1.14, -.30); kn('brust', 'rumpf', 0, 1.12, .10)
kn('hals1', 'brust', 0, 1.16, .29); kn('hals2', 'hals1', 0, 1.30, .42); kn('hals3', 'hals2', 0, 1.44, .53); kn('hals4', 'hals3', 0, 1.57, .61); kn('kopf', 'hals4', 0, 1.69, .69); kn('kiefer', 'kopf', 0, 1.54, .74)
for s, x in (('L', 1), ('R', -1)):
    kn('ohr' + s, 'kopf', x * .088, 1.785, .755)
    kn('schulter' + s, 'brust', x * .13, 1.27, .17); kn('oberarm' + s, 'schulter' + s, x * .16, .99, .42); kn('unterarm' + s, 'oberarm' + s, x * .145, .80, .255); kn('roehreV' + s, 'unterarm' + s, x * .14, .50, .290); kn('fesselV' + s, 'roehreV' + s, x * .145, .15, .258); kn('hufV' + s, 'fesselV' + s, x * .155, .065, .315)
    kn('schenkel' + s, 'becken', x * .14, 1.10, -.45); kn('unterschenkel' + s, 'schenkel' + s, x * .165, .83, -.41); kn('roehreH' + s, 'unterschenkel' + s, x * .155, .525, -.625); kn('fesselH' + s, 'roehreH' + s, x * .165, .165, -.628); kn('hufH' + s, 'fesselH' + s, x * .175, .065, -.575)
kn('schweif1', 'becken', 0, 1.255, -.70); kn('schweif2', 'schweif1', 0, 1.14, -.83); kn('schweif3', 'schweif2', 0, .90, -.862); kn('schweif4', 'schweif3', 0, .66, -.845); kn('schweif5', 'schweif4', 0, .42, -.845)
for i, (y, z) in enumerate(((1.42, .20), (1.55, .36), (1.68, .50), (1.77, .62))):
    for s, x in (('L', 1), ('R', -1)): kn('maehne%d%s' % (i + 1, s), 'hals%d' % (i + 1), x * .05, y, z)
kn('schopf', 'kopf', 0, 1.80, .80)
NAMEN = list(B_); ID = {n: i for i, n in enumerate(NAMEN)}; W_ = np.zeros((nv, len(NAMEN)))
x, y, z = P.T; ax = abs(x); li = smooth(-.004, .004, x)
def ebene(J, n, b): n = np.array(n, float); n /= np.hypot(*n); return smooth(-b, b, (y_ - J[0]) * n[0] + (z_ - J[1]) * n[1])   # Anteil jenseits einer Gelenkebene (y, z)
# Langhaar am Hals bekommt die Gewichte seiner Wurzel am Kamm, damit Strähnen beim Beugen nicht zerren
bm = bmesh.new(); bm.from_mesh(me); uvl = bm.loops.layers.uv.active; h_ = np.zeros(nv); A2 = mask[..., 0]
for f in bm.faces:
    for l in f.loops: h_[l.vert.index] = max(h_[l.vert.index], A2[min(N - 1, max(0, int(l[uvl].uv.y * N))), min(N - 1, max(0, int(l[uvl].uv.x * N)))])
bm.free(); nb = [set() for _ in range(nv)]
for e in me.edges: i, j = e.vertices; nb[i].add(j); nb[j].add(i)
KI = np.concatenate([[i] * len(n) for i, n in enumerate(nb)]); KJ = np.concatenate([list(n) for n in nb if n]); KN = np.bincount(KI, minlength=nv).astype(float)
h_[lock] = 1; h_ = glatt(h_[:, None], 3)[:, 0]; weg = np.where(h_ < .5, 0, 9.0); laenge = np.linalg.norm(P[KI] - P[KJ], axis=1)   # Weg über das Netz bis zur Haut: Was angewachsen ist, bleibt bei der Haut
for _ in range(60): np.minimum.at(weg, KI, weg[KJ] + laenge)
weg[lock] = 1; frei = glatt(smooth(.02, .20, weg)[:, None], 4)[:, 0]; mh = h_ * frei * smooth(-.05, .05, z) * smooth(.80, .70, z)
lam = np.clip((1.36 + (z - .09) * .72 - y) / .82, 0, .7); y_, z_ = y + .8 * lam * mh, z + .2 * lam * mh
schweif = smooth(.4, .6, h_) * smooth(-.665, -.70, z) * smooth(1.04, 1.12, y); schweif[flut(P, nb)] = 1; schweif[lock & (z < -.6)] = 1
r_ = ebene((1.14, -.26), (0, -1), .20); v_ = ebene((1.12, .08), (0, 1), .16)
hals = [ebene((1.19, .27), (.9, .45), .15), ebene((1.30, .42), (.75, .65), .11), ebene((1.44, .53), (.75, .65), .1), ebene((1.57, .61), (.6, .8), .085), ebene((1.63, .665), (.15, .98), .055)]
vorn = 1 - r_; hals[0] = hals[0] * smooth(.1, .24, y_ - .98) * smooth(.0, .16, z_)
def kette(anteil, namen, t):   # t[k]: Anteil jenseits von Gelenk k
    rest = anteil
    for k, n in enumerate(namen): nx = rest * t[k] if k < len(t) else 0 * rest; W_[:, ID[n]] += rest - nx; rest = nx
rumpf = np.ones(nv)
y_, z_ = y, z
s1 = smooth(1.24, .98, y) * smooth(-.02, .13, z) * smooth(.015, .085, ax) * (1 - schweif); s2 = smooth(.99, .82, y) * smooth(.02, .15, z) * smooth(.02, .07, ax); s3 = ebene((.79, .255), (-1, -.15), .12) * smooth(.0, .05, ax); s4 = ebene((.50, .29), (-1, .02), .05); s5 = ebene((.155, .258), (-.95, .3), .045); s6 = ebene((.088, .30), (-.95, .3), .022)
h1 = smooth(1.2, .95, y - .25 * (z + .45)) * smooth(-.16, -.30, z) * smooth(.01, .07, ax) * (1 - schweif); h2 = ebene((.83, -.44), (-1, -.05), .13); h3 = ebene((.525, -.625), (-.95, -.3), .055); h4 = ebene((.165, -.628), (-.95, .3), .045); h5 = ebene((.088, -.60), (-.95, .3), .022)
bein = s1 * v_; beinH = h1 * r_
for s, m in (('L', li), ('R', 1 - li)):
    kette(bein * m, [n + s for n in ('schulter', 'oberarm', 'unterarm', 'roehreV', 'fesselV', 'hufV')], [s2, s3, s4, s5, s6]); kette(beinH * m, [n + s for n in ('schenkel', 'unterschenkel', 'roehreH', 'fesselH', 'hufH')], [h2, h3, h4, h5])
rest = np.clip(1 - bein - beinH, 0, 1); sch = rest * schweif; rest = rest - sch
kette(sch, ['schweif%d' % i for i in range(1, 6)], [smooth(1.16, 1.04, y) , smooth(.98, .80, y), smooth(.74, .56, y), smooth(.50, .32, y)])
W_[:, ID['becken']] += rest * r_; W_[:, ID['rumpf']] += rest * (1 - r_) * (1 - v_); kette(rest * (1 - r_) * v_, ['brust', 'hals1', 'hals2', 'hals3', 'hals4', 'kopf'], hals)
W_ = glatt(W_, 5, .6); bug = (smooth(.0, .1, z) * smooth(.62, .5, z) * smooth(1.45, 1.36, y) * smooth(1.0, 1.08, y) * ~lock)[:, None]; W_ = W_ * (1 - bug) + glatt(W_, 14, .7) * bug   # Schulter unter der Mähne besonders weich
# Ohren, Kiefer, Schopf und die losen Enden der Mähne
k = W_[:, ID['kopf']].copy(); o = smooth(1.775, 1.835, y) * smooth(.052, .075, ax) * (1 - np.clip(h_ * 1.4 - .3, 0, 1)) * smooth(.69, .72, z) * ~lock
ki = smooth(.0, .055, -((y - 1.375) * .80 - (z - .93) * .60)) * smooth(.745, .80, z) * (1 - h_) * (y < 1.5) * smooth(1.0, .985, z)
so = h_ * smooth(.80, .86, z) * smooth(1.80, 1.60, y)
for s, m in (('L', li), ('R', 1 - li)): W_[:, ID['ohr' + s]] += k * o * m
W_[:, ID['kiefer']] += k * ki * (1 - o); W_[:, ID['schopf']] += k * so * (1 - o) * (1 - ki) * .85; W_[:, ID['kopf']] = k * (1 - o) * (1 - ki) * (1 - so * .85)
lose = np.clip(h_ * smooth(.12, .5, lam) * mh * 1.1, 0, .8)
for i in range(1, 5):
    for q in (['hals1', 'brust'] if i == 1 else ['hals4', 'kopf'] if i == 4 else ['hals%d' % i]):
        w = W_[:, ID[q]] * lose; W_[:, ID[q]] -= w; W_[:, ID['maehne%dL' % i]] += w * li; W_[:, ID['maehne%dR' % i]] += w * (1 - li)
W_ = np.where(W_ < .012, 0, W_); g = np.sort(W_, 1)[:, -4][:, None]; W_ = np.where(W_ < g, 0, W_); W_ /= W_.sum(1, keepdims=True)

# --- 7. Rüstung anlegen und ausgeben: pferd.glb (nah) und pferd_fern.glb (rund 4.000 Dreiecke)
arm = bpy.data.armatures.new('skelett'); ao = bpy.data.objects.new('skelett', arm); bpy.context.scene.collection.objects.link(ao); bpy.context.view_layer.objects.active = ao; bpy.ops.object.mode_set(mode='EDIT')
for n, (e, p) in B_.items():
    b = arm.edit_bones.new(n); b.head = (p[0], -p[2], p[1]); b.tail = b.head + Vector((0, 0, .08)); b.roll = 0
    if e: b.parent = arm.edit_bones[e]
bpy.ops.object.mode_set(mode='OBJECT'); ob.data = me
for g in ob.vertex_groups[:]: ob.vertex_groups.remove(g)
for i, n in enumerate(NAMEN):
    g = ob.vertex_groups.new(name=n)
    for v in np.nonzero(W_[:, i])[0]: g.add([int(v)], float(W_[v, i]), 'REPLACE')
ob.parent = ao; ob.modifiers.new('a', 'ARMATURE').object = ao
for p in me.polygons: p.use_smooth = True
if 'custom_normal' in me.attributes: me.attributes.remove(me.attributes['custom_normal'])
if 'sharp_edge' in me.attributes: me.attributes.remove(me.attributes['sharp_edge'])
if 'locke' in me.attributes: me.attributes.remove(me.attributes['locke'])
def stoff(b1, b2):
    m = bpy.data.materials.new('fell'); m.use_nodes = True; n = m.node_tree.nodes; bs = n['Principled BSDF']; t1 = n.new('ShaderNodeTexImage'); t1.image = b1; t2 = n.new('ShaderNodeTexImage'); t2.image = b2; m.node_tree.links.new(t1.outputs[0], bs.inputs['Base Color']); m.node_tree.links.new(t2.outputs[0], bs.inputs['Emission Color']); bs.inputs['Emission Strength'].default_value = 1; bs.inputs['Roughness'].default_value = .7; return m
def raus(name, b1, b2, dazu=()):
    ob.data.materials.clear(); ob.data.materials.append(stoff(b1, b2)); f = os.path.join(ZIEL, name + '.glb')
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); ao.select_set(True); [o.select_set(True) for o in dazu]
    bpy.ops.export_scene.gltf(filepath=f, export_format='GLB', use_selection=True, export_image_format='JPEG', export_image_quality=86, export_animations=False, export_skins=True, export_yup=True, export_tangents=False, export_vertex_color='ACTIVE', export_copyright='', export_extras=False)
    ob.data.calc_loop_triangles(); print(name, 'Dreiecke', len(ob.data.loop_triangles), 'KB', os.path.getsize(f) // 1024)
# Sattel, Decke, Trense, Halfter: feste Teile in Ruhemaßen, an die gemessene Oberfläche gelegt. Magenta = Farbe kommt aus dem Spiel.
def netz(P, F): return BVHTree.FromPolygons([tuple(p) for p in P], F)
fl = [tuple(p.vertices) for p in me.polygons]; alles = netz(P, fl); haut = netz(P, [f for f in fl if not lock[f[0]] and max(h_[i] for i in f) < .5])
MARKE = (1, 0, 1); teile = {}
def strahl(c, d, tief=.006):
    c, d = Vector(c), Vector(d).normalized(); h = haut.ray_cast(c + d * .6, -d, .6)[0]
    if h: return np.array(h), np.array(d)
    h = alles.ray_cast(c, d, .6)[0]; return (np.array(h) - np.array(d) * .035 if h else np.array(c + d * .1)), np.array(d)
def teil(n): return teile.setdefault(n, ([], [], []))
def band(n, pts, nor, breit, dick, farbe, zu=False):   # flaches Band entlang pts, Außenseite nor
    V, F, C = teil(n); m = len(pts); o = len(V); pts, nor = np.array(pts), np.array(nor)
    for k in range(m):
        T = pts[(k + 1) % m if zu else min(k + 1, m - 1)] - pts[(k - 1) % m if zu else max(k - 1, 0)]; T /= np.linalg.norm(T); N_ = nor[k] - T * (nor[k] @ T); N_ /= np.linalg.norm(N_); Q_ = np.cross(T, N_)
        for a, b in ((-1, 0), (-.72, 1), (.72, 1), (1, 0)): V.append(pts[k] + Q_ * a * breit + N_ * (b * dick + .001)); C.append(farbe)
    for k in range(m if zu else m - 1):
        for j in range(3): a, b = o + k * 4 + j, o + (k + 1) % m * 4 + j; F.append((a, a + 1, b + 1, b))
def tuch(n, za, zb, w0, w1, luft, dick, farbe, saum=None, nu=20, nv=10, form=lambda u, v: (0, 0)):   # Decke oder Blatt auf dem Rücken
    V, F, C = teil(n); o = len(V); G = []
    for i in range(nu + 1):
        for j in range(nv + 1):
            u, v = i / nu, j / nv; dz, dw = form(u, v); w = w0 + (w1 - w0) * u + dw; p, d_ = strahl((0, 1.03, za + (zb - za) * v + dz), (np.sin(w), np.cos(w), 0)); rand = i in (0, nu) or j in (0, nv); G.append((p, d_)); V.append(p + d_ * (luft + (0 if rand else dick))); C.append(farbe)
    for i in range(nu):
        for j in range(nv): a = o + i * (nv + 1) + j; F.append((a, a + 1, a + nv + 2, a + nv + 1))
    if saum:
        idx = [(i, 1) for i in range(1, nu)] + [(nu - 1, j) for j in range(2, nv)] + [(i, nv - 1) for i in range(nu - 2, 0, -1)] + [(1, j) for j in range(nv - 2, 1, -1)]
        band(n, [G[i * (nv + 1) + j][0] + G[i * (nv + 1) + j][1] * (luft + dick) for i, j in idx], [G[i * (nv + 1) + j][1] for i, j in idx], .011, .004, saum, True)
def rohr(n, ringe, farbe, seg=16):                         # Ringe (y, z, Halbbreite, Höhe)
    V, F, C = teil(n); o = len(V)
    for yy, zz, b, hh in ringe:
        for j in range(seg): w = 2 * np.pi * j / seg; V.append(np.array([np.sin(w) * b, yy + np.cos(w) * hh * (1 if np.cos(w) > 0 else .6) - (abs(np.sin(w)) ** 2) * .015, zz])); C.append(farbe)
    for k in range(len(ringe) - 1):
        for j in range(seg): q = (j + 1) % seg; F.append((o + k * seg + j, o + (k + 1) * seg + j, o + (k + 1) * seg + q, o + k * seg + q))
    F.append(tuple(o + j for j in range(seg))); F.append(tuple(o + (len(ringe) - 1) * seg + j for j in range(seg))[::-1])
CR, LE, LD, ME = (.90, .82, .68), (.125, .046, .019), (.062, .023, .011), (.78, .74, .66)
eck = lambda u, v: (-.05 * abs(2 * u - 1) ** 6 * (2 * v - 1) * abs(2 * v - 1), 0)
tuch('sattel', -.36, .13, -1.36, 1.36, .008, .012, MARKE, CR, 26, 12, eck)
for s in (1, -1): tuch('sattel', -.13, .10, .22 * s, 1.36 * s, .024, .013, LE, None, 12, 8, lambda u, v: (.075 * u - .05 * u * abs(2 * v - 1) ** 3 * np.sign(2 * v - 1), 0))
hoch = lambda zz: strahl((0, 1.03, zz), (0, 1, 0))[0][1]
rohr('sattel', [(hoch(zz) + a, zz, b, c) for zz, a, b, c in ((-.315, .052, .04, .012), (-.30, .062, .11, .03), (-.262, .062, .145, .036), (-.20, .048, .15, .034), (-.12, .034, .125, .032), (-.04, .032, .1, .032), (.03, .046, .085, .034), (.075, .062, .07, .03), (.098, .06, .035, .014))], LD)
gz = .045; ws = np.linspace(1.3, 2 * np.pi - 1.3, 22); q = [strahl((0, 1.03, gz), (np.sin(w), np.cos(w), 0)) for w in ws]; band('sattel', [a + b * .004 for a, b in q], [b for a, b in q], .034, .008, LD)
def ring(c, r, dd, n, farbe=ME):
    V, F, C = teil(n); o = len(V)
    for i in range(14):
        for j in range(6): a, b = 2 * np.pi * i / 14, 2 * np.pi * j / 6; V.append(c + np.array([np.sin(b) * dd, np.cos(a) * (r + np.cos(b) * dd), np.sin(a) * (r + np.cos(b) * dd)])); C.append(farbe)
    for i in range(14):
        for j in range(6): F.append((o + i * 6 + j, o + i * 6 + (j + 1) % 6, o + (i + 1) % 14 * 6 + (j + 1) % 6, o + (i + 1) % 14 * 6 + j))
def kopfband(n, c, auf, breit, farbe, w0=0, w1=2 * np.pi, m=30):
    zu = abs(w1 - w0) > 6.2; ws = np.linspace(w0, w1, m, endpoint=not zu); auf = np.array([0, *auf]) / np.hypot(*auf); q = [strahl((0, *c), np.array([np.sin(w), 0, 0]) + auf * np.cos(w)) for w in ws]; pts = np.array([a + b * .004 for a, b in q])
    for _ in range(3): pts = (np.roll(pts, 1, 0) + 2 * pts + np.roll(pts, -1, 0)) / 4 if zu else np.concatenate([pts[:1], (pts[:-2] + 2 * pts[1:-1] + pts[2:]) / 4, pts[-1:]])
    pts += np.array([b for a, b in q]) * .0065; band(n, pts, [b for a, b in q], breit, .005, farbe, zu); return pts
NAS, NAU, GEN, GAU = (1.455, .875), (.55, .83), (1.60, .735), (1, .12)
for n, farbe, ri in (('trense', LD, .021), ('halfter', MARKE, .013)):
    kopfband(n, NAS, NAU, .0105, farbe); [kopfband(n, GEN, GAU, .0095, farbe, v_ * 1.25, v_ * 2.15, 12) for v_ in (1, -1)]
    for s in (1, -1):
        a_ = strahl((0, *NAS), (s, 0, 0))[0]; q = []
        for t in np.linspace(0, 1, 9): q.append(strahl((0, NAS[0] + (GEN[0] - NAS[0]) * t, NAS[1] + (GEN[1] - NAS[1]) * t), (s, 0, 0)))
        band(n, [a for a, b in q], [b for a, b in q], .0095, .005, farbe)
        maul = strahl((0, 1.372, .925), (s, 0, 0))[0] + [s * .008, 0, 0]; ring(maul if n == 'trense' else a_ + [s * .006, 0, 0], ri, .0042, n)
        if n == 'trense': band(n, [a_ + [s * .001, 0, 0], (a_ + maul) / 2 + [s * .004, 0, 0], maul], [(s, 0, 0)] * 3, .0085, .004, farbe); print('GEBISS', s, maul.round(3))
print('RÜCKEN', [(round(q, 2), round(hoch(q), 3)) for q in (-.3, -.2, -.1, -.05, 0, .1)])
zeug = []; zm = bpy.data.materials.new('zeug')
for n, (V, F, C) in teile.items():
    m_ = bpy.data.meshes.new(n); m_.from_pydata([(p[0], -p[2], p[1]) for p in V], [], F); fa = m_.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); fa.data.foreach_set('color', np.concatenate([np.array(C, float), np.ones((len(C), 1))], 1).ravel())
    b = bmesh.new(); b.from_mesh(m_); bmesh.ops.recalc_face_normals(b, faces=b.faces) if n != 'x' else 0; b.to_mesh(m_); b.free()
    for p in m_.polygons: p.use_smooth = True
    m_.materials.append(zm); o = bpy.data.objects.new(n, m_); bpy.context.scene.collection.objects.link(o); zeug.append(o); m_.calc_loop_triangles(); print(n, 'Dreiecke', len(m_.loop_triangles))
def duenner(ziel, name):
    ob.data.calc_loop_triangles(); d = ob.modifiers.new('d', 'DECIMATE'); ob.modifiers.move(len(ob.modifiers) - 1, 0); d.ratio = ziel / len(ob.data.loop_triangles)
    g = ob.vertex_groups.new(name='schutz'); auge = np.minimum(1, np.maximum(.15, (np.linalg.norm(np.stack([abs(x) - .09, y - 1.6, z - .865], 1), axis=1) - .04) / .1))
    for i in range(nv): g.add([i], float(auge[i]), 'REPLACE')
    d.vertex_group = 'schutz'; bpy.context.view_layer.objects.active = ob; bpy.ops.object.modifier_apply(modifier='d'); ob.vertex_groups.remove(ob.vertex_groups['schutz'])
ganz = ob.data.copy(); duenner(18600, 'nah')
for o in zeug: o.select_set(True)
raus('pferd', B1, B2, zeug); stand('p4')
ob.data = ganz; duenner(4100, 'fern'); raus('pferd_fern', bildweg('fell_fern', bild, 2), bildweg('maske_fern', mask, 4)); stand('p5')
