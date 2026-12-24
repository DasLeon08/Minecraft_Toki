import { describe, expect, it } from 'vitest';
import { MOBS, MobType } from '../src/mobs/registry';
import { hopperChild, hopperFur, hopperSaddled, hopperTrust, isTame } from '../src/mobs/hopper';
import { HOPPER_SEAT, HopperBody } from '../src/physics/hopper';
import { AIR, GRASS, STONE, WATER } from '../src/registry/blocks';
import { SADDLE, WHEAT_ITEM } from '../src/registry/items';
import { Sim } from '../src/sim/Sim';
import { makeWorld } from './helpers';

const flat = () => makeWorld(3, (_x, y) => (y < 59 ? STONE : y === 59 ? GRASS : AIR));
const NONE = { forward: 0, strafe: 0, jump: false, yaw: 0 };

function setup() {
  const { world, light } = flat();
  const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000 });
  s.mobs.spawning = false;
  const p = s.addPlayer(1, 'survival');
  [p.x, p.y, p.z] = [0.5, 60, 0.5];
  p.onGround = true;
  return { s, p, world };
}

describe('Steppenhüpfer', () => {
  it('ist deutlich schneller als zu Fuss und kommt ohne Aufladen über einen Block, nicht über zwei', () => {
    const { world } = flat();
    const b = new HopperBody();
    b.place(0.5, 60, 20.5, 0);
    for (let i = 0; i < 20; i++) b.tick(world, NONE);
    const z0 = b.z;
    for (let i = 0; i < 60; i++) b.tick(world, { ...NONE, forward: 1 });
    const speed = (z0 - b.z) / 3;
    expect(speed).toBeGreaterThan(6.6);
    expect(speed).toBeLessThan(10);

    for (let x = -4; x <= 4; x++) world.setBlockRaw(x, 60, -10, STONE);
    for (let i = 0; i < 80; i++) b.tick(world, { ...NONE, forward: 1 });
    expect(b.z).toBeLessThan(-11);
    for (let x = -6; x <= 6; x++) for (let y = 60; y < 62; y++) world.setBlockRaw(x, y, -30, STONE);
    b.place(0.5, 60, -20.5, 0);
    for (let i = 0; i < 120; i++) b.tick(world, { ...NONE, forward: 1 });
    expect(b.z).toBeGreaterThan(-29.1);
  });

  it('aufgeladen springt er rund fünf Blöcke hoch und weit nach vorn', () => {
    const { world } = flat();
    const b = new HopperBody();
    b.place(0.5, 60, 20.5, 0);
    for (let i = 0; i < 10; i++) b.tick(world, NONE);
    for (let i = 0; i < 25; i++) b.tick(world, { ...NONE, jump: true });
    expect(b.charge).toBe(1);
    expect(b.y).toBeCloseTo(60, 3); // solange man hält, bleibt er geduckt am Boden
    let top = 60;
    const z0 = b.z;
    b.tick(world, { ...NONE, forward: 1 });
    expect(b.leapt).toBe(1);
    while (!b.onGround) {
      b.tick(world, { ...NONE, forward: 1 });
      top = Math.max(top, b.y);
    }
    expect(top - 60).toBeGreaterThan(4.4);
    expect(top - 60).toBeLessThan(6);
    expect(z0 - b.z).toBeGreaterThan(10);
  });

  it('schwimmt mit dem Kopf über Wasser', () => {
    const { world } = makeWorld(1, (_x, y) => (y < 55 ? STONE : y < 60 ? WATER : AIR));
    const b = new HopperBody();
    b.place(0.5, 58, 0.5, 0);
    for (let i = 0; i < 200; i++) b.tick(world, { ...NONE, forward: 0.2 });
    expect(b.y).toBeGreaterThan(58.4);
    expect(b.y).toBeLessThan(60);
  });

  it('flieht vor Aufrechten, lässt Schleichende mit Weizen heran, vertraut nach drei Garben', () => {
    const { s, p } = setup();
    const m = s.mobs.add(MobType.Huepfer, 6.5, 60, 0.5, { variant: 2 });
    const d = (): number => Math.hypot(m.x - p.x, m.z - p.z);
    for (let i = 0; i < 80; i++) s.tick();
    expect(d()).toBeGreaterThan(8);

    p.sneaking = true;
    p.inventory.main.slots[0] = { id: WHEAT_ITEM, count: 5 };
    [m.x, m.y, m.z] = [8.5, 60, 0.5];
    m.path = null;
    for (let i = 0; i < 200 && d() > 3; i++) s.tick();
    expect(d()).toBeLessThan(3.6);

    s.handle({ t: 'useMob', mob: m.id }, 1);
    expect(hopperTrust(m.variant)).toBe(1);
    expect(isTame(m)).toBe(false);
    s.handle({ t: 'useMob', mob: m.id }, 1);
    s.handle({ t: 'useMob', mob: m.id }, 1);
    expect(isTame(m)).toBe(true);
    expect(hopperFur(m.variant)).toBe(2);
    expect(p.inventory.main.slots[0]?.count).toBe(2);
  });

  it('satteln, aufsteigen, reiten, absteigen, absatteln', () => {
    const { s, p } = setup();
    const m = s.mobs.add(MobType.Huepfer, 1.5, 60, 0.5, { variant: 3 << 2 });
    const use = (): void => s.handle({ t: 'useMob', mob: m.id }, 1);
    use();
    expect(p.vehicle).toBe(0); // ohne Sattel nicht
    p.inventory.main.slots[0] = { id: SADDLE, count: 1 };
    use();
    expect(hopperSaddled(m.variant)).toBe(true);
    expect(p.inventory.main.slots[0]).toBeNull();
    use();
    expect(p.vehicle).toBe(m.id);
    expect(p.y).toBeCloseTo(m.y + HOPPER_SEAT, 5);
    expect(p.goals.has('huepfer')).toBe(true);

    const pose: [number, number, number, number] = [m.x, m.y + 0.5, m.z - 1, 0.3];
    s.handle({ t: 'playerState', x: pose[0], y: pose[1] + HOPPER_SEAT, z: pose[2], yaw: 0, pitch: 0, inWater: false, eyesInWater: false, sprinting: false, jumped: false, landedFrom: 0, onGround: false, ride: pose } as never, 1);
    s.tick();
    // Die reitende Person bestimmt die Lage, Verhalten und Schwerkraft ruhen
    expect([m.x, m.y, m.z]).toEqual(pose.slice(0, 3));

    s.handle({ t: 'dismount' }, 1);
    expect(p.vehicle).toBe(0);
    expect(m.riders[0]).toBe(0);
    expect(m.home).not.toBeNull();
    [p.x, p.y, p.z] = [m.x + 1, m.y, m.z];
    p.sneaking = true;
    use();
    expect(hopperSaddled(m.variant)).toBe(false);
    expect(s.itemSnapshots().some((i) => i.item.id === SADDLE)).toBe(true);
  });

  it('stirbt das Tier, steht man daneben und der Sattel bleibt liegen', () => {
    const { s, p } = setup();
    const m = s.mobs.add(MobType.Huepfer, 1.5, 60, 0.5, { variant: (3 << 2) | 16 });
    s.handle({ t: 'useMob', mob: m.id }, 1);
    expect(p.vehicle).toBe(m.id);
    s.mobs.hurt(m, 100, null);
    expect(p.vehicle).toBe(0);
    s.tick();
    expect(s.itemSnapshots().some((i) => i.item.id === SADDLE)).toBe(true);
  });

  it('Jungtiere zahmer Eltern sind zahm, aber ungesattelt; der Zustand wird gespeichert', () => {
    const a = (3 << 2) | 16 | 1;
    const b = (3 << 2) | 2;
    for (const coin of [true, false]) {
      const c = hopperChild(a, b, coin);
      expect(hopperTrust(c)).toBe(3);
      expect(hopperSaddled(c)).toBe(false);
      expect(hopperFur(c)).toBe(coin ? 1 : 2);
    }
    expect(hopperTrust(hopperChild(a, 1, true))).toBe(0);
    const { s } = setup();
    const m = s.mobs.add(MobType.Huepfer, 1.5, 60, 0.5, { variant: a });
    expect(m.save().variant).toBe(a);
    expect(m.persistent).toBe(true);
    expect(MOBS[MobType.Huepfer].type).toBe(MobType.Huepfer);
  });
});
