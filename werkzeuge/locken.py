# Lemars Locken: aus den kantigen Haarklumpen des Rohmodells wird eine glatte dunkle Kappe, darauf sitzen viele kleine Ringellocken.
# gesicht.py ruft locken(objekt, masse, (k, x0, z0)) auf, wenn die Maße einen Block "locken" haben; Ergebnis: Netze "koerper_haare" und "koerper_haare_fern" am Knochen head.
# Zwei Sorten: "Rosetten" (kleine gewölbte Schilde, eingerollte Locke als Bild mit Relief) decken fein, echte Röhrenlocken lockern Rand und Ansatz auf.
# Alles mit festem Keim, also wiederholbar. Längen in Tausendsteln der Rohhöhe (te).
import bpy, bmesh, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from gesicht import _bild, _lies, _stufe, LICHT

KACHEL, SP = 128, 4  # Atlas 4 x 4: 14 eingerollte Locken, letzte zwei Kacheln Strähne

def atlas(rnd):  # Farbe mit Deckung und Relief der Locken, gerechnet statt gemalt
    N = KACHEL * SP; F = np.zeros((N, N, 4), np.float32); R = np.zeros((N, N, 3), np.float32); R[:] = (.5, .5, 1); dunkel, braun, warm = np.array([.115, .066, .045]), np.array([.42, .265, .18]), np.array([.8, .54, .36])
    yy, xx = np.mgrid[0:KACHEL, 0:KACHEL]; x = (xx + .5) / KACHEL * 2 - 1; y = (yy + .5) / KACHEL * 2 - 1
    for nr in range(SP * SP):
        h = np.full((KACHEL, KACHEL), -9.); nx, ny, seite, lang = (np.zeros_like(h) for _ in range(4))
        if nr < 14:
            um, a0, dreh, r0, r1, dick = rnd.uniform(1.5, 2.15), rnd.uniform(0, 6.28), rnd.choice([-1, 1]), rnd.uniform(.66, .74), rnd.uniform(.1, .2), rnd.uniform(.19, .235); schwanz = rnd.uniform(.0, .28)
            for t in np.linspace(0, 1, 260):
                r = r0 + (r1 - r0) * t ** .85; r += schwanz * max(0, .18 - t) / .18; a = a0 + dreh * t * um * 6.283; px, py = r * math.cos(a) * .97, r * math.sin(a) * .97; d = dick * (1 - .45 * t) * min(1, .35 + t * 7) * min(1, .3 + (1 - t) * 6); q = np.hypot(x - px, y - py) / d; z = np.where(q < 1, t * .42 + d * np.sqrt(np.clip(1 - q * q, 0, 1)), -9.)
                neu = z > h; h = np.where(neu, z, h); quer = ((x - px) * math.cos(a) + (y - py) * math.sin(a)) / d; nx = np.where(neu, quer * math.cos(a), nx); ny = np.where(neu, quer * math.sin(a), ny); seite = np.where(neu, quer, seite); lang = np.where(neu, t, lang)
        else: h[:] = 0; seite = x; lang = (y + 1) / 2; nx = x * .8
        da = h > -5; st = sum(np.sin(seite * f + p + 1.6 * np.sin(lang * g + p)) * w for f, g, p, w in zip((7, 13, 23), (5, 9, 14), rnd.uniform(0, 6, 3), (.5, .32, .2))) # feine Haare längs der Locke
        glanz = np.clip(.5 - seite * .12 + st * .3, 0, 1) * (1 - np.clip(np.abs(seite), 0, 1) ** 3 * .8); tief = np.clip(.5 + h * .9, .4, 1) if nr < 14 else .9
        c = (dunkel + (braun - dunkel) * np.clip(glanz * 1.7, 0, 1)[..., None] + (warm - braun) * (np.clip(glanz - .52, 0, 1) * .85)[..., None]) * np.asarray(tief)[..., None] * rnd.uniform(.82, 1.12)
        a, b = nr // SP * KACHEL, nr % SP * KACHEL; c = np.where(da[..., None], c, dunkel * .9); F[a:a + KACHEL, b:b + KACHEL, :3] = c; F[a:a + KACHEL, b:b + KACHEL, 3] = da
        n = np.stack([np.clip(nx - st * .1, -.9, .9), np.clip(ny, -.9, .9), np.zeros_like(nx)], -1); n[..., 2] = np.sqrt(np.clip(1 - n[..., 0] ** 2 - n[..., 1] ** 2, .15, 1)); n /= np.linalg.norm(n, axis=-1, keepdims=True); R[a:a + KACHEL, b:b + KACHEL] = np.where(da[..., None], n * .5 + .5, (.5, .5, 1))
    bilder = []
    for name, d in (('haare', F), ('haare_relief', np.concatenate([R, np.ones((N, N, 1))], -1))):
        i = bpy.data.images.new(name, N, N, alpha=name == 'haare'); i.colorspace_settings.name = 'sRGB' if name == 'haare' else 'Non-Color'; i.pixels.foreach_set(d.astype(np.float32).ravel()); i.update(); i.pack(); bilder.append(i)
    return bilder

