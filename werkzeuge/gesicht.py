# Gesicht aller Menschen: legt die Gesichtskarte an, aus der js/gesicht.js ein lebendiges Gesicht zeichnet.
# Weg: Das Netz bleibt ganz. Von vorn wird die aufgemalte Haut in eine eigene Karte (1024) übertragen und die Augen darin übermalt;
# Augen, Lider und Mundinneres zeichnet der Shader, Brauen und Lippen verschiebt er in der Karte. Nichts kann aufreißen.
# Aufruf aus mensch.py nach Ausrichten und Gewichten:  gesicht(objekt, masse)   (Blick -Y, Höhe +Z, Füße auf 0, Maße in Metern)
#   legt an: zweite UV-Ebene "gesicht" am Netz (x = Anteil Gesicht, y = Anteil Kiefer) und das Trägernetz "gesichtskarte" (Bild und Maße).
#   Das Material des Körpers darf danach getauscht werden; Punkte und Umriss der Figur in Ruhe aber bleiben (der Shader rechnet mit der Ruhelage).
#   Hat die Figur einen Block "locken", entstehen hier auch die Haare (locken.py).
import bpy, os
import numpy as np
from mathutils import Vector

N, RAND = 1024, (-58., 58., 318., 434.); LICHT = np.array([.3, .59, .11], np.float32)  # Größe der Karte und ihr Ausschnitt in Tausendsteln der Rohhöhe

def _bild(img):
    w, h = img.size; a = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(a); return a.reshape(h, w, 4)
def _lies(a, uv):  # bilinear
    h, w = a.shape[:2]; x = np.clip(uv[..., 0] % 1 * w - .5, 0, w - 1.001); y = np.clip(uv[..., 1] % 1 * h - .5, 0, h - 1.001); i, j = x.astype(int), y.astype(int); f, g = (x - i)[..., None], (y - j)[..., None]
    return (a[j, i] * (1 - f) + a[j, i + 1] * f) * (1 - g) + (a[j + 1, i] * (1 - f) + a[j + 1, i + 1] * f) * g
def _fuelle(farbe, gut):  # Löcher weich aus der Umgebung schließen (Bildpyramide)
    if farbe.shape[0] <= 4: return np.where(gut[..., None] > 1e-4, farbe, (farbe * gut[..., None]).sum((0, 1)) / max(gut.sum(), 1e-6))
    g = gut[..., None]; h = farbe.shape[0] // 2; s = (farbe * g).reshape(h, 2, h, 2, 3).sum((1, 3)); n = gut.reshape(h, 2, h, 2).sum((1, 3))
    k = _fuelle(s / np.maximum(n, 1e-6)[..., None], np.minimum(n, 1)); p = np.pad(k, ((1, 1), (1, 1), (0, 0)), 'edge'); gross = np.empty_like(farbe)
    for a in (0, 1):
        for b in (0, 1):
            y, x = slice(1, -1), slice(1, -1); dy, dx = (slice(2, None) if a else slice(0, -2)), (slice(2, None) if b else slice(0, -2))
            gross[a::2, b::2] = (p[y, x] * 9 + p[dy, x] * 3 + p[y, dx] * 3 + p[dy, dx]) / 16
    return farbe * g + gross * (1 - g)
