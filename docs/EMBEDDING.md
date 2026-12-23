# Einbettung (z. B. auf Toki)

## Auf Toki veröffentlichen

**Am einfachsten: «Von GitHub».** In den Einstellungen des Spiels auf Toki bei «Wo läuft das Spiel?»
**Von GitHub** wählen, dieses Repository und den Branch **`toki`**. Dort liegt nur das fertige Spiel
(`index.html`, `assets/`, `bilder/`, `sw.js`, `favicon.svg`, `toki.json`). Die GitHub Action
`.github/workflows/toki.yml` baut den Branch bei jedem Push auf `main` neu – Toki bekommt neue
Versionen dann ohne Hochladen von Hand. Bitte nichts direkt in `toki` ändern.

**Von Hand hochladen:** Branch `toki` als ZIP laden
(https://github.com/DasLeon08/Minecraft_Toki/archive/refs/heads/toki.zip) und dieses ZIP bei Toki
ablegen. Der Hauptordner von `main` enthält denselben Export direkt neben dem Quellcode – damit geht es
auch, es wird dann aber unnötig der ganze Quellcode mit hochgeladen (Toki-Grenze: 100 MB, 3000 Dateien).

### Was das Spiel mit Toki austauscht

| Funktion | Verhalten |
|---|---|
| `toki.json` | Titel, Beschreibung, Bilder, Steuerung und 25 Erfolge für die Spieleseite |
| Erfolge | Erreichte Ziele werden mit `toki.achievement(id)` gemeldet |
| Freunde einladen | Ist ein Raum offen, kennt Toki den Code (`toki.room`). Einladungen öffnen das Spiel mit `?room=CODE` und führen direkt in den Raum. Nur wenn `VITE_SERVER_URL` gesetzt ist. |
| Name | Der Toki-Name wird im Mehrspieler-Menü vorgeschlagen |
| Welten auf anderen Geräten | Toki sichert `localStorage` im Konto (höchstens 1 Mio. Zeichen). Das Spiel legt dort von jeder Welt eine sehr kleine Kopie ab: nur die Unterschiede zur erzeugten Landschaft (`apps/client/src/storage/cloud.ts`). Beim Start werden fehlende oder anderswo weitergespielte Welten übernommen, die neueste Fassung gewinnt. Für sehr grosse Welten reicht der Platz nicht – die Weltauswahl weist dann auf den Export hin. |
| Bestenlisten | «Punkte in einem Leben» (Hauptliste) und «Überlebte Tage» (`tage`). Nur Überlebensmodus, nie Kreativ, nicht auf «Friedlich». |
| Statistik | Ereignisse `start-ueberleben`, `start-kreativ`, `raum-offen`, `tag-1`, `tag-2` … (`toki.event`) |

Ausserhalb von Toki passiert nichts davon. Der Code dazu steht in `apps/client/src/net/toki.ts`.

Toki liefert Spiele unter `https://<spiel>.playtoki.app` aus. Darum erlaubt der Multiplayer-Server
`https://*.playtoki.app` (`ALLOWED_ORIGINS` in `render.yaml`).

Der Build ist eine normale Webseite mit `index.html` als Einstieg und nur relativen
Pfaden. Er funktioniert auf jedem Host und in iframes.

## Einbettung in andere Seiten

```html
<iframe src="https://<adresse-des-spiels>/" style="border:0; width:100%; aspect-ratio:16/9"
  allow="fullscreen; autoplay; gamepad; clipboard-write" allowfullscreen></iframe>
```

- Mit einem `sandbox`-Attribut läuft das Spiel ebenfalls, am besten mit
  `sandbox="allow-scripts allow-same-origin allow-pointer-lock allow-downloads allow-modals"`.
  `allow-forms` ist nicht nötig, das Spiel verwendet keine Formulare.
  - Ohne `allow-pointer-lock` wechselt es in den **freien Modus**: Die Maus wird nicht eingefangen,
    die Kamera dreht am Rand des Spielfelds weiter.
  - Ohne `allow-modals` fragt der Browser bei Strg+W nicht nach, bevor er den Tab schliesst
    (die Welt ist trotzdem gespeichert).
  - Ohne `allow-same-origin` gibt es keinen Speicher, Welten gehen beim Schliessen verloren
    (das Spiel weist darauf hin).
- Der Spiel-Host darf keinen `X-Frame-Options: DENY`-Header senden.
- `tests/e2e/toki.spec.ts` prüft die normale und die strengste Einbettung.

## Wichtig zu Spielständen

Browser trennen den Speicher von iframes nach einbettender Seite («Storage Partitioning»).
Spielstände auf Toki sind daher getrennt von Spielständen, die unter einer anderen Adresse
entstehen. Mit **Exportieren/Importieren** in der Weltauswahl lassen sie sich übertragen.
Auf Toki selbst kommen Welten über die Toki-Sicherung auf andere Geräte mit (siehe oben), sobald man dort
angemeldet ist.

## Statische Dateien von Hand

`pnpm build` → Inhalt von `apps/client/dist/` kann 1:1 auf einem statischen Host abgelegt
werden (genau das steht im Branch `toki`). Der Singleplayer funktioniert ohne Server. Für den
Multiplayer (Phase 3) muss `VITE_SERVER_URL` beim Build auf die Render-URL zeigen.
