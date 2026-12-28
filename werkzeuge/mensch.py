# Aus einem Rohmodell in A-Haltung wird eine Spielfigur mit Skelett, weichen Gewichten und Gesicht.
# blender -b --factory-startup -P werkzeuge/mensch.py -- <name> [vorschlag]
#   liest  .lokal/modelle/<name>_roh.glb und werkzeuge/masse_<name>.json (fehlt sie, wird sie aus der Form vorgeschlagen)
#   ruft   werkzeuge/gesicht.py: gesicht(objekt, masse), falls vorhanden
#   schreibt modelle/<name>.glb mit den Netzen koerper und koerper_fern (gleiches Skelett)
# Achsen in der JSON wie im Spiel: x = linke Seite der Figur, y = hoch, z = vorn; Meter. In Blender: (x, -z, y).
#
# Wahlweise in der JSON: vor (Meter), schlicht (Mitschüler: kein Relief, sehr leichte ferne Fassung), dreiecke, fern (Ziele; Gesicht und Hände bleiben fein), kragen_schraeg [vorn, hinten], am_kopf / am_rumpf (Kästen |x0| |x1| y0 y1 z0 z1
#   in Tausendsteln, y von der Mitte), haarfall [unten, oben, Kopfanteil unten] für offenes Haar, haenger (Zöpfe: oben Kopf, unten Brust;
#   mit knochen [Stellen auf der Linie] bekommt jede Seite eigene Gelenke zl1.. und zr1.., haarknochen: dasselbe für offenes Haar als eine Kette zh1..).
#
# Für gesicht(objekt, masse): objekt ist das eine Netz, schon in Metern, mit Gewichten je Knochenname und objekt.parent = Skelett.
#   Farbe liegt noch unverändert auf der 2048er Originaltextur (UV wie im Rohmodell, erstes Material); gepackt wird erst danach.
#   Formschlüssel, neue Knochen (Kind von head) und eigene Netze (parent = Skelett, Armature-Modifikator) sind erlaubt und werden mit exportiert.
import bpy, bmesh, sys, os, json, math
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ORT = os.path.dirname(os.path.abspath(__file__)); WURZEL = os.path.dirname(ORT); sys.path.insert(0, ORT)
SEITEN = (('L', 1), ('R', -1))
zuB = lambda p: Vector((p[0], -p[2], p[1]))
def weich(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

# --- Laden und Ausrichten
def laden(name, groesse, vor=0): # vor: um so viel nach vorn rücken (wenn Haare die Mitte verschieben)
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.path.join(WURZEL, '.lokal', 'modelle', name + '_roh.glb'))
    o = [x for x in bpy.data.objects if x.type == 'MESH'][0]; o.name = o.data.name = 'koerper'; me = o.data
    me.transform(Matrix.Rotation(-math.pi / 2, 4, 'Z') @ o.matrix_world); o.matrix_world = Matrix()
    co = orte(me); lo, hi = co.min(0), co.max(0); s = groesse / (hi[1] - lo[1]); me.transform(Matrix.Translation((0, -vor, 0)) @ Matrix.Scale(s, 4) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, 0, -lo[1])))
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bm.to_mesh(me); bm.free()
    if me.has_custom_normals: bpy.context.view_layer.objects.active = o; bpy.ops.mesh.customdata_custom_splitnormals_clear()
    me.shade_smooth(); return o
def orte(me): # Punkte in Spielachsen
    a = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', a); a = a.reshape(-1, 3); return np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
def bild(o, art): # Farb- oder Normalenbild des ersten Materials
    for n in o.data.materials[0].node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image and (n.image.colorspace_settings.name == 'sRGB') == (art == 'farbe') and (art == 'farbe' or 'ormal' in n.image.name): return n.image
def pixel(b): a = np.empty(b.size[0] * b.size[1] * 4, np.float32); b.pixels.foreach_get(a); return a.reshape(b.size[1], b.size[0], 4)[:, :, :3]

def ausduennen(o, ziel, H, kopf=0): # kopf: Schutz für den ganzen Kopf samt Hals (0 bis 1)
    # auf eine Dreieckszahl bringen; Gesicht und Hände zuletzt
    P = orte(o.data) / H * 1000; X, Y, Z = np.abs(P[:, 0]), P[:, 1] - 500, P[:, 2]; schutz = np.maximum(weich(30, 45, Z) * weich(300, 312, Y) * weich(75, 60, X), .8 * weich(265, 285, X))
    if kopf: schutz = np.maximum(schutz, kopf * weich(270, 300, Y) * weich(130, 100, X))
    me = o.data; bm = bmesh.new(); bm.from_mesh(me); uv = bm.loops.layers.uv[0]; bm.verts.ensure_lookup_table() # Texturnähte bleiben stehen, sonst verschmiert die Farbe
    for e in bm.edges:
        if len(e.link_loops) == 2 and any((a[uv].uv - b[uv].uv).length > 1e-4 for a, b in zip([e.link_loops[0], e.link_loops[0].link_loop_next], [e.link_loops[1].link_loop_next, e.link_loops[1]])): schutz[[v.index for v in e.verts]] = 1
    bm.free(); print('Geschützt', int((schutz > .9).sum()), 'von', len(schutz))
    g = o.vertex_groups.new(name='frei'); w = np.round(1 - schutz, 1)
    for k in np.unique(w): g.add(np.nonzero(w == k)[0].tolist(), float(k), 'REPLACE')
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if n > ziel: m = o.modifiers.new('d', 'DECIMATE'); m.ratio = ziel / n; m.vertex_group = 'frei'; m.vertex_group_factor = 4; bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='d')
    o.vertex_groups.clear(); o.data.shade_smooth()
