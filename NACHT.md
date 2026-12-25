# Nachtschicht

Branch `nacht/neue-welten`, begonnen vom Stand 0.6.1. `main`, `backup`, `legacy`, der Toki-Branch und
Render bleiben unberührt. Live geht erst etwas, wenn Leon es sagt.

## Ideenliste (nach Nutzen sortiert)

18. **Neue Tagesaufgaben** – darunter Rennen mit Kahn und Lore, damit die Tagesliste abwechslungsreicher wird
19. **Kamera** – macht kleine Pixelbilder von dem, was man sieht; sie hängen im Schaurahmen oder stecken im Album
20. **Schlitten** – bergab über Schnee und Eis, zu zweit, mit Schwung und Sprüngen
21. **Fahnenraub** – Mehrspieler-Spiel mit den eigenen Fahnen: zwei Mannschaften, Glocke läutet zum Start
22. **Leuchtraketen** – Feuerwerk aus Papier, Sporenpulver und Blüten, mit Sternsplittern als Sternenregen
23. **Zielscheiben** – zum Üben mit dem Bogen; je näher der Mitte, desto stärker das Glimmsignal
24. **Murmelbahn** – Rinnen, Weichen und Kugeln, die am Ende etwas auslösen

## Erledigt

1. **Handy-Steuerung** – das Spiel läuft jetzt ganz mit den Fingern, hoch und quer: Steuerknüppel, tippen,
   halten, Knöpfe für Springen und Schleichen, Inventar per Ziehen. Springt von selbst auf Blöcke.
   *Testen:* am Handy eine Welt öffnen, Block setzen (tippen), abbauen (halten), Inventar (Rucksack rechts unten).
2. **Naturkundebuch** (Taste N) – rund 100 Einträge mit eigenen Texten und drehbaren Kreaturenbildern. Eine Sekunde
   hinsehen trägt etwas ein; wer füttert, handelt oder kämpft, sieht Leben, Futter und Beute. Neu ist auch das
   *Fernglas* (2 Glas, 1 Kupferbarren).
   *Testen:* ein Tier ansehen, N drücken, auf den Eintrag klicken; Fernglas mit Rechtsklick halten.
3. **Steppenhüpfer** – Reittier, eigene Idee statt Pferd: eine riesige Springmaus. Sie flieht vor allen, die
   aufrecht gehen. Schleichend mit Weizen kommt man heran, nach drei Garben vertraut sie. Sattel: 3 Leder, 2 Faden,
   1 Eisenbarren. Beim Reiten Leertaste halten und loslassen: Sprung über fünf Blöcke hohe Hindernisse, kein Fallschaden.
   *Testen:* Savanne suchen (im Kreativmodus Sattel und Weizengarben aus dem Katalog).
4. **Kochstelle** – Kochen ohne Fenster: Zutaten in den Topf werfen (man sieht sie schwimmen), Holz oder Kohle ins
   Feuer, warten, mit der Schale schöpfen. 13 Gerichte je nach Mischung, eigenes Kapitel im Naturkundebuch.
   Rezept: 5 Kupferbarren, 2 Bruchstein, 1 Stamm.
   *Testen:* fünf ganz verschiedene Zutaten kochen, das gibt ein Festmahl. Mit einer Blüte würzen.
5. **Fischarten** – 13 Arten, jede mit eigenem Ort, eigener Zeit und eigenem Wetter. Grösse in Zentimetern, eigener
   Rekord, Kapitel im Naturkundebuch. Wer schnell anhaut, fängt grössere. Fischer kaufen je eine seltene Art.
   *Testen:* nachts im Sumpf angeln (Schlammwels). Der seltenste, der Bartkönig, beisst nur bei Sonnenaufgang.

### Prüfrunde nach 5 Features

- Mehrspieler: Gäste erschienen in 15 % der Welten in einem Baum oder im Hang. Behoben.
- Handy: Runentisch, Truhe, Amboss, Kessel und Handel waren im Querformat teilweise abgeschnitten. Behoben.
- Schrifttafel: nicht angewählte Zeilen waren schwarz mit dunkler Schrift (auch am Computer). Behoben.
- 444 000 zufällige und kaputte Meldungen: kein Fehler. Alte Welten: 0 Unterschiede. Tick mit 31 Kreaturen: 0,9 ms.

