# Baut aus dem Rohmodell einer Katze die Spielfigur: gerade gerichtet, Licht aus der Textur, echte Augen mit Lidern,
# Schnurrhaare, Skelett, weiche Gewichte, nahe und ferne Fassung. Wiederholbar, ohne Fenster:
#   blender -b --factory-startup -P werkzeuge/katze.py -- momo|milo [Ordner für Zwischenstände]
# Alle Knochen haben in der Ruhehaltung keine Drehung (nur Versatz): js/katze.js rechnet darum direkt in Figurachsen (+z vorn, +x links).
import bpy, sys, os, json, struct, numpy as np
WURZEL = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); arg = sys.argv[sys.argv.index('--') + 1:]; NAME = arg[0]; ZW = arg[1] if len(arg) > 1 else None
rad = np.radians; V = lambda *a: np.array(a, float)
def stufe(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

# Gemessen am Rohmodell (Spiegelebenen von Rumpf und Kopf) und an der gerade gerichteten Figur (Gelenke, Augenrand; Meter)
M = {
  'momo': dict(rumpf=(39.7, -.067, -.004), kopf=(-3.55, 4.9, V(.3424, .2595, .2461), -.0082), mass=.536, mitte=.0, hals=V(.0, .29, .15), richt=V(0, .8, .6), band=(-.05, .055),
    ruecken=[(.240, -.095), (.252, -.045), (.255, .005), (.252, .055), (.245, .105)], nacken=[(.268, .155), (.312, .188), (.350, .212)],
    vorn=[(.048, .185, .150), (.047, .122, .134), (.044, .042, .146), (.047, .014, .172)], hinten=[(.043, .205, -.088), (.047, .122, -.050), (.043, .085, -.136), (.055, .016, -.118), (.058, .010, -.090)], versatz=((.002, .007), (-.005, -.007), (0, -.004), (-.010, .004)),
    schwanz=[(.012, .268, -.128), (.012, .280, -.160), (.012, .310, -.188), (.012, .355, -.193), (.012, .400, -.193), (.015, .440, -.212), (.022, .461, -.245), (.03, .458, -.282), (.035, .438, -.318)],
    ohr=[(.066, .428, .240), (.090, .492, .262)], kugel=(.0387, .3625, .2725, .0402), iris=(.0445, .3625, .0188, .0190), pupille=(.0095, .0108), farbe=('#3f7a35', '#8fc048', '#1c3318'),
    rand=[(.0225, .345), (.0225, .360), (.029, .3755), (.041, .384), (.054, .3865), (.066, .3825), (.0735, .371), (.0715, .356), (.0615, .3455), (.047, .3405), (.032, .3400)], lidrand='#17131a', lidfarbe=(.62, .62, .64),
    haare=[(.024, .322, .322, 14, 4, .085), (.026, .316, .321, 8, -8, .09), (.025, .310, .318, 2, -20, .08), (.040, .421, .306, -30, 62, .05)], haarfarbe='#f4f1ec', nah=12600),
  'milo': dict(rumpf=(4.2, .003, -.007), kopf=(-15.1, 0, V(.4226, .1225, .0011), .0206), mass=.62, mitte=.045, hals=V(.0, .2, .17), richt=V(0, .25, .97), band=(-.05, .06),
    ruecken=[(.225, -.150), (.232, -.100), (.234, -.050), (.230, .000), (.222, .050)], nacken=[(.228, .098), (.238, .124), (.250, .148)],
    vorn=[(.060, .150, .112), (.058, .092, .088), (.056, .040, .101), (.057, .014, .130)], hinten=[(.060, .165, -.150), (.060, .098, -.128), (.054, .072, -.197), (.060, .016, -.172), (.062, .010, -.145)], versatz=((.006, .001), (-.006, -.001), (.004, .010), (-.004, -.010)),
    schwanz=[(.008, .268, -.205), (.010, .275, -.235), (.012, .290, -.262), (.012, .318, -.280), (.015, .348, -.288), (.020, .375, -.297), (.035, .398, -.310), (.055, .405, -.325), (.08, .400, -.340)],
    ohr=[(.064, .342, .185), (.071, .376, .190)], kugel=(.0292, .2981, .2093, .0299), iris=(.0335, .3030, .0126, .0134), pupille=(.0050, .0098), farbe=('#8c9a24', '#cfd13e', '#3b3f12'),
    rand=[(.0345 + .0222 * np.cos(q), .3035 + .0168 * np.sin(q)) for q in np.linspace(0, 2 * np.pi, 13)[:-1]], lidrand='#9a94a0', lidfarbe=(.20, .20, .22),
    haare=[(.040, .272, .258, 12, 10, .075), (.044, .265, .258, 6, -3, .08), (.042, .257, .256, 0, -16, .072), (.036, .338, .237, -30, 60, .045)], haarfarbe='#fffdf8', nah=12600),
}[NAME]

# --- GLB lesen und schreiben (ohne Fremddaten in den Metadaten)
CT = {5120: 'i1', 5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}; BR = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
def lies(f):
    d = open(f, 'rb').read(); n = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + n]); b = d[28 + n:]
    def acc(i): a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; return np.frombuffer(b, CT[a['componentType']], a['count'] * BR[a['type']], v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(a['count'], -1).copy()
    p = j['meshes'][0]['primitives'][0]; v = j['bufferViews'][j['images'][0]['bufferView']]; o = v.get('byteOffset', 0)
    return acc(p['attributes']['POSITION']).astype(float), acc(p['attributes']['NORMAL']).astype(float), acc(p['attributes']['TEXCOORD_0']).astype(float), acc(p['indices']).reshape(-1, 3).astype(int), b[o:o + v['byteLength']]
def schreib(f, netze, knochen, bild, extra=None):  # netze: [{name, P, N, U|C, F, J, W, mat}], knochen: [(name, eltern, ort)]
    b = bytearray(); bv = []; ac = []
    def add(a, typ, ct):
        a = np.ascontiguousarray(a, CT[ct]); bv.append(dict(buffer=0, byteOffset=len(b), byteLength=a.nbytes)); b.extend(a.tobytes()); b.extend(b'\0' * (-len(b) % 4))
        ac.append(dict(bufferView=len(bv) - 1, componentType=ct, count=a.size // BR[typ], type=typ)); return len(ac) - 1
    def prim(n):
        at = dict(POSITION=add(n['P'], 'VEC3', 5126), NORMAL=add(n['N'], 'VEC3', 5126)); a = ac[at['POSITION']]; a['min'] = n['P'].astype('f4').min(0).tolist(); a['max'] = n['P'].astype('f4').max(0).tolist()
        if 'U' in n: at['TEXCOORD_0'] = add(n['U'], 'VEC2', 5126)
        if 'C' in n: at['COLOR_0'] = add(n['C'], 'VEC3', 5126)
        if knochen: at['JOINTS_0'] = add(n['J'], 'VEC4', 5121); at['WEIGHTS_0'] = add(n['W'], 'VEC4', 5126)
        return dict(attributes=at, indices=add(n['F'], 'SCALAR', 5123), material=n['mat'])
    k = len(knochen); nodes = [dict(name=a, translation=[float(q) for q in (o - (knochen[e][2] if e is not None else 0))]) for a, e, o in knochen]
    for i, (a, e, o) in enumerate(knochen):
        if e is not None: nodes[e].setdefault('children', []).append(i)
    if extra: nodes[0]['extras'] = extra
    ms = []
    for n in netze: ms.append(dict(name=n['name'], primitives=[prim(n)])); nodes.append(dict(name=n['name'], mesh=len(ms) - 1, **({'skin': 0} if k else {})))
    j = dict(asset=dict(version='2.0', generator='werkzeuge/katze.py'), scene=0, scenes=[dict(nodes=([0] if k else []) + list(range(k, k + len(netze))))], nodes=nodes, meshes=ms,
      materials=[dict(name='fell', pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicFactor=0, roughnessFactor=.92)), dict(name='auge', pbrMetallicRoughness=dict(metallicFactor=0, roughnessFactor=.28))],
      textures=[dict(source=0, sampler=0)], samplers=[dict(magFilter=9729, minFilter=9987)])
    if k: I = np.tile(np.eye(4), (k, 1, 1)); I[:, 3, :3] = [-o for _, _, o in knochen]; j['skins'] = [dict(joints=list(range(k)), skeleton=0, inverseBindMatrices=add(I.reshape(-1, 16), 'MAT4', 5126))]
    bv.append(dict(buffer=0, byteOffset=len(b), byteLength=len(bild))); b.extend(bild); b.extend(b'\0' * (-len(b) % 4)); j['images'] = [dict(bufferView=len(bv) - 1, mimeType='image/jpeg')]
    j.update(buffers=[dict(byteLength=len(b))], bufferViews=bv, accessors=ac); s = json.dumps(j, separators=(',', ':')).encode(); s += b' ' * (-len(s) % 4)
    open(f, 'wb').write(struct.pack('<4sIIII', b'glTF', 2, 28 + len(s) + len(b), len(s), 0x4E4F534A) + s + struct.pack('<II', len(b), 0x4E4942) + bytes(b)); print('GLB', os.path.basename(f), (28 + len(s) + len(b)) // 1024, 'KB', [(n['name'], len(n['F'])) for n in netze])

# --- Bilder über Blender (nur Laden und JPEG-Schreiben)
def tmp(n): return os.path.join(bpy.app.tempdir, n)
def bild_laden(roh):
    open(tmp('r.jpg'), 'wb').write(roh); i = bpy.data.images.load(tmp('r.jpg')); w, h = i.size; a = np.empty(w * h * 4, 'f4'); i.pixels.foreach_get(a); return a.reshape(h, w, 4)[::-1, :, :3].astype('f4')
def jpeg(a, q=90):
    h, w = a.shape[:2]; i = bpy.data.images.new('t', w, h); i.pixels.foreach_set(np.concatenate([a[::-1], np.ones((h, w, 1), 'f4')], 2).astype('f4').ravel()); i.filepath_raw = tmp('t.jpg'); i.file_format = 'JPEG'; bpy.context.scene.render.image_settings.quality = q; i.save(filepath=tmp('t.jpg'), quality=q); return open(tmp('t.jpg'), 'rb').read()

# --- Texel -> Ort und Normale
def raster(uv, F, N, *att):
    aus = [np.zeros((N, N, a.shape[1]), 'f4') for a in att]; m = np.zeros((N, N), bool); T = uv[F] * N - .5
    for k, t in enumerate(T):
        lo = np.maximum(np.floor(t.min(0) - .5).astype(int), 0); hi = np.minimum(np.ceil(t.max(0) + .5).astype(int), N - 1); d = (t[1, 0] - t[0, 0]) * (t[2, 1] - t[0, 1]) - (t[2, 0] - t[0, 0]) * (t[1, 1] - t[0, 1])
        if (hi < lo).any() or abs(d) < 1e-9: continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); u = x - t[0, 0]; v = y - t[0, 1]
        b = (u * (t[2, 1] - t[0, 1]) - (t[2, 0] - t[0, 0]) * v) / d; c = ((t[1, 0] - t[0, 0]) * v - u * (t[1, 1] - t[0, 1])) / d; a = 1 - b - c; w = (a > -.02) & (b > -.02) & (c > -.02); Y, X = y[w], x[w]; B = np.stack([a[w], b[w], c[w]], 1); m[Y, X] = 1
        for q, z in zip(att, aus): z[Y, X] = B @ q[F[k]]
    return m, *aus
def weich(a, s):  # Kastenfilter dreimal, nahe an Gauss
    r = max(1, int(round(s)))
    for _ in range(3):
        for x in (0, 1): p = np.concatenate([np.repeat(a.take([0], x), r + 1, x), a, np.repeat(a.take([-1], x), r, x)], x); c = np.cumsum(p, x, dtype='f8'); n = a.shape[x]; a = ((c.take(range(2 * r + 1, 2 * r + 1 + n), x) - c.take(range(n), x)) / (2 * r + 1)).astype('f4')
    return a

# --- Das ins Bild gemalte Studiolicht herausrechnen: Helligkeit als glatte Funktion von Normale und Ort schätzen, je Fellfarbe
def entlichten(I, m, P, N, auge):
    n, p = N[m].astype(float), P[m].astype(float); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9; x, y, z = n.T
    X = np.stack([x * 0 + 1, x, y, z, x * y, y * z, x * z, x * x - y * y, 3 * z * z - 1, x**3, y**3, z**3, x * x * y, y * y * z, z * z * x, *p.T, p[:, 1]**2, p[:, 0]**2], 1); R = I[m]; L = np.log(np.clip(R, .01, 1).astype(float)**2.2); h = np.log(np.exp(L) @ [.2126, .7152, .0722])
    rosa = (R[:, 0] > R[:, 1] * 1.5) & (R[:, 0] > .35); gruen = R[:, 1] > R[:, 2] * 1.45; ok = ~rosa & ~gruen & ~auge; K = np.zeros(len(h), int)
    loese = lambda q, Y: X @ np.linalg.solve(X[q].T @ X[q] + np.eye(X.shape[1]) * 50, X[q].T @ Y[q])
    if NAME == 'milo':  # weiss nur dort, wo die Vorlage weiss ist: Pfoten, Bauch, Latz, Gesicht, Schwanzspitze
        a, b, c = p.T; darf = (b < -.2) | ((y < -.35) & (b < -.13) & (abs(c) < .12)) | ((a > .24) & (abs(c) < .125) & (b < .03)) | ((a > .4) & (b < .14) & (abs(c + .02) < .125)) | ((a < -.44) & (c < -.12)) | (a < -.475)
        K = (darf & (h > np.log(.12))).astype(int)
        for _ in range(12): f = [loese(ok & (K == c), h) for c in (0, 1)]; K = (darf & (abs(h - f[1]) < abs(h - f[0]))).astype(int)
        K[(b < -.265) & ok] = 1
    ziel = {'momo': [[.30, .30, .315]], 'milo': [[.042, .040, .049], [.78, .76, .72]]}[NAME]; kor = np.zeros_like(L)
    for c, t in enumerate(ziel): q = K == c; kor[q] = (np.log(t) - loese(ok & q, L))[q]
    if NAME == 'milo': # Schwarz: Reste des Seitenlichts dämpfen
        q = (K == 0) & ok; r = (L + kor)[q] - np.log(ziel[0]); kor[q] += (-.45 * np.where(r > 0, r, 0))
    aus = L + kor; g = aus.mean(1, keepdims=True); f = ~rosa & ~gruen & (K == 0); aus[f] = (g + (aus - g) * .45 + (np.log(ziel[0]) - np.mean(np.log(ziel[0]))) * .55)[f]
    kor = aus - L; kor[auge] = 0; C = np.zeros(I.shape, 'f4'); C[m] = kor; w = m.astype('f4')[..., None]; r = C * w; voll = m.copy()  # Rand der Inseln auffüllen
    for s in (1, 3, 10, 40, 160): G = weich(w, s); Z = weich(r, s) / (G + 1e-6); t = ~voll & (G[..., 0] > .02); C[t] = Z[t]; voll |= t
    return np.clip(np.exp(np.log(np.clip(I, .01, 1)**2.2) + C), 0, 1)**(1 / 2.2)

# --- Gerade richten
def ausrichten(P, N):
    g, x0, d = M['rumpf']; a = rad(g); c, s = np.cos(a), np.sin(a); D = np.array([[s, 0, c], [0, 1, 0], [-c, 0, s]]); tief = P[:, 1].min()
    ort = lambda X: (X - [x0, tief, -.004]) @ D * M['mass'] - [d * M['mass'], 0, M['mitte']]
    y, r = rad(M['kopf'][:2]); n = V(np.sin(y) * np.cos(r), np.sin(r), -np.cos(y) * np.cos(r)); k0 = ort(M['kopf'][2] + M['kopf'][3] * n) - M['hals']; P = ort(P); N = N @ D; n = n @ D; w = np.arctan2(n[2], n[0]); ro = np.arcsin(n[1]); s = stufe(*M['band'], (P - M['hals']) @ M['richt'])
    def dreh(X, s=s):  # erst Gier-, dann Neigungswinkel des Kopfs zurücknehmen
        c, q = np.cos(w * s), np.sin(w * s); X = np.stack([X[:, 0] * c + X[:, 2] * q, X[:, 1], X[:, 2] * c - X[:, 0] * q], 1); c, q = np.cos(-ro * s), np.sin(-ro * s); return np.stack([X[:, 0] * c - X[:, 1] * q, X[:, 0] * q + X[:, 1] * c, X[:, 2]], 1)
    return dreh(P - M['hals']) + M['hals'] - np.outer(s, [dreh(k0[None], np.ones(1))[0, 0] + M['hals'][0], 0, 0]), dreh(N), s

# --- Augen: geschlossene Randkurve in der Vorderansicht, Abstand dazu (innen negativ)
def kurve(p, n=8): p = np.array(p); q = [np.roll(p, k, 0) for k in (1, 0, -1, -2)]; return np.concatenate([.5 * (2 * q[1] + (q[2] - q[0]) * t + (2 * q[0] - 5 * q[1] + 4 * q[2] - q[3]) * t * t + (3 * q[1] - q[0] - 3 * q[2] + q[3]) * t**3)[:, None] for t in np.arange(n) / n], 1).reshape(-1, 2)
RAND = kurve(M['rand'])
def augfeld(P):
    x = np.stack([abs(P[:, 0]), P[:, 1]], 1); aus = np.full(len(P), 1.); g = np.where((P[:, 2] > M['ruecken'][-1][1] + .12) & (x[:, 0] < .1) & (abs(x[:, 1] - RAND[:, 1].mean()) < .05))[0]
    if not len(g): return aus
    p = x[g]; a = RAND; b = np.roll(RAND, -1, 0); d = b - a; t = np.clip(((p[:, None] - a) * d).sum(2) / (d * d).sum(1), 0, 1); r = np.sqrt((((p[:, None] - a) - t[..., None] * d)**2).sum(2)).min(1)
    k = ((a[:, 1] > p[:, None, 1]) != (b[:, 1] > p[:, None, 1])) & (p[:, None, 0] < d[:, 0] * (p[:, None, 1] - a[:, 1]) / np.where(d[:, 1] == 0, 1e-9, d[:, 1]) + a[:, 0]); aus[g] = np.where(k.sum(1) % 2 == 1, -r, r); return aus

# Kanten teilen: wo(p, q) -> Anteil 0..1 oder nan. Nähte bleiben zu, weil nur der Ort entscheidet.
def teilen(att, F, wo):
    e = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1); e = np.unique(e, axis=0); P = att[0]; tausch = [tuple(P[a]) > tuple(P[b]) for a, b in e]; e[tausch] = e[tausch][:, ::-1]; t = wo(P[e[:, 0]], P[e[:, 1]]); g = ~np.isnan(t); e, t = e[g], t[g][:, None]
    neu = {tuple(sorted(k)): len(P) + i for i, k in enumerate(e.tolist())}; att = [np.concatenate([a, a[e[:, 0]] * (1 - t) + a[e[:, 1]] * t]) for a in att]; P = att[0]; aus = []
    for f in F.tolist():
        k = [neu.get(tuple(sorted((f[i], f[(i + 1) % 3])))) for i in range(3)]; n = sum(x is not None for x in k)
        if n == 0: aus.append(f); continue
        if n == 3: aus += [[f[0], k[0], k[2]], [k[0], f[1], k[1]], [k[2], k[1], f[2]], k]; continue
        while k[0] is None or (n == 2 and k[1] is None): f = f[1:] + f[:1]; k = k[1:] + k[:1]
        if n == 1: aus += [[f[0], k[0], f[2]], [k[0], f[1], f[2]]]
        else:
            aus.append([k[0], f[1], k[1]]); u, v = tuple(P[f[0]]), tuple(P[f[2]]); du = np.sum((P[f[0]] - P[k[1]])**2); dv = np.sum((P[f[2]] - P[k[0]])**2)
            aus += [[f[0], k[0], k[1]], [f[0], k[1], f[2]]] if du < dv else [[f[0], k[0], f[2]], [k[0], k[1], f[2]]]
    return att, np.array(aus)

def verschweissen(P): _, i, inv = np.unique(np.round(P, 6), axis=0, return_index=True, return_inverse=True); return i, inv.ravel()
def normalen(P, F): i, v = verschweissen(P); n = np.zeros((len(i), 3)); d = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); [np.add.at(n, v[F[:, k]], d) for k in range(3)]; return (n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12))[v]