def punktfarbe(o): # Farbe je Punkt aus der Textur
    me = o.data; b = pixel(bild(o, 'farbe')); w = b.shape[0]; uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = (uv.reshape(-1, 2) % 1 * w).astype(int) % w; v = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', v)
    c = b[uv[:, 1], uv[:, 0]]; n = np.maximum(np.bincount(v, minlength=len(me.vertices)), 1); return np.stack([np.bincount(v, c[:, i], len(me.vertices)) / n for i in range(3)], 1)

# --- Gelenkpunkte aus der Form vorschlagen (von Hand in der JSON nachbessern)
def vorschlag(P, K, H): # K = Kanten
    band = lambda y, d=.008: P[np.abs(P[:, 1] - y * H) < d * H]
    mitte = lambda q: [(q[:, i].min() + q[:, i].max()) / 2 for i in (0, 2)]
    def bein(y): q = band(y); return mitte(q[(q[:, 0] > 0) & (q[:, 0] < .16 * H)])
    k = K[(P[K[:, 0], 0] * P[K[:, 1], 0] < 0) & (P[K[:, 0], 1] > .3 * H)]; schritt = P[k[:, 0], 1].min() # tiefste Kante, die die Mitte quert
    x = np.sort(np.abs(band(.62, .02)[:, 0])); lu = np.nonzero((np.diff(x) > .02 * H) & (x[:-1] > .05 * H))[0]; rumpf = x[lu[0]] if len(lu) else .08 * H # Lücke zwischen Rumpf und Arm
    xs = np.arange(rumpf + .03 * H, P[:, 0].max() - .02 * H, .015 * H); arm = []
    for x in xs: q = P[(np.abs(P[:, 0] - x) < .01 * H) & (P[:, 1] > .4 * H)]; arm.append([x, (q[:, 1].min() + q[:, 1].max()) / 2, (q[:, 2].min() + q[:, 2].max()) / 2])
    arm = np.array(arm); ay = np.polyfit(arm[:, 0], arm[:, 1], 1); az = np.polyfit(arm[:, 0], arm[:, 2], 2); an = lambda x, dy=0: [x, np.polyval(ay, x) + dy, float(np.polyval(az, x))]
    sx = rumpf; tip = P[P[:, 0].argmax()]; ln = np.hypot(tip[0] - sx, tip[1] - np.polyval(ay, sx)); cx = (tip[0] - sx) / ln; hx = tip[0] - .105 * H * cx; fx = tip[0] - .05 * H * cx
    hu, kn, kf = .052 * H, bein(.27), bein(.055); fu = P[(P[:, 0] > 0) & (P[:, 1] < .03 * H)]; vorn, hint = fu[fu[:, 2].argmax()], fu[fu[:, 2].argmin()]; hz = mitte(band(.51)[np.abs(band(.51)[:, 0]) < .12 * H])[1]
    d = P[(P[:, 1] > .4 * H) & (P[:, 0] > hx) & (P[:, 0] < fx + .01 * H)]; d = d[d[:, 2].argmax()]; hd = np.array(an(hx)); da = hd + (d - hd) * .35
    g = { 'hips': [0, .506 * H, hz], 'chest': [0, .61 * H, hz], 'neck': [0, .785 * H, -.018 * H], 'head': [0, .83 * H, -.013 * H], 'scheitel': [0, H, -.012 * H],
        'schluessel': [.022 * H, .77 * H, -.018 * H], 'schulter': an(sx, .005 * H), 'ellbogen': an(sx + (hx - sx) * .51), 'hand': an(hx), 'finger': an(fx), 'finger2': an((fx + tip[0]) / 2), 'spitze': tip.tolist(), 'daumen': da.tolist(), 'daumenspitze': d.tolist(),
        'huefte': [hu, .503 * H, hz], 'knie': [kn[0], .27 * H, kn[1]], 'knoechel': [kf[0], .052 * H, kf[1]], 'ballen': [vorn[0] * .85, .013 * H, vorn[2] - .042 * H], 'zeh': [vorn[0], .012 * H, vorn[2]], 'ferse': [hint[0], 0, hint[2]] }
    unten = P[(np.abs(P[:, 0] - rumpf - .012 * H) < .006 * H) & (P[:, 1] > .66 * H)][:, 1].min()
    return { 'vorschlag': True, 'groesse': H, 'gelenke': { k: [round(float(q), 4) for q in v] for k, v in g.items() }, 'achsel': [round(float(rumpf + .025 * H), 4), round(float(unten), 4)], 'schritt': round(float(schritt), 4), 'saum': round(.54 * H, 3), 'kragen': round(.8 * H, 3) }