6. **Himmelsereignisse** – Der Himmel hat jetzt einen Kalender, für alle Spieler gleich.
   *Sternschnuppennacht:* Brocken schlagen ein, wer nachts hinläuft, bekommt mehr Sternsplitter. *Nebelmorgen:* Gegner
   sehen dich spät, ein Irrlicht führt zu etwas Vergrabenem. *Sandsturm:* Wind schiebt und weht in der Wüste Dinge frei.
   Dazu Regenbogen nach dem Regen, Polarlicht im Schnee und ein Buchkapitel «Himmel».
   *Testen:* Die zweite Nacht jeder neuen Welt ist immer eine Sternschnuppennacht. Gebautes wird nie getroffen.

7. **Kletterseil und Seilrutsche** – ein Seil, drei Arten: *aufhängen* (an die Wand klicken, es rollt sich bis zum
   Boden ab), *werfen* (in die Luft klicken, der Haken greift an Wand oder Kante) und *spannen* (mit Seil in der Hand
   zwei Seilrollen anklicken). Mit leerer Hand auf die obere Rolle klicken und losrutschen, mit der Leertaste
   loslassen. Rezepte: Seil aus 4 Faden und 1 Eisenbarren, Seilrolle aus 3 Eisenbarren, 1 Stamm, 1 Brett.
   *Testen:* von einem Berg zum nächsten spannen. Mehrere Rollen hintereinander fährt man in einem Zug durch.

8. **Nachtansturm** – wer in einem Dorf bekannt ist (Ansehen ab Stufe 1), muss es in manchen Nächten verteidigen. Am
   Abend läutet die Glocke, nachts kommen drei Wellen und wollen zum Dorfstein. Stehen sie dort, sinkt der «Mut».
   Lohn: Münzen, Runenkristalle, viel Ansehen. Siedler können dabei nicht sterben. Der Nachtvogt lässt sein *Horn*
   fallen: Es vertreibt Gegner, und nachts im Dorf geblasen ruft es selbst einen Ansturm herbei.
   *Testen:* im Kreativmodus das Horn holen, in den Überlebensmodus wechseln, nachts im Dorf blasen.

9. **Wanderkrämer** – an rund jedem dritten Tag bimmelt am Morgen ein Glöckchen. Wer ihm folgt, findet den Krämer und
   seine Marktkröte, die den ganzen Laden auf dem Rücken trägt. Er verkauft, was es im Dorf nicht gibt, tauscht auch
   ohne Münzen und zahlt gut für Festmahl und seltene Fische. Stammkunden bekommen mehr Auswahl und Rabatt.
   *Testen:* am zweiten Morgen jeder neuen Welt kommt er sicher. Eine *Wundertüte* kaufen und öffnen.

10. **Drei neue Landschaften** (nur in neuen Welten, alte bleiben gleich) – *Herbstwald:* bunte Ahorne, fallende
    Blätter, Laubhaufen federn Stürze ab, mit einer Glasflasche zapft man Sirup. *Geysirfeld:* weisse Terrassen, bunte
    Becken, in denen kleine Wunden heilen, und Geysire. Wer beim Ausbruch daraufsteht, fliegt 15 Blöcke hoch und
    schwebt zurück. Auf den Sintertürmen liegen Runenerz und Leuchtkristall. *Aschenland:* Glutspalten, Glutstein, der
    die Füsse verbrennt (schleichen hilft), Ascheregen und selten ein Vulkan mit Lavasee.
    *Testen:* neue Welt mit dem Seed «Tal» im Kreativmodus: Geysir bei −171/140, Herbstwald bei −88/−184, Aschenland bei
    −232/−8. Einen Geysir mit der Steinspitzhacke ausgraben und als Aufzug ins Haus setzen.

### Prüfrunde nach 10 Features

- Neue Welten beginnen jetzt auf ebenem Boden. Vorher stand man manchmal direkt vor einem Steilhang.
- Schwache Grafik: Kommt sie nicht nach, lässt das Spiel Bilder aus, statt sie anzustauen. Gemessen nur auf der
  Testmaschine ohne Grafikkarte, dort greift es. Das Verlassen einer Welt dauert auf ihr trotzdem noch 1 bis 5 Sekunden.
- Ältere Handys können nur 256 Bilder in einer Textur, das Spiel hat inzwischen 437. Solche Geräte bekommen jetzt zwei
  Texturen, das Bild ist Punkt für Punkt gleich.
