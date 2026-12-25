/** Weltkarte (Taste M) mit Wegpunkten und die Kompassleiste oben im Bild. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { getItemByKey } from '@blockcraft/shared';
import { REGION, type Region, type Waypoint } from '../map/WorldMap';
import { currentGame } from './controller';
import { drawMapFlag } from './icons';
import { PixelText } from './PixelText';
import { byInput, hudHidden, mapPoints, playerState, screen } from './state';

const tiles = new WeakMap<Region, { canvas: HTMLCanvasElement; version: number }>();

/** Region als kleines Bild (wird nur bei Änderungen neu gezeichnet). */
function tile(r: Region): HTMLCanvasElement {
  let t = tiles.get(r);
  if (!t) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = REGION;
    t = { canvas, version: -1 };
    tiles.set(r, t);
  }
  if (t.version !== r.version) {
    t.version = r.version;
    const ctx = t.canvas.getContext('2d')!;
    const img = ctx.createImageData(REGION, REGION);
    for (let i = 0; i < r.px.length; i++) {
      const v = r.px[i];
      if (!v) continue;
      img.data[i * 4] = ((v >> 11) & 31) * 8.226;
      img.data[i * 4 + 1] = ((v >> 5) & 63) * 4.048;
      img.data[i * 4 + 2] = (v & 31) * 8.226;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  return t.canvas;
}

/** Quadratische Pixel-Marke mit dunklem Rand. */
function pin(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, size = 5): void {
  ctx.fillStyle = '#0a0f18';
  ctx.fillRect(Math.round(x) - size - 2, Math.round(y) - size - 2, size * 2 + 4, size * 2 + 4);
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x) - size, Math.round(y) - size, size * 2, size * 2);
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  ctx.font = '12px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  const w = ctx.measureText(text).width + 8;
  ctx.fillStyle = 'rgba(10,15,24,0.78)';
  ctx.fillRect(Math.round(x - w / 2), Math.round(y), Math.round(w), 17);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, x, y + 13);
}

interface View {
  x: number;
  z: number;
  zoom: number;
}

function draw(c: HTMLCanvasElement, v: View, picked: { x: number; z: number } | null): void {
  const g = currentGame();
  const ctx = c.getContext('2d');
  if (!g || !ctx) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = c.clientWidth;
  const h = c.clientHeight;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#121a28';
  ctx.fillRect(0, 0, w, h);
  const sx = (x: number): number => w / 2 + (x - v.x) * v.zoom;
  const sy = (z: number): number => h / 2 + (z - v.z) * v.zoom;
  const x0 = Math.floor((v.x - w / 2 / v.zoom) / REGION);
  const x1 = Math.floor((v.x + w / 2 / v.zoom) / REGION);
  const z0 = Math.floor((v.z - h / 2 / v.zoom) / REGION);
  const z1 = Math.floor((v.z + h / 2 / v.zoom) / REGION);
  for (let rz = z0; rz <= z1; rz++)
    for (let rx = x0; rx <= x1; rx++) {
      const r = g.map.region(rx, rz);
      if (!r) continue;
      const [a, b] = [Math.round(sx(rx * REGION)), Math.round(sy(rz * REGION))];
      ctx.drawImage(tile(r), a, b, Math.round(sx((rx + 1) * REGION)) - a, Math.round(sy((rz + 1) * REGION)) - b);
    }
  const info = g.mapInfo();
  if (info.home) {
    pin(ctx, sx(info.home.x), sy(info.home.z), '#e2574c', 4);
    label(ctx, 'Bett', sx(info.home.x), sy(info.home.z) + 9);
  }
  for (const f of g.map.flags) drawMapFlag(ctx, f.design, sx(f.x + 0.5), sy(f.z + 0.5), v.zoom < 1 ? 0.75 : 1.25);
  for (const p of mapPoints.value) {
    pin(ctx, sx(p.x), sy(p.z), p.color);
    label(ctx, p.name, sx(p.x), sy(p.z) + 9);
  }
  for (const p of info.players) {
    pin(ctx, sx(p.x), sy(p.z), `#${p.color.toString(16).padStart(6, '0')}`, 4);
    label(ctx, p.name, sx(p.x), sy(p.z) + 9);
  }
  if (picked) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.strokeRect(Math.round(sx(picked.x)) - 7, Math.round(sy(picked.z)) - 7, 14, 14);
  }
  // Eigener Pfeil in Blickrichtung
  ctx.save();
  ctx.translate(sx(info.x), sy(info.z));
  ctx.rotate(-info.yaw);
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(8, 9);
  ctx.lineTo(0, 4);
  ctx.lineTo(-8, 9);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0a0f18';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}

