# Rechtliches & Herkunft der Assets

## Grundsätze

- Keine Assets, Texturen, Sounds, Musik, Logos, Schriftarten oder Code von Mojang/Microsoft.
- Keine geschützten Namen (siehe `NAMING.md`).
- Mechaniken des Genres (Abbauen, Handwerk, Tag und Nacht, Zucht, Felder) dürfen sich vertraut anfühlen.
  Aussehen, Namen, Kreaturen, Bauwerke, Klänge und Texte sind eigene Entwürfe, keine umbenannten Kopien.

## Herkunft

| Asset | Herkunft |
|---|---|
| Block- und Item-Texturen | prozedural erzeugt in `packages/shared/src/textures/` (`blockPaint.ts`, `itemPaint.ts`; eigene Paletten und Motive), drei Stile (fein / pixelig / sehr pixelig) |
| Kreaturen und Spielfigur | eigene Modelle aus Quadern (`apps/client/src/render/creatures.ts`) mit eigenen Fellen und Häuten (`textures/mobPaint.ts`) |
| Dörfer, Verliese, Wächterkammern, Stollen | eigene Baupläne im Code (`packages/shared/src/gen/structures.ts`) |
| Block-Icons | zur Laufzeit aus denselben Texturen gerendert |
| Himmel, Sonne, Mond, Sterne, Wolken | eigene Shader und prozedurales Rauschen (`apps/client/src/render/Sky.ts`) |
| Logo, Überschriften, Buttons | eigene Pixel-Schrift (`apps/client/src/ui/pixelFont.ts`), keine Bilddatei |
| Favicon | eigenes SVG (`apps/client/public/favicon.svg`) |
| Fliesstext | Systemschriften des Geräts (kein eingebetteter Font) |
| Sounds (auch Tierlaute und Wetter) | zur Laufzeit synthetisiert (WebAudio: Rauschen, Filter, Hüllkurven) in `apps/client/src/audio/Sound.ts` – keine Audiodateien |
| Musik | generativ zur Laufzeit (eigene pentatonische Motive und Akkordfolgen) |
| Item-/Werkzeug-/Rüstungs-Sprites, HUD-Symbole | eigene Pixelmasken in `textures/itemPaint.ts` bzw. `apps/client/src/ui/icons.ts` |
| Noise | eigene Simplex-Implementierung nach öffentlich beschriebenem Verfahren |

## Abhängigkeiten (Lizenzen)

| Paket | Lizenz |
|---|---|
| three | MIT |
| preact, @preact/signals | MIT |
| idb | ISC |
| fflate | MIT |
| ws | MIT |
| vite, vitest, esbuild, typescript, eslint, playwright | MIT / Apache-2.0 / BSD |

## Review

Vor jedem Release: Texturgalerie (`pnpm textures:gallery`) durchsehen und prüfen,
dass keine Textur und keine Kreatur einer bekannten Vorlage nachgebildet ist.