def blendernetz(P, U, F):
    i, v = verschweissen(P); me = bpy.data.meshes.new('n'); G = v[F]; me.from_pydata(P[i].tolist(), [], G.tolist()); u = me.uv_layers.new(name='u'); u.data.foreach_set('uv', U[F].astype('f4').ravel()); o = bpy.data.objects.new('n', me); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o; return o
def ausnetz(o):
    me = o.data; me.calc_loop_triangles(); P = np.array([v.co[:] for v in me.vertices]); u = np.empty(len(me.loops) * 2, 'f4'); me.uv_layers[0].data.foreach_get('uv', u); u = u.reshape(-1, 2); li = np.array([l.vertex_index for l in me.loops]); T = np.array([t.loops[:] for t in me.loop_triangles])
    k, inv = np.unique(np.c_[li, np.round(u * 8192)], axis=0, return_inverse=True); inv = inv.ravel(); U = np.zeros((len(k), 2)); U[inv] = u; return P[k[:, 0].astype(int)], U, inv[T]
def verkleinern(P, U, F, ziel, schutz=None):
    o = blendernetz(P, U, F); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = ziel / len(F)
    if schutz is not None:
        i, _ = verschweissen(P); g = o.vertex_groups.new(name='g'); s = schutz(P[i])
        for k, w in enumerate(s): g.add([k], float(w), 'REPLACE')
        m.vertex_group = 'g'; m.vertex_group_factor = 1
    bpy.ops.object.modifier_apply(modifier='d'); r = ausnetz(o); bpy.data.objects.remove(o); return r

