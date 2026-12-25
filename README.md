# Blockcraft

Eigenständiges Voxel-Sandbox-Spiel für den Browser (TypeScript, Vite, Three.js).
Bauen, graben, entdecken – in einer prozedural generierten, unendlichen Blockwelt.

> Arbeitstitel. Alle Namen, Texturen, Sounds und der Code sind eigenständig
> (siehe [docs/LEGAL.md](docs/LEGAL.md) und [docs/NAMING.md](docs/NAMING.md)).

## Stand: Version 0.7 (in Arbeit)

**Neu in 0.7**
- *Handy und Tablet*: Spielen mit den Fingern, hoch und quer. Tippen benutzt, setzt oder schlägt zu, halten baut ab, dazu Steuerknüppel, Springen und Schleichen
- *Naturkundebuch* (N): rund 150 Einträge über Kreaturen, Pflanzen, Gestein und Orte. Ansehen genügt; Belohnungen für jedes Drittel eines Kapitels
- *Fernglas*: holt Entferntes heran (Kupfer und Glas)
- *Steppenhüpfer*: scheues Reittier der Savanne. Anschleichen, mit Weizen zähmen, satteln; Springen halten lädt einen Riesensatz auf
- *Kochstelle*: Zutaten direkt in den Topf werfen, Feuer machen, mit der Schale schöpfen. Die Mischung bestimmt eines von 13 Gerichten, Abwechslung macht satter, Blüten geben eine Wirkung
- *13 Fischarten* je nach Biom, Tageszeit, Wetter und Höhle, mit Grösse und eigenem Rekord im Naturkundebuch; schnelles Anhauen bringt grössere Fische
- *Himmelsereignisse*: Sternschnuppennacht mit einschlagenden Brocken (Sternsplitter), Nebelmorgen mit Irrlicht, das zu Verstecken führt, Sandsturm mit Wind und freigewehten Funden, dazu Regenbogen und Polarlicht
- *Kletterseil und Seilrutsche*: Seil an die Kante hängen (rollt sich selbst ab) oder den Haken werfen, daran klettern; zwei Seilrollen verbinden und hinunterrutschen, auch über mehrere Rollen hinweg
- *Nachtansturm*: Dörfer, in denen man bekannt ist, werden in manchen Nächten angegriffen. Drei Wellen lang den Dorfstein schützen; neu sind die Schattlinge und der Nachtvogt, dessen Horn man erbeuten kann
- *Wanderkrämer*: zieht an manchen Tagen mit seiner Marktkröte vorbei (dem Glöckchen folgen), verkauft Seltenes und Wundertüten, tauscht Ware gegen Ware und zahlt gut für Gerichte und Fische
- *Drei neue Landschaften* (nur in neuen Welten): Herbstwald mit Ahornen in Gold, Orange und Rot, Laubhaufen und Ahornsirup; Geysirfeld mit bunten Becken, die langsam heilen, und Geysiren, die einen 15 Blöcke hoch tragen; Aschenland mit Glutspalten, verkohlten Bäumen und Vulkankratern. Geysire lassen sich ausgraben und zu Hause als Aufzug einbauen
- *Unterwasserwelt* (Landschaft nur in neuen Welten): Korallenriffe und Tangwälder, Riesenmuscheln, in denen man Perlen züchtet, Luftquellen zum Atmen, Taucherhelm und Flossen, Riffrochen, die einen gegen Seegras mitnehmen, Lanzenmuränen und die trockene Versunkene Halle einer alten Tauchergilde. Wasser ist überall klarer
- *Schlackenkoloss* (nur in neuen Welten): zweiter Endgegner in der Glutschmiede im Aschenland. Glühend ist er unverwundbar, unter einem gekippten Löschkübel wird er spröde. Sein Glutherz heizt Schmelzen für immer oder wird zum Kolosshammer, der 3 × 3 Blöcke abbaut
- *Ausstellen*: Schaurahmen, beleuchtete Vitrine mit Glimmwerk-Signal, Rüstungsständer mit fünf Haltungen und Schnellwechsel, Landkarten, die in Rahmen nebeneinander zur grossen Wandkarte werden
- *Fahnen*: Muster am Webstuhl selbst malen, Fahnen wehen mit dem Wind, hängen als Behang an der Wand und stehen auf der Karte; das Muster geht auch auf den Rundschild
- *Spieldose*: eigene Melodien in Notenrollen stanzen (64 Schritte, zwölf Töne, drei Stimmen), alle hören mit und Tiere wippen im Takt; sechs eigene Stücke zum Finden
- *Brummeln*: leuchtende Hummeln bestäuben Felder und füllen Wabenkörbe; die Blüten ringsum bestimmen, wie der Honig wirkt. Sie stechen nie. Aus Wachs entstehen Kerzen in acht Farben
- *Rätselruinen*: Eisturm mit Lichterkreisen und Echotempel, der Melodien vorsingt; als Schätze Froststab (friert Gegner und Wasser ein) und Klangschale (zeigt Erze durch Wände). Dazu Eis, auf dem man rutscht

