# Namensliste

Eigene Namen für alles mit Wiedererkennungswert. Generische Begriffe (Stein, Erde, Sand,
Holz, Eisen, Gold, Kohle, Wasser, Glas, Ziegel) sind nicht geschützt und bleiben.
String-IDs haben den Namespace `bc:` (z. B. `bc:leuchtkristall`).

## Im Spiel (Phase 1)

| ID | Name | Rolle |
|---|---|---|
| `bc:grasboden` | Grasboden | Oberflächenblock |
| `bc:urgestein` | Urgestein | unzerstörbarer Weltboden |
| `bc:eichenstamm` / `bc:birkenstamm` | Eichen-/Birkenstamm | Holz |
| `bc:eichenlaub` / `bc:birkenlaub` | Eichen-/Birkenlaub | Blätter |
| `bc:bruchstein` | Bruchstein | Baustein |
| `bc:grasbueschel` | Grasbüschel | Pflanze |
| `bc:sonnenkelch` | Sonnenkelch | gelbe Blume |
| `bc:glutmohn` | Glutmohn | rote Blume |
| `bc:duerrstrauch` | Dürrstrauch | Wüstenpflanze |
| `bc:leuchtkristall` | Leuchtkristall | Lichtquelle (15) |
| `bc:schneeboden` | Verschneiter Boden | Oberflächenblock |
| `bc:lehm` | Lehm | Unterwasserboden |

## Im Spiel (Phase 2)

| ID | Name | Rolle |
|---|---|---|
| `bc:werktisch` | Werktisch | 3×3-Crafting |
| `bc:schmelze` | Schmelze | Ofen (brennt mit Licht 13) |
| `bc:truhe` | Truhe | 27 Plätze |
| `bc:fackel` | Fackel | Lichtquelle (14) |
| `bc:lumiterz` / `bc:lumit` | Lumiterz / Lumit | seltenstes Erz (violett), Stufe 4 |
| `bc:fichtenstamm` … | Fichte | Taiga-Baum |
| `bc:sumpflaub` | Sumpflaub | Sumpf-Bäume |
| `bc:beerenstrauch` / `bc:waldbeeren` | Beerenstrauch / Waldbeeren | Nahrung |
| `bc:apfel` | Apfel | Nahrung (aus Eichenlaub) |
| `bc:stock`, `bc:kohle`, `bc:eisenbarren` | Stock, Kohle, Eisenbarren | Material |
| `bc:<stufe>_<werkzeug>` | z. B. Holzspitzhacke, Lumitschwert | Werkzeuge (holz/stein/eisen/lumit × spitzhacke/schaufel/axt/schwert) |
| `bc:<material>_<teil>` | z. B. Eisenhelm, Lumitbrustpanzer | Rüstung (eisen/lumit × helm/brustpanzer/beinschutz/stiefel) |

Werkzeuge sind bewusst senkrecht gezeichnet (eigene Form), Lumit ist violett.

## Im Spiel (Version 0.2)

### Kreaturen

Alle Kreaturen sind eigene Entwürfe: eigener Körperbau, eigenes Verhalten, eigene Laute.

| ID | Name | Entwurf |
|---|---|---|
| `wollbock` | Wollbock | Widder mit gedrehten Hörnern und gestreiftem Fell |
| `grunzel` | Grunzel | borstiger Waldgrunzer mit Hauer und Moospolster auf dem Rücken |
| `hornrind` | Hornrind | grau geschecktes Rind mit Höcker und weit ausladenden Hörnern |
| `pickhuhn` | Pickhuhn | blaugrün gepunktetes Laufhuhn mit rotem Kamm |
| `moderling` | Moderling | Wesen aus Moos, Erde und Wurzeln; zerbröselt im Sonnenlicht |
| `dornling` | Dornling | wandelnde Pflanze mit Blütenkopf, schiesst Dornen und hält Abstand |
| `krabbler` | Höhlenkrabbler | sechsbeiniger Panzer mit leuchtenden Kristallen, klettert Wände hoch |
| `sporling` | Sporling | Pilzwesen, das sich aufbläht und platzt; hinterlässt eine Sporenwolke |
| `steinhueter` | Steinhüter | Wächter aus Mauerwerk mit Glutrune, bewacht Wächterkammern |
| `siedler` | Siedler | Dorfbewohner mit Strohhut (Bauer, Schmied, Gelehrter, Jäger) |

### Blöcke, Items, Systeme