- 434 000 zufällige und kaputte Meldungen: kein Fehler. Alte Welten: 0 Unterschiede. Tick mit 31 Kreaturen: 1 ms.
- Alle 15 Fenster am Handy hoch und quer durchgesehen, nichts abgeschnitten.

11. **Unterwasserwelt** (Landschaft nur in neuen Welten) – *Korallenriff* in warmem, *Tangwald* in kühlem Wasser.
    *Riesenmuscheln* öffnen und schliessen sich: Schleichend nimmt man die Perle heraus, sonst schnappen sie manchmal
    zu. Mit einem Sandkorn wächst eine neue. *Luftquellen* geben Atemluft. *Taucherhelm* (viermal so lange Luft, klare
    Sicht) und *Flossen*. Der *Riffrochen* nimmt einen gegen Seegras zwei Minuten lang mit, die *Lanzenmuräne* reisst
    das Maul auf, bevor sie zustösst. Tief unten steht die *Versunkene Halle*: innen trocken, Eingang durch ein Loch im
    Boden. Wasser ist jetzt in allen Welten klarer.
    *Testen:* neue Welt «Tal», Kreativmodus: Halle bei 72/−24 (gut 10 Blöcke unter Wasser), Tangwald bei 104/−24, Riff
    bei −392/−360. Seegras in die Hand nehmen, dann kommt ein Rochen von selbst näher.

12. **Schlackenkoloss** (nur in neuen Welten) – zweiter Endgegner, in der *Glutschmiede* im Aschenland. Drei Glutsteine
    in die Esse, und er steht auf. Solange er glüht, prallt alles an ihm ab. Man lockt ihn unter einen der vier
    *Löschkübel* und kippt diesen mit Rechtsklick: Abgeschreckt wird er grau und spröde, dann schlägt jeder Treffer
    durch. Über seine Druckwelle springt man, im Sturm rennt er gegen die Mauer und ist kurz benommen. Beute: das
    *Glutherz*. Neben Schmelze, Kessel oder Kochstelle ersetzt es für immer den Brennstoff, oder man schmiedet daraus den
    *Kolosshammer*, der 3 × 3 Blöcke auf einmal abbaut (schleichend nur einen).
    *Testen:* neue Welt «Tal», Glutschmiede bei −216/88. Glutstein und Schwert mitnehmen, dann in den Überlebensmodus.

13. **Ausstellen** – *Schaurahmen* an Wand, Boden und Decke: Rechtsklick legt hinein und dreht, der erste Schlag nimmt
    nur den Inhalt heraus. *Vitrine:* Das Stück schwebt und dreht sich im Licht, und solange etwas darin liegt, gibt
    sie ein Glimmwerk-Signal (für Alarmanlagen). *Rüstungsständer:* zwei Blöcke hoch, fünf Haltungen (mit einem Stock
    anklicken), schleichend tauscht man die ganze Rüstung auf einmal. *Landkarte:* öffnet in der Hand die Karte, und in
    Rahmen nebeneinander wird sie zur grossen Wandkarte mit eigenem Standort und Wegpunkten; Klicken ändert den Massstab.
    Beim Hinsehen nennt ein Schildchen Name und Runen, am Handy jetzt auch beim Kochtopf ohne Berührung.
    *Testen:* zwölf Rahmen 4 × 3 an eine Wand, zwölf Landkarten hinein.

14. **Fahnen und Muster** – am *Webstuhl* malt man seine Fahne selbst, Feld für Feld (16 × 12, acht Garnfarben), mit
    Füllen, Spiegeln, Zurück und acht Vorlagen. Zuletzt gewebte Muster bleiben gespeichert. Die Fahne weht am Mast
    in der echten Windrichtung, bei Flaute hängt sie, bei Regen knattert sie. An der Wand wird sie zum Behang, und
    dasselbe geht auf den *Rundschild*. Fahnen am Mast erscheinen mit ihrem Muster auf der Karte und der Wandkarte.
    Rezepte: Fahne aus 3 Stöcken und 4 Wolle, Webstuhl aus 3 Faden, 1 Stock, 4 Brettern. Weben kostet einen Faden.
    *Testen:* Webstuhl und Fahne im Kreativmodus holen, malen, auf einen Zaun stellen, dann M drücken.