# --- Zopf vom Pullover lösen: Haarflächen im Schlauch um die Mittellinie bestimmen, an der Naht aufschneiden, beide Löcher schließen.
# Unter dem Zopf ist das Rohmodell verschmiert und verschattet; darum wird vom Kragen abwärts die rechte Körperhälfte gespiegelt (gleiche Textur, saubere Mittelnaht).
def zopf_loesen(o, masse):
    L = np.array(masse['zopf']['linie'], float); me = o.data; bm = bmesh.new(); bm.from_mesh(me); marke = bm.faces.layers.int.new('zopf'); bm.faces.ensure_lookup_table(); bm.verts.ensure_lookup_table(); uv = bm.loops.layers.uv[0]
    farb = pixel(bild(o, 'farbe')); w = farb.shape[0]; F = [f for f in bm.faces]; C = np.array([f.calc_center_median() for f in F]); C = np.stack([C[:, 0], C[:, 2], -C[:, 1]], 1)
    def lage(P): # Abstand in Schlauchradien, Stelle auf der Linie
        d, t = np.full(len(P), 9.), np.zeros(len(P))
        for i in range(len(L) - 1):
            a, e = L[i, :3], L[i + 1, :3]; u = np.clip((P - a) @ (e - a) / ((e - a) @ (e - a)), 0, 1); D = np.linalg.norm(P - a - u[:, None] * (e - a), axis=1) / (L[i, 3] + u * (L[i + 1, 3] - L[i, 3])); k = D < d; d[k] = D[k]; t[k] = i + u[k]
        return d, t
    U = np.array([[l[uv].uv for l in f.loops] for f in F]); probe = np.concatenate([U, U.mean(1, keepdims=True)], 1); c = farb[(probe[..., 1] * w).astype(int) % w, (probe[..., 0] * w).astype(int) % w].mean(1); d, t = lage(C)
    stoff = c[:, 2] > c[:, 0]; achse = np.hypot(C[:, 0], C[:, 2] + .03) < .056; weite = np.where((t > 5) & (t < 7.2), 3.4, 1.75) # an der Schleife breiter
    stoff |= (c[:, 2] > .8 * c[:, 0]) & (t > 1) & (t < 5.2) & (C[:, 1] < 1.32) # auch das helle Muster
    haut = achse & (C[:, 1] < 1.4) & (d > .95); haar = ~stoff & (d < weite) & ~haut
    for _ in range(6): # Mehrheit der Nachbarn glättet die Naht und löscht helle Musterflecken
        n = np.array([sum(haar[x.index] for e in f.edges for x in e.link_faces if x is not f) for f in F]); haar = (n + haar >= 2) & (d < weite) & ~stoff
    rest, teile = set(np.nonzero(haar)[0]), []
    while rest:
        st = [rest.pop()]; T = [st[0]]
        while st:
            for e in F[st.pop()].edges:
                for x in e.link_faces:
                    if x.index in rest: rest.discard(x.index); st.append(x.index); T.append(x.index)
        teile.append(T)
    zopf = np.zeros(len(F), bool); zopf[max(teile, key=len)] = True; kopfhaar = ~stoff & ~zopf & ~(achse & (C[:, 1] < 1.4)) & (C[:, 1] > 1.34)
    unten = zopf & (t > masse['zopf'].get('ab', .7))
    for i, f in enumerate(F): f[marke] = int(zopf[i])
    naht = [e for e in bm.edges if len(e.link_faces) == 2 and unten[[f.index for f in e.link_faces]].any() and any(not zopf[f.index] and not kopfhaar[f.index] for f in e.link_faces)]
    bmesh.ops.split_edges(bm, edges=naht); offen = [e for e in bm.edges if e.is_boundary and e.link_faces[0][marke]]; print('Zopf', int(zopf.sum()), 'Flächen, Naht', len(naht), 'Kanten')
    zi = np.nonzero(zopf)[0]; hell = U[zi[np.abs(c[zi] - (.42, .28, .15)).sum(1).argmin()]].mean(0) # dunkelblond
    neu = bmesh.ops.triangle_fill(bm, edges=offen, use_beauty=True)['geom'] # Unterseite des Zopfs
    for f in neu:
        if isinstance(f, bmesh.types.BMFace):
            f[marke] = 1
            for l in f.loops: l[uv].uv = hell
    # Rechte Hälfte an der Mitte teilen und nach links spiegeln. art: 1 Kleidung und alles darunter, 2 Haut am Hals (dort nur als Unterlage für das Loch)
    oben = masse['kragen'] + .03; art = bm.faces.layers.int.new('art')
    bm.faces.ensure_lookup_table(); F = [f for f in bm.faces if not f[marke]]
    for f in F:
        q = f.calc_center_median(); u = np.mean([l[uv].uv for l in f.loops], 0); a = farb[int(u[1] * w) % w, int(u[0] * w) % w]
        rad = math.hypot(q.x, q.y - .03)
        if q.z < oben: f[art] = 1 if q.z < masse['kragen'] - .055 or a[2] > a[0] or (rad > .068 and q.z < masse['kragen'] + .012) else 2 if rad < .068 else 0
        elif q.z < oben + .04 and a[2] > a[0]: f[art] = 1 # Stoffsplitter am Hals
    # Die Halsseite unter dem Zopf ist fleckig und voller Haarsplitter: Sie bekommt einen ruhigen Hautton
    hell = lambda f: (lambda u: farb[int(u[1] * w) % w, int(u[0] * w) % w])(np.mean([l[uv].uv for l in f.loops], 0)); nah = [f for f in F if masse['kragen'] - .05 < f.calc_center_median().z < masse['kragen'] + .07 and math.hypot(f.calc_center_median().x, f.calc_center_median().y - .03) < .066]; ton = [hell(f) for f in nah]
    gut = [i for i, a in enumerate(ton) if .64 < a[2] / max(a[0], .02) < .95 and a[0] > .45]; mitte = np.median([ton[i] for i in gut], 0); h = nah[min(gut, key=lambda i: np.abs(ton[i] - mitte).sum())]; hautpunkt = sum((l[uv].uv for l in h.loops), Vector((0, 0))) / len(h.loops); n = 0; auf_haut = lambda l: hautpunkt + Vector((l.vert.co.x - l.vert.co.y, l.vert.co.z - masse['kragen'])) * .02 # nicht auf einen Punkt, sonst fehlt der Normalenkarte die Richtung
    for f, a in zip(nah, ton):
        if a[2] < a[0] and f.calc_center_median().x > .002:
            n += 1
            for l in f.loops: l[uv].uv = auf_haut(l)
    print('Halsflächen beruhigt', n)
    G = [f for f in F if f[art]]; bmesh.ops.bisect_plane(bm, geom=G + list({ e for f in G for e in f.edges }) + list({ v for f in G for v in f.verts }), dist=1e-6, plane_co=(0, 0, 0), plane_no=(1, 0, 0))
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[art] == 1 and f.calc_center_median().x > 0], context='FACES'); bm.normal_update(); bm.verts.index_update()
    alt = [f for f in bm.faces if not f[marke]]; links = BVHTree.FromPolygons([v.co for v in bm.verts], [[v.index for v in f.verts] for f in alt]); wahl = [f for f in alt if f[art] and f.calc_center_median().x < 0]; vs = list({ v for f in wahl for v in f.verts }); nr = { v: i for i, v in enumerate(vs) }
    fest = np.array([any(f[art] == 1 for f in v.link_faces) for v in vs]); ort = np.array([(-v.co.x, v.co.y, v.co.z) for v in vs]); D = np.zeros_like(ort)
    for i, p in enumerate(ort): # Haut: liegt 1 mm unter der vorhandenen
        if fest[i]: continue
        h, n, _, dist = links.find_nearest(Vector(p)); fest[i] = dist < .012; D[i] = h - n * .0012 - Vector(p) if fest[i] else 0
    kanten = np.array([(nr[e.verts[0]], nr[e.verts[1]]) for e in { e for f in wahl for e in f.edges }]); grad = np.bincount(kanten.ravel(), minlength=len(vs))[:, None]; frei = ~fest
    for _ in range(200): S = np.zeros_like(D); np.add.at(S, kanten[:, 0], D[kanten[:, 1]]); np.add.at(S, kanten[:, 1], D[kanten[:, 0]]); D[frei] = (S / grad)[frei]
    neuv = {}; print('Gespiegelt', len(wahl), 'Flächen')
    for i, v in enumerate(vs): neuv[v] = v if abs(v.co.x) < 1e-5 and any(f[art] == 1 for f in v.link_faces) else bm.verts.new(ort[i] + D[i])
    for f in wahl:
        g = bm.faces.new([neuv[l.vert] for l in reversed(f.loops)]); g.smooth = True; g.material_index = f.material_index
        for a, b in zip(g.loops, reversed(f.loops)): a[uv].uv = b[uv].uv
        if f[art] == 2: # Unterlage am Hals: ein ruhiger Hautton
            for l in g.loops: l[uv].uv = auf_haut(l)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3]); bm.faces.layers.int.remove(bm.faces.layers.int['art']); marke = bm.faces.layers.int['zopf']; neuv = { v: x for v, x in neuv.items() if v is not x }
    bm.verts.index_update(); bm.verts.ensure_lookup_table(); P = np.array([v.co for v in bm.verts]); _, tv = lage(np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1)); quelle = np.full(len(P), -1)
    for v, x in neuv.items(): quelle[x.index] = v.index
    zt = np.array([tv[v.index] if any(f[marke] for f in v.link_faces) and tv[v.index] > 0 else -1 for v in bm.verts])
    bm.faces.layers.int.remove(bm.faces.layers.int['zopf']); bm.to_mesh(me); bm.free(); me.shade_smooth(); return zt, quelle