def _stufe(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def lidkurven(e, u):  # dieselben Kurven wie in js/gesicht.js
    k = np.clip(1 - u * u, 0, 1); return e['oben'] * k ** .72 * (1 + .12 * u * (1 if e.get('spitz', 1) else 0)), -e['unten'] * k ** .8 * (1 + .1 * u)

def _entlichten(bild, img, Q, T, TL, UV, G):  # eingebackenes Licht: Haut an Kopf, Hals und Händen großflächig zum mittleren Hautton ziehen
    n = len(Q); _, eins = np.unique(np.round(Q * 50).astype(np.int64), axis=0, return_inverse=True); eins = eins.ravel(); m = eins.max() + 1; uv = np.zeros((n, 2), np.float32); uv[T.ravel()] = UV[TL.ravel()]
    c = _lies(bild, uv); wange = (np.abs(Q[:, 0]) < 40) & (Q[:, 1] > 335) & (Q[:, 1] < 392) & (Q[:, 2] > np.percentile(Q[:, 2], 80)); haut = np.median(c[wange], 0); farbig = lambda x: x / (x @ LICHT + 1e-4)[..., None]
    vorn = wange | (np.abs(Q[:, 0]) < 42) & (Q[:, 1] > 330) & (Q[:, 1] < 425) & (Q[:, 2] > np.percentile(Q[wange, 2], 5)); d = farbig(c) - farbig(haut); w = np.where(vorn, _stufe(.4, .3, np.abs(d).max(1)), _stufe(-.13, -.05, d[:, 2]) * _stufe(.8, .6, np.abs(d).max(1))) * ((c @ LICHT > haut @ LICHT * .42) & ((Q[:, 1] > 292) & (Q[:, 1] < 440) & (np.abs(Q[:, 0]) < 95) | (np.abs(Q[:, 0]) > 215) & (Q[:, 1] < 150)))
    summe = lambda werte, ix: np.stack([np.bincount(ix, werte[:, j], m) for j in range(werte.shape[1])], 1); W = np.concatenate([c * w[:, None], w[:, None]], 1); W = summe(W, eins) / np.bincount(eins, minlength=m)[:, None]
    E = eins[np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])]; E = np.concatenate([E, E[:, ::-1]]); grad = np.bincount(E[:, 0], minlength=m)[:, None] + 1; stark = W[:, 3:].copy()
    for _ in range(9): W = (W + summe(W[E[:, 1]], E[:, 0])) / grad
    for _ in range(2): stark = (stark + summe(stark[E[:, 1]], E[:, 0])) / grad
    haut = np.array(G.get('hautton', haut)); f = W[:, :3] / np.maximum(W[:, 3:], .02); ziel = f ** .24 * haut ** .76; g = 1 + (np.clip(ziel / np.maximum(f, .02), .6, 1.9) - 1) * _stufe(.35, .95, stark); g = g[eins]; h, b = bild.shape[:2]; feld = np.ones_like(bild)
    for t, l in zip(T, TL):
        if np.abs(g[t] - 1).max() < .01: continue
        s = UV[l] * (b, h); a0, b0 = np.floor(s.min(0) - 2).astype(int); a1, b1 = np.ceil(s.max(0) + 2).astype(int); d = (s[1, 0] - s[0, 0]) * (s[2, 1] - s[0, 1]) - (s[2, 0] - s[0, 0]) * (s[1, 1] - s[0, 1])
        if abs(d) < 1e-6: continue
        gx, gy = np.meshgrid(np.arange(max(a0, 0), min(a1, b)), np.arange(max(b0, 0), min(b1, h))); px, py = gx + .5, gy + .5; w1 = ((px - s[0, 0]) * (s[2, 1] - s[0, 1]) - (s[2, 0] - s[0, 0]) * (py - s[0, 1])) / d; w2 = ((s[1, 0] - s[0, 0]) * (py - s[0, 1]) - (px - s[0, 0]) * (s[1, 1] - s[0, 1])) / d
        w = np.stack([1 - w1 - w2, w1, w2], -1); rand = 2.2 * np.sqrt(((s[[1, 2, 0]] - s) ** 2).sum(1).max()) / abs(d); innen = w.min(-1) > -1e-3; ok = innen | ((w.min(-1) > -rand) & (feld[gy, gx, 0] == 1)); w = np.clip(w, 0, 1); w /= w.sum(-1, keepdims=True); feld[gy[ok], gx[ok]] = (w @ g[t])[ok]
    bild = np.clip(bild * feld, 0, 1); alles = _bild(img); alles[..., :3] = bild; img.pixels.foreach_set(alles.ravel()); img.update(); img.pack(); return bild