**Neu in 0.6.1: Bewegungen**
- Schlagen, Abbauen, Essen, Bogenspannen, Laufen, Schleichen, Treffer und Umfallen neu animiert, für Hand, Figuren und Kreaturen
- Kamera wippt beim Laufen (abschaltbar) und kippt bei Treffern, Truhendeckel klappen auf, grosse Stapel liegen als Haufen am Boden
- Sprinten liegt auf Strg, antippen genügt

**Neu in 0.6: Unter der Erde** (Landschaft und Werkstatt nur in neuen Welten)
- *Höhlenlandschaften*: Moosgrotten mit Teichen, Hängeranken und Leuchtbeeren, Kristallgrotten in drei Farben, Tropfsteinhöhlen, in denen Lärm lose Zapfen herabstürzen lässt
- *Versunkene Werkstatt*: Unter einem alten Schornstein liegen drei Rätsel aus echtem Glimmwerk und eine Schatzkammer
- *Lauscher*: blind, jagt nach Geräuschen. Wer schleicht, kommt vorbei
- *Kristallkrabbe* und *Grottling*, dazu Horchstein (gibt bei Geräuschen ein Signal) und Grubenhelm (Nachtsicht)
- Verlassene Stollen haben alte Schienen

**Neu in 0.5: Dörfer und Gleise** (auch in alten Welten)
- *Aufträge*: Jeder Siedler hat täglich einen Auftrag (etwas bringen, Kreaturen besiegen, einen Ort finden). Lohn sind Münzen, Erfahrung und Ansehen; mit dem Ansehen werden die Angebote besser
- Drei neue Berufe: Fischer, Glimmtüftler und Kartenzeichner. Dörfer haben Namen, die *Dorfglocke* ruft Siedler nach Hause und verrät Gegner
- *Schienen und Lore*: Geraden, Kurven, Steigungen und Weichen richten sich selbst aus; Triebschienen beschleunigen mit Glimmstrom, Meldeschienen geben ein Signal
- *Tagesaufgabe*: jeden Tag dieselbe Welt für alle, zehn Minuten, ein Leben, drei Aufgaben, eigene Bestenliste auf Toki
- Wimpelketten und Lageskizzen, die einen unbekannten Ort verraten

**Neu in 0.4: der Sternenrand**
- Schwebende Inseln unter ewigem Sternenhimmel, geringe Schwerkraft, Sternglas, Leuchtfarne, Silberbäume und Schreine mit Schätzen
- Hin kommt man durch eine Sternenlinse: in klarer Nacht mit Lumit wecken (Sternwarte in neuen Welten, sonst selbst herstellen)
- Endgegner *Fahlmotte*: Sie frisst Licht und ist nur verwundbar, solange mindestens vier Sternlaternen brennen. Lohn: das *Lichtherz*, das Gegner fernhält

**Neu in 0.3**
- *Glimmwerk*: Leitungen, Hebel, Taster, Druckplatten, Lampen, Stösser, Werfer, Trichter, Klangstein, Sonnenauge, Merker, Eisentüren und Falltüren
- *Wasser und Reisen*: Kahn für zwei Personen, Angel, Silberlinge und Glimmquallen, Weltkarte mit Wegpunkten (M), Kompass
- *Nebenhand* (F) mit Schild, Kräuterkessel und acht Elixiere
- *Einrichtung*: Schrifttafeln, Teppiche, buntes Glas, Blumentöpfe, Falterglas
- *Neue Orte* (nur in neuen Welten): Schiffswrack, Waldhütte, Wüstenbrunnen, Sternwarte mit Sternenlinse; Glimmerz in der Tiefe
- *Baupläne* (B): Bauwerke aufnehmen, drehen, an anderer Stelle nachbauen, als Datei sichern und auf Toki teilen
- *Neue Kreaturen*: Moosfuchs (zähmbar), Sandläufer, Schlickling, Glutfalter