# --- Skelett. Namen nach docs/FIGUREN.md; dazu Zwischengelenke (halbe Drehung), damit nichts einknickt:
# bauch, sb Schlüsselbein, ob halbe Schulter, oa Oberarm ohne Drehung um sich selbst, eb Ellbogen, hb Hüfte, kb Knie; g2 Fingerspitzen, zg und zg2 dasselbe für den Zeigefinger, da Daumen, ze Zehen
def knochenliste(g, masse):
    B = [('hips', None, g['hips'], g['chest']), ('bauch', 'hips', g['chest'], g['neck']), ('chest', 'hips', g['chest'], g['neck']), ('neck', 'chest', g['neck'], g['head']), ('head', 'neck', g['head'], g['scheitel'])]
    for e, s in SEITEN:
        q = lambda n: [s * g[n][0], g[n][1], g[n][2]]
        B += [('sb' + e, 'chest', q('schluessel'), q('schulter')), ('a' + e, 'sb' + e, q('schulter'), q('ellbogen')), ('ob' + e, 'sb' + e, q('schulter'), q('ellbogen')), ('oa' + e, 'sb' + e, q('schulter'), q('ellbogen')), ('eb' + e, 'a' + e, q('ellbogen'), q('hand')), ('f' + e, 'a' + e, q('ellbogen'), q('hand')), ('h' + e, 'f' + e, q('hand'), q('finger')), ('g' + e, 'h' + e, q('finger'), q('finger2')), ('g2' + e, 'g' + e, q('finger2'), q('spitze')), ('zg' + e, 'h' + e, q('finger'), q('finger2')), ('zg2' + e, 'zg' + e, q('finger2'), q('spitze')), ('da' + e, 'h' + e, q('daumen'), q('daumenspitze')),
              ('hb' + e, 'hips', q('huefte'), q('knie')), ('t' + e, 'hips', q('huefte'), q('knie')), ('kb' + e, 't' + e, q('knie'), q('knoechel')), ('s' + e, 't' + e, q('knie'), q('knoechel')), ('fu' + e, 's' + e, q('knoechel'), q('ballen')), ('ze' + e, 'fu' + e, q('ballen'), q('zeh'))]
    if 'zopf' in masse:
        L, K = np.array(masse['zopf']['linie']), masse['zopf']['knochen']; at = lambda t: (L[int(t)] * (1 - t % 1) + L[min(int(t) + 1, len(L) - 1)] * (t % 1))[:3]
        for i, t in enumerate(K): B.append(('z%d' % (i + 1), 'z%d' % i if i else 'head', at(t), at(K[i + 1]) if i + 1 < len(K) else L[-1][:3]))
    for h in masse.get('haenger', []) + ([masse['haarknochen']] if 'haarknochen' in masse else []): # Linie in Tausendsteln
        if 'knochen' not in h: continue
        L, K, H = np.array(h['linie'], float)[:, :3], h['knochen'], masse['groesse']; at = lambda t: (L[int(t)] * (1 - t % 1) + L[min(int(t) + 1, len(L) - 1)] * (t % 1)) / 1000 * H + (0, H / 2, 0)
        for z, s in (('zl', 1), ('zr', -1)) if h.get('spiegel') else (('zh', 1),):
            for i, t in enumerate(K): B.append((z + str(i + 1), z + str(i) if i else 'head', at(t) * (s, 1, 1), (at(K[i + 1]) if i + 1 < len(K) else at(len(L) - 1)) * (s, 1, 1)))
    return B