def _angleichen(bild, img, R, T, TL, UV, G):
    # Für alle Figuren mit "norm": dasselbe Ziel, aber mit sauberer Trennung von Haut und Haar. R = Punkte in Tausendsteln der Rohhöhe.
    #   haut: Kästen [|x|0,|x|1, y0,y1, z0,z1], in denen auch bläulich oder blass beleuchtete Stellen als Haut gelten (siebte Zahl 1 oder -1: nur diese Seite); haut_farbig: hier zählt nur, was wirklich hautfarben ist (neben Kragen, Bart, grauem Haar); ohne: weder Haut noch Haar (Perlen); hautton: Ziel. grau: Schwelle, ab der Farbe als Haut zählt; dunkel: darunter nie
    #   haar: Kästen des Haars, haarton: Ziel, haarrest: wie viel vom Original bleibt. flecken: Kästen (x mit Vorzeichen), die ganz mit Hautton überdeckt werden (aufgemalte Brillenschatten)
    n = len(R); uv = np.zeros((n, 2), np.float32); uv[T.ravel()] = UV[TL.ravel()]; c = _lies(bild, uv); A = np.abs(R); A = np.stack([A[:, 0], R[:, 1], R[:, 2]], 1); kasten = lambda P, k: (P >= np.array(k[:6:2])).all(-1) & (P <= np.array(k[1:6:2])).all(-1) & (len(k) < 7 or R[:, 0] * k[6] >= 0); g0, g1 = G.get('grau', (.1, .18))
    def hautfarbe(c): # bunt genug, nicht kupfern, nicht lila, nicht gelb, nicht schwarz
        rr = np.maximum(c[..., 0], .02); s, v = (c[..., 0] - c[..., 1]) / rr, c[..., 2] / rr; return _stufe(g0, g1, s) * _stufe(.62, .54, s) * (1 - _stufe(.66, .74, v) * _stufe(.3, .38, s)) * _stufe(.98, .9, v) * _stufe(.32, .4, v + .25 * _stufe(.36, .46, s)) * _stufe(.17, .28, rr)
    def erlaubt(c): rr = np.maximum(c[..., 0], .02); s, v = (c[..., 0] - c[..., 1]) / rr, c[..., 2] / rr; return _stufe(.62, .54, s) * _stufe(.32, .4, v + .25 * _stufe(.36, .46, s)) * _stufe(*G.get('dunkel', (.11, .22)), c @ LICHT)
    hand = (A[:, 0] > 262) & (R[:, 1] < 95); im = np.zeros(n, bool)
    for k in G.get('haut', []): im |= kasten(A, k)
    for k in G.get('ohne', []): im &= ~kasten(A, k)
    farbig = hand.copy()
    for k in G.get('haut_farbig', []): farbig |= kasten(A, k)
    haut = np.where(im, erlaubt(c), hautfarbe(c) * farbig); haar = np.zeros(n)
    if 'haarton' in G:
        for k in G['haar']: haar = np.maximum(haar, kasten(A, k))
        haar = haar * (haut < .3) * ~((not G.get('haar_vorn')) & (R[:, 2] > 50) & (A[:, 0] < 45) & (R[:, 1] < 432)); haar[im] = 0
    for k in G.get('ohne', []): haar[kasten(A, k)] = 0
    E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); E = np.concatenate([E, E[:, ::-1]]); grad = np.bincount(E[:, 0], minlength=n)[:, None] + 1; summe = lambda w: np.stack([np.bincount(E[:, 0], w[E[:, 1], q], n) for q in range(w.shape[1])], 1)
    def feld(w, ziel, rest): # großflächige Farbe über das Netz mitteln, Verstärkung zum Ziel; auch über den Rand hinaus fortgesetzt
        W = np.concatenate([c * w[:, None], w[:, None]], 1)
        for _ in range(4): W = (W + summe(W)) / grad
        f = W[:, :3] / np.maximum(W[:, 3:], 1e-5); z = np.maximum(f, .02) ** rest * np.array(ziel) ** (1 - rest); g = np.clip(z / np.maximum(f, .02), .3, 2.4); d = (W[:, 3:] > .02).astype(float); g = g * d
        for _ in range(4): m = (d + summe(d)) / grad; g = np.where(d > 0, g, (g + summe(g)) / grad / np.maximum(m, 1e-5)); d = (m > 0).astype(float)
        return np.where(d > 0, g, 1), np.where(d > 0, z, ziel)
    gh, zh = feld(haut, G['hautton'], G.get('hautrest', .22)); ga = feld(haar, G['haarton'], G.get('haarrest', .4))[0] if haar.any() else np.ones((n, 3)); L = np.array(G['mund']['linie']) if G['mund'].get('roh') is None else np.array(G['mund']['roh']); lippe = (R[:, 0] > L[0, 0] - 3) & (R[:, 0] < L[-1, 0] + 3) & (np.abs(R[:, 1] - np.interp(R[:, 0], L[:, 0], L[:, 1])) < 9) & (R[:, 2] > 40) & (haut > -1) # Lippen: Verstärkung der Haut ringsum, sonst werden sie fleckig
    D = np.concatenate([gh, ga, np.where(lippe, 1, haut)[:, None], haar[:, None], zh, R], 1); h, b = bild.shape[:2]; aus = bild.copy(); da = np.zeros((h, b), np.uint8)
    for t, l in zip(T, TL):
        if D[t, 6:8].max() < .01: continue
        s = UV[l] * (b, h); a0, b0 = np.floor(s.min(0) - 2).astype(int); a1, b1 = np.ceil(s.max(0) + 2).astype(int); d = (s[1, 0] - s[0, 0]) * (s[2, 1] - s[0, 1]) - (s[2, 0] - s[0, 0]) * (s[1, 1] - s[0, 1])
        if abs(d) < 1e-6: continue
        gx, gy = np.meshgrid(np.arange(max(a0, 0), min(a1, b)), np.arange(max(b0, 0), min(b1, h))); px, py = gx + .5, gy + .5; w1 = ((px - s[0, 0]) * (s[2, 1] - s[0, 1]) - (s[2, 0] - s[0, 0]) * (py - s[0, 1])) / d; w2 = ((s[1, 0] - s[0, 0]) * (py - s[0, 1]) - (px - s[0, 0]) * (s[1, 1] - s[0, 1])) / d
        w = np.stack([1 - w1 - w2, w1, w2], -1); rand = 2.2 * np.sqrt(((s[[1, 2, 0]] - s) ** 2).sum(1).max()) / abs(d); innen = w.min(-1) > -1e-3; ok = (innen & (da[gy, gx] < 2)) | ((w.min(-1) > -rand) & (da[gy, gx] == 0)); w = np.clip(w, 0, 1); w /= w.sum(-1, keepdims=True); q = (w @ D[t])[ok]; x, y = gx[ok], gy[ok]; a = bild[y, x]
        kl, kh = np.clip(q[:, 6], 0, 1), np.clip(q[:, 7], 0, 1); misch = _stufe(.02, .15, kl) * _stufe(.98, .85, kl); kl = kl * (1 - misch) + hautfarbe(a) * misch; kh = _stufe(.05, .5, kh) * (1 - kl); rr = np.maximum(a[:, 0], .02); z = q[:, 8:11]; blass = _stufe(.68, .84, a[:, 2] / rr)[:, None]; hell = (a @ LICHT) / np.maximum((z / np.maximum(q[:, :3], .02)) @ LICHT, .02) # blasser Lichtschein: Farbe vom Hautton, nur die Helligkeit bleibt
        f = (a * q[:, :3] * (1 - blass) + z * np.clip(hell, .6, 1.12)[:, None] * blass) * kl[:, None] + a * q[:, 3:6] * kh[:, None] + a * (1 - kl - kh)[:, None]
        for k in G.get('flecken', []): k = np.array(k, float); p = q[:, 11:14]; m = _stufe(0, 2.5, np.minimum(p - k[::2], k[1::2] - p).min(1))[:, None]; f = f * (1 - m) + q[:, 8:11] * m
        aus[y, x] = f; da[y, x] = np.where(innen[ok], 2, 1)
    aus = np.clip(aus, 0, 1); alles = _bild(img); alles[..., :3] = aus; img.pixels.foreach_set(alles.ravel()); img.update(); img.pack(); return aus