# --- Skelett: (Name, Eltern, Ort)
def skelett(P):
    B = []; idx = {}
    def neu(n, e, o): idx[n] = len(B); B.append((n, idx.get(e), np.array(o, float)))
    r = M['ruecken']; h = M['nacken']; vor = None
    for n, (y, z) in zip(('becken', 'ws1', 'ws2', 'ws3', 'brust'), r): neu(n, vor, (0, y, z)); vor = n
    for n, (y, z) in zip(('hals', 'hals2', 'kopf'), h): neu(n, vor, (0, y, z)); vor = n
    for s, S in ((1, 'L'), (-1, 'R')): neu('ohr' + S, 'kopf', V(s, 1, 1) * M['ohr'][0])
    for s, S, k in ((1, 'L', 0), (-1, 'R', 1)):
        d = V(0, 0, M['versatz'][k][1]) + V(M['versatz'][k][0] if NAME == 'milo' else 0, 0, 0)
        for n, e, o in zip(('obe', 'ell', 'vpf'), ('brust', 'obe' + S, 'ell' + S), M['vorn']): neu(n + S, e, V(s, 1, 1) * o + d)
    for s, S, k in ((1, 'L', 2), (-1, 'R', 3)):
        dx, dz = M['versatz'][k]
        for i, (n, e, o) in enumerate(zip(('hue', 'knie', 'spr', 'zeh'), ('becken', 'hue' + S, 'knie' + S, 'spr' + S), M['hinten'])): neu(n + S, e, V(s, 1, 1) * o + V(dx, 0, dz) * [.0, .3, .6, 1][i])
    t = np.array(M['schwanz'])
    for _ in range(3):  # Mittellinie des Schwanzes aus dem Netz
        for i in range(2, len(t) - 1): d = t[i + 1] - t[i - 1]; d /= np.linalg.norm(d); q = P[(abs((P - t[i]) @ d) < .012) & (np.linalg.norm(P - t[i], axis=1) < .045)]; t[i] = (q.min(0) + q.max(0)) / 2 if len(q) > 5 else t[i]
    for i in range(8): neu(f'sw{i + 1}', f'sw{i}' if i else 'becken', t[i])
    return B, idx, t
