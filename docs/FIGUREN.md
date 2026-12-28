# Figuren in 3D: Bauplan und Vertrag

Ziel: Merle, Lemar, Momo, Milo und Sólfaxi sehen aus wie ihre Vorlagen (warmer Animationsfilm-Stil, freundlich, sauber modelliert) und bewegen sich weich und glaubwürdig. Der Auftraggeber fand die alten Figuren aus Code „nicht gut modelliert“; Gelenke und Bewegungen sollen ausdrücklich auch gefallen. Geliebt hat er: Merles freundliches Gesicht mit Zopf und Norwegerpulli, Lemars feine Locken, das schlanke Pferd.

## Weg vom Modell ins Spiel
1. Rohmodell `.lokal/modelle/<name>_roh.glb` (aus Higgsfield, ein Netz, rund 20.000 Dreiecke, Texturen 2048, Blickrichtung im Rohmodell +X in Blender, Höhe etwa 1). Vorlagenbilder: `.lokal/vorlagen/` (merle_3, merle_A, lemar_2b, lemar_A, momo_2, milo_2, pferd_4b). Nie verändern.
2. Blender-Skript in `werkzeuge/` (ohne Fenster: `blender -b --factory-startup -P werkzeuge/x.py -- …`) richtet aus (Blick +Z im GLB, Füße auf y = 0, echte Größe in Metern), baut Skelett und weiche Gewichte, Gesicht/Formschlüssel, verkleinert Texturen, exportiert `modelle/<name>.glb`. Das Skript ist wiederholbar: gleiche Eingabe, gleiche Ausgabe.
3. `js/figuren.js` lädt (`laden`, `kopie`). Ein Modul je Figur baut daraus das Objekt mit derselben Schnittstelle wie bisher `makeHuman` / `makeHorse` / `makeCat` in `js/models.js`.
4. Prüfen mit `tests/figur.mjs` (Raster vieler Haltungen in einem Bild, Licht wie im Spiel).

## Mitschüler
`werkzeuge/masse_schueler<n>.json` mit `schlicht`: kein Gesicht, kein Relief, 5.600 und 1.500 Dreiecke. Gezeichnet werden sie nicht über `figuren.kopie`, sondern gesammelt in `js/schueler.js` (ein Aufruf je Gestalt, Bewegung aus einem Bild auf der Grafikkarte).

## Vertrag
- Schnittstelle, Haltungen, Stimmungen, Maße (Sattelhöhe, Sitz, Hände, Füße, `root.userData`, `s0`) bleiben wie in `js/models.js`. Alles, was `js/main.js`, `js/mini.js`, `js/kapitel*.js` benutzen, muss gehen.
- Skelett Mensch, Knochennamen wie `bones` in `makeHuman`: hips, chest, neck, head, aL/aR (Oberarm), fL/fR (Unterarm), hL/hR (Hand), gL/gR (Finger), g2L/g2R (vordere Fingerglieder), zgL/zgR und zg2L/zg2R (Zeigefinger, ohne eigenen Wert wie die übrigen Finger), tL/tR (Oberschenkel), sL/sR (Unterschenkel), fuL/fuR (Fuß), dazu Zopf z1..z4 und was das Gesicht braucht. L ist die linke Seite der Figur (+x).
- Dieselben Bewegungen gelten für alle Menschen; Maße kommen aus dem Skelett, nicht aus festen Zahlen.
- Budget fürs Handy: je Figur höchstens 22.000 Dreiecke, 1–3 Zeichenaufrufe, Texturen höchstens 1024 (Gesicht darf eigene 1024 haben), GLB höchstens 1,5 MB (Texturen JPEG oder WebP), dazu eine ferne Fassung mit rund 4.000 Dreiecken. Kein neuer Laufzeit-Code von außen, kein Build-Schritt.
- Material: matt und warm (metalness 0), Hautton bleibt lebendig, keine Plastikglanzstellen, keine schwarzen oder verschmierten Texturstellen.
- Nichts Persönliches in Dateien (Pfade, Namen außer Merle und Lemar); GLB-Metadaten prüfen.

## Haltungen (`S.pose(id, …)`, unbekannte fallen auf `stand` zurück)
| Haltung | Bild | Zu beachten |
|---|---|---|
| `stand`, `wave`, `cheer`, `crouch`, `brush`, `phone`, `sit` | stehen, winken, jubeln, hocken, putzen, Handy, sitzen | |
| `baumeln` | sitzt auf einer Kante (Steg), Beine baumeln, Hände stützen sich ab | Figur steht oben, etwa .3 m vor der Kante, Blick übers Wasser |
| `boden` | sitzt im Gras, Arme um die Knie | |
| `hug`, `dance` | umarmen, tanzen: beide Figuren bekommen dieselbe Haltung | Gesicht zu Gesicht, `hug` .62 m, `dance` .66 bis .92 m Abstand (der Rest wird herangetreten) |
| `hand` | Hand in Hand, **auch im Gehen** | beide `hand`, nebeneinander, .55 bis .7 m Abstand; wer links und rechts ist, merken sie selbst |
| `kuscheln` | Stirn an Sólfaxis Kopf, Hände an den Backen | vor dem Pferdekopf, Blick zum Pferd, 1,2 bis 1,6 m vor der Pferdemitte; das Pferd senkt den Kopf dazu |
| `lachen` | herzlich lachen, Hand auf dem Bauch | Gesicht lacht mit, wenn `S.mood` nichts anderes sagt |
| `verlegen` | Hand im Nacken, Blick weg | Gesicht `verlegen` von selbst |
| `trotz` | Arme verschränkt | Gesicht `ernst` von selbst |
| `zeigen` | Arm nach vorn, etwas nach rechts | Figur vorher in die Richtung drehen |