15. **Spieldose** – eigene Melodien statt fertiger Platten. Mit einer *Notenrolle* in der Hand in die Luft klicken öffnet
    das Stanzfenster: 64 Schritte, zwölf Töne, drei Stimmen (Kamm, Flöte, Schlagwerk), fünf Tempi, mit Vorhören. Die Rolle
    in die Spieldose legen, und alle in der Nähe hören dasselbe. Friedliche Tiere und Siedler wippen im Takt mit. Ein
    Glimmwerk-Signal startet und stoppt sie. Sechs eigene Melodien liegen in Truhen (Waldhütte, Sternwarte, Versunkene
    Halle, Glutschmiede), und der Wanderkrämer verkauft jeden Tag eine andere.
    Rezepte: 2 Rollen aus 2 Papier und 1 Stock, Spieldose aus 6 Brettern, 2 Kupferbarren, 1 Goldbarren.
    *Testen:* mit Ton. Ein Tier in die Nähe locken und «Grubenlied» abspielen.

### Prüfrunde nach 15 Features

- 535 000 zufällige und kaputte Meldungen, jetzt auch zu Rahmen, Webstuhl und Notenrolle: kein Fehler.
- 280 000 zufällige Handgriffe an Rahmen, Vitrinen, Ständern, Spieldosen und Fahnen: nichts verdoppelt, nichts verloren.
- Alte Welten: 0 Unterschiede, alte Generatoren gleich.
- Tempo mit 60 Fahnen, 144 Rahmen, 24 Rüstungsständern, 20 Vitrinen, Musik und 30 Tieren: rund 10 ms Rechenzeit je Bild auf
  der Testmaschine, ohne Ausstellung 4 ms.
- Alle Fenster am Handy hoch und quer durchgesehen. Beim Krämer steht jetzt dabei, welche Melodie auf der Rolle ist.
- Block-Nummern werden knapp: 10 sind noch frei (belegt bis 245), dazu 40 von 512 Bildern. Neues nutzt darum Zustände.

16. **Brummeln und Honig** – die *Brummel* ist eine pelzige Hummel mit leuchtendem Bauch. Bei Tag fliegt sie über Wiesen
    mit Blüten, auch in alten Welten. Mit einer Blüte gefüttert zieht sie in einen *Wabenkorb*, bestäubt die Felder ringsum
    (sie reifen gut ein Drittel schneller) und füllt den Korb in rund vier Minuten. **Die Blüten bestimmen den Honig:**
    Lavendel gibt Nachtsicht, Sonnenkelch Eile, Sternblume Sprungkraft, Glutmohn Kraft, Aschenblüte Feuerschutz, Seerose
    Wasseratmung. Nur eine Sorte wirkt doppelt so lange. Brummeln stechen nie, aber wer nicht schleichend erntet, dem zieht
    eine beleidigt aus. Mit der Schere gibt es *Bienenwachs* für *Kerzen* in acht Farben, bis zu drei nebeneinander.
    Rezepte: Wabenkorb aus 8 Weizen und 1 Stock, 2 Kerzen aus 1 Faden und 1 Wachs.
    *Testen:* Korb und Lavendel hinstellen, eine Brummel mit einer Blüte in der Hand anlocken und füttern.
    Nebenbei behoben: Ein Bauplan mit bepflanztem Blumentopf kostete nur den leeren Topf. So liessen sich Kakteen und
    Setzlinge vermehren. Jetzt zählt die Pflanze mit.

17. **Rätselruinen** – zwei neue Bauwerke in neuen Welten, beide ohne Kampf:
    - Der *Eisturm* in den Schneefeldern hat drei Stockwerke mit je einem Kreis aus *Frostlichtern*. Wer eines berührt,
      schaltet auch die beiden Nachbarn um. Brennt der ganze Kreis, zerspringt das Eissiegel über der Leiter.
    - Der *Echotempel* im Dschungel singt drei Melodien vor, die man mit fünf Echosteinen nachspielt. Die Steine leuchten
      dabei, es geht also auch ohne Ton. Dann öffnet sich die Rückwand.
    - Schätze: Der *Froststab* lässt Gegner sechs Sekunden erstarren und friert einen Steg übers Wasser. Die *Klangschale*
      lässt Erze und Truhen durch die Wände aufleuchten. Beide brauchen danach eine Pause, die Schnellleiste zeigt sie an
      (auch beim Horn des Nachtvogts). Frostlichter und Echosteine darf man mitnehmen.
    - Dazu *Eis*: Flüsse und flaches Wasser frieren in kalten Gegenden zu, und man rutscht darauf. Vier Eis ergeben Eisziegel.
    *Testen:* In der Welt «Tal» steht der Turm bei 280 / −200, der Tempel bei −232 / −248.