| Name | Rolle |
|---|---|
| Runenkunde, Runentisch, Runenkristall | Verbessern von Werkzeug, Waffen, Bogen und Rüstung mit zehn Runen (Flinkheit, Zähigkeit, Glücksgriff, Sanfte Hand, Schärfe, Wucht, Glut, Spannkraft, Schutz, Federfall) |
| Glutglas | entsteht, wo Wasser auf eine Lavaquelle trifft |
| Tiefenstein | dunkles Gestein in der Tiefe |
| Sprengfass | Fass mit Lunte |
| Brutstein, Wächterstein, Schatztruhe | Verliese und Wächterkammern |
| Dorfstein, Goldmünze | Dörfer und Handel |
| Kompost, Moosklumpen, Dorn, Sporenpulver, Faden, Feder | Materialien |

## Im Spiel (Version 0.3)

### Kreaturen

| ID | Name | Entwurf |
|---|---|---|
| `silberling` | Silberling | Schwarmfisch mit Zickzackschuppen, folgt dem Kurs seiner Nachbarn |
| `glimmqualle` | Glimmqualle | bernsteinfarbene, pulsierende Leuchtqualle; brennt bei Berührung |
| `moosfuchs` | Moosfuchs | graubrauner Fuchs mit Farnohren und Moosrücken; mit Waldbeeren zähmbar |
| `sandlaeufer` | Sandläufer | hochbeiniger Läufer unter Sandsteinplatten; schlägt zu und weicht sofort zurück |
| `schlickling` | Schlickling | Schlammwesen, das flach im Sumpf liegt; seine Treffer kleben |
| `glutfalter` | Glutfalter | nachtaktiver Leuchtfalter, sammelt sich an Laternen, passt in eine Glasflasche |

### Blöcke, Items, Systeme

| Name | Rolle |
|---|---|
| Glimmwerk, Glimmstaub, Glimmerz, Glimmlampe, Glimmfackel | Leitungen und Signale |
| Stösser, Haftstösser, Werfer, Trichter, Merker, Klangstein, Sonnenauge | Maschinen des Glimmwerks |
| Kahn | Boot für zwei Personen (technisch als Kreatur geführt) |
| Rundschild, Nebenhand | Abwehr von vorn |
| Kräuterkessel, Elixiere (Heilung, Eile, Sprungkraft, Federleicht, Nachtsicht, Wasseratmung, Feuerschutz, Kraft) | Kräuterkunde: die Pflanze bestimmt die Wirkung, Glimmstaub verlängert, Runenkristall verstärkt |
| Schrifttafel, Teppiche, buntes Glas, Blumentopf, Falterglas | Einrichtung |
| Bauplan | Werkzeug: zwei Ecken markieren, speichern, drehen, einsetzen, teilen |
| Sternenlinse | zeigt nachts die nächsten Bauwerke auf der Karte |

### Bauwerke

Schiffswrack (zerbrochener Lastkahn), Waldhütte (Blockhütte eines Kräuterkundigen), Wüstenbrunnen
(versandete Brunnenmauer mit Kammer darunter), Sternwarte (Turm mit blauer Glaskuppel). Alle Grundrisse
sind eigene Entwürfe in `packages/shared/src/gen/landmarks.ts`.

## Im Spiel (Version 0.4)

| ID / Name | Entwurf |
|---|---|
| Sternenrand | schwebende Inseln weit draussen in derselben Welt (ab x = 48 000), ewige Nacht, geringe Schwerkraft |
| `fahlmotte` / Fahlmotte | Riesenmotte mit Augenflecken, die Licht frisst; nur geblendet verwundbar (Sternlaternen) |
| `fahlfalter` / Fahlfalter | Brut der Fahlmotte, stösst im Sturzflug herab |
| Sternlaterne, Kokon | Altar: Sternsplitter weckt die Motte, Laternen von Hand oder mit Glimmwerk-Signal entzünden |
| Lichtherz | Beute der Fahlmotte: Gegner erscheinen im Umkreis von 48 Blöcken nicht und zerfallen dort |
| Sternglas, Sternsplitter, Sternmoos, Randstein, Randziegel, Leuchtfarn, Silberholz, Fahlstaub | Blöcke und Materialien |

Das Konzept ist eigenständig: Es gibt kein Portal aus Rahmenblöcken, keinen Drachen und keine Kristalle auf Türmen;
der Kampf dreht sich um Licht, das die Spieler entzünden und die Motte wieder frisst.

## Im Spiel (Version 0.5)

