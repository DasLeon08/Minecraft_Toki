/// <reference lib="webworker" />
/**
 * Welt-Worker: Generierung, Spaltenlicht und Meshing. Hält keinen Weltzustand,
 * bekommt Eingaben als Transferables und gibt Ergebnisse als Transferables zurück.
 */
import { columnKeyX, columnKeyZ, computeColumnLight, createGenerator, meshSection, sectionKeyColumn, tintMap, type TintMap, type WorldGenerator } from '@blockcraft/shared';
import type { WorkerRequest, WorkerResponse } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

let gen: WorldGenerator | null = null;
/** Gras- und Laubfarben je Spalte, zwischengespeichert. */
const tintCache = new Map<number, TintMap>();

function tints(ck: number): TintMap | undefined {
  if (!gen) return undefined;
  let t = tintCache.get(ck);
  if (!t) {
    t = tintMap(gen, columnKeyX(ck), columnKeyZ(ck));
    if (tintCache.size > 1500) tintCache.delete(tintCache.keys().next().value!);
    tintCache.set(ck, t);
  }
  return t;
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
      tintCache.clear();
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
      const data = meshSection(msg.blocks, msg.light, tints(sectionKeyColumn(msg.key)));
      const transfer: Transferable[] = [msg.blocks.buffer, msg.light.buffer];
      for (const l of [data.opaque, data.cutout, data.translucent]) {
        if (l) transfer.push(l.pos.buffer, l.uvl.buffer, l.light.buffer, l.index.buffer);
      }
      post({ op: 'mesh', key: msg.key, data, blocks: msg.blocks, light: msg.light, ms: performance.now() - t0 }, transfer);
      break;
    }
  }
};