## Fragen an Leon

Jede Frage mit der Annahme, mit der ich weitergearbeitet habe.

- **Soll das Spiel auf Toki auch als «spielbar am Handy» gelten?** Annahme: ja, darum kommt die
  Handy-Steuerung zuerst. Die Angaben für Toki selbst ändere ich erst, wenn du es live stellst.
- **Sollen Entdeckungen im Naturkundebuch Punkte für die Bestenliste geben?** Annahme: ja, 2 je Eintrag plus die
  Belohnungen (zusammen rund 850 für das ganze Buch, nur einmal je Welt). Abschalten geht mit einer Zeile in
  `sim/codex.ts`.
- **Dürfen Einschläge Krater in die Landschaft graben?** Annahme: ja, aber nur in unberührter Natur und nur, wenn
  «Sprengschäden» an ist. Sonst liegt der Brocken einfach auf dem Boden.
- **Wie schwer soll der Nachtansturm sein?** Annahme: allein mit Eisenschwert gut machbar. Ohne Gegenwehr hält das
  Dorf gut eine halbe Minute, nachdem die Angreifer am Stein sind. Die Zahlen stehen oben in `sim/raids.ts`.

- **Wie schwer soll der Schlackenkoloss sein?** Annahme: allein mit Eisenrüstung und gutem Schwert machbar, etwa vier
  gekippte Kübel lang. Leben und Schaden stehen in `mobs/registry.ts`, wie lange er spröde bleibt oben in `sim/forge.ts`.

- **Darf im Mehrspieler jeder frei malen?** Annahme: ja, wie bei den Schrifttafeln. Die Fahnen sieht nur, wer im selben
  Raum ist. Soll es für Toki enger sein, lässt sich das freie Malen für Gäste mit einer Zeile in `sim/weaving.ts` sperren.

- **Klingen die Melodien gut?** Annahme: ja. Geprüft habe ich nur die Harmonien, hören kann ich hier nicht. Tempo und Noten
  stehen lesbar in `sim/tunes.ts`, die Klangfarben in `audio/Sound.ts` (`chime`).

## Probleme

- Der Zeit-Test «Spalte generieren unter 40 ms» liegt auf dieser Maschine heute genau an der Grenze (40,05 ms). Die
  Live-Version misst dasselbe, die neuen Funktionen bremsen also nicht. Am Test habe ich nichts geändert.
- Eine Textur aus Feature 6 (die Fundstelle im Sand) war fast ganz schwarz. Behoben, und ein Test prüft jetzt alle Bilder.
- Handy: Bei einem Ruckler konnte ein kurzes Tippen als Halten zählen und dann beides auslösen, also zum Beispiel ein
  Tier schlagen und füttern zugleich. Behoben. Halten beginnt jetzt ein Bild später, das merkt man nicht.
- Seit einem Neustart der Testmaschine war ihr Software-Grafiktreiber ein anderer. Damit liefen die Browser-Tests mit 1–2
  Bildern pro Sekunde, auch mit dem alten Stand. Mit dem normalen Treiber ist alles wie vorher. Das Spiel betrifft es nicht.
- Fahnen liessen sich zuerst gar nicht abbauen, und nach dem Schliessen eines Fensters konnte der erste Klick den Blick
  herumreissen, wenn man die Maus länger nicht bewegt hatte. Beides fand der Browser-Test, beides ist behoben.
- Frisch gehackter trockener Acker konnte schon nach wenigen Sekunden wieder zu Erde werden, noch vor dem Säen. Er bleibt
  jetzt mindestens anderthalb Minuten bestehen. Ich hielt den Fehlschlag im Browser-Test zuerst für ein Lastproblem.
- Eis: Unter der Eisdecke zeichnete das Spiel zusätzlich die Wasseroberfläche, das gab dunkle Streifen an Spaltengrenzen.
  Behoben, man sieht jetzt durch das Eis bis auf den Grund.
- Nach sehr weiten Teleports steht das Bild auf der Testmaschine ohne Grafikkarte manchmal mehrere Sekunden. Der Stand
  vor den Ruinen macht am selben Ort dasselbe (einmal 7 Sekunden). Auf einem echten Gerät habe ich es nicht prüfen können.