def _aermel(masse, hautton=None):
    # Ärmel aller Figuren: Im Rohmodell liegt von oben Licht auf den schräg gehaltenen Armen; verschränkt oder gebeugt zeigt diese helle Seite nach vorn. Sie bekommen den Ton der Jacke am Rumpf
    g, H = masse['gelenke'], masse['groesse']; te = lambda n: np.array(g[n]) / H * 1000 - (0, 500, 0); e = masse.get('aermel', {}) # null: keine; ab, bis: Strecke hinter der Schulter und vor der Hand in Tausendsteln; vorbild: Kasten am Rumpf, der den Ton gibt
    return [{ 'art': 'alle', 'kasten': [], 'arm': [te('schulter'), te('ellbogen'), te('hand'), e.get('bis', -14), e.get('ab', -22)], 'vorbild': e.get('vorbild', [55, 100, 90, 230, 0, 200]), 'rest': e.get('rest', .12), 'weit': 2, **({ 'muster': e['muster'] } if 'muster' in e else {}) }] + ([{ 'art': 'alle', 'kasten': [], 'hand': [te('ellbogen'), te('hand')], 'ton': hautton, 'rest': .3, 'weit': 2 }] if hautton and e.get('haende', True) else []) if e is not None else []

def _stoffe(bild, img, R, T, TL, UV, liste):
    # Kleidung und Hosen: eingebackene Lichtflecken und Schatten herausnehmen, Strick und Nähte bleiben. Je Eintrag: art (welche Farbe gehört dazu), kasten wie oben, ton (Ziel),
    # rest (wie viel vom gemalten Licht bleibt), ab (Schwelle bei satt), ohne (Kästen ausnehmen), muster (hellster Ton eingestrickter Muster, sonst bleiben sie unberührt)
    ART = { 'kalt': lambda c: _stufe(.96, 1.06, c[..., 2] / np.maximum(c[..., 0], .02)), 'warm': lambda c: _stufe(.95, .85, c[..., 2] / np.maximum(c[..., 0], .02)), 'blond': lambda c: _stufe(.8, .7, c[..., 2] / np.maximum(c[..., 0], .02)), 'zopf': lambda c: _stufe(.8, .7, c[..., 2] / np.maximum(c[..., 0], .02)) * _stufe(.36, .43, c[..., 1] / np.maximum(c[..., 0], .02)), 'satt': lambda c: _stufe(.42, .52, (c[..., 0] - c[..., 1]) / np.maximum(c[..., 0], .02)), 'gruen': lambda c: _stufe(.98, 1.06, c[..., 1] / np.maximum(c[..., 0], .02)), 'alle': lambda c: np.ones(c.shape[:-1]) }
    n = len(R); uv = np.zeros((n, 2), np.float32); uv[T.ravel()] = UV[TL.ravel()]; A = np.stack([np.abs(R[:, 0]), R[:, 1], R[:, 2]], 1); h, b = bild.shape[:2]; aus = bild.copy(); fertig = np.zeros((h, b), bool)
    E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); E = np.concatenate([E, E[:, ::-1]]); grad = np.bincount(E[:, 0], minlength=n)[:, None] + 1; summe = lambda w: np.stack([np.bincount(E[:, 0], w[E[:, 1], q], n) for q in range(w.shape[1])], 1); proben = np.concatenate([T, T, T]); mitten = np.concatenate([(UV[TL] * (1 - g) + UV[TL].mean(1, keepdims=True) * g).reshape(-1, 2) for g in (.2, .5, .8)])
    for S in liste:
        mask, ziel, rest = (ART[S['art']] if 'ab' not in S else lambda c: _stufe(*S['ab'], (c[..., 0] - c[..., 1]) / np.maximum(c[..., 0], .02))), np.array(S.get('ton', (0, 0, 0)), float), S.get('rest', .3); im = np.zeros(n)
        if 'vorbild' in S: k = np.array(S['vorbild'], float); q = ((A >= k[::2]) & (A <= k[1::2])).all(1); ziel = np.median(_lies(bild, uv[q]), 0); print('Ärmelton', ziel.round(3), int(q.sum()))
        if 'hand' in S: el, ha = S['hand']; d = (ha - el) / np.linalg.norm(ha - el); im = _stufe(3, 12, (A - ha) @ d) * _stufe(70, 60, np.linalg.norm(A - ha - np.clip((A - ha) @ d, 0, None)[:, None] * d, axis=1)) # Handrücken: dasselbe Licht von oben
        if 'arm' in S: # vom Schultergelenk bis kurz vor die Hand, an der Schulter weich in den Rumpf
            sch, el, ha, bis, ab = S['arm']; d = (ha - el) / np.linalg.norm(ha - el); o = (el - sch) / np.linalg.norm(el - sch); im = _stufe(ab - 20, ab + 22, (A - sch) @ o) * _stufe(sch[0] - 30, sch[0] - 4, A[:, 0]) * _stufe(bis + 3, bis - 5, (A - ha) @ d) * _stufe(95, 80, np.linalg.norm(A - sch - np.clip((A - sch) @ o, 0, None)[:, None] * o, axis=1))
        for k in S['kasten']: im = np.maximum(im, _stufe(0, 6, np.minimum(A - np.array(k[:6:2]), np.array(k[1:6:2]) - A).min(1) + 3) * (len(k) < 7 or R[:, 0] * k[6] >= 0))
        if 'zopf' in S: # Schlauch um die Mittellinie des Zopfs
            L = np.array(S['zopf'], float)
            for a, e in zip(L[:-1], L[1:]): u = np.clip((R - a[:3]) @ (e - a)[:3] / ((e - a)[:3] @ (e - a)[:3]), 0, 1); im = np.maximum(im, _stufe(1.2, 1.05, np.linalg.norm(R - a[:3] - u[:, None] * (e - a)[:3], axis=1) / (a[3] + u * (e[3] - a[3]))))
        for k in S.get('ohne', []): im *= ~((A >= np.array(k[:6:2])).all(1) & (A <= np.array(k[1:6:2])).all(1))
        c = _lies(bild, mitten); m = mask(c); ix = proben.ravel(); W = np.stack([np.bincount(ix, q, n) for q in (*(c * m[:, None]).T, m)], 1) # mehrere Proben je Dreieck, damit das Strickmuster nicht mitmittelt
        for _ in range(S.get('weit', 3)): W = (W + summe(W)) / grad
        f = W[:, :3] / np.maximum(W[:, 3:], 1e-4); g = np.where(W[:, 3:] > .02, np.clip(ziel ** (1 - rest) * np.maximum(f, .02) ** (rest - 1), .35, S.get('max', 3)), 1); D = np.concatenate([g, im[:, None]], 1); must = np.array(S['muster']) if 'muster' in S else None
        for t, l in zip(T, TL):
            if D[t, 3].max() < .01: continue
            s = UV[l] * (b, h); a0, b0 = np.floor(s.min(0) - 2).astype(int); a1, b1 = np.ceil(s.max(0) + 2).astype(int); d = (s[1, 0] - s[0, 0]) * (s[2, 1] - s[0, 1]) - (s[2, 0] - s[0, 0]) * (s[1, 1] - s[0, 1])
            if abs(d) < 1e-6: continue
            gx, gy = np.meshgrid(np.arange(max(a0, 0), min(a1, b)), np.arange(max(b0, 0), min(b1, h))); px, py = gx + .5, gy + .5; w1 = ((px - s[0, 0]) * (s[2, 1] - s[0, 1]) - (s[2, 0] - s[0, 0]) * (py - s[0, 1])) / d; w2 = ((s[1, 0] - s[0, 0]) * (py - s[0, 1]) - (px - s[0, 0]) * (s[1, 1] - s[0, 1])) / d
            w = np.stack([1 - w1 - w2, w1, w2], -1); rand = 2.2 * np.sqrt(((s[[1, 2, 0]] - s) ** 2).sum(1).max()) / abs(d); innen = w.min(-1) > -1e-3; ok = innen | ((w.min(-1) > -rand) & ~fertig[gy, gx]); w = np.clip(w, 0, 1); w /= w.sum(-1, keepdims=True); q = (w @ D[t])[ok]; x, y = gx[ok], gy[ok]; a = bild[y, x]; m = mask(a)[:, None]
            r = a * q[:, :3]; u = a if must is None else a * (1 + (np.minimum(1, must / np.maximum(a, .02)) - 1) * _stufe(.66, .76, a[:, 2:] / np.maximum(a[:, :1], .02))); aus[y, x] = a + (r * m + u * (1 - m) - a) * q[:, 3:]; fertig[gy[innen], gx[innen]] = True
        bild = aus.copy(); fertig[:] = False
    aus = np.clip(aus, 0, 1); alles = _bild(img); alles[..., :3] = aus; img.pixels.foreach_set(alles.ravel()); img.update(); img.pack(); return aus