Von selbst, ohne Zutun der Kapitel:
- Partner findet `naechster` in `js/mensch.js`: Jede Figur, jedes Pferd und jede Katze meldet sich mit `melde` in jedem `animate`. Umarmung, Tanz, `hand`, `kuscheln` und `brush` treten den Rest heran; `crouch` krault Katze oder Fohlen in Reichweite.
- Blick zum Sprecher oder Nächsten mit Pausen, sprechende Hände (`REDEN`), je Figur zwei eigene Gesten im Stehen (`EIGEN`).
- Auf- und Absteigen spielt ab, sobald `ride` beginnt oder endet und das Pferd näher als 3,2 m war (`steigen`, Dauer `HOCH`, läuft als `m.steig`; solange ist die Taste gesperrt). `G.mount(true)` und `G.dismount(true)` überspringen es. Auf unebenem Boden steht jeder Fuß auf seiner Höhe.
- Am Steg passen für `baumeln` Merle [-23.16, 32.25] und Lemar [-23.74, 32.54], beide Drehung .45 (kein Pfosten davor, Füße über dem Wasser).

Armziele in `HALTUNG` (`js/mensch.js`):
- Ziel der Hand als `ort` (Achsen der Figur, x nach außen), `brust` oder `kopf` (Achsen des jeweiligen Knochens); `hw` = [Fingerrichtung, Daumenrichtung], bequemer mit `hf(Fingerrichtung, Handfläche)`; `anker` = welcher Punkt der Hand das Ziel berührt; `fest` = wie stark die Hand am Ziel klebt (1 = ohne Nachfedern). Beim Wechsel der Haltung wird `fest` sofort gelöst, sonst springt der Arm in einem Bild.
- `amBein` legt Hände auf den eigenen Oberschenkel oder das Knie (`crouch`, `sit`). `KATZKOPF` ist die Höhe der Handfläche über dem Kopfknochen `h.head` der Katze, je Katze.
- `gz`/`gz2` strecken oder krümmen den Zeigefinger allein (`zeigen`, Tippen am Handy). Das Handy verschwindet erst, wenn die Hand an der Tasche ist (`stecken`).
- `hug` richtet sich nach dem Größenunterschied: Der Größere fasst um die Schultern, der Kleinere um den Rücken; beide schließen die Augen.
- Koffer: `model.zieh` = Objekt mit `userData.griff` und `userData.rolle` (je [y, z]); `userData.frei = true` lässt los.
- Der Standfuß wird im Gehen am Boden festgehalten; wer Tempo oder Schrittlänge ändert, prüft auf Rutschen. `kontakt` hält ihn an der Stelle des Aufsetzens, `landen` übergibt beim Anhalten an `standfuss` (der hintere Fuß zieht nach), `m.brems` lässt das Becken auslaufen.
- Haltungswechsel: `freiHalten` hält Handgelenk, Handfläche und Fingerspitzen von Kopf, Hals, Rumpf und dem anderen Unterarm fern; aus `trotz` löst sich der obere Arm zuerst.
- Katze streicheln: Ziel ist `stirn` aus `js/katze.js`; fehlt sie, gilt `KATZKOPF`.

Gesicht: Stimmungen gelten für alle, `ART` in `js/gesicht.js` stellt sie je Figur nach (Bart, Brauen). Brauen und Lider laufen dem Mund etwas voraus.

Ärmel: Der Eintrag `aermel` in `masse_<name>.json` gleicht die Ärmel der Textur an die Farbe des Rumpfs an (`_aermel` in `werkzeuge/gesicht.py`).

Haare: Jules Zöpfe (`haenger.knochen` in `masse_jule.json`, Knochen zl1–3 und zr1–3) und Runas Haar (`haarknochen` in `masse_runa.json`, zh1–2) schwingen über `machZopf`.

Pferd: Sattel, Trense, Bügel und Zügel sind ein Netz `geschirr`, das gesattelte Pferd braucht 2 Zeichenaufrufe (ohne Schatten). Wer im `animate` Weltpunkte braucht, ruft `updateWorldMatrix(true, false)` am Knochen; `root.updateMatrixWorld` ruht außer Sicht (`js/figuren.js`).

## Dateibesitz
| Wer | Dateien |
|---|---|
| Merle | `js/mensch.js` (Körper, Gang, Haltungen, Zopf; `machMensch(name, o)`), `werkzeuge/mensch.py`, `modelle/merle*.glb` |
| Lemar | `js/gesicht.js` (Stimmung, Sprechen, Blinzeln, Blick), `werkzeuge/gesicht.py` (Funktion `gesicht(objekt, masse)`, von `mensch.py` aufgerufen), `werkzeuge/masse_lemar.json`, `modelle/lemar*.glb` |
| Katzen | `js/katze.js` (`machKatze(kind)`), `werkzeuge/katze.py`, `modelle/momo*.glb`, `modelle/milo*.glb` |
| Pferd | `js/pferd.js` (`machPferd(fell, o)`), `werkzeuge/pferd.py`, `modelle/pferd*.glb` |
| Leitung | `js/figuren.js`, `js/models.js`, `js/main.js`, `tests/figur.*`, dieses Dokument |