def kappe(o, versatz, L):  # Klumpen erkennen, glätten, eindrücken, vereinfachen, dunkel färben
    k, x0, z0 = versatz; me = o.data; q = lambda co: np.array([(co[0] - x0) / k, (co[2] - z0) / k, -co[1] / k]); bm = bmesh.new(); bm.from_mesh(me); uv = bm.loops.layers.uv[0]; bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
    img = next(n.image for n in me.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and n.image.colorspace_settings.name == 'sRGB'); B = _bild(img); P = np.array([q(v.co) for v in bm.verts]); mitte = np.array([[*q(f.calc_center_median())] for f in bm.faces])
    UV = np.array([np.mean([l[uv].uv[:] for l in f.loops], 0) for f in bm.faces]); hell = np.mean([_lies(B, UV + d)[:, :3] @ LICHT for d in ((0, 0), (.001, 0), (0, .001), (-.001, 0), (0, -.001))], 0)
    x, y, z = mitte.T; vorne = L['gesicht_vorn']; ist = ((hell < .3) | (y > 440) | ((y > 408) & (z < 12))) & (y > L['unten']) & ~((np.abs(x) < 43) & (y < 423) & (z > vorne)) & ~((z > vorne) & (y < 405))
    for _ in range(4): # Mehrheit der Nachbarn, damit der Ansatz sauber wird
        ist = np.array([sum(ist[g.index] for e in f.edges for g in e.link_faces if g is not f) + ist[f.index] >= 2.5 if y[f.index] > L['unten'] else False for f in bm.faces])
    haar = {v.index for f in bm.faces if ist[f.index] for v in f.verts}; rand = {v.index for f in bm.faces if not ist[f.index] for v in f.verts} & haar; innen = haar - rand
    nb = [[e.other_vert(v).index for e in v.link_edges] for v in bm.verts]; fern = np.full(len(P), 99); front = list(rand); fern[front] = 0
    while front:
        neu = []
        for i in front:
            for j in nb[i]:
                if j in innen and fern[j] > fern[i] + 1: fern[j] = fern[i] + 1; neu.append(j)
        front = neu
    idx = np.array(sorted(innen)); Z = np.array(L['mitte'])
    for _ in range(26): neu = P.copy(); neu[idx] = [np.mean(P[nb[i]], 0) for i in idx]; P = .35 * P + .65 * neu
    d = P[idx] - Z; r = np.linalg.norm(d, axis=1)[:, None]; P[idx] = Z + d / r * (r - L['ein'] * np.clip(fern[idx] / 5, 0, 1)[:, None])
    for _ in range(8): neu = P.copy(); neu[idx] = [np.mean(P[nb[i]], 0) for i in idx]; P = .5 * P + .5 * neu
    for i in idx: a = P[i]; bm.verts[int(i)].co = Vector((a[0] * k + x0, -a[2] * k, a[1] * k + z0))
    # Farbe: alles Haar in der Textur dunkel, eine Spur der alten Zeichnung bleibt
    # Unterhalb des Haaransatzes gehört die geglättete Stirnlocke zur Stirn und wird Haut
    stirnhaut = np.median(_lies(B, UV)[(~ist) & (np.abs(x) < 25) & (y > 422) & (y < 440) & (z > vorne) & (hell > .3), :3], 0); a, c = L['ansatz']; mitte = np.array([P[[v.index for v in f.verts]].mean(0) for f in bm.faces]); x, y, z = mitte.T; frei = ist & (z > 15) & (np.abs(x) < 46) & (y < a - c * (np.abs(x) / 40) ** 2)
    h, b = B.shape[:2]; ton = np.array([.175, .11, .078])
    for f in bm.faces:
        if not ist[f.index]: continue
        s = np.array([l[uv].uv[:] for l in f.loops]) * (b, h); d = (s[1, 0] - s[0, 0]) * (s[2, 1] - s[0, 1]) - (s[2, 0] - s[0, 0]) * (s[1, 1] - s[0, 1]); a0, b0 = np.floor(s.min(0) - 2).astype(int).clip(0); a1, b1 = np.ceil(s.max(0) + 2).astype(int)
        if abs(d) < 1e-6: continue
        gx, gy = np.meshgrid(np.arange(a0, min(a1, b)), np.arange(b0, min(b1, h))); w1 = ((gx + .5 - s[0, 0]) * (s[2, 1] - s[0, 1]) - (s[2, 0] - s[0, 0]) * (gy + .5 - s[0, 1])) / d; w2 = ((s[1, 0] - s[0, 0]) * (gy + .5 - s[0, 1]) - (gx + .5 - s[0, 0]) * (s[1, 1] - s[0, 1])) / d; ok = np.minimum(np.minimum(w1, w2), 1 - w1 - w2) > -2 * np.sqrt(abs(d)) / abs(d); jy, jx = gy[ok], gx[ok]; alt = B[jy, jx, :3]; B[jy, jx, :3] = stirnhaut if frei[f.index] else ton * (.75 + .5 * np.clip((alt @ LICHT)[:, None] / .15, 0, 1.2))
    img.pixels.foreach_set(B.ravel()); img.update(); img.pack(); flaechen = [f for f in bm.faces if ist[f.index] and not frei[f.index]]
    # Fläche zum Bestreuen merken, dann die Kappe ausdünnen
    bm.normal_update(); S = [([np.array(v.co) for v in f.verts], np.array(f.normal), min(fern[v.index] for v in f.verts)) for f in flaechen]; vorher = int(ist.sum()); g = o.vertex_groups.new(name='_kappe'); bm.to_mesh(me); bm.free(); g.add([int(i) for i in innen], 1, 'REPLACE')
    bpy.context.view_layer.objects.active = o; stapel = [(m.name, m.show_viewport) for m in o.modifiers]; m = o.modifiers.new('duenn', 'DECIMATE'); m.vertex_group = '_kappe'; m.vertex_group_factor = 1; alle = sum(len(p.vertices) - 2 for p in me.polygons); m.ratio = (alle - vorher + L['kappe']) / alle; o.modifiers.move(len(o.modifiers) - 1, 0); bpy.ops.object.modifier_apply(modifier='duenn'); o.vertex_groups.remove(o.vertex_groups['_kappe']); me.shade_smooth()
    print('LOCKEN: Haar', vorher, 'Dreiecke, Körper jetzt', sum(len(p.vertices) - 2 for p in o.data.polygons), 'von', alle); return S

