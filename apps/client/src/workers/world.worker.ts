/// <reference lib="webworker" />
/**
 * Welt-Worker: Generierung, Spaltenlicht und Meshing. Hält keinen Weltzustand,
 * bekommt Eingaben als Transferables und gibt Ergebnisse als Transferables zurück.
 */
import { columnKeyX, columnKeyZ, computeColumnLight, createGenerator, hashInts, meshSection, sectionKeyColumn, type WorldGenerator } from '@blockcraft/shared';
import type { WorkerRequest, WorkerResponse } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

let gen: WorldGenerator | null = null;
/** Biom je Säule (für Gras- und Laubfarben), nach Spalte zwischengespeichert. */
const biomeCache = new Map<number, Uint8Array>();

function biomes(ck: number): Uint8Array | undefined {
  if (!gen) return undefined;
  let b = biomeCache.get(ck);
  if (!b) {
    b = new Uint8Array(256);
    const x0 = columnKeyX(ck) * 16;
    const z0 = columnKeyZ(ck) * 16;
    for (let z = 0; z < 16; z++)
      for (let x = 0; x < 16; x++) {
        // Leicht verwürfelt abtasten: Biomgrenzen fransen in Pixeln aus statt hart zu wechseln
        const h = hashInts(x0 + x, z0 + z, 77);
        b[z * 16 + x] = gen.sample(x0 + x + (h % 9) - 4, z0 + z + ((h >>> 8) % 9) - 4).biome;
      }
    if (biomeCache.size > 1500) biomeCache.delete(biomeCache.keys().next().value!);
    biomeCache.set(ck, b);
  }
  return b;
}

function post(msg: WorkerResponse, transfer: Transferable[]): void {
  self.postMessage(msg, transfer);
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  const t0 = performance.now();
  switch (msg.op) {
    case 'init':
      gen = createGenerator(msg.seed, msg.genVersion);
      biomeCache.clear();
      post({ op: 'init' }, []);
      break;
    case 'gen': {
      if (!gen) throw new Error('Worker nicht initialisiert');
      const blocks = gen.generateColumn(msg.cx, msg.cz);
      const light = computeColumnLight(blocks);
      post({ op: 'column', cx: msg.cx, cz: msg.cz, blocks, light, ms: performance.now() - t0 }, [blocks.buffer, light.buffer]);
      break;
    }
    case 'light': {
      const light = computeColumnLight(msg.blocks);
      post(
        { op: 'column', cx: msg.cx, cz: msg.cz, blocks: msg.blocks, light, ms: performance.now() - t0 },
        [msg.blocks.buffer, light.buffer],
      );
      break;
    }
    case 'mesh': {
      const data = meshSection(msg.blocks, msg.light, biomes(sectionKeyColumn(msg.key)));
      const transfer: Transferable[] = [msg.blocks.buffer, msg.light.buffer];
      for (const l of [data.opaque, data.cutout, data.translucent]) {
        if (l) transfer.push(l.pos.buffer, l.uvl.buffer, l.light.buffer, l.index.buffer);
      }
      post({ op: 'mesh', key: msg.key, data, blocks: msg.blocks, light: msg.light, ms: performance.now() - t0 }, transfer);
      break;
    }
  }
};