def gesicht(objekt, masse, versatz=None):
    G = masse.get('gesicht')
    if not G: print('GESICHT: keine Maße, übersprungen'); return
    me = objekt.data; n = len(me.vertices); P = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3); mw = np.array(objekt.matrix_world); P = P @ mw[:3, :3].T + mw[:3, 3]
    lo, hi = P.min(0), P.max(0); k = (hi[2] - lo[2]) / 1000; x0, z0 = (hi[0] + lo[0]) / 2, lo[2] + 500 * k
    if versatz: k, x0, z0 = versatz
    roh = np.stack([(P[:, 0] - x0) / k, (P[:, 2] - z0) / k, -P[:, 1] / k], 1)
    if 'norm' in G: # Maßstab, Mitte und Augenhöhe: jedes Gesicht liegt danach wie Merles auf der Karte (Augen bei 397), auch alle Längen sind mitgerechnet
        f, mx, ay = G['norm']; x0, z0, k = x0 + mx * k, z0 + (ay - 397 / f) * k, k / f; ort = lambda p: [(p[0] - mx) * f, (p[1] - ay) * f + 397, *[q * f for q in p[2:]]]
        G = { **G, 'auge': [{ a: ort(w) if a in ('innen', 'aussen', 'iris', 'fluegel', 'alt_innen', 'alt_aussen') else w * f if isinstance(w, (int, float)) else w for a, w in e.items() } for e in G['auge']], 'braue': [ort(p) for p in G['braue']], 'kinn': ort([0, G['kinn']])[1],
            'mund': { 'mitte': (G['mund']['mitte'] - mx) * f, 'halb': G['mund']['halb'] * f, 'linie': [ort(p) for p in G['mund']['linie']], 'roh': G['mund']['linie'] }, **({ 'brille': [ort([0, y])[1] for y in G['brille']] } if 'brille' in G else {}) }
    if 'locken' in masse and not versatz: from locken import locken; locken(objekt, masse, (k, x0, z0)); return gesicht(objekt, masse, (k, x0, z0))
    Q = np.stack([(P[:, 0] - x0) / k, (P[:, 2] - z0) / k, -P[:, 1] / k], 1)  # x links, y hoch, z nach vorn
    me.calc_loop_triangles(); T = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', T); T = T.reshape(-1, 3); TL = np.empty(T.size, np.int32); me.loop_triangles.foreach_get('loops', TL); TL = TL.reshape(-1, 3)
    uvl = me.uv_layers[0]; UV = np.empty(len(me.loops) * 2, np.float32); uvl.data.foreach_get('uv', UV); UV = UV.reshape(-1, 2)
    mat = me.materials[0]; baum = mat.node_tree; bsdf = next(x for x in baum.nodes if x.type == 'BSDF_PRINCIPLED'); farbknoten = bsdf.inputs['Base Color'].links[0].from_node
    while farbknoten.type != 'TEX_IMAGE': farbknoten = next(i.links[0].from_node for i in farbknoten.inputs if i.is_linked)
    quelle = _bild(farbknoten.image)[..., :3]
    quelle = _angleichen(quelle, farbknoten.image, roh, T, TL, UV, G) if 'norm' in G else _entlichten(quelle, farbknoten.image, Q, T, TL, UV, G)
    quelle = _stoffe(quelle, farbknoten.image, roh, T, TL, UV, masse.get('stoffe', []) + _aermel(masse, G.get('hautton')))
    # 1. Von vorn auf die Karte zeichnen: über den Augen gewinnt die hinterste Fläche (Haut unter Strähnen), sonst die vorderste
    X0, X1, Y0, Y1 = RAND; auf = lambda q: np.stack([(q[:, 0] - X0) / (X1 - X0) * N, (q[:, 1] - Y0) / (Y1 - Y0) * N], 1); S = auf(Q)
    tiefe = np.full((N, N), -1e9, np.float32); karte = np.zeros((N, N, 3), np.float32); da = np.zeros((N, N), bool); stirn = (max(e['innen'][1] for e in G['auge']) + 7 - Y0) / (Y1 - Y0) * N; brille = [(y - Y0) / (Y1 - Y0) * N for y in G.get('brille', (0, 0))]; zmin = np.percentile(Q[np.abs(Q[:, 1] - G['auge'][0]['innen'][1]) < 30][:, 2], 45)
    for t, l in zip(T, TL):
        s = S[t]; a0, b0 = np.floor(s.min(0)).astype(int); a1, b1 = np.ceil(s.max(0)).astype(int)
        if a1 < 0 or b1 < 0 or a0 >= N or b0 >= N or Q[t, 2].min() < zmin: continue
        d = (s[1, 0] - s[0, 0]) * (s[2, 1] - s[0, 1]) - (s[2, 0] - s[0, 0]) * (s[1, 1] - s[0, 1])
        if d <= 1e-6: continue  # Rückseite
        gx, gy = np.meshgrid(np.arange(max(a0, 0), min(a1 + 1, N)), np.arange(max(b0, 0), min(b1 + 1, N))); px, py = gx + .5, gy + .5
        w1 = ((px - s[0, 0]) * (s[2, 1] - s[0, 1]) - (s[2, 0] - s[0, 0]) * (py - s[0, 1])) / d; w2 = ((s[1, 0] - s[0, 0]) * (py - s[0, 1]) - (px - s[0, 0]) * (s[1, 1] - s[0, 1])) / d; w = np.stack([1 - w1 - w2, w1, w2], -1)
        z = w @ Q[t, 2]; alt = tiefe[gy, gx]; ok = (w.min(-1) >= -.002) & (~da[gy, gx] | np.where((gy > stirn) | (gy > brille[0]) & (gy < brille[1]), z < alt, z > alt))
        if ok.any(): iy, ix = gy[ok], gx[ok]; tiefe[iy, ix] = z[ok]; da[iy, ix] = True; karte[iy, ix] = _lies(quelle, w[ok] @ UV[l])
    # 2. Aufgemalte Augen mit Lidhaut füllen; ganz leicht glätten, damit keine Kante bleibt
    yy, xx = np.mgrid[0:N, 0:N]; xx = X0 + (xx + .5) / N * (X1 - X0); yy = Y0 + (yy + .5) / N * (Y1 - Y0); loch = np.zeros((N, N), np.float32)
    for i, e in enumerate(G['auge']):
        s = 1 - 2 * i; ax, ay = e.get('alt_innen', e['innen']); bx, by = e.get('alt_aussen', e['aussen']); m, h = (ax + bx) / 2, abs(bx - ax) / 2; u = (xx - m) / h * s; v = yy - (ay + (by - ay) * (u + 1) / 2)
        kk = np.clip(1 - (u / 1.2) ** 2, 0, 1) ** .5; o = e.get('alt_oben', e['oben']) + 2; un = e.get('alt_unten', e['unten']) + 1.8; loch = np.maximum(loch, _stufe(1.12, .98, np.sqrt((u / 1.2) ** 2 + (v / np.where(v > 0, o * 1.05, un * 1.05)) ** 2)))
        if e.get('fluegel'): fx, fy, fr = e['fluegel']; loch = np.maximum(loch, _stufe(1.15, .9, np.hypot((xx - fx) / fr, (yy - fy) / 2.6)))
    voll = _fuelle(karte, (da & (loch < .02)).astype(np.float32)); karte = np.where(da[..., None], karte * (1 - loch[..., None]) + voll * loch[..., None], voll)
    if 'ruhig' in G: # breit gemaltes Lächeln zur ruhigen Mundlinie zurücknehmen, damit auch traurig und ernst lesbar sind; ruhig = Anteil der Krümmung, der bleibt
        L, mm, hb, ru = G['mund']['linie'], G['mund']['mitte'], G['mund']['halb'], G['ruhig']; p = np.polyfit([(a[0] - mm) / hb for a in L], [a[1] for a in L], 4); t = (xx - mm) / hb; linie = np.polyval(p, np.clip(t, -1.05, 1.05)); unten = np.polyval(p, 0); weg = (linie - unten) * (1 - ru) * _stufe(1.75, .95, np.abs(t)); v = yy - (linie - weg)
        w = _stufe(19, 3, v) * _stufe(-26, -5, v); uv = np.stack([(xx - X0) / (X1 - X0), (yy + weg * w - Y0) / (Y1 - Y0)], -1); karte = _lies(karte, np.clip(uv, .001, .999)).astype(np.float32); G = { **G, 'mund': { **G['mund'], 'linie': [[a[0], unten + (np.polyval(p, (a[0] - mm) / hb) - unten) * ru] for a in L] } }
    if os.environ.get('KARTE'): b = bpy.data.images.new('k', N, N); b.pixels.foreach_set(np.concatenate([np.clip(karte, 0, 1), np.ones((N, N, 1), np.float32)], -1).astype(np.float32).ravel()); b.filepath_raw = os.environ['KARTE']; b.file_format = 'PNG'; b.save(); bpy.data.images.remove(b)
    # 3. Anteile je Punkt: Gesicht (nur die übertragene Fläche, zur Seite hin ausgeblendet) und Kiefer
    NO = np.empty(n * 3, np.float32); me.vertices.foreach_get('normal', NO); nz = -(NO.reshape(-1, 3) @ mw[:3, :3].T)[:, 1] / np.linalg.norm(mw[:3, 0]); ij = np.clip(S.astype(int), 0, N - 1); innen = (S > 2).all(1) & (S < N - 2).all(1)
    anteil = np.where(innen & (np.abs(tiefe[ij[:, 1], ij[:, 0]] - Q[:, 2]) < 2.5), _stufe(.12, .4, nz), 0) * _stufe(433, 424, Q[:, 1]) * _stufe(319, 327, Q[:, 1])  # unten weich auslaufen, sonst steht eine Naht am Hals
    if 'norm' in G:  # Haar, das am Ansatz mit der Haut verwachsen ist: Weicht die Farbe des Punkts von der Karte ab, gehört er nicht zum Gesicht
        LV = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', LV); c = _lies(quelle, UV); c = np.stack([np.bincount(LV, c[:, i], n) for i in range(3)], 1) / np.maximum(np.bincount(LV, minlength=n), 1)[:, None]
        anteil *= np.where(loch[ij[:, 1], ij[:, 0]] > .01, 1, _stufe(.3, .16, np.abs(c - karte[ij[:, 1], ij[:, 0]]).max(1)))
        rr = np.maximum(c[:, 0], .02); haut = _stufe(*G.get('grau', (.1, .18)), (c[:, 0] - c[:, 1]) / rr) * _stufe(.6, .5, (c[:, 0] - c[:, 1]) / rr) * _stufe(.2, .35, rr); braue = np.max([(np.abs(Q[:, 0] - bx) < 22) & (np.abs(Q[:, 1] - by) < 8) for bx, by in G['braue']], 0)
        anteil *= np.where((Q[:, 1] > 404) & ~braue, haut, 1)
        rand = np.zeros(n, bool); rand[T[Q[T, 1].max(1) > 433].ravel()] = True; anteil[rand & (Q[:, 1] > 414) & ~braue] = 0  # Dreiecke, die oben über die Karte hinausragen
    my, kinn = G['mund']['linie'][len(G['mund']['linie']) // 2][1], G['kinn']; vorn = Q[(np.abs(Q[:, 0]) < 8) & (np.abs(Q[:, 1] - my) < 6)][:, 2].max()
    kiefer = _stufe(my + 1, my - 9, Q[:, 1]) * _stufe(kinn - 16, kinn - 3, Q[:, 1]) * _stufe(vorn - 70, vorn - 25, Q[:, 2]) * _stufe(48, 24, np.abs(Q[:, 0]))
    uv2 = me.uv_layers.get('gesicht') or me.uv_layers.new(name='gesicht'); LV = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', LV); uv2.data.foreach_set('uv', np.stack([anteil, 1 - kiefer], 1)[LV].astype(np.float32).ravel()); me.uv_layers.active_index = 0
    L = G['mund']['linie']; mm, hb = G['mund']['mitte'], G['mund']['halb']; s = np.array([(p[0] - mm) / hb for p in L]); linie = np.linalg.lstsq(np.stack([s ** 0, s, s ** 2, s ** 3, s ** 4], 1), np.array([p[1] for p in L]), rcond=None)[0]
    # 4. Träger: ein winziges Dreieck im Kopf bringt die Karte als eigenes Material mit; dessen Name trägt die Maße (nichts sonst im Material nötig)
    z = [k * 1000, x0, z0, *[q for e in G['auge'] for q in (*e['innen'], *e['aussen'], e['oben'], e['unten'], *e['iris'])], *G['braue'][0], *G['braue'][1], mm, hb, *linie, *G['wimper'][:2]]
    img = bpy.data.images.new('gesicht', N, N, alpha=False); img.colorspace_settings.name = 'sRGB'; img.pixels.foreach_set(np.concatenate([np.clip(karte, 0, 1), np.ones((N, N, 1), np.float32)], -1).astype(np.float32).ravel()); img.update(); img.pack()
    m = bpy.data.materials.new('gesicht ' + ' '.join('%g' % round(float(q), 2 if 'norm' in G and 2 < i else 4) for i, q in enumerate(z)) + ' ' + ' '.join([*G['irisfarbe'], G['wimper'][2]])); m.use_nodes = True; b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'); kn = m.node_tree.nodes.new('ShaderNodeTexImage'); kn.image = img; m.node_tree.links.new(kn.outputs['Color'], b.inputs['Base Color'])
    kopf = Vector((x0, 0, z0 + 400 * k)); t = bpy.data.meshes.new('gesichtskarte'); t.from_pydata([kopf, kopf + Vector((.001, 0, 0)), kopf + Vector((0, 0, .001))], [], [(0, 1, 2)]); t.uv_layers.new(name='UVMap'); t.materials.append(m); h = bpy.data.objects.new('gesichtskarte', t); bpy.context.scene.collection.objects.link(h); h.vertex_groups.new(name='head').add([0, 1, 2], 1, 'REPLACE')
    if objekt.parent: h.parent = objekt.parent; mo = h.modifiers.new('skelett', 'ARMATURE'); mo.object = objekt.parent
    print('GESICHT: Karte', int(da.mean() * 100), '% belegt, Punkte im Gesicht', int((anteil > .5).sum()), 'Kiefer', int((kiefer > .5).sum()), 'Name', len(m.name))