class Netz:
    def __init__(s): s.v, s.n, s.f, s.u = [], [], [], []
    def punkt(s, p, n, u): s.v.append(p); s.n.append(n / (np.linalg.norm(n) + 1e-9)); s.u.append(u); return len(s.v) - 1
    def objekt(s, name, o, mat):
        me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, p)) for p in s.v], [], s.f); uv = me.uv_layers.new(name='UVMap'); me.materials.append(mat)
        for l in me.loops: uv.data[l.index].uv = s.u[l.vertex_index]
        me.shade_smooth(); me.normals_split_custom_set_from_vertices([tuple(map(float, n)) for n in s.n]); h = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(h); r = o.parent
        g = h.vertex_groups.new(name='head'); g.add(range(len(me.vertices)), 1, 'REPLACE')
        if r: h.parent = r; m = h.modifiers.new('skelett', 'ARMATURE'); m.object = r
        return h

def rahmen(n, dreh):
    a = np.cross(n, (0, 0, 1) if abs(n[2]) < .9 else (0, 1, 0)); a /= np.linalg.norm(a); b = np.cross(n, a); return a * math.cos(dreh) + b * math.sin(dreh), b * math.cos(dreh) - a * math.sin(dreh)

def rosette(M, p, n, R, rnd, kopf, ecken=5):  # ecken=4: flaches Schild aus zwei Dreiecken als Füllung darunter
    a, b = rahmen(n, rnd.uniform(0, 6.28)); nr = int(rnd.integers(0, 14)); u0, v0 = nr % SP / SP, nr // SP / SP; uv = lambda x, y: (u0 + (x * .97 + 1) / 2 / SP, v0 + (y * .97 + 1) / 2 / SP); weit = 1 / math.cos(math.pi / ecken)
    m = ecken > 4 and M.punkt(p + n * R * .42, n + kopf * .6, uv(0, 0)); ring = []
    for i in range(ecken): w = (i + .5) / ecken * 6.283; x, y = math.cos(w) * weit, math.sin(w) * weit; x, y = max(-1, min(1, x)), max(-1, min(1, y)); ring.append(M.punkt(p + (a * x + b * y) * R - n * R * .12, n * .75 + kopf * .6 + (a * x + b * y) * .75, uv(x, y)))
    M.f += [(ring[0], ring[1], ring[2]), (ring[0], ring[2], ring[3])] if ecken == 4 else [(m, ring[i], ring[(i + 1) % ecken]) for i in range(ecken)]