def glieder(B, idx, t):  # Knochenenden für die Wärmegewichte
    E = {}; nach = dict(becken='ws1', ws1='ws2', ws2='ws3', ws3='brust', brust='hals', hals='hals2', hals2='kopf', **{f'sw{i}': f'sw{i + 1}' for i in range(1, 8)})
    for S in 'LR': nach.update({'obe' + S: 'ell' + S, 'ell' + S: 'vpf' + S, 'hue' + S: 'knie' + S, 'knie' + S: 'spr' + S, 'spr' + S: 'zeh' + S})
    for n, e, o in B: E[n] = B[idx[nach[n]]][2] if n in nach else None
    E['sw8'] = t[8]; E['kopf'] = V(0, *M['nacken'][2]) + V(0, .03, .07)
    for s, S in ((1, 'L'), (-1, 'R')): E['vpf' + S] = B[idx['vpf' + S]][2] + V(0, -.026, .030); E['zeh' + S] = B[idx['zeh' + S]][2] + V(0, -.004, .028); E['ohr' + S] = V(s, 1, 1) * M['ohr'][1]
    return E
def gewichte(P, F, B, idx, E):
    i, v = verschweissen(P); o = blendernetz(P, np.zeros((len(P), 2)), F); arm = bpy.data.objects.new('a', bpy.data.armatures.new('a')); bpy.context.scene.collection.objects.link(arm); bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
    for n, e, p in B:
        b = arm.data.edit_bones.new(n); b.head = p; b.tail = E[n]
        if e is not None: b.parent = arm.data.edit_bones[B[e][0]]
    bpy.ops.object.mode_set(mode='OBJECT'); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); arm.select_set(True); bpy.ops.object.parent_set(type='ARMATURE_AUTO'); W = np.zeros((len(i), len(B)))
    for k in o.data.vertices:
        for g in k.groups: W[k.index, idx[o.vertex_groups[g.group].name]] = g.weight
    print('ohne Gewicht', int((W.sum(1) < .01).sum())); p = P[i]; G = v[F]; e = np.unique(np.sort(np.concatenate([G[:, [0, 1]], G[:, [1, 2]], G[:, [2, 0]]]), 1), axis=0)
    def glatt(W, n, q=None):
        for _ in range(n):
            S = np.zeros_like(W); c = np.zeros((len(W), 1)); np.add.at(S, e[:, 0], W[e[:, 1]]); np.add.at(S, e[:, 1], W[e[:, 0]]); np.add.at(c, e.ravel(), 1); Z = (W + S / np.maximum(c, 1)) / 2; W = Z if q is None else W + (Z - W) * q[:, None]
        return W
    W[W.sum(1) < .01, idx['ws2']] = 1; W /= W.sum(1, keepdims=True)
    # Beine nur auf ihrer Seite; Kopf starr (Wangen und Kinn gehören nicht zum Hals); Ohren nach Höhe über der Wurzel
    for n, _, _2 in B:
        if n[-1] in 'LR' and n[:3] != 'ohr': W[:, idx[n]] *= stufe(-.012, .008, p[:, 0] * (1 if n[-1] == 'L' else -1))
    # Beine fassen nur ihr eigenes Fell: Bauch, Brust und Achsel bleiben beim Rumpf, sonst spannt ein gehobenes Bein eine Haut auf
    rz = np.array([z for _, z in M['ruecken']]); rn = [idx[n] for n in ('becken', 'ws1', 'ws2', 'ws3', 'brust')]; RW = np.stack([np.interp(p[:, 2], rz, np.eye(5)[k]) for k in range(5)], 1); weg = np.zeros(len(p))
    for S in 'LR':
        for n, (r0, r1) in M['griff'].items():
            a, b = B[idx[n + S]][2], E[n + S]; d = b - a; t = np.clip((p - a) @ d / (d @ d), 0, 1); q = 1 - stufe(r0, r1, np.linalg.norm(p - a - np.outer(t, d), axis=1)); c = idx[n + S]; weg += W[:, c] * (1 - q); W[:, c] *= q
    W[:, rn] += RW * weg[:, None]
    W[:, idx['ohrL']] = W[:, idx['ohrR']] = 0; W[W.sum(1) < .01, idx['kopf']] = 1; W /= W.sum(1, keepdims=True); W = glatt(W, 6)
    k = stufe(*M['kopfband'], (p - V(0, *M['nacken'][2])) @ M['richt']); W *= 1 - k[:, None]; W[:, idx['kopf']] += k
    for s, S in ((1, 'L'), (-1, 'R')):
        a, b = V(s, 1, 1) * M['ohr'][0], V(s, 1, 1) * M['ohr'][1]; d = b - a; l = np.linalg.norm(d); d /= l; h = (p - a) @ d; q = stufe(-.004, .3 * l, h) * (np.linalg.norm(p - a - np.outer(h, d), axis=1) < .045); W *= 1 - q[:, None]; W[:, idx['ohr' + S]] += q
    W = glatt(W, 2); bpy.data.objects.remove(o); bpy.data.objects.remove(arm); return W[v]
