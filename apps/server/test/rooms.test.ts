import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { PROTOCOL_VERSION, ChunkColumn, decodeColumnFull, decodeFrame, encodeColumn, encodeFrame, Frame, STONE, BRICKS, RAIL, AIR, SIGN, GENERATOR_VERSION, encodeBlueprint, RIM_ARRIVAL, type AnyServerEvent } from '@blockcraft/shared';
import { loadConfig } from '../src/config';
import { createLogger } from '../src/log';
import { RateLimiter } from '../src/rooms/RoomManager';
import { startServer, type RunningServer } from '../src/server';

let server: RunningServer;

beforeAll(async () => {
  const config = loadConfig({
    PORT: '0',
    CLIENT_DIST_DIR: '/nicht/vorhanden',
    LOG_LEVEL: 'error',
    MAX_ROOMS: '2',
    MAX_PLAYERS_PER_ROOM: '2',
    MAX_VIEW_DISTANCE: '2',
    JOIN_RATE_LIMIT_PER_MIN: '1000',
  });
  server = await startServer(config, createLogger('error'), '/');
});

afterAll(async () => {
  await server.close();
});

// Räume eines Tests schliessen (abrupt getrennte Räume blieben sonst bis zum Inaktivitäts-Timeout offen)
afterEach(async () => {
  for (const r of [...server.rooms.rooms.values()]) r.close('Test-Ende');
  await new Promise((r) => setTimeout(r, 120));
});

vi.setConfig({ testTimeout: 30_000 });

/** Kleiner Test-Client mit Ereignis-Puffer. */
class Client {
  readonly ws: WebSocket;
  readonly events: AnyServerEvent[] = [];
  readonly chunks = new Map<string, Uint8Array>();
  readonly syncs = new Map<string, Uint8Array>();
  private waiters: { pred: (e: AnyServerEvent) => boolean; resolve: (e: AnyServerEvent) => void }[] = [];