Welten aus 0.1 und 0.2 behalten ihre Landschaft Block für Block. Bauteile, Rezepte und Kreaturen gibt es auch dort.

## Aus Version 0.2

**Kreaturen und Kampf**
- Vier Tierarten (Wollbock, Grunzel, Hornrind, Pickhuhn): füttern, züchten, scheren, melken
- Fünf Gegner mit eigenem Verhalten (Moderling, Dornling, Höhlenkrabbler, Sporling, Steinhüter); sie erscheinen im Dunkeln
- Nahkampf mit Abklingzeit, kritischen Treffern und Rückstoss, Bogen und Pfeile, Rüstung aus vier Materialien
- Schwierigkeit von Friedlich bis Schwer; Schalter für Explosionsschäden und «Inventar bleibt beim Tod»

**Bauen und Bauernhof**
- Treppen, Stufen, Türen, Zäune, Tore, Mauern, Leitern, Betten, Laternen, Wandfackeln, Wolle in acht Farben
- Acker, Weizen, Karotten, Kürbisse, Setzlinge, Kompost; Laub zerfällt, Gras breitet sich aus, Sand fällt
- Eimer für Wasser, Lava und Milch; Wasser trifft Lava = Glutglas
- Rezeptbuch mit Suche: ein Klick legt die Zutaten ins Raster (über 100 Rezepte)

**Fortschritt und Erkunden**
- Erfahrung, Runentisch mit zehn Runen, Amboss
- Kupfer, Gold, Runenkristalle, Tiefenstein und Lavaseen in der Tiefe
- Dörfer mit Siedlern, die gegen Goldmünzen handeln; Verliese, Wächterkammern und verlassene Stollen mit Schätzen
- 25 Ziele als Leitfaden (Taste G)

**Aussehen**
- Neue Landschaft mit Flüssen, steilen Bergen, grossen Höhlen und vier neuen Biomen (Savanne, Birkenhain, Blumenwiese, Dschungel)
- Neue Texturen, weiche Gras- und Laubfarben je Biom, Himmel mit Abendrot, Mondphasen und Quaderwolken, Regen, Schnee und Gewitter
- Sichtbare Hand, Partikel, Aussenansicht (Taste V)

Welten aus Version 0.1 bleiben Block für Block gleich und lassen sich weiterspielen (Kreaturen, Bauteile
und Rezepte gibt es auch dort; neue Landschaft, Erze und Dörfer nur in neuen Welten).

**Mehrspieler** (seit Phase 3)
- Eigene Welt als Raum öffnen, Freunde treten mit dem 6-stelligen Code bei – mit denselben Kreaturen für alle
- Chat (T), Spielerliste (Tab), Raumcode mit Kopier-Knopf im Pausemenü
- Die Welt bleibt beim Host: Änderungen und Tiere werden laufend und beim Verlassen in seinen Browser zurückgespeichert

**Aus Phase 2**
- Überlebensmodus: Leben, Hunger, Sättigung, Luft, Fallschaden, Ertrinken, Verhungern, Tod und Wiederbeleben
- Abbauen mit Fortschritt und Rissen, Werkzeuge in vier Stufen (Holz, Stein, Eisen, Lumit) mit Haltbarkeit, Drops als Items in der Welt
- Inventar mit 2×2-Crafting und Rüstung, Werktisch (3×3), Schmelze, Truhe, rund 40 Rezepte, Kreativ-Katalog mit Suche
- Fackeln, Lumiterz, Beerensträucher, Taiga mit Fichten, Sumpf, fliessendes Wasser
- Prozedurale Klänge und generative Musik, Lautstärke-Regler, frei belegbare Tasten