# Halbe Gelenke: Ein Knochen in der Gelenkmitte dreht sich halb mit und trägt die Haut dort, damit Ellbogen, Knie und Pfotengelenk beim Beugen dick bleiben
def halbe(W, B, idx):
    for S in 'LR':
        for n, a, b in (('gob', ('brust', 'ws3'), 'obe'), ('gel', ('obe',), 'ell'), ('gvp', ('ell',), 'vpf'), ('ghu', ('becken', 'ws1'), 'hue'), ('gkn', ('hue',), 'knie'), ('gsp', ('knie',), 'spr')):
            a = [idx[q if n in ('gob', 'ghu') else q + S] for q in a]; b = idx[b + S]; u = W[:, a].sum(1); m = np.minimum(u, W[:, b]) * (.8 if n in ('gob', 'ghu') else 1); W[:, a] *= (1 - m / np.maximum(u, 1e-9))[:, None]; W[:, b] -= m; W = np.c_[W, 2 * m]; idx[n + S] = len(B); B.append((n + S, a[0], B[b][2]))
    return W
def vier(W): J = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, J, 1); w[w < .01] = 0; return J, w / w.sum(1, keepdims=True)

# --- Augäpfel, Lider, Lidrand, Schnurrhaare (Eckpunktfarben)
hexf = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])**2.2
class Netz:
    def __init__(s): s.P, s.C, s.B, s.F, s.U, s.n = [], [], [], [], [], 0
    def dazu(s, P, F, c, b, U=None): P = np.array(P, float); s.F.append(np.array(F, int) + s.n); s.P.append(P); s.C.append(np.broadcast_to(c, P.shape)); s.B.append(np.full(len(P), b)); s.U.append(U if U is not None else np.zeros((len(P), 2))); s.n += len(P)
    def fertig(s, nb): P, C, B, F, U = np.concatenate(s.P), np.concatenate(s.C), np.concatenate(s.B), np.concatenate(s.F), np.concatenate(s.U); return dict(P=P, C=C, F=F, U=U, N=normalen(P, F), J=np.stack([B, B * 0, B * 0, B * 0], 1), W=np.tile([1., 0, 0, 0], (len(P), 1)))