| ID / Name | Entwurf |
|---|---|
| Aufträge, Ansehen (Fremd, Bekannt, Geschätzt, Ehrengast) | tägliche Bitten der Siedler, Texte in `sim/orders.ts` |
| Fischer, Glimmtüftler, Kartenzeichner | neue Berufe mit eigener Kleidung (Südwester, Schutzbrille, Barett) |
| Dorfnamen | aus zwei Silben zusammengesetzt (Haselwinkel, Moosbach …) |
| `lore` / Lore | kupferbeschlagener Trog auf Rädern, ein Platz (technisch als Kreatur geführt) |
| Schiene, Triebschiene, Meldeschiene | Weichen: ohne Signal geradeaus, mit Signal in den Abzweig |
| Dorfglocke, Wimpelkette, Lageskizze | Dorfschmuck und Kartenhilfe |
| Tagesaufgabe | gemeinsame Welt des Tages mit drei Aufgaben |

## Im Spiel (Version 0.6)

| ID / Name | Entwurf |
|---|---|
| Moosgrotte, Kristallgrotte, Tropfsteinhöhle | Höhlenlandschaften, eigene Verteilung und Farben (`gen/caves.ts`) |
| `lauscher` / Lauscher | gebeugtes Wesen mit riesigen Ohren und ohne Augen, läuft zum letzten Geräusch |
| `kristallkrabbe` / Kristallkrabbe | dunkler Panzer mit Kristallen, wehrt sich |
| `grottling` / Grottling | bleicher Höhlenmolch mit Federkiemen und Leuchtpunkten, dankt für Leuchtbeeren |
| Hängeranke, Leuchtbeeren, Grottenmoos, Grottenblatt | Pflanzen der Moosgrotte |
| Kristalle, Drusen, Kristallsplitter, Glitzerfels | Kristallgrotte in Violett, Türkis und Rosa |
| Tropfstein, Tropfsteinzapfen | Zapfen stürzen bei Lärm herab |
| Horchstein, Lauscherfell, Grubenhelm | Geräuschmelder für das Glimmwerk, Beute, Helm mit Lampe |
| Versunkene Werkstatt (Alter Schornstein) | vier Räume, drei Rätsel (`gen/workshop.ts`), Zahnradziegel und Kupferplatten |

## Im Spiel (Version 0.7)

