# Abnahme Version 0.2 – volles Survival-Gameplay

## Automatisch geprüft

- [x] Formen und Bewegung: Treppen und Stufen ohne Sprung, Zäune unüberwindbar, Leitern, dünne Türen
- [x] Platzieren mit Ausrichtung: Treppen, Stufen (oben/unten/doppelt), Türen, Betten, Wandfackeln, Truhen, Schmelzen
- [x] Wegsuche: um Mauern, Stufen hoch, unerreichbare Ziele
- [x] Spawnen nur im Dunkeln und mit Abstand, Obergrenze, «Friedlich» ohne Gegner
- [x] Kampf: Waffenschaden, Abklingzeit, kritische Treffer, Rückstoss, Rüstung, Unverwundbarkeit, Bogen, Tod und Wiedereinstieg am Bett
- [x] Explosionen mit und ohne Blockschaden, Kettenreaktion von Sprengfässern
- [x] Bauernhof: Hacke bis Ernte, Bewässerung, Zucht, Schur, Bäume, Laubzerfall, Schilf
- [x] Eimer, Lava, Glutglas; Lava verbrennt Spieler und Items
- [x] Erfahrung, Runentisch, Amboss, Handel (Tageslimit), Beute je Seed gleich, alle Rezepte
- [x] Welt aus Version 0.1 lädt Block für Block gleich (Unit und im Browser über den Import)
- [x] Mehrspieler: beide sehen dieselben Kreaturen, Angriff wirkt, Tiere und Items kommen zum Host zurück,
      Regeln nur durch den Host, kaputte Nachrichten stören den Raum nicht, alte Version wird abgewiesen
- [x] Browser-Tests: erste Nacht mit Bett und Tür, Feld bis Brot, Zucht und Kampf, Runen/Amboss/Handel
- [x] Leistung: 40 aktive Kreaturen < 8 ms pro Tick, Generierung < 40 ms pro Spalte

## Manuell

- [ ] Auf Toki neu veröffentlicht («Von GitHub», Branch `toki`), Spiel startet dort und fängt die Maus ein
- [ ] FPS am eigenen PC bei Sichtweite 8 und 12 (F3); wenn nötig Sichtweite oder Auflösung senken
- [ ] Eine Nacht im Überlebensmodus spielen: Schwierigkeit fühlt sich fair an
- [ ] Mehrspieler auf Render: zwei Geräte, Kreaturen laufen flüssig (Free-Plan: `MAX_MOBS_PER_PLAYER` = 8)
- [ ] Lautstärke der Tierlaute und Umgebung passt