def skelett(B):
    a = bpy.data.armatures.new('skelett'); r = bpy.data.objects.new('skelett', a); bpy.context.scene.collection.objects.link(r); bpy.context.view_layer.objects.active = r; bpy.ops.object.mode_set(mode='EDIT')
    for n, p, k, e in B:
        b = a.edit_bones.new(n); b.head, b.tail = zuB(k), zuB(e); b.roll = 0
        if p: b.parent = a.edit_bones[p]
    bpy.ops.object.mode_set(mode='OBJECT'); return r

# --- Gewichte: Bereich hart zuteilen, über das Netz verlaufen lassen (Breite in Metern), längs der Glieder sauber teilen
class Verlauf:
    def __init__(s, me, P):
        e = np.empty(len(me.edges) * 2, int); me.edges.foreach_get('vertices', e); s.a, s.b = e.reshape(-1, 2).T; s.n = len(P); L = np.linalg.norm(P[s.a] - P[s.b], axis=1); s.w = 1 / np.maximum(L, .002)
        s.sum = np.bincount(s.a, s.w, s.n) + np.bincount(s.b, s.w, s.n); s.L2 = float(np.average(L, weights=s.w)) ** 2 # mittlerer Schritt
    def __call__(s, w, breite):
        for _ in range(max(1, int(round(breite ** 2 / s.L2 * 2)))): w = .4 * w + .6 * (np.bincount(s.a, w[s.b] * s.w, s.n) + np.bincount(s.b, w[s.a] * s.w, s.n)) / s.sum
        return w
def nur_haut(o, vorher): # Das Gesicht gleicht den Hautton an und färbt dabei blaue Wolle und blondes Haar mit; dort gilt wieder das Original
    b = bild(o, 'farbe'); a = np.empty(b.size[0] * b.size[1] * 4, np.float32); b.pixels.foreach_get(a); a = a.reshape(b.size[1], b.size[0], 4); c = vorher; r = np.maximum(c[..., 0], .02)
    w = np.maximum(weich(.78, .9, c[..., 2] / r), weich(.27, .2, (c[..., 0] - c[..., 1]) / r) * weich(.78, .7, c[..., 2] / r))[..., None]; a[..., :3] = a[..., :3] * (1 - w) + c * w; b.pixels.foreach_set(a.ravel()); b.update(); b.pack()
def zeigefinger(P, V, hand, weit): # Punkte des vordersten Fingers: ab der Stelle, an der die Finger getrennt sind, nach Zusammenhang; davor nach Nähe
    n = len(P); best = None
    for ab in np.arange(-.006, .03, .002):
        m = hand & (weit > ab); L = np.where(m, np.arange(n), n); k = m[V.a] & m[V.b]; a, b = V.a[k], V.b[k]
        for _ in range(400):
            q = L.copy(); np.minimum.at(q, a, L[b]); np.minimum.at(q, b, L[a])
            if (q == L).all(): break
            L = q
        t, z = np.unique(L[m], return_counts=True); t = t[z >= 6]
        if len(t) >= 4 or best is None or len(t) > len(best[0]): best = (t, L, m, ab)
        if len(t) >= 4: break
    t, L, m, ab = best; mz = [P[L == i, 2].mean() for i in t]; print('Finger getrennt:', len(t), 'ab', round(float(ab), 3), [int((L == i).sum()) for i in t])
    if len(t) < 3: return np.zeros(n)
    vorn = L == t[int(np.argmax(mz))]; andere = m & ~vorn & np.isin(L, t); r = np.nonzero(hand & ~vorn & ~andere)[0]; ist = vorn.copy()
    if len(r): d = lambda s: np.linalg.norm(P[r][:, None] - P[s][None], axis=2).min(1); ist[r] = d(vorn) < d(andere)
    return ist.astype(float)