| ID / Name | Entwurf |
|---|---|
| Naturkundebuch | vier Kapitel, eigene Texte (`sim/codexEntries.ts`), Bilder aus den eigenen Figuren gezeichnet |
| Fernglas | kupfernes Auszugsrohr mit zwei Linsen |
| `huepfer` / Steppenhüpfer | riesige Springmaus mit Quastenschwanz; springt statt zu laufen, lädt Riesensätze auf |
| Sattel | Ledersattel mit türkiser Decke und Steigbügeln |
| Kochstelle | Eisentopf auf vier Steinen; kein Fenster, alles geschieht am Block (`sim/cooking.ts`) |
| Fischarten | Silberling, Goldbarsch, Wiesenplötze, Kupferkarausche, Sandgründling, Eiszander, Farnhecht, Schlammwels, Mondkarpfen, Tiefenaal, Sturmmakrele, Höhlenblindling, Bartkönig (`sim/fish.ts`) |
| Himmelsereignisse | Sternschnuppennacht, Nebelmorgen, Sandsturm, Regenbogen, Polarlicht (`sim/skyEvents.ts`, `render/SkyShow.ts`) |
| Sternenbrocken | Dunkler Fels mit glühenden Rinnen und Splittern; fällt vom Himmel, erkaltet am Morgen |
| Irrlicht | Heller Kern mit gebrochenen Ringen und kreisenden Funken; führt zu einer Fundstelle |
| Fundstelle | Aufgewühlte Erde bzw. Sandverwehung mit Beute (`registry/finds.ts`) |
| Kletterseil | Hanfseil mit eisernem Haken; hängen, werfen, spannen (`sim/ropes.ts`) |
| Seilrolle | Holzrolle auf Pfosten, an Wand oder Decke; Ende einer Seilrutsche (`physics/zip.ts`) |
| Nachtansturm | Angriff auf ein Dorf in drei Wellen; Ziel ist der Dorfstein, dessen «Mut» schwindet (`sim/raids.ts`) |
| Schattling | Kleine Kapuzengestalt ohne Beine mit blassen Augen; weicht Schlägen aus |
| Nachtvogt | Gerüsteter Anführer mit Geweihhelm, Umhang, Streitkolben und Horn |
| Horn des Nachtvogts | Vertreibt Gegner; nachts im Dorf ruft es den Ansturm herbei |
| Wanderkrämer | Bärtiger Händler im Flickenmantel mit breitem Hut und Rucksack (`sim/caravan.ts`, `mobs/peddler.ts`) |
| Marktkröte | Riesige Kröte, die den Laden samt gestreifter Markise, Laterne und Glöckchen trägt |
| Wundertüte | Violettes Säckchen mit Überraschung |
| Herbstwald | Ahorne in drei Farben, Laubhaufen, angezapfte Stämme (`gen/terrain.ts`, Generator 6) |
| Geysirfeld | Sinterterrassen mit warmen Becken, Sintertürmen und Geysiren (`physics/geyser.ts`) |
| Aschenland | Schwarze Ebene mit Glutspalten, verkohlten Stämmen und Vulkankratern voller Lava |
| Sinter | Kalkablagerung in Weiss, Orange und Türkis |
| Glutstein, Aschenblume | Heisser Stein mit Glutadern; glimmende Blume, als Gewürz gegen Feuer |
| Korallenstein, Fächeralge | Leuchtender Stein in vier Farben, auf dem im Hellen passende Fächer wachsen |
| Riesenmuschel | Öffnet und schliesst sich von selbst; aus einem Sandkorn wird eine Perle (`sim/blockActions.ts`) |
| Luftquelle | Poröser Stein, aus dem Atemluft steigt (`physics/geyser.ts`) |
| Riffrochen | Grosser Rochen mit hellen Tupfen; man hält sich bäuchlings an ihm fest (`mobs/reef.ts`, `physics/ray.ts`) |
| Lanzenmuräne | Olivgrün marmoriert, mit langem Zahn an der Schnauze; droht, bevor sie zustösst |
| Riffling | Kleiner Schwarmfisch in vier eigenen Zeichnungen |
| Versunkene Halle | Glaskuppel auf Säulen mit Tauchloch im Boden, gebaut wie eine Taucherglocke (`gen/landmarks.ts`) |
| Schlackenkoloss | Endgegner aus Schlackebrocken um einen glühenden Kern; Kälteschock macht ihn spröde wie falsch gehärteten Stahl (`sim/forge.ts`) |
| Glutschmiede, Esse, Löschkübel | Runde Arena mit Schmiedefeuer und vier Kübeln an Galgen (`gen/landmarks.ts`) |
| Glutherz, Kolosshammer | Kern des Kolosses als ewige Hitzequelle und der Hammer daraus |
| Schaurahmen, Vitrine, Rüstungsständer | Ausstellungsstücke mit eigener Mechanik: Licht, Signal, Haltungen, Schnellwechsel (`sim/exhibits.ts`) |
| Landkarte, Wandkarte | Landkarten in Rahmen nebeneinander malen ein gemeinsames Bild der erkundeten Gegend |
| Webstuhl, Fahne | Freies Malen auf 16 × 12 Feldern statt fertiger Bannermuster; acht eigene Vorlagen (`sim/design.ts`) |
| Spieldose, Notenrolle | Melodien werden selbst gestanzt statt gesammelt; die sechs mitgelieferten Stücke sind eigene Kompositionen (`sim/tunes.ts`) |
| Brummel, Wabenkorb | Pelzige Hummel mit Laternenbauch, sticht nie, zieht beleidigt aus; Strohkorb statt Kasten; Blüten bestimmen die Wirkung des Honigs (`mobs/brummel.ts`) |
| Honigglas, Bienenwachs, Kerzen | Ernte aus dem Wabenkorb |
| Eisturm, Frostlicht, Eissiegel | Rätselruine der Schneefelder; ein Licht schaltet seine Nachbarn mit um (`gen/ruins.ts`, `sim/riddles.ts`) |
| Echotempel, Lauschstein, Echosteine | Rätselruine des Dschungels; Melodien nachspielen |
| Froststab, Klangschale | Fundstücke der Ruinen mit Erholungszeit (`sim/relics.ts`) |
| Gerichte | Gemüsesuppe, Bauerntopf, Jägertopf, Grillplatte, Fischsuppe, Meeresallerlei, Pilzpfanne, Kornbrei, Süsser Brei, Beerengrütze, Kräutertee, Festmahl, Zweifelhafte Brühe |

Für spätere Kreaturen, Dimensionen und Endgegner gilt: zuerst ein eigenes Konzept, dann der Name –
keine Gegenstücke, die nur umbenannt sind.

## Hinweis zum Spielnamen

«Blockcraft» ist ein **Arbeitstitel**: Es existieren bereits Spiele mit ähnlichem Namen,
und «Block» + «-craft» liegt nah an einer bekannten Marke. Der Name steht zentral in
`packages/shared/src/constants.ts` (`GAME_NAME`) und lässt sich einfach ändern. Vor einem
öffentlichen Launch: Markenrecherche (z. B. Swissreg, EUIPO).