**Aus Phase 1**
- Unendliche Welt per Seed: Ebene, Wald, Wüste, Ozean, Strand, Gebirge, Schneefelder, Taiga, Sumpf; Höhlen, Erze, Bäume, Pflanzen, Wasser
- Chunk-Streaming mit Web Workern, Greedy Meshing, Face Culling, Ambient Occlusion, weiches Licht
- Sonnen- und Blocklicht (Leuchtkristall), Tag-Nacht-Zyklus mit Sonne, Mond, Sternen und Wolken
- Laufen, Sprinten, Schleichen (Kantenschutz), Springen, Schwimmen, Fliegen (Kreativ)
- Abbauen und Platzieren, Hotbar, Blockauswahl (E), Block aufnehmen (Mittelklick)
- Mehrere Welten im Browser (IndexedDB, nur veränderte Chunks), Export/Import als Datei
- Menüs: Hauptmenü, Weltauswahl, Einstellungen (Sichtweite, FOV, Maus, Auflösung, Texturstil), Pause, Debug-Anzeige (F3)

## Steuerung

| Taste | Aktion |
|---|---|
| W A S D | bewegen |
| Leertaste | springen · 2× = fliegen (Kreativ) |
| Shift | schleichen · im Flug: sinken |
| Strg (antippen genügt) oder R | sprinten |
| Linksklick (halten) | abbauen · angreifen |
| Rechtsklick | platzieren · benutzen (Tür, Truhe, Bett, Tier, Siedler …) · halten: essen, Bogen spannen, Schild heben |
| Mittelklick | anvisierten Block wählen |
| 1–9, Mausrad | Hotbar-Platz wählen |
| E | Inventar (im Kreativmodus mit Katalog) |
| Q (Shift+Q) | Item (Stapel) fallen lassen |
| F | Haupt- und Nebenhand tauschen |
| M | Karte mit Wegpunkten |
| N | Naturkundebuch |
| B | Baupläne |
| X | Bauplan drehen |
| G | Ziele |
| V | Ansicht wechseln (Ich, von hinten, von vorn) |
| F1 | Anzeigen ausblenden |
| T | Chat (im Mehrspieler) · Enter senden |
| Tab (halten) | Spielerliste (im Mehrspieler) |
| F3 | Debug-Anzeige |
| Esc | Pause |

Alle Tasten lassen sich unter Einstellungen → Tastenbelegung ändern.

**Am Handy**

| Finger | Aktion |
|---|---|
| Steuerknüppel | laufen · nach vorn über den Rand: sprinten |
| im Bild ziehen | umschauen |
| tippen | Block setzen, benutzen, Kreatur schlagen (mit Futter: füttern) |
| halten | abbauen · essen · Bogen spannen · Schild heben |
| Knöpfe rechts | springen (doppelt: fliegen im Kreativmodus) · schleichen, sinken oder aussteigen |
| Hotbar-Platz halten | einzelne Stücke wegwerfen |
| im Fenster | tippen nimmt und legt ab · halten halbiert · ziehen verschiebt · Doppelpfeil: schnell verschieben |

Zielen mit Fadenkreuz, Grösse der Knöpfe und Steuerknüppel rechts stehen in den Einstellungen.

## Entwicklung

Voraussetzungen: Node 22, pnpm 10 (`corepack enable`).

```bash
pnpm install
cp .env.example .env      # optional, Standardwerte funktionieren
pnpm dev                  # Client unter http://localhost:5173
pnpm dev:server           # Server (WebSocket/Health) unter :8080
```

| Befehl | Zweck |
|---|---|
| `pnpm build` | Client (`apps/client/dist`) + Server (`apps/server/dist`) bauen |
| `pnpm start` | gebauten Server starten (liefert auch den Client aus) |
| `pnpm test` | Unit-Tests inkl. Performance-Budgets (Vitest) |
| `pnpm e2e` | Browser-Tests (Playwright; vorher `pnpm build`) |
| `pnpm lint` / `pnpm typecheck` | Codequalität |
| `pnpm textures:gallery` | Texturen als PNG nach `tools/texturegen/out/` |
| `pnpm export:web` | fertigen Web-Export in den Hauptordner kopieren (`index.html` usw.) |

URL-Parameter: `?debug=1` (Debug), `?bench=60` (60-s-Benchmark mit Sichtweite 8), `?pixel=1|2|4` (Texturstil überschreiben).

## Aufbau