  constructor(name: string) {
    this.ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
    this.ws.on('message', (data, isBinary) => {
      if (isBinary) {
        const buf = data as Buffer;
        const f = decodeFrame(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength))!;
        (f.type === Frame.Sync ? this.syncs : this.chunks).set(`${f.cx},${f.cz}`, f.data.slice());
        return;
      }
      const ev = JSON.parse(String(data)) as AnyServerEvent;
      this.events.push(ev);
      this.waiters = this.waiters.filter((w) => {
        if (w.pred(ev)) {
          w.resolve(ev);
          return false;
        }
        return true;
      });
    });
    this.ready = new Promise<void>((resolve) => this.ws.on('open', () => resolve())).then(() => this.send({ t: 'hello', version: PROTOCOL_VERSION, name }));
  }
  ready: Promise<void>;

  send(msg: object): void {
    this.ws.send(JSON.stringify(msg));
  }

  wait<T extends AnyServerEvent['t']>(t: T, pred: (e: Extract<AnyServerEvent, { t: T }>) => boolean = () => true, ms = 8000): Promise<Extract<AnyServerEvent, { t: T }>> {
    const hit = this.events.find((e) => e.t === t && pred(e as Extract<AnyServerEvent, { t: T }>));
    if (hit) return Promise.resolve(hit as Extract<AnyServerEvent, { t: T }>);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout: ${t}`)), ms);
      this.waiters.push({
        pred: (e) => e.t === t && pred(e as Extract<AnyServerEvent, { t: T }>),
        resolve: (e) => {
          clearTimeout(timer);
          resolve(e as Extract<AnyServerEvent, { t: T }>);
        },
      });
    });
  }

  async waitFor(cond: () => boolean, ms = 8000): Promise<void> {
    const t0 = Date.now();
    while (!cond()) {
      if (Date.now() - t0 > ms) throw new Error('Timeout (Bedingung)');
      await new Promise((r) => setTimeout(r, 25));
    }
  }

  close(): void {
    this.ws.close();
  }
}

async function hostRoom(name = 'Host', uploads: [number, number, Uint8Array][] = [], extra: object = {}): Promise<{ host: Client; code: string }> {
  const host = new Client(name);
  await host.ready;
  host.send({ t: 'createRoom', seed: 4242, time: 1000, mode: 'creative', worldName: 'Testwelt', spawn: { x: 0.5, y: 80, z: 0.5 }, genVersion: GENERATOR_VERSION, ...extra });
  const created = await host.wait('roomCreated');
  for (const [cx, cz, data] of uploads) host.ws.send(encodeFrame(Frame.Upload, cx, cz, data));
  host.send({ t: 'uploadDone' });
  await host.wait('joined');
  return { host, code: created.code };
}

describe('Multiplayer-Räume', () => {
  it('Raum erstellen und per Code beitreten, beide bekommen Chunks', async () => {
    const { host, code } = await hostRoom();
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    const guest = new Client('Gast');
    await guest.ready;
    guest.send({ t: 'joinRoom', code: code.toLowerCase() });
    const joined = await guest.wait('joined');
    expect(joined.seed).toBe(4242);
    expect(joined.host).toBe(false);
    await guest.waitFor(() => guest.chunks.has('0,0'));
    await host.waitFor(() => host.chunks.has('0,0'));
    const col = decodeColumnFull(guest.chunks.get('0,0')!);
    expect(col.blocks.some((b) => b !== 0)).toBe(true);
    await host.wait('chat', (e) => !!e.system && e.text.includes('Gast'));
    host.close();
    guest.close();
  });

  it('Gäste erscheinen neben dem Startpunkt auf festem Boden, nie im Hang oder im Baum', async () => {
    // Stufen in x-Richtung, dazu eine Säule genau auf dem ersten Versatz
    const col = new ChunkColumn(0, 0);
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 44; y <= 50 + Math.floor((x - 8) / 2); y++) col.setBlock(x, y, z, STONE);
    for (let y = 48; y < 60; y++) col.setBlock(6, y, 9, STONE);
    const { host, code } = await hostRoom('Host', [[0, 0, encodeColumn(col)]], { mode: 'survival', spawn: { x: 8.5, y: 51, z: 8.5 } });
    // Zwei nacheinander (der Raum fasst zwei): der erste Versatz ist frei, der zweite steckt in der Säule
    for (const name of ['Eins', 'Zwei']) {
      const g = new Client(name);
      await g.ready;
      g.send({ t: 'joinRoom', code });
      const { position: q } = await g.wait('joined');
      const [x, y, z] = [Math.floor(q.x), q.y, Math.floor(q.z)];
      expect(col.getBlock(x, y - 1, z), name).toBe(STONE);
      expect([col.getBlock(x, y, z), col.getBlock(x, y + 1, z)], name).toEqual([0, 0]);
      expect(Math.hypot(q.x - 8.5, q.z - 8.5), name).toBeGreaterThan(1);
      g.close();
      await host.waitFor(() => server.rooms.get(code)!.playerCount === 1);
    }
    host.close();
  });

  it('falscher Code wird abgelehnt, voller Raum ebenso', async () => {
    const { host, code } = await hostRoom();
    const bad = new Client('X');
    await bad.ready;
    bad.send({ t: 'joinRoom', code: 'ZZZZZZ' });
    expect((await bad.wait('error')).code).toBe('not_found');
    const g1 = new Client('G1');
    await g1.ready;
    g1.send({ t: 'joinRoom', code });
    await g1.wait('joined');
    const g2 = new Client('G2');
    await g2.ready;
    g2.send({ t: 'joinRoom', code });
    expect((await g2.wait('error')).code).toBe('full');
    for (const c of [host, bad, g1, g2]) c.close();
  });

  it('Blockänderungen und Positionen werden synchronisiert, Chat kommt an', async () => {
    const { host, code } = await hostRoom();
    const guest = new Client('Gast');
    await guest.ready;
    guest.send({ t: 'joinRoom', code });
    await guest.wait('joined');
    await guest.waitFor(() => guest.chunks.has('0,0'));
    await host.waitFor(() => host.chunks.has('0,0'));
    await new Promise((r) => setTimeout(r, 300));
    host.send({ t: 'playerState', x: 0.5, y: 80, z: 0.5, yaw: 0, pitch: 0, inWater: false, eyesInWater: false, sprinting: false, jumped: false, landedFrom: 0 });
    host.send({ t: 'setBlock', seq: 1, x: 1, y: 82, z: 1, id: BRICKS });
    await guest.wait('blockChanged', (e) => e.x === 1 && e.y === 82 && e.z === 1 && e.id === BRICKS);
    guest.send({ t: 'playerState', x: 3.5, y: 80, z: 2.5, yaw: 1, pitch: 0, inWater: false, eyesInWater: false, sprinting: false, jumped: false, landedFrom: 0 });
    const players = await host.wait('players', (e) => e.list.some((p) => p.name === 'Gast' && Math.abs(p.x - 3.5) < 0.01));
    expect(players.list).toHaveLength(2);
    guest.send({ t: 'chat', text: 'Hallo zusammen!' });
    expect((await host.wait('chat', (e) => e.from === 'Gast')).text).toBe('Hallo zusammen!');
    host.close();
    guest.close();
  });

  it('nur der Host darf den Spielmodus ändern; unplausible Sprünge werden zurückgesetzt', async () => {
    const { host, code } = await hostRoom();
    const guest = new Client('Gast');
    await guest.ready;
    guest.send({ t: 'joinRoom', code });
    await guest.wait('joined');
    guest.send({ t: 'setMode', mode: 'survival' });
    await new Promise((r) => setTimeout(r, 200));
    const room = server.rooms.get(code)!;
    expect(room.sim.getPlayer(2)!.mode).toBe('creative');
    guest.send({ t: 'playerState', x: 5000, y: 80, z: 0, yaw: 0, pitch: 0, inWater: false, eyesInWater: false, sprinting: false, jumped: false, landedFrom: 0 });
    await guest.wait('teleport');
    expect(room.sim.getPlayer(2)!.x).toBeLessThan(100);
    host.close();
    guest.close();
  });

  it('Host-Welt: hochgeladene Chunks werden genutzt, Änderungen kommen beim Verlassen zurück', async () => {
    const col = new ChunkColumn(0, 0);
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) col.setBlock(x, 50, z, STONE);
    const { host, code } = await hostRoom('Host', [[0, 0, encodeColumn(col)]]);
    await host.waitFor(() => host.chunks.has('0,0'));
    const got = decodeColumnFull(host.chunks.get('0,0')!);
    expect(got.blocks[(50 << 8) | 0]).toBe(STONE);
    expect(got.blocks[(51 << 8) | 0]).toBe(AIR); // keine generierte Landschaft, sondern die hochgeladene Spalte
    host.send({ t: 'playerState', x: 0.5, y: 51, z: 0.5, yaw: 0, pitch: 0, inWater: false, eyesInWater: false, sprinting: false, jumped: false, landedFrom: 0 });
    host.send({ t: 'setBlock', seq: 1, x: 2, y: 51, z: 2, id: BRICKS });
    await host.wait('blockChanged', (e) => e.id === BRICKS);
    host.send({ t: 'leave' });
    const done = await host.wait('syncDone');
    expect(done.count).toBeGreaterThanOrEqual(1);
    const synced = decodeColumnFull(host.syncs.get('0,0')!);
    expect(synced.blocks[(51 << 8) | (2 << 4) | 2]).toBe(BRICKS);
    await host.wait('hostState');
    expect(server.rooms.get(code)?.closed ?? true).toBe(true);
    host.close();
  });

  it('Kreaturen: beide sehen dieselben, Angriff wirkt, Tiere kommen zum Host zurück', async () => {
    const col = new ChunkColumn(0, 0);
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) col.setBlock(x, 50, z, STONE);
    const { host, code } = await hostRoom('Host', [[0, 0, encodeColumn(col)]], {
      mode: 'survival',
      spawn: { x: 8.5, y: 51, z: 8.5 },
      rules: { difficulty: 0 },
      mobs: [
        { type: 'hornrind', x: 7.5, y: 51, z: 8.5, yaw: 0, health: 14, age: 0, variant: 0, seed: 5 },
        { type: 'grunzel', x: 12.5, y: 51, z: 12.5, yaw: 0, health: 10, age: 0, variant: 0, seed: 6 },
      ],
      items: [{ item: { id: BRICKS, count: 3 }, x: 2.5, y: 51, z: 2.5, age: 0 }],
    });
    const guest = new Client('Gast');
    await guest.ready;
    guest.send({ t: 'joinRoom', code });
    const joined = await guest.wait('joined');
    expect(joined.rules.difficulty).toBe(0);
    expect(joined.genVersion).toBe(GENERATOR_VERSION);
    const room = server.rooms.get(code)!;
    room.sim.mobs.spawning = false;
    const a = await host.wait('mobs', (e) => e.list.length >= 2);
    const b = await guest.wait('mobs', (e) => e.list.length >= 2);
    const ids = (l: typeof a.list) => l.map((m) => m[0]).sort();
    expect(ids(a.list)).toEqual(ids(b.list));
    await guest.wait('items', (e) => e.list.some((i) => i.item.id === BRICKS));

    // Der Gast greift das Hornrind an: Schaden und Rückstoss passieren auf dem Server
    const cow = [...room.sim.mobs.list.values()].find((m) => m.def.key === 'hornrind')!;
    const p = room.sim.getPlayer(2)!;
    [cow.x, cow.z] = [p.x + 1.5, p.z];
    guest.send({ t: 'attack', mob: cow.id });
    await guest.waitFor(() => cow.health < 14);
    // Zu weit entfernte Ziele zählen nicht
    const pig = [...room.sim.mobs.list.values()].find((m) => m.def.key === 'grunzel')!;
    [pig.x, pig.z] = [p.x + 9, p.z];
    guest.send({ t: 'attack', mob: pig.id });
    await new Promise((r) => setTimeout(r, 200));
    expect(pig.health).toBe(10);

    host.send({ t: 'leave' });
    const state = await host.wait('hostState');
    // Vor dem Abschalten können schon einzelne Tiere von selbst erschienen sein
    expect(state.mobs?.map((m) => m.type)).toEqual(expect.arrayContaining(['grunzel', 'hornrind']));
    expect(state.items?.some((i) => i.item.id === BRICKS)).toBe(true);
    expect(state.rules?.difficulty).toBe(0);
    host.close();
    guest.close();
  });

  it('Auftrag und Lore: annehmen, einsteigen und mitfahren über das Netz', async () => {
    const col = new ChunkColumn(0, 0);
    for (let x = 0; x < 16; x++)
      for (let z = 0; z < 16; z++) {
        col.setBlock(x, 50, z, STONE);
        if (z === 8) col.setBlock(x, 51, z, RAIL[1]);
      }
    const { host, code } = await hostRoom('Host', [[0, 0, encodeColumn(col)]], {
      mode: 'survival',
      spawn: { x: 8.5, y: 51, z: 10.5 },
      mobs: [
        { type: 'siedler', x: 7.5, y: 51, z: 11.5, yaw: 0, health: 20, seed: 5, profession: 0, home: [7, 51, 11] },
        { type: 'lore', x: 6.5, y: 51.1, z: 8.5, yaw: 0, health: 5 },
      ],
    });
    const room = server.rooms.get(code)!;
    room.sim.mobs.spawning = false;
    const mob = (key: string) => [...room.sim.mobs.list.values()].find((m) => m.def.key === key)!;
    host.send({ t: 'useMob', mob: mob('siedler').id });
    const w = await host.wait('window', (e) => e.window?.kind === 'trade');
    expect(w.window!.order?.state).toBe('offen');
    host.send({ t: 'order', act: 'accept' });
    await host.wait('player', (e) => e.state.orders.length === 1);
    host.send({ t: 'closeWindow' });
    host.send({ t: 'useMob', mob: mob('lore').id });
    const ride = await host.wait('ride');
    expect(ride.cart).toBe(true);
    const x0 = mob('lore').x;
    for (let i = 0; i < 30; i++) {
      const m = mob('lore');
      host.send({ t: 'playerState', x: m.x, y: m.y + 0.12, z: m.z, yaw: -Math.PI / 2, pitch: 0, inWater: false, eyesInWater: false, sprinting: false, jumped: false, landedFrom: 0, drive: 1 });
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(mob('lore').x).toBeGreaterThan(x0 + 1.5);
    host.close();
  });

  it('herumliegende Items sieht auch, wer später beitritt oder erst hinläuft', async () => {
    const col = new ChunkColumn(0, 0);
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) col.setBlock(x, 50, z, STONE);
    const { host, code } = await hostRoom('Host', [[0, 0, encodeColumn(col)]], { mode: 'survival', spawn: { x: 8.5, y: 51, z: 8.5 }, items: [{ item: { id: BRICKS, count: 3 }, x: 2.5, y: 51, z: 2.5, age: 0 }] });
    const room = server.rooms.get(code)!;
    room.sim.mobs.spawning = false;
    await host.wait('items', (e) => e.list.some((i) => i.item.id === BRICKS));
    await host.waitFor(() => [...room.sim.items.values()].every((e) => e.onGround && e.vx === 0));
    await new Promise((r) => setTimeout(r, 1500)); // liegt längst still
    const guest = new Client('Gast');
    await guest.ready;
    guest.send({ t: 'joinRoom', code });
    await guest.wait('items', (e) => e.list.some((i) => i.item.id === BRICKS), 3000);
    // Weggehen: verschwindet; wiederkommen: ist wieder da
    const p = room.sim.getPlayer(2)!;
    p.x += 200;
    await guest.waitFor(() => (guest.events.filter((e) => e.t === 'items').at(-1) as { list: unknown[] }).list.length === 0, 3000);
    p.x -= 200;
    await guest.waitFor(() => (guest.events.filter((e) => e.t === 'items').at(-1) as { list: unknown[] }).list.length === 1, 3000);
    guest.close();
    host.close();
  });

  it('Zwei Personen teilen sich einen Kahn, beim Trennen wird der Platz frei', async () => {
    const col = new ChunkColumn(0, 0);
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) col.setBlock(x, 50, z, STONE);
    const { host, code } = await hostRoom('Host', [[0, 0, encodeColumn(col)]], { mode: 'survival', spawn: { x: 8.5, y: 51, z: 8.5 }, mobs: [{ type: 'kahn', x: 9.5, y: 51, z: 8.5, yaw: 0, health: 5 }] });
    const guest = new Client('Gast');
    await guest.ready;
    guest.send({ t: 'joinRoom', code });
    await guest.wait('joined');
    const room = server.rooms.get(code)!;
    room.sim.mobs.spawning = false;
    const boat = [...room.sim.mobs.list.values()].find((m) => m.def.key === 'kahn')!;
    host.send({ t: 'useMob', mob: boat.id });
    await host.wait('ride', (e) => e.mob === boat.id && e.seat === 0);
    guest.send({ t: 'useMob', mob: boat.id });
    await guest.wait('ride', (e) => e.mob === boat.id && e.seat === 1);
    // Der Host rudert, der Gast sieht ihn im Kahn sitzen
    const step = { t: 'playerState', yaw: 0, pitch: 0, inWater: false, eyesInWater: false, sprinting: false, jumped: false, landedFrom: 0 };
    host.send({ ...step, x: 9.5, y: 51.1, z: 8, ride: [9.5, 51, 7.9, 0.3] });
    await guest.waitFor(() => Math.abs(boat.z - 7.9) < 0.01);
    await guest.wait('players', (e) => e.list.some((p) => p.name === 'Host' && p.ride === boat.id && p.seat === 0));
    // Der Gast sitzt hinten und kann nicht steuern
    guest.send({ ...step, x: 9.5, y: 51.1, z: 8.4, ride: [9.5, 51, 3, 0] });
    await new Promise((r) => setTimeout(r, 200));
    expect(boat.z).toBeCloseTo(7.9, 1);
    guest.close();
    await host.waitFor(() => !boat.riders[1]);
    host.send({ t: 'dismount' });
    await host.wait('ride', (e) => e.mob === 0);
    host.close();
  });

  it('Welten behalten im Mehrspieler ihren Generator, unbekannte Versionen werden abgelehnt', async () => {
    for (const v of [2, 3, 4]) {
      const { host, code } = await hostRoom('Host', [], { genVersion: v });
      const j = await host.wait('joined');
      expect(j.genVersion).toBe(v);
      const room = server.rooms.get(code)!;
      expect(room.sim.generator?.version).toBe(v);
      room.close('Test');
      host.close();
      await host.waitFor(() => !server.rooms.get(code));
    }
    const c = new Client('Neu');
    await c.ready;
    c.send({ t: 'createRoom', seed: 1, time: 0, mode: 'survival', worldName: 'X', spawn: { x: 0, y: 80, z: 0 }, genVersion: 99 });
    expect((await c.wait('error')).message).toContain('Spielversion');
    c.close();
  });

  it('Tafel und Moosfuchs: Text kommt beim Gast an, der Fuchs folgt nur seiner Bezugsperson', async () => {
    const col = new ChunkColumn(0, 0);
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) col.setBlock(x, 50, z, STONE);
    col.setBlock(8, 51, 6, SIGN[2]);
    const { host, code } = await hostRoom('Host', [[0, 0, encodeColumn(col)]], { mode: 'survival', spawn: { x: 8.5, y: 51, z: 8.5 }, mobs: [{ type: 'moosfuchs', x: 9.5, y: 51, z: 8.5, yaw: 0, health: 20, variant: 1, sit: true }] });
    const room = server.rooms.get(code)!;
    room.sim.mobs.spawning = false;
    // Allein im Raum: der gezähmte Fuchs erkennt den Host wieder
    const fox = [...room.sim.mobs.list.values()].find((m) => m.def.key === 'moosfuchs')!;
    await host.waitFor(() => room.world.hasColumn(0, 0) && fox.owner === 1);
    expect([fox.variant, fox.sitting]).toEqual([1, true]);
    const guest = new Client('Gast');
    await guest.ready;
    guest.send({ t: 'joinRoom', code });
    await guest.wait('joined');
    host.send({ t: 'setText', x: 8, y: 51, z: 6, lines: ['Willkommen'] });
    const text = await guest.wait('text');
    expect(text.lines[0]).toBe('Willkommen');
    guest.send({ t: 'useMob', mob: fox.id });
    await guest.wait('notice', (e) => e.text.includes('jemand anderem'));
    expect([fox.owner, fox.sitting]).toEqual([1, true]);
    host.send({ t: 'useMob', mob: fox.id });
    await host.waitFor(() => !fox.sitting);
    guest.close();
    host.close();
  });

  it('Sternenrand im Mehrspieler: ein Gast reist hin, bekommt dort seine Spalten, der Host bleibt daheim', async () => {
    const { host, code } = await hostRoom('Host', [], { mode: 'survival' });
    const guest = new Client('Gast');
    await guest.ready;
    guest.send({ t: 'joinRoom', code });
    await guest.wait('joined');
    const room = server.rooms.get(code)!;
    room.sim.mobs.spawning = false;
    const p = room.sim.getPlayer(2)!;
    const home = [p.x, p.y, p.z];
    room.sim.rim.travel(p);
    const e = await guest.wait('travel');
    expect(e.x).toBe(RIM_ARRIVAL.x);
    const key = `${Math.floor(e.x) >> 4},${Math.floor(e.z) >> 4}`;
    await guest.waitFor(() => guest.chunks.has(key));
    expect(host.chunks.has(key)).toBe(false);
    // Was dort gebaut wird, bekommt der Host zum Speichern
    room.sim.setBlock(Math.floor(e.x) + 1, 102, Math.floor(e.z), BRICKS);
    room.sim.rim.travel(p);
    expect([p.x, p.y, p.z]).toEqual(home);
    guest.close();
    host.send({ t: 'leave' });
    await host.wait('syncDone');
    expect(host.syncs.has(key)).toBe(true);
    host.close();
  });

  it('Bauplan im Mehrspieler: der Server prüft ihn und baut, beide sehen das Ergebnis', async () => {
    const col = new ChunkColumn(0, 0);
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) col.setBlock(x, 50, z, STONE);
    const { host, code } = await hostRoom('Host', [[0, 0, encodeColumn(col)]], { mode: 'creative', spawn: { x: 3.5, y: 51, z: 3.5 } });
    const guest = new Client('Gast');
    await guest.ready;
    guest.send({ t: 'joinRoom', code });
    await guest.wait('joined');
    const room = server.rooms.get(code)!;
    await guest.waitFor(() => room.world.hasColumn(0, 0));
    const text = encodeBlueprint({ name: 'Mauer', w: 3, h: 2, d: 1, cells: new Uint16Array(6).fill(BRICKS) })!;
    guest.send({ t: 'build', plan: text.replace('bc:ziegel"', 'bc:urgestein"'), x: 8, y: 51, z: 8, rot: 0 });
    await guest.wait('notice', (e) => e.text.includes('unerlaubte'));
    await new Promise((r) => setTimeout(r, 1100));
    guest.send({ t: 'build', plan: text, x: 8, y: 51, z: 8, rot: 1 });
    await host.wait('blockChanged', (e) => e.x === 8 && e.y === 52 && e.z === 10 && e.id === BRICKS);
    await guest.wait('build', (e) => e.end && e.done === 6);
    guest.close();
    host.close();
  });

  it('Regeln ändert nur der Host; Unsinn in Nachrichten bringt den Raum nicht aus dem Takt', async () => {
    const { host, code } = await hostRoom('Host', [], { rules: { difficulty: 99, blastBlocks: 'ja' }, mobs: [{ type: 'quatsch' }, null, 7], items: [null, { item: { id: -4 } }] });
    const guest = new Client('Gast');
    await guest.ready;
    guest.send({ t: 'joinRoom', code });
    await guest.wait('joined');
    const room = server.rooms.get(code)!;
    expect([0, 1, 2, 3]).toContain(room.sim.rules.difficulty);
    guest.send({ t: 'setRules', rules: { difficulty: 0 } });
    host.send({ t: 'setRules', rules: { difficulty: 3 } });
    await guest.wait('rules', (e) => e.rules.difficulty === 3);
    for (const bad of [
      { t: 'attack' },
      { t: 'attack', mob: 'x' },
      { t: 'useItem' },
      { t: 'useItem', hit: { x: NaN } },
      { t: 'placeBlock', x: 1.5, y: null, z: 0, id: 99999, hit: 5 },
      { t: 'trade', index: -1 },
      { t: 'runeChoose', index: {} },
      { t: 'recipe', index: 1e9 },
      { t: 'windowClick', slot: -5, button: 9 },
      { t: 'releaseBow' },
      { t: 'throwItem' },
      { t: 'playerState', x: 'a' },
      { t: 'setRules', rules: null },
    ])
      guest.send(bad);
    guest.send({ t: 'chat', text: 'noch da' });
    await host.wait('chat', (e) => e.text === 'noch da');
    const before = room.sim.tickCount;
    await new Promise((r) => setTimeout(r, 300));
    expect(room.sim.tickCount).toBeGreaterThan(before);
    expect(Number.isFinite(room.sim.getPlayer(2)!.x)).toBe(true);
    host.close();
    guest.close();
  });

  it('alte Spielversion wird mit verständlicher Meldung abgewiesen', async () => {
    const c = new Client('Alt');
    await c.ready;
    c.send({ t: 'hello', version: PROTOCOL_VERSION - 1, name: 'Alt' });
    const e = await c.wait('error');
    expect(e.code).toBe('version');
    expect(e.message).toContain('neu laden');
    c.close();
  });

  it('maximale Anzahl Räume wird eingehalten', async () => {
    const a = await hostRoom('A');
    const b = await hostRoom('B');
    const c = new Client('C');
    await c.ready;
    c.send({ t: 'createRoom', seed: 1, time: 0, mode: 'creative', worldName: 'W', spawn: { x: 0, y: 80, z: 0 }, genVersion: GENERATOR_VERSION });
    expect((await c.wait('error')).code).toBe('too_many_rooms');
    for (const x of [a.host, b.host, c]) x.close();
  });
});

describe('Rate-Limit', () => {
  it('sperrt nach zu vielen Versuchen pro Minute', () => {
    const rl = new RateLimiter(3, 60_000);
    expect([1, 2, 3].map(() => rl.allow('1.2.3.4', 1000))).toEqual([true, true, true]);
    expect(rl.allow('1.2.3.4', 2000)).toBe(false);
    expect(rl.allow('5.6.7.8', 2000)).toBe(true);
    expect(rl.allow('1.2.3.4', 62_000)).toBe(true);
  });
});