export function MapScreen() {
  const ref = useRef<HTMLCanvasElement>(null);
  const start = currentGame()?.mapInfo();
  const view = useRef<View>({ x: start?.x ?? 0, z: start?.z ?? 0, zoom: 2 });
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const [picked, setPicked] = useState<{ x: number; z: number } | null>(null);
  const [at, setAt] = useState({ x: Math.floor(start?.x ?? 0), z: Math.floor(start?.z ?? 0) });
  const [name, setName] = useState('');
  const pickedRef = useRef(picked);
  pickedRef.current = picked;

  useEffect(() => {
    let raf = 0;
    const loop = (): void => {
      if (ref.current) draw(ref.current, view.current, pickedRef.current);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const onKey = (e: KeyboardEvent): void => {
      const typing = e.target instanceof HTMLInputElement;
      if (e.code !== 'Escape' && (typing || e.code !== 'KeyM')) return;
      e.preventDefault();
      if (screen.value === 'map') currentGame()?.resume();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const toWorld = (e: MouseEvent): { x: number; z: number } => {
    const r = ref.current!.getBoundingClientRect();
    const v = view.current;
    return { x: Math.floor(v.x + (e.clientX - r.left - r.width / 2) / v.zoom), z: Math.floor(v.z + (e.clientY - r.top - r.height / 2) / v.zoom) };
  };
  const zoom = (f: number): void => {
    view.current.zoom = Math.max(0.5, Math.min(10, view.current.zoom * f));
  };
  const here = currentGame()?.mapInfo();
  const add = (): void => {
    const g = currentGame();
    if (!g || !here) return;
    const p = picked ?? { x: here.x, z: here.z };
    g.map.addPoint({ name: name.trim() || `Punkt ${mapPoints.value.filter((q) => q.kind === 'punkt').length + 1}`, x: p.x, y: here.y, z: p.z });
    setName('');
    setPicked(null);
  };
  const dist = (p: Waypoint): number => Math.round(Math.hypot(p.x - (here?.x ?? 0), p.z - (here?.z ?? 0)));

  return (
    <div class="screen overlay">
      <div class="panel map-panel">
        <h2 class="title">
          <PixelText text="Karte" px={3} />
        </h2>
        <div class="map-cols">
          <div class="map-view">
            <canvas
              ref={ref}
              class="map-canvas"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
                // Der zweite Finger zoomt: weder ziehen noch auswählen
                drag.current = pointers.current.size > 1 ? null : { x: e.clientX, y: e.clientY, moved: false };
              }}
              onPointerMove={(e) => {
                setAt(toWorld(e));
                const old = pointers.current.get(e.pointerId);
                if (old && pointers.current.size === 2) {
                  const other = [...pointers.current].find(([id]) => id !== e.pointerId)![1];
                  const before = Math.hypot(old.x - other.x, old.y - other.y);
                  zoom(Math.hypot(e.clientX - other.x, e.clientY - other.y) / Math.max(1, before));
                  pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
                  return;
                }
                const d = drag.current;
                if (!d || !(e.buttons & 1)) return;
                const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
                if (!d.moved && Math.hypot(dx, dy) < 4) return;
                view.current.x -= dx / view.current.zoom;
                view.current.z -= dy / view.current.zoom;
                drag.current = { x: e.clientX, y: e.clientY, moved: true };
              }}
              onPointerUp={(e) => {
                pointers.current.delete(e.pointerId);
                if (drag.current && !drag.current.moved) setPicked(toWorld(e));
                drag.current = null;
              }}
              onPointerCancel={(e) => {
                pointers.current.delete(e.pointerId);
                drag.current = null;
              }}
              onWheel={(e) => {
                e.preventDefault();
                zoom(e.deltaY < 0 ? 1.25 : 0.8);
              }}
            />
            <div class="map-tools">
              <button class="btn" type="button" title="Näher" onClick={() => zoom(1.4)}>
                <PixelText text="+" px={2} />
              </button>
              <button class="btn" type="button" title="Weiter weg" onClick={() => zoom(1 / 1.4)}>
                <PixelText text="-" px={2} />
              </button>
              <button
                class="btn"
                type="button"
                title="Zu mir"
                onClick={() => {
                  const i = currentGame()?.mapInfo();
                  if (i) [view.current.x, view.current.z] = [i.x, i.z];
                }}
              >
                <PixelText text="Ich" px={2} />
              </button>
            </div>
            <div class="map-pos">{`${at.x} / ${at.z}`}</div>
          </div>
          <div class="map-side">
            <label>
              {picked ? `Wegpunkt bei ${picked.x} / ${picked.z}` : 'Wegpunkt an deiner Stelle'}
              <input value={name} maxLength={24} placeholder="Name" onInput={(e) => setName((e.target as HTMLInputElement).value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
            </label>
            <button class="btn primary" type="button" onClick={add}>
              <PixelText text="Punkt setzen" px={2} />
            </button>
            <div class="map-list">
              {mapPoints.value.length === 0 && <p class="hint">{byInput('Klick auf die Karte wählt eine Stelle. Ohne Klick zählt dein Standort.', 'Tippe auf die Karte, um eine Stelle zu wählen. Sonst zählt dein Standort. Zwei Finger zoomen.')}</p>}
              {mapPoints.value.map((p) => (
                <div key={p.id} class="map-item">
                  <button
                    type="button"
                    class="map-goto"
                    onClick={() => {
                      [view.current.x, view.current.z] = [p.x, p.z];
                    }}
                  >
                    <i style={{ background: p.color }} />
                    <span>{p.name}</span>
                    <small>{dist(p)} m</small>
                  </button>
                  <button type="button" class="map-del" title="Löschen" aria-label={`${p.name} löschen`} onClick={() => currentGame()?.map.removePoint(p.id)}>
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div class="row">
          <button class="btn primary" type="button" onClick={() => currentGame()?.resume()}>
            <PixelText text="Weiterspielen" px={2} />
          </button>
        </div>
      </div>
    </div>
  );
}

const COMPASS_W = 420;
const COMPASS_H = 34;
/** Sichtbarer Winkel der Leiste nach links und rechts. */
const HALF = 1.25;

/** Himmelsrichtungen, Bett und Wegpunkte als Leiste – nur mit einem Kompass im Gepäck. */
export function CompassBar() {
  const id = getItemByKey('kompass')?.id;
  const has = playerState.value?.main.some((s) => s?.id === id) ?? false;
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!has) return;
    let raf = 0;
    const loop = (): void => {
      raf = requestAnimationFrame(loop);
      const c = ref.current;
      const g = currentGame();
      const ctx = c?.getContext('2d');
      if (!c || !g || !ctx) return;
      const info = g.mapInfo();
      ctx.clearRect(0, 0, COMPASS_W, COMPASS_H);
      ctx.fillStyle = 'rgba(10,15,24,0.55)';
      ctx.fillRect(0, 8, COMPASS_W, 18);
      const at = (angle: number): number | null => {
        // Winkel im Uhrzeigersinn ab Norden; Blickrichtung liegt in der Mitte
        let d = angle + info.yaw;
        d = ((((d + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
        return Math.abs(d) > HALF ? null : COMPASS_W / 2 + (d / HALF) * (COMPASS_W / 2 - 8);
      };
      ctx.textAlign = 'center';
      ctx.font = 'bold 14px Inter, system-ui, sans-serif';
      for (let i = 0; i < 24; i++) {
        const x = at((i * Math.PI) / 12);
        if (x === null) continue;
        const main = i % 6 === 0;
        if (main) {
          ctx.fillStyle = i === 0 ? '#ff8a5a' : '#ffffff';
          ctx.fillText(['N', 'O', 'S', 'W'][i / 6], x, 22);
        } else {
          ctx.fillStyle = 'rgba(255,255,255,0.55)';
          ctx.fillRect(Math.round(x) - 1, i % 3 === 0 ? 12 : 15, 2, i % 3 === 0 ? 10 : 5);
        }
      }
      const mark = (x: number, z: number, color: string): void => {
        const p = at(Math.atan2(x - info.x, -(z - info.z)));
        if (p === null) return;
        ctx.fillStyle = '#0a0f18';
        ctx.fillRect(Math.round(p) - 5, 0, 10, 10);
        ctx.fillStyle = color;
        ctx.fillRect(Math.round(p) - 3, 2, 6, 6);
      };
      if (info.home) mark(info.home.x, info.home.z, '#e2574c');
      for (const p of mapPoints.value) mark(p.x, p.z, p.color);
      for (const p of info.players) mark(p.x, p.z, `#${p.color.toString(16).padStart(6, '0')}`);
      ctx.fillStyle = '#ffd35a';
      ctx.fillRect(COMPASS_W / 2 - 1, 26, 2, 7);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [has]);
  if (!has || hudHidden.value) return null;
  return <canvas ref={ref} class="compass" width={COMPASS_W} height={COMPASS_H} aria-hidden="true" />;
}