def gitter(n, m, zu=False): return [t for i in range(n - 1) for k in range(m if zu else m - 1) for t in ((i * m + k, (i + 1) * m + k, i * m + (k + 1) % m), (i * m + (k + 1) % m, (i + 1) * m + k, (i + 1) * m + (k + 1) % m))]
def vorn(P, F, x, y):  # vorderste Stelle der Haut hinter (x, y)
    T = P[F]; d = (T[:, 1, 0] - T[:, 0, 0]) * (T[:, 2, 1] - T[:, 0, 1]) - (T[:, 2, 0] - T[:, 0, 0]) * (T[:, 1, 1] - T[:, 0, 1]) + 1e-15; u, v = x - T[:, 0, 0], y - T[:, 0, 1]
    b = (u * (T[:, 2, 1] - T[:, 0, 1]) - (T[:, 2, 0] - T[:, 0, 0]) * v) / d; c = ((T[:, 1, 0] - T[:, 0, 0]) * v - u * (T[:, 1, 1] - T[:, 0, 1])) / d; g = (b >= 0) & (c >= 0) & (b + c <= 1); return ((1 - b - c) * T[:, 0, 2] + b * T[:, 1, 2] + c * T[:, 2, 2])[g].max()
def augen(kugel, idx, fell_uv, haut):
    A, L = Netz(), Netz(); c0, r = kugel; rA = r - .0016; rL = r - .0002; ix, iy, irx, iry = M['iris']; px, py = M['pupille']; fd, fh, fr = map(hexf, M['farbe']); weiss, schwarz = hexf('#fbfaf4'), hexf('#0c0a0b')
    for s, S in ((1, 'L'), (-1, 'R')):
        c = c0 * V(s, 1, 1); q = V(s * ix, iy, 0) - c; q[2] = np.sqrt(max(rA**2 - q[0]**2 - q[1]**2, 0)); ax = q / rA; ux = np.cross([0, 1, 0], ax); ux /= np.linalg.norm(ux); uy = np.cross(ax, ux); n = 20; w = np.arange(n) / n * 2 * np.pi; P, C = [], []
        def ring(rx, ry, f):
            for a in w:
                x, y = rx * np.cos(a), ry * np.sin(a); d = np.hypot(x, y); th = d / rA; d = d or 1; P.append(c + rA * (ax * np.cos(th) + (ux * x + uy * y) / d * np.sin(th))); C.append(f(np.sin(a)) if callable(f) else f)
        ver = lambda t: lambda h: (fd * (1 - t) + fh * t) * (1 - .42 * stufe(-.1, 1, h)) + fh * .25 * stufe(.2, 1, -h)
        ring(1e-5, 1e-5, schwarz); ring(px, py, schwarz); ring(px * 1.04, py * 1.04, ver(.85)); ring(irx * .9, iry * .9, ver(.15)); ring(irx * .97, iry * .97, fr); ring(irx * 1.03, iry * 1.03, weiss * .8); ring(irx * 1.2, iry * 1.2, weiss)
        for th in (60, 95): ring(max(rad(th) * rA, irx * 1.3), max(rad(th) * rA, iry * 1.3), weiss * (.95 if th < 60 else .8))
        A.dazu(P, gitter(len(P) // n, n, True), np.array(C), idx['auge' + S])
        for hx, hy, hr in ((-.42, .50, .17), (.52, .42, .10)):  # Glanzlichter bleiben stehen, wenn das Auge wandert
            m = q + ux * hx * irx + uy * hy * iry; m /= np.linalg.norm(m); e = np.cross([0, 1, 0], m); e /= np.linalg.norm(e); f = np.cross(m, e); H = [c + (rA + .0005) * m] + [c + (rA + .0004) * m + (e * np.cos(a) + f * np.sin(a)) * hr * irx for a in np.arange(10) / 10 * 2 * np.pi]; A.dazu(H, [(0, 1 + k, 1 + (k + 1) % 10) for k in range(10)], V(1, 1, 1), idx['kopf'])
        # Lider: Kugelschalen, die sich um die Querachse des Auges drehen; Ruhehaltung offen
        psi = s * M['psi']; X, Z = V(np.cos(psi), 0, -np.sin(psi)), V(np.sin(psi), 0, np.cos(psi)); o, u = LID['auf'], LID['ab']
        for ob, bein, e0, sp in ((1, 'lido', o, 72), (-1, 'lidu', u, 60)):
            na, ne = 11, 5; a = np.linspace(-80, 80, na); G = [(rad(q), rad(e0 + ob * t * sp)) for t in np.linspace(0, 1, ne) for q in a]; P = np.array([c + rL * (X * np.sin(q) + np.cos(q) * (V(0, 1, 0) * np.sin(e) + Z * np.cos(e))) for q, e in G]); f = [t if ob < 0 else t[::-1] for t in gitter(ne, na)]
            uv = np.array([(np.sin(q) * rL * .55, ob * (e - rad(e0)) * rL * .6) for q, e in G]); L.dazu(P, f, V(1, 1, 1), idx[bein + S], fell_uv(uv))
            for k, g in ((0, 1),): # Lidrand: bei Milo hell, sonst sieht man seine geschlossenen Augen im schwarzen Fell nicht
                K = P[:na]; di = (K - c) / rL; un = np.cross(X, di); un /= np.linalg.norm(un, axis=1, keepdims=True) + 1e-9; t = (.0013 if ob > 0 else .0007) * (r / .035); R = np.concatenate([K + di * .0002 + un * -ob * -t * .2, K + di * .0011, K + di * .0002 + un * ob * t, K - di * .0012]); A.dazu(R, [t if ob > 0 else t[::-1] for t in gitter(4, na)], hexf(M['lidrand'] if ob > 0 else '#17131a'), idx[bein + S])
    for x, y, z, vor, hoch, l in M['haare']:
        for s in (1, -1):
            d = V(s * np.cos(rad(vor)), 0, np.sin(rad(vor))) * np.cos(rad(hoch)) + V(0, np.sin(rad(hoch)), 0); n = 5; t = np.linspace(0, 1, n); K = V(s * x, y, haut(s * x, y) - .001) + np.outer(t * l, d) + np.outer(t * t * l, V(0, -.16, -.32 if vor > -20 else .1)); q = np.cross(d, [0, 0, 1]); q /= np.linalg.norm(q); p = np.cross(d, q)
            R = np.concatenate([[k + (q * np.cos(a) + p * np.sin(a)) * (.00072 * (1 - .8 * e)) for a in rad(V(0, 120, 240))] for k, e in zip(K, t)]); A.dazu(R, [f[::-1] for f in gitter(n, 3, True)], hexf(M['haarfarbe']), idx['kopf'])
    return A, L
def zunge(A, idx, z):  # kleine rosa Zunge, liegt in Ruhe winzig hinter dem Mund; js/katze.js schiebt sie beim Lecken heraus
    l, b, d = M['zunge'][2:]; R = []; n = 8
    for t, w in ((0, .7), (.3, .95), (.62, 1), (.87, .72)): R += [z + V(np.cos(a) * b * w, np.sin(a) * d * (1 - .3 * t) - .12 * l * t * t - (.35 * d * (abs(np.cos(a)) < .3) if np.sin(a) > 0 else 0), t * l) for a in np.arange(n) / n * 2 * np.pi]
    R.append(z + V(0, -.13 * l, l)); k = len(R) - 1; A.dazu(R, [t[::-1] for t in gitter(4, n, True)] + [(k, 3 * n + i, 3 * n + (i + 1) % n) for i in range(n)], hexf('#f08a94'), idx['zunge'])
def fellfleck(P, U, F, I, m, tP):  # Stück Fell in der Textur, das gross genug und ungeteilt ist, für die Lider
    b = np.linspace(-.022, .022, 9); G = np.stack(np.meshgrid(b * 1.1, b), 2).reshape(-1, 2); best = (9e9, None); ziel = np.array(M['lidfarbe']); C = P[F].mean(1); n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    for k in np.where((np.linalg.norm(n, axis=1) > 2e-5) & (C[:, 1] > .1))[0][::2]:
        t = P[F[k]]; N = n[k] / np.linalg.norm(n[k]); h = V(0, 1, 0) - N * N[1]; h /= np.linalg.norm(h) + 1e-9; q = np.cross(h, N); X = np.stack([(t - C[k]) @ q, (t - C[k]) @ h], 1); D = np.linalg.solve(np.c_[X, np.ones(3)], U[F[k]]); uv = np.c_[G, np.ones(len(G))] @ D; ij = (uv * 1024).astype(int)
        if (ij < 0).any() or (ij > 1023).any() or not m[ij[:, 1], ij[:, 0]].all(): continue
        w = tP[ij[:, 1], ij[:, 0]]; soll = C[k] + G @ np.stack([q, h]); f = np.linalg.norm(w - soll, axis=1).max()
        if f > .014: continue
        c = I[ij[:, 1], ij[:, 0]]; g = 3 * abs(c.mean(0) - ziel).sum() + 6 * c.std(0).sum() + f * 10
        if g < best[0]: best = (g, D, C[k])
    print('Lidfell von', best[2], best[0]); D = best[1]; return lambda q: np.c_[q - [0, .006], np.ones(len(q))] @ D

M['griff'] = {'momo': dict(obe=(.036, .066), ell=(.024, .044), hue=(.050, .082), knie=(.034, .056)), 'milo': dict(obe=(.046, .078), ell=(.036, .056), hue=(.060, .092), knie=(.042, .064))}[NAME]; M['zunge'] = {'momo': (.3125, -.010, .034, .0088, .0024), 'milo': (.267, -.012, .042, .0115, .0030)}[NAME]
M['kopfband'] = {'momo': (-.035, .03), 'milo': (-.03, .035)}[NAME]; M['psi'] = rad({'momo': 16, 'milo': 6}[NAME])
P, N, U, F, roh = lies(f'{WURZEL}/.lokal/modelle/{NAME}_roh.glb'); alt = ZW and f'{ZW}/{NAME}_tex.npz'
if alt and os.path.exists(alt): D = np.load(alt); I, m, tP = D['I'], D['m'], D['tP']
else:
    I = bild_laden(roh); I = (I[::2, ::2] + I[1::2, ::2] + I[::2, 1::2] + I[1::2, 1::2]) / 4; m, tP, tN = raster(U, F, 1024, P, N); q, _, _ = ausrichten(tP[m].astype(float), tN[m].astype(float)); f = augfeld(q); I = entlichten(I, m, tP, tN, f < .0015); tP[m] = q
    if NAME == 'milo': k = I[m]; w = ((f > -.0012) * (1 - stufe(.0025, .0045, f)) * (np.abs(q[:, 0]) < .07))[:, None]; I[m] = k * (1 - w) + w * V(.225, .22, .24)  # gemalte Augenränder überdecken
    if alt: np.savez(alt, I=I, m=m, tP=tP)
P, N, s = ausrichten(P, N); fern = verkleinern(P, U, F, 2950, lambda p: np.where(stufe(-.02, .04, (p - V(0, *M['nacken'][2])) @ M['richt']) > .5, .55, 1))
kopfnah = lambda p: np.where((p - V(0, *M['nacken'][2])) @ M['richt'] > .0, .12, 1); P, U, F = verkleinern(P, U, F, M['nah'] - 1580, kopfnah)
# Rand fein teilen, Auge ausschneiden
kugel = (V(*M['kugel'][:3]), M['kugel'][3])
def fein(a, b): f, g = augfeld(a), augfeld(b); l = np.linalg.norm(a - b, axis=1); return np.where((l > .0062) & (np.minimum(abs(f), abs(g)) < .004), .5, np.nan)
att = [P, U]
for _ in range(2): att, F = teilen(att, F, fein)
def schnitt(a, b): f, g = augfeld(a), augfeld(b); f, g = [np.where(abs(h) < 2e-4, 2e-4, h) for h in (f, g)]; return np.where((f * g < 0) & (abs(f) < .5) & (abs(g) < .5), f / (f - g + 1e-12), np.nan)
att, F = teilen(att, F, schnitt); P, U = att; f = np.where(abs(augfeld(P)) < 3e-4, 0, augfeld(P)); F = F[~((f[F] <= 0).all(1) & (f[F] < 1).all(1))]
B, idx, t = skelett(P); E = glieder(B, idx, t); W = halbe(gewichte(P, F, B, idx, E), B, idx); nk = len(B)
for s, S in ((1, 'L'), (-1, 'R')):
    for n in ('auge', 'lido', 'lidu'): idx[n + S] = len(B); B.append((n + S, idx['kopf'], kugel[0] * V(s, 1, 1)))
MUND = V(0, M['zunge'][0], vorn(P, F, .0005, M['zunge'][0]) + M['zunge'][1]); idx['zunge'] = len(B); B.append(('zunge', idx['kopf'], MUND))
y = np.degrees(np.arcsin(np.clip((RAND[:, 1] - kugel[0][1]) / kugel[1], -1, 1))); LID = dict(auf=float(y.max()) + 5, ab=float(y.min()) - 5); print('Lid', LID, 'Dreiecke Fell', len(F))
A, L = augen(kugel, idx, fellfleck(P, U, F, I, m, tP), lambda x, y: vorn(P, F, x, y)); zunge(A, idx, MUND); A0 = A
# Lidrand der Haut: Schnittkante nach innen ziehen, dunkel
i, v = verschweissen(P); G = v[F]; K = {}
for a, b, c in G.tolist():
    for e in ((a, b), (b, c), (c, a)): K[e] = K.get(e, 0) + 1
q = P[i]; kante = [e for e in K if (e[1], e[0]) not in K]; print('Randkanten', len(kante))
for a, b in kante:
    c = kugel[0] * V(np.sign(q[a][0]), 1, 1); p = [q[a], q[b]]; R = []
    for w in p: d = c - w; d /= np.linalg.norm(d); z = c + V(0, 0, .02) - w; z[2] = 0; z /= np.linalg.norm(z); R += [w + (w - c) * .004, w + z * .0011 + d * -.0002, w + z * .0006 + d * .005]
    A.dazu([R[0], R[3], R[1], R[4], R[2], R[5]], [(0, 2, 1), (1, 2, 3), (2, 4, 3), (3, 4, 5)], hexf('#1b161c'), idx['kopf'])
A, L = A.fertig(len(B)), L.fertig(len(B))
for s, S in ((1, 'L'), (-1, 'R')): k = A['J'][:, 0] == idx['auge' + S]; d = A['P'][k] - kugel[0] * V(s, 1, 1); A['N'][k] = d / np.linalg.norm(d, axis=1, keepdims=True)
J, w = vier(W); fell = dict(name='fell', P=np.concatenate([P, L['P']]), N=np.concatenate([normalen(P, F), L['N']]), U=np.concatenate([U, L['U']]), F=np.concatenate([F, L['F'] + len(P)]), J=np.concatenate([J, L['J']]), W=np.concatenate([w, L['W']]), mat=0); del A['U']; A.update(name='augen', mat=1)
fP, fU, fF = fern; k = np.concatenate([((fP[a:a + 200, None] - P[None])**2).sum(2).argmin(1) for a in range(0, len(fP), 200)]); fJ, fw = vier(W[k]); ferne = dict(name='fern', P=fP, N=normalen(fP, fF), U=fU, F=fF, J=fJ, W=fw, mat=0)
EXTRA = dict(schwanz=[t[8].round(4).tolist()], lid=LID, psi=float(M['psi'])); aus = ZW or f'{WURZEL}/modelle'
bild = jpeg(I, 88); schreib(f'{WURZEL}/modelle/{NAME}.glb', [fell, A], B, bild, EXTRA); schreib(f'{WURZEL}/modelle/{NAME}_fern.glb', [ferne], B, jpeg((I[::2, ::2] + I[1::2, ::2] + I[::2, 1::2] + I[1::2, 1::2]) / 4, 85))
if ZW: json.dump({n: o.round(4).tolist() for n, _, o in B}, open(f'{ZW}/{NAME}_knochen.json', 'w')); np.savez(f'{ZW}/{NAME}_w.npz', P=P, F=F, W=W, n=[b[0] for b in B])
