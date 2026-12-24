import { describe, expect, it } from 'vitest';
import { HOLD_MS, stickValue, TouchGestures, type TouchTarget } from '../src/input/touch';

function setup() {
  const log: string[] = [];
  let turned = 0;
  const target: TouchTarget = {
    look: (dx) => (turned += dx),
    tap: (x, y) => log.push(`tipp ${x} ${y}`),
    hold: (on) => log.push(on ? 'halten' : 'los'),
    aim: (x) => log.push(`ziel ${x}`),
  };
  return { g: new TouchGestures(target, (x, y) => ({ x, y })), log, turned: () => turned };
}

describe('Finger-Gesten', () => {
  it('kurz antippen benutzt, auch wenn der Finger leicht wackelt', () => {
    const { g, log } = setup();
    g.start(1, 100, 100, 0);
    g.move(1, 104, 103);
    g.update(80);
    g.end(1);
    expect(log).toEqual(['tipp 104 103']);
  });

  it('stillhalten baut ab, die Zielstelle folgt dem Finger', () => {
    const { g, log, turned } = setup();
    g.start(1, 100, 100, 0);
    g.update(HOLD_MS - 1);
    expect(log).toEqual([]);
    g.update(HOLD_MS);
    expect(log).toEqual([]);
    g.update(HOLD_MS + 16);
    g.move(1, 130, 100);
    g.end(1);
    expect(log).toEqual(['halten', 'ziel 130', 'los']);
    expect(turned()).toBeGreaterThan(0); // dabei dreht sich die Kamera mit
  });

  it('stockt das Bild, bleibt ein kurzes Tippen ein Tippen (und schlägt nicht zusätzlich zu)', () => {
    const { g, log } = setup();
    g.start(1, 100, 100, 0);
    g.update(HOLD_MS + 200); // das nächste Bild kommt viel zu spät …
    g.end(1); // … das Loslassen wartete schon in der Schlange
    expect(log).toEqual(['tipp 100 100']);
    // Echtes Halten bleibt Halten, auch bei wenigen Bildern
    log.length = 0;
    g.start(1, 100, 100, 1000);
    g.update(1000 + HOLD_MS);
    g.update(1400);
    g.end(1);
    expect(log).toEqual(['halten', 'los']);
  });

  it('ziehen schaut um: kein Tippen, kein Halten, kein Ruck am Anfang', () => {
    const { g, log, turned } = setup();
    g.start(1, 100, 100, 0);
    g.move(1, 125, 100);
    expect(turned()).toBe(0);
    g.move(1, 135, 100);
    expect(turned()).toBeCloseTo(26, 5);
    g.update(1000);
    g.end(1);
    expect(log).toEqual([]);
  });

  it('ein zweiter Finger stört den ersten nicht, abgebrochene Berührungen tun nichts', () => {
    const { g, log } = setup();
    g.start(1, 10, 10, 0);
    g.start(2, 200, 200, 5);
    g.end(2);
    expect(log).toEqual([]);
    g.end(1, true);
    expect(log).toEqual([]);
    g.start(3, 1, 2, 10);
    g.update(10 + HOLD_MS);
    g.update(26 + HOLD_MS);
    g.reset();
    expect(log).toEqual(['halten', 'los']);
    expect(g.active).toBe(false);
  });

  it('Steuerknüppel: ruhige Mitte, volle Kraft am Rand, Sprint nur nach vorn über den Rand', () => {
    expect(stickValue(5, 5, 60)).toEqual({ x: 0, y: 0, sprint: false });
    const up = stickValue(0, -60, 60);
    expect(up.y).toBeCloseTo(1, 9);
    expect(up.sprint).toBe(false);
    expect(stickValue(0, -90, 60).sprint).toBe(true);
    expect(stickValue(90, 0, 60).sprint).toBe(false);
    const slow = stickValue(0, -24, 60);
    expect(slow.y).toBeGreaterThan(0.2);
    expect(slow.y).toBeLessThan(0.6);
    expect(Math.hypot(stickValue(70, -70, 60).x, stickValue(70, -70, 60).y)).toBeCloseTo(1, 9);
  });
});