def ringel(M, p, n, achse, R, rho, um, stufen, steig, rnd, hang=0.):  # echte Locke: Wendel als dreikantige Röhre mit runden Normalen
    a, b = rahmen(achse, rnd.uniform(0, 6.28)); s = rnd.choice([-1, 1]); C = []
    for i in range(stufen + 1): t = i / stufen; w = s * t * um * 6.283; r = R * (1 - .42 * t); C.append(p + (a * math.cos(w) + b * math.sin(w)) * r + achse * steig * t + np.array((0, 0, -hang * t)))
    C = np.array(C); u0, v0 = 2 / SP, 3 / SP; alt = []
    for i in range(stufen + 1):
        t = i / stufen; T = C[min(i + 1, stufen)] - C[max(i - 1, 0)]; T /= np.linalg.norm(T); q = n - T * (n @ T); q /= np.linalg.norm(q) + 1e-9; e = np.cross(T, q); d = rho * min(1, .55 + t * 3) * (1 if i < stufen else .3) * (1 - .3 * t); neu = []
        for j in range(3): w = j / 3 * 6.283; z = q * math.cos(w) + e * math.sin(w); neu.append(M.punkt(C[i] + z * d, z, (u0 + (.06 + .38 * abs(((j / 3 * 2 + 1) % 2) - 1) * 1.4) / SP, v0 + (.05 + .9 * t) / SP)))
        if alt: M.f += [f for j in range(3) for f in ((alt[j], alt[(j + 1) % 3], neu[(j + 1) % 3]), (alt[j], neu[(j + 1) % 3], neu[j]))]
        alt = neu
    M.f.append((alt[0], alt[1], alt[2]))