def gewichte(o, r, B, masse, zopf_t=None, quelle=None):
    P = orte(o.data); g = { k: np.array(v, float) for k, v in masse['gelenke'].items() }; H = masse['groesse']; V = Verlauf(o.data, P); W = {}; n = len(P); X, Y, Z = P.T
    def dazu(k, w): W[k] = W.get(k, 0) + w
    zopf = zopf_t is not None; Zt = zopf_t if zopf else np.full(n, -1.); frei = Zt < 0 # frei = nicht Zopf
    # Kopf und Hals: Haut um die Halsachse verläuft, Haare darüber starr am Kopf
    hm = (g['neck'] + g['head']) / 2; rad = np.hypot(X, Z - hm[2] - .003 * H); kr = masse['kragen']
    if 'kragen_schraeg' in masse: a, b = masse['kragen_schraeg']; kr = a + (b - a) * np.clip((hm[2] + .05 * H - Z) / (.1 * H), 0, 1)
    kopf = weich(kr - .004 * H, np.maximum(g['head'][1] + .018 * H, kr + .02 * H), Y); haar = (rad > masse.get('halsradius', .037 * H)) & (Y > kr + .012 * H); kopf = np.where(haar, 1, kopf)
    te = np.stack([np.abs(X), Y - H / 2, Z], 1) / H * 1000; kasten = lambda k: (te >= np.array(k[::2])).all(1) & (te <= np.array(k[1::2])).all(1)
    for k in masse.get('am_kopf', []): kopf[kasten(k)] = 1
    for k in masse.get('am_rumpf', []): kopf[kasten(k)] = 0
    kette = [] # Haar an eigenen Gelenken: (Name, Punkte, Stelle auf der Linie, Gelenkstellen)
    lose, anteil = np.zeros(n, bool), np.ones(n) # lose Haare: oben am Kopf, unten mehr auf Brust und Rücken
    if 'haarfall' in masse: u, ob, k = masse['haarfall']; r2 = rad / H * 1000; lose = (te[:, 1] > u + 15) & (r2 > 42) & (te[:, 2] < 25) | (te[:, 1] > u - 3) & (te[:, 2] < -76); anteil = k + (1 - k) * weich(u, ob, te[:, 1])
    if 'haarknochen' in masse: h = masse['haarknochen']; L = np.array(h['linie'], float); kette.append(('zh', lose.copy(), np.interp(-te[:, 1], -L[:, 1], np.arange(len(L))), h['knochen']))
    for h in masse.get('haenger', []):
        L = np.array(h['linie'], float); Q = te if h.get('spiegel') else np.stack([X / H * 1000, te[:, 1], te[:, 2]], 1); d, t = np.full(n, 9.), np.zeros(n)
        for i in range(len(L) - 1): a, e = L[i, :3], L[i + 1, :3]; f = np.clip((Q - a) @ (e - a) / ((e - a) @ (e - a)), 0, 1); D = np.linalg.norm(Q - a - f[:, None] * (e - a), axis=1) / (L[i, 3] + f * (L[i + 1, 3] - L[i, 3])); k = D < d; d[k] = D[k]; t[k] = (i + f[k]) / (len(L) - 1)
        c = punktfarbe(o); rot = (c[:, 0] - c[:, 1]) / np.maximum(c[:, 0], .02); hell = c @ (.3, .59, .11); m = (d < 1) & ((rot > .42) | (c[:, 2] > c[:, 0])) & (te[:, 1] < L[0, 1] + 8); m = V(m.astype(float), .004 * H) > .5; lose |= m; anteil = np.where(m, 1 - h.get('unten', .8) * weich(0, .75, t), anteil); print('Hänger', int(m.sum()), 'Punkte')
        if 'knochen' in h: kette += [(z, m & (s * X > 0), t * (len(L) - 1), h['knochen']) for z, s in (('zl', 1), ('zr', -1))]
    frei = frei & ~lose; kopf[lose & (kopf < 1)] = 1
    kopf = np.where(frei, V(np.clip(kopf, 0, 1), .008 * H), 1); kopf[Y > np.maximum(g['head'][1] + .03 * H, kr + .032 * H)] = 1; kopf = np.where(lose, anteil, kopf); w_hals = np.where((kopf < 1) & ~lose, 4 * kopf * (1 - kopf), 0) * .75; w_kopf = np.where(lose, kopf, kopf ** 1.6 * (1 - w_hals))
    rest = 1 - np.clip(w_kopf + w_hals, 0, 1)
    halsansatz = weich(g['neck'][1] - .035 * H, g['neck'][1] + .02 * H, Y) * .35 * rest * (rad < .06 * H) * ~lose; w_hals = w_hals + halsansatz; rest = rest - halsansatz; dazu('head', w_kopf); dazu('neck', w_hals)
    A, up = np.array(masse['achsel']), g['schulter'][1]; d = (g['ellbogen'] - g['schulter'])[:2]; d /= np.linalg.norm(d); b = d + (0, -1); b /= np.linalg.norm(b); q = np.array([-b[1], b[0]])
    arme = {}
    for e, s in SEITEN:
        k = lambda nn: g[nn] * (s, 1, 1); D = (s * X - A[0]) * q[0] + (Y - A[1]) * q[1]
        ganz = V(((D > -.02 * H) & frei).astype(float), .036 * H); arm = V(((D > .014 * H) & frei).astype(float), .024 * H); ganz = ganz * (1 - weich(A[1] - .01 * H, A[1] - .075 * H, Y) * weich(A[0] + .012 * H, A[0] - .012 * H, s * X)); arm = np.minimum(arm, ganz) # Die Flanke unter der Achsel bleibt am Rumpf, sonst zieht der gehobene Arm sie wie einen Flügel hoch
        if lose.any(): arm, ganz = arm * ~lose, ganz * ~lose
        dazu('sb' + e, (ganz - arm) * rest * .55); dazu('ob' + e, (ganz - arm) * rest * .45); arme[e] = ganz
        a, el, h, f1, f2, sp = [k(i) for i in ('schulter', 'ellbogen', 'hand', 'finger', 'finger2', 'spitze')]
        ac, cd = np.linalg.norm(el - a), (h - el) / np.linalg.norm(h - el); ab = (el - a) / ac; t = (P - el) @ ((ab + cd) / np.linalg.norm(ab + cd)); eb = min(masse.get('ellbogen_bereich', .025 * H), .025 * H) # schmal, sonst biegt sich der Arm wie ein Schlauch; die Rundung der Ellbogenspitze macht das Zwischengelenk eb (js/mensch.js schiebt es beim Beugen nach außen)
        unter = weich(-eb, eb, t); halb = 4 * unter * (1 - unter) * .8; ob = arm * rest * (1 - unter) * (1 - halb); rolle = weich(.12, .85, (P - a) @ ab / ac); dazu('oa' + e, ob * (1 - rolle)); dazu('a' + e, ob * rolle); dazu('eb' + e, arm * rest * halb); u = arm * rest * unter * (1 - halb)
        hd = (f1 - h) / np.linalg.norm(f1 - h); hand = weich(-.014 * H, .012 * H, (P - h) @ hd); dazu('f' + e, u * (1 - hand)); u = u * hand
        dk, ds = k('daumen'), k('daumenspitze'); dv = ds - dk; tt = np.clip((P - dk) @ dv / (dv @ dv), 0, 1); quer = np.linalg.norm(P - dk - tt[:, None] * dv, axis=1); weit = np.linalg.norm(P - h, axis=1); fing = lambda j: weit - np.linalg.norm(j - h) # Finger fächern sich vom Handgelenk aus auf
        dau = V((quer < .0142 * H).astype(float) * (((P - f1)[:, 2]) > .008 * H), .004 * H) * weich(-.1, .45, (P - dk) @ dv / (dv @ dv)); dazu('da' + e, u * dau); u = u * (1 - dau)
        w1, w2 = weich(-.008 * H, .008 * H, fing(f1)), weich(-.007 * H, .007 * H, fing(f2)); dazu('h' + e, u * (1 - w1)); zg = zeigefinger(P, V, (u > .5) & (fing(f1) > -.012 * H), fing(f1) / H); dazu('g' + e, u * w1 * (1 - w2) * (1 - zg)); dazu('g2' + e, u * w1 * w2 * (1 - zg)); dazu('zg' + e, u * w1 * (1 - w2) * zg); dazu('zg2' + e, u * w1 * w2 * zg)
    rest = rest * np.clip(1 - arme['L'] - arme['R'], 0, 1)
    # Beine: Leistenlinie vom Schritt schräg nach außen über das Hüftgelenk; hinten tiefer, damit der Po am Becken bleibt
    hu = g['huefte']; steig = (hu[1] + .012 * H - masse['schritt']) / hu[0]; lin = lambda s, v: masse['schritt'] + np.minimum(np.abs(X), 1.7 * hu[0]) * steig + v - .035 * H * weich(.0, -.05 * H, Z - hu[2]); bein = {}
    for e, s in SEITEN:
        ganz = V(((s * X > 0) & (Y < lin(s, .025 * H)) & (Y < .7 * H) & frei & (arme[e] < .5)).astype(float), .03 * H); tb = np.minimum(V(((s * X > 0) & (Y < lin(s, -.02 * H)) & frei & (arme[e] < .5)).astype(float), .022 * H), ganz)
        ganz = np.where(arme[e] > .3, 0, ganz); tb = np.where(arme[e] > .3, 0, tb); dazu('hb' + e, (ganz - tb) * rest); bein[e] = ganz; k = lambda nn: g[nn] * (s, 1, 1); kn, kf, ba = k('knie'), k('knoechel'), k('ballen')
        k0, k1 = masse.get('knie_bereich', [kn[1] - .03 * H, kn[1] + .035 * H]); unter = 1 - weich(k0, k1, Y); halb = 4 * unter * (1 - unter) * .8; dazu('t' + e, tb * rest * (1 - unter) * (1 - halb)); dazu('kb' + e, tb * rest * halb); u = tb * rest * unter * (1 - halb)
        fuss = 1 - weich(kf[1] - .02 * H, kf[1] + .03 * H, Y - .25 * (Z - kf[2])); fuss = np.maximum(fuss, weich(.02 * H, .04 * H, Z - kf[2]) * (Y < kf[1] + .03 * H)); dazu('s' + e, u * (1 - fuss)); u = u * fuss
        v = ba - k('ferse'); v[1] = 0; v /= np.linalg.norm(v); zeh = weich(-.012 * H, .014 * H, (P - ba) @ v) * (Y < .06 * H); dazu('fu' + e, u * (1 - zeh)); dazu('ze' + e, u * zeh)
    rest = rest * np.clip(1 - bein['L'] - bein['R'], 0, 1); lo, hi = g['hips'][1] + .03 * H, g['chest'][1] + .055 * H; oben = weich(lo, hi, Y); halb = 4 * oben * (1 - oben) * .7; dazu('hips', rest * (1 - oben) * (1 - halb)); dazu('bauch', rest * halb); dazu('chest', rest * oben * (1 - halb))
    if zopf: # Zopf: nach Bogenlänge auf z1..z4, oben weich in den Kopf
        for k in list(W): W[k] = np.where(frei, W[k], 0)
        K = masse['zopf']['knochen']; prev = np.ones(n)
        for i, t in enumerate(K): c = weich(t - .55, t + .55, Zt); dazu('head' if i == 0 else 'z%d' % i, np.where(frei, 0, prev * (1 - c))); prev = prev * c
        dazu('z%d' % len(K), np.where(frei, 0, prev))
    for z, m, t, K in kette: # wie der Zopf: der Reihe nach auf die Gelenke, oben weich in den Kopf
        for k in list(W): W[k] = np.where(m, 0, W[k])
        prev = np.ones(n)
        for i, q in enumerate(K): c = weich(q - .6, q + .6, t); dazu(z + str(i) if i else 'head', np.where(m, prev * (1 - c), 0)); prev = prev * c
        dazu(z + str(len(K)), np.where(m, prev, 0))
    namen = [b[0] for b in B]; M = np.stack([np.broadcast_to(np.asarray(W.get(k, 0.), float), n) for k in namen], 1).clip(0); weg = np.argsort(M, 1)[:, :-4]; np.put_along_axis(M, weg, 0, 1); M[M < .012] = 0; su = M.sum(1); print('Punkte ohne Gewicht:', int((su < 1e-6).sum())); M[su < 1e-6, namen.index('hips')] = 1; M /= M.sum(1)[:, None]
    if quelle is not None: # Flicken bewegen sich wie die gespiegelte Gegenseite
        tausch = [namen.index(k[:-1] + ('R' if k[-1] == 'L' else 'L')) if k[-1] in 'LR' else i for i, k in enumerate(namen)]; w = np.nonzero(quelle >= 0)[0]; M[w] = M[quelle[w]][:, tausch]
    for i, k in enumerate(namen):
        v = o.vertex_groups.new(name=k)
        for w in np.unique(np.round(M[:, i], 3)):
            if w > 0: v.add(np.nonzero(np.round(M[:, i], 3) == w)[0].tolist(), float(w), 'REPLACE')
    o.parent = r; m = o.modifiers.new('skelett', 'ARMATURE'); m.object = r; return M

