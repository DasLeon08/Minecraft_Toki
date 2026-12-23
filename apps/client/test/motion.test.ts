import { describe, expect, it } from 'vitest';
import { approach, armSwing, BOB_PER_BLOCK, chew, figureSwing, hurtTilt, itemSwing, stepGait, topple, turnBody, viewBob, wrapAngle } from '../src/render/motion';

describe('Bewegungskurven', () => {
  it('nähern sich unabhängig von der Bildrate gleich schnell', () => {
    const run = (fps: number): number => {
      let v = 0;
      for (let i = 0; i < fps; i++) v += (1 - v) * approach(0.2, 1 / fps);
      return v;
    };
    expect(run(20)).toBeCloseTo(run(144), 6);
    expect(approach(0.5, 0.05)).toBeCloseTo(0.5, 9);
  });

  it('Schläge beginnen und enden in der Ruhelage', () => {
    for (const swing of [itemSwing, armSwing]) for (const p of [0, 1]) for (const v of Object.values(swing(p))) expect(Math.abs(v)).toBeLessThan(1e-9);
    // Schneller hinein als zurück: der grösste Ausschlag liegt im ersten Drittel
    const peak = Array.from({ length: 101 }, (_, i) => i / 100).reduce((a, b) => (itemSwing(b).pitch < itemSwing(a).pitch ? b : a));
    expect(peak).toBeGreaterThan(0.15);
    expect(peak).toBeLessThan(0.35);
    expect(figureSwing(1, 0)).toEqual({ twist: 0, raise: 0, inward: 0 });
    expect(figureSwing(0.16, 0).raise).toBeGreaterThan(1.2);
  });

  it('die Kamera wippt je Schritt einmal, seitlich im halben Takt', () => {
    const step = Math.PI / BOB_PER_BLOCK; // Blöcke je Schritt
    expect(step).toBeCloseTo(1.667, 2);
    expect(viewBob(0.4, 0.1).y).toBeCloseTo(viewBob(0.4 + Math.PI, 0.1).y, 9);
    expect(viewBob(0.4, 0.1).x).toBeCloseTo(-viewBob(0.4 + Math.PI, 0.1).x, 9);
    expect(viewBob(1, 0)).toEqual({ x: 0, y: -0, roll: 0, pitch: 0 });
  });

  it('Kauen: führt zum Mund und nickt alle vier Ticks', () => {
    expect(chew(0, 1.6).near).toBeCloseTo(0, 9);
    expect(chew(0.2, 1.6).near).toBeGreaterThan(0.99);
    expect(chew(0.1, 1.6).nod).toBe(0);
    expect(chew(0.5, 1.6).nod).toBeCloseTo(chew(0.5 + 4 / 32, 1.6).nod, 9);
  });

  it('Treffer kippt die Kamera nur kurz, Tote liegen nach einer guten halben Sekunde', () => {
    expect(hurtTilt(0)).toBe(0);
    expect(Math.abs(hurtTilt(1))).toBeLessThan(1e-9);
    expect(Math.max(...Array.from({ length: 50 }, (_, i) => hurtTilt(i / 50)))).toBeCloseTo((14 * Math.PI) / 180, 2);
    expect(topple(0)).toBe(0);
    expect(topple(0.3)).toBeGreaterThan(0.6);
    expect(topple(0.65)).toBe(1);
  });

  it('Beine schwingen nach Tempo und beruhigen sich im Stand', () => {
    const g = { stride: 0, gait: 0 };
    for (let i = 0; i < 60; i++) stepGait(g, 4.3, 1 / 60);
    expect(g.gait).toBeCloseTo(0.86, 2);
    const slow = { stride: 0, gait: 0 };
    for (let i = 0; i < 60; i++) stepGait(slow, 1.3, 1 / 60);
    expect(slow.gait).toBeLessThan(g.gait / 2);
    for (let i = 0; i < 90; i++) stepGait(g, 0, 1 / 60);
    expect(g.gait).toBe(0);
  });

  it('der Körper folgt der Laufrichtung, im Stand erst spät dem Kopf', () => {
    let body = 0;
    for (let i = 0; i < 60; i++) body = turnBody(body, 0.6, 0, 0, false, 1 / 60);
    expect(body).toBe(0); // kleiner Blick zur Seite: nur der Kopf dreht
    body = turnBody(0, 1.5, 0, 0, false, 1 / 60);
    expect(wrapAngle(1.5 - body)).toBeCloseTo((50 * Math.PI) / 180, 6);
    // Rückwärtsgehen: Körper bleibt nach vorn gerichtet
    body = 0;
    for (let i = 0; i < 60; i++) body = turnBody(body, 0, 0, 4.3 / 60, false, 1 / 60);
    expect(Math.abs(wrapAngle(body))).toBeLessThan(0.01);
    // Seitwärts: Körper dreht mit, der Kopf bleibt
    for (let i = 0; i < 60; i++) body = turnBody(body, 0, 4.3 / 60, 0, false, 1 / 60);
    expect(Math.abs(wrapAngle(body))).toBeGreaterThan(0.7);
  });
});