def locken(o, masse, versatz):
    L = masse['locken']; k, x0, z0 = versatz; rnd = np.random.default_rng(L.get('keim', 7)); S = kappe(o, versatz, L); farbe, relief = atlas(rnd)
    mat = bpy.data.materials.new('haare'); mat.use_nodes = True; t = mat.node_tree; b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED'); b.inputs['Metallic'].default_value = 0; b.inputs['Roughness'].default_value = .58; mat.surface_render_method = 'DITHERED'
    i = t.nodes.new('ShaderNodeTexImage'); i.image = farbe; t.links.new(i.outputs['Color'], b.inputs['Base Color']); t.links.new(i.outputs['Alpha'], b.inputs['Alpha']); j = t.nodes.new('ShaderNodeTexImage'); j.image = relief; m = t.nodes.new('ShaderNodeNormalMap'); t.links.new(j.outputs['Color'], m.inputs['Color']); t.links.new(m.outputs['Normal'], b.inputs['Normal'])
    A = np.array([np.linalg.norm(np.cross(v[1] - v[0], v[2] - v[0])) / 2 for v, _, _ in S]); Z = np.array([L['mitte'][0] * k + x0, -L['mitte'][2] * k, L['mitte'][1] * k + z0]); print('LOCKEN: Fläche', round(A.sum() * 1e4), 'cm2')
    def streuen(zahl, abstand):  # gleichmäßig: neue Punkte nur mit Abstand zu den alten
        P = []; ab = abstand * k
        for _ in range(zahl * 40):
            if len(P) >= zahl: break
            v, n, fern = S[rnd.choice(len(S), p=A / A.sum())]; r = rnd.random(2); r = 1 - r if r.sum() > 1 else r; p = v[0] + (v[1] - v[0]) * r[0] + (v[2] - v[0]) * r[1]
            if P and min(np.sum((p - q[0]) ** 2) for q in P) < ab * ab: ab *= .9995; continue
            aus = p - Z; aus /= np.linalg.norm(aus); n = n * .5 + aus * .5; P.append((p, n / np.linalg.norm(n), fern))
        return P
    fern = Netz(); M = Netz()
    for lage in L['rosetten']:  # [Zahl, Abstand, Radius von, bis, Höhe von, bis, Neigung, Ecken]
        zahl, ab, r0, r1, h0, h1, neig, ecken = lage
        for p, n, f in streuen(int(zahl), ab): R = rnd.uniform(r0, r1) * k; z = n + rnd.normal(0, neig, 3); z /= np.linalg.norm(z); rosette(M, p + n * rnd.uniform(h0, h1) * k * min(1, .35 + f / 5), z, R, rnd, n, int(ecken))
    zahl, ab, r0, r1, h0, h1, st = L['ringel']
    for p, n, f in streuen(int(zahl), ab):
        a, bb = rahmen(n, rnd.uniform(0, 6.28)); q = rnd.uniform(.15, .95); ax = n * (1 - q) + a * q; ax /= np.linalg.norm(ax); R = rnd.uniform(r0, r1) * k; ringel(M, p + n * rnd.uniform(h0, h1) * k * min(1, .4 + f / 5), n, ax, R, R * .36, rnd.uniform(1.1, 1.45), int(st), R * rnd.uniform(.5, 1.1), rnd)
    ecken = np.array([v[0] for v, _, _ in S]); te = np.stack([(ecken[:, 0] - x0) / k, (ecken[:, 2] - z0) / k, -ecken[:, 1] / k], 1)
    for x, y, R, um, lang in L.get('stirn', []): nah = te[np.argsort(np.hypot(te[:, 0] - x, te[:, 1] - y) - te[:, 2] * .2)[:6], 2].max(); ringel(M, np.array([x * k + x0, -(nah + R * .7) * k, y * k + z0]), np.array([0, -1., .1]), np.array([rnd.uniform(-.4, .4), -1., -.3]) / 1.08, R * k, R * k * .36, um, int(um * 11), R * k * .7, rnd, lang * k * .5)
    for p, n, f in streuen(170, 12): rosette(fern, p + n * 3 * k * min(1, .35 + f / 5), n, rnd.uniform(13, 16) * k, rnd, n)
    h = M.objekt('koerper_haare', o, mat); g = fern.objekt('koerper_haare_fern', o, mat); print('LOCKEN:', len(M.f), 'Dreiecke, fern', len(fern.f)); return h, g