def fern(o, ziel): # vereinfachte Fassung fürs Weite, gleiche Textur, gleiches Skelett
    f = o.copy(); f.data = o.data.copy(); f.name = f.data.name = 'koerper_fern'; bpy.context.scene.collection.objects.link(f)
    if f.data.shape_keys: f.shape_key_clear()
    f.modifiers.clear(); m = f.modifiers.new('d', 'DECIMATE'); m.ratio = ziel / sum(len(p.vertices) - 2 for p in f.data.polygons); bpy.context.view_layer.objects.active = f; bpy.ops.object.modifier_apply(modifier='d')
    m = f.modifiers.new('skelett', 'ARMATURE'); m.object = o.parent; return f

def matt(o): # vorhandenes Material behalten (das Gesicht hängt daran), Metall und Glanz fest auf matt, Bilder verkleinern
    m = o.data.materials[0]; m.name = 'haut'; t = m.node_tree; b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED'); f, n = bild(o, 'farbe'), bild(o, 'normal')
    for k, w in (('Metallic', 0), ('Roughness', .82)):
        for l in list(b.inputs[k].links): t.links.remove(l)
        b.inputs[k].default_value = w
    f.name, n.name = 'farbe', 'normal'; f.scale(1024, 1024); n.scale(1024, 1024)