```
apps/client      Browser-Spiel (Vite, Three.js, Preact-UI)
apps/server      Render-Dienst: Multiplayer-Spielserver (Räume, WebSocket, Health-Check)
packages/shared  Gemeinsame Logik: Blöcke, Welt, Generierung, Licht, Mesher, Physik, Simulation
tools/texturegen Export der prozeduralen Texturen
docs/            Plan, Namen, Rechtliches, Abnahme-Checklisten
```

Die Spiellogik (`packages/shared/src/sim`) läuft im Singleplayer im Browser und im
Multiplayer identisch auf dem Server (autoritativ, Räume mit Code).

## Hosting

- **Spiel (Client):** auf Toki, aus dem Branch `toki` (statische Dateien, siehe unten).
- **Render:** nur der Multiplayer-Spielserver. Der Singleplayer braucht Render nicht.

### Multiplayer einrichten (Render)

1. Auf [render.com](https://render.com) mit GitHub anmelden.
2. «New» → «Blueprint» → dieses Repository wählen. `render.yaml` wird erkannt und legt den
   Dienst `blockcraft-server` (Free-Plan, Branch `main`) an.
3. Nach dem Deploy `https://<dienst>.onrender.com/health` öffnen – Antwort `{"ok":true,…}`.
4. Die Adresse steht als Vorgabe in `.github/workflows/toki.yml` (`https://blockcraft-server.onrender.com`).
   Heisst dein Dienst anders, in GitHub unter *Settings → Secrets and variables → Actions → Variables* die
   Variable **`VITE_SERVER_URL`** anlegen – sie hat Vorrang (öffentlich, kein Geheimnis).
5. Bei jedem Push auf `main` baut die Action `Toki-Build` das Spiel mit dieser Adresse neu
   (oder von Hand: *Actions → Toki-Build → Run workflow*).
6. `ALLOWED_ORIGINS` (in `render.yaml` bzw. im Render-Dashboard) muss die Domain enthalten, unter
   der Toki das Spiel ausliefert (Standard: `https://*.playtoki.app`, mehrere kommagetrennt).

**Spielen:** Hauptmenü → «Mehrspieler» → Namen eingeben → eigene Welt wählen → «Raum erstellen».
Den Code (Pausemenü, «Code kopieren») an Freunde schicken; sie geben ihn unter «Beitreten» ein.
Verlässt der Host den Raum, wird er geschlossen und die Welt ist beim Host gespeichert.

Weitere Server-Einstellungen (Limits, Tick-Rate, Sichtweite, Tageslänge, Kreaturen pro Spieler) stehen in `.env.example`.
Alter Client und neuer Server passen nicht zusammen: Nach einem Update das Spiel auf Toki erneuern, sonst
meldet der Server «Spielversion passt nicht».

Hinweis Free-Plan: Der Server schläft nach ca. 15 min ohne Verbindungen ein; der erste
Multiplayer-Beitritt danach dauert bis ca. 1 min («Server startet …»). Mit 0,1 CPU dauert auch das
erste Laden neuer Chunks etwas. Der Singleplayer ist davon nicht betroffen.

Lokal testen: `pnpm build && pnpm start` startet Server und Client zusammen unter
`http://localhost:8080` – zwei Browserfenster öffnen, eines erstellt den Raum, das andere tritt bei.

Einbettung (z. B. Toki): siehe [docs/EMBEDDING.md](docs/EMBEDDING.md).

**Auf Toki veröffentlichen:** Bei Toki «Von GitHub» wählen, dieses Repository und den Branch
**`toki`** (nur das fertige Spiel, wird von der Action `Toki-Build` bei jedem Push auf `main` erneuert).
Alternativ den Branch als ZIP hochladen. Details: [docs/EMBEDDING.md](docs/EMBEDDING.md).
Bilder und Texte für die Spieleseite: [docs/toki/](docs/toki/README.md).

## Branches

| Branch | Zweck |
|---|---|
| `main` | Produktion (Render deployt den Multiplayer-Server automatisch) |
| `backup` | Spiegel von `main` (GitHub Action: Tags, wöchentlich, manuell) |
| `legacy` | alte Version (eingefroren) |
| `toki` | fertiger Build für Toki (automatisch aus `main`, nicht von Hand ändern) |
| Feature-Branches | Entwicklung → Pull Request → `main` |