def packen(datei): # Gewichte und UV als kleine ganze Zahlen (gehört zum Kern von glTF, braucht keinen Zusatz): spart gut ein Viertel
    import struct
    b = open(datei, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + n]); B = b[28 + n:]; AR = { 5126: np.float32, 5121: np.uint8, 5123: np.uint16, 5125: np.uint32 }; neu = {}
    for m in J['meshes']:
        for p in m['primitives']:
            for k, i in p['attributes'].items():
                if k[:4] in ('WEIG', 'TEXC') and J['accessors'][i]['componentType'] == 5126: neu[i] = k[:4]
    teile, stand = [], 0
    for i, v in enumerate(J['bufferViews']):
        d = B[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]; w = [j for j, a in enumerate(J['accessors']) if a.get('bufferView') == i and j in neu]
        if w:
            a = J['accessors'][w[0]]; q = np.frombuffer(d, np.float32).reshape(a['count'], -1)
            if neu[w[0]] == 'WEIG': z = np.floor(q * 255 + .5).astype(int); z[np.arange(len(z)), z.argmax(1)] += 255 - z.sum(1); d = z.astype(np.uint8).tobytes(); a['componentType'], a['normalized'] = 5121, True
            elif q.min() >= 0 and q.max() <= 1: d = np.round(q * 65535).astype(np.uint16).tobytes(); a['componentType'], a['normalized'] = 5123, True
            a.pop('min', 0); a.pop('max', 0)
        v['byteOffset'], v['byteLength'] = stand, len(d); d += b'\0' * (-len(d) % 4); teile.append(d); stand += len(d)
    dat = b''.join(teile); J['buffers'][0]['byteLength'] = len(dat); js = json.dumps(J, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    open(datei, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(dat)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(dat), b'BIN\0') + dat)

def ausgeben(name, r, knapp=False):
    for x in bpy.data.objects: x.select_set(x is r or x.parent is r)
    ziel = os.path.join(os.environ.get('ZIEL') or os.path.join(WURZEL, 'modelle'), name + '.glb'); os.makedirs(os.path.dirname(ziel), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=ziel, export_format='GLB', use_selection=True, export_image_format='WEBP', export_image_quality=86, export_animations=False, export_morph=True, export_morph_normal=False, export_skins=True, export_influence_nb=4, export_yup=True, export_extras=True, export_copyright='')
    if knapp: packen(ziel)
    print('FERTIG', ziel, os.path.getsize(ziel) // 1024, 'KB', { x.name: sum(len(p.vertices) - 2 for p in x.data.polygons) for x in bpy.data.objects if x.type == 'MESH' and x.parent is r })

def main():
    a = sys.argv[sys.argv.index('--') + 1:]; name = a[0]; datei = os.path.join(ORT, 'masse_%s.json' % name); masse = json.load(open(datei, encoding='utf8')) if os.path.exists(datei) else {}
    H = masse.get('groesse', 1.7); o = laden(name, H, masse.get('vor', 0))
    if 'gelenke' not in masse or 'vorschlag' in a:
        v = vorschlag(orte(o.data), np.array([e.vertices[:] for e in o.data.edges]), H); masse = { **v, **{ k: x for k, x in masse.items() if 'vorschlag' not in a or k == 'zopf' } }; print('VORSCHLAG', json.dumps(v))
        if 'vorschlag' not in a: json.dump(masse, open(datei, 'w', encoding='utf8'), indent=1)
        else: return
    fein = o.data.copy() if masse.get('schlicht') else None
    if 'dreiecke' in masse: ausduennen(o, masse['dreiecke'], H, masse.get('kopfschutz', 0))
    B = knochenliste(masse['gelenke'], masse); zt, quelle = zopf_loesen(o, masse) if 'zopf' in masse else (None, None); r = skelett(B); gewichte(o, r, B, masse, zt, quelle)
    try: from gesicht import gesicht
    except ImportError: gesicht = None
    vorher = pixel(bild(o, 'farbe'))
    if gesicht: gesicht(o, masse)
    if 'zopf' in masse and 'norm' not in masse['gesicht']: nur_haut(o, vorher)
    matt(o)
    if fein: # weiche Schattierung vom feinen Netz übernehmen, sonst sieht man die Kanten
        f = bpy.data.objects.new('fein', fein); bpy.context.scene.collection.objects.link(f); d = o.modifiers.new('n', 'DATA_TRANSFER'); d.object = f; d.use_loop_data = True; d.data_types_loops = {'CUSTOM_NORMAL'}; d.loop_mapping = 'POLYINTERP_NEAREST'
        bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_move_to_index(modifier='n', index=0); bpy.ops.object.modifier_apply(modifier='n'); bpy.data.objects.remove(f)
    if masse.get('schlicht'): # Mitschüler: ohne Relief
        t = o.data.materials[0].node_tree
        for n in [n for n in t.nodes if n.type == 'NORMAL_MAP' or n.type == 'TEX_IMAGE' and n.image == bild(o, 'normal')]: t.nodes.remove(n)
    fern(o, masse.get('fern', 1500 if masse.get('schlicht') else 4000))
    ausgeben(name, r, 'dreiecke' in masse)
main()
