/**
 * Unterschied einer Spalte zur frisch erzeugten Landschaft – sehr klein, weil Spieler meist nur wenige
 * Blöcke verändern. Grundlage für die Welt-Sicherung, die auf andere Geräte mitkommt.
 *
 * Aufbau (Varints, unkomprimiert – erst das ganze Paket wird gepackt):
 *   Anzahl Läufe, dann je Lauf: Abstand zum Ende des vorigen Laufs, Länge, Block-ID
 *   Rest: JSON der Block-Entities (leer = keine)
 */
import { strFromU8, strToU8 } from 'fflate';
import { COLUMN_VOLUME } from '../constants';
import { isValidBlock } from '../registry/blocks';
import type { BlockEntityData } from '../sim/blockEntities';

class Writer {
  private buf = new Uint8Array(256);
  private n = 0;
  private need(k: number): void {
    if (this.n + k <= this.buf.length) return;
    const next = new Uint8Array(Math.max(this.buf.length * 2, this.n + k));
    next.set(this.buf);
    this.buf = next;
  }
  varint(v: number): void {
    this.need(5);
    while (v > 127) {
      this.buf[this.n++] = (v & 127) | 128;
      v >>>= 7;
    }
    this.buf[this.n++] = v;
  }
  bytes(b: Uint8Array): void {
    this.need(b.length);
    this.buf.set(b, this.n);
    this.n += b.length;
  }
  done(): Uint8Array {
    return this.buf.slice(0, this.n);
  }
}

class Reader {
  pos = 0;
  constructor(private readonly buf: Uint8Array) {}
  varint(): number {
    let v = 0;
    for (let s = 0; s < 35; s += 7) {
      if (this.pos >= this.buf.length) throw new Error('Unterschied unvollständig');
      const b = this.buf[this.pos++];
      v |= (b & 127) << s;
      if (b < 128) return v >>> 0;
    }
    throw new Error('Ungültige Zahl im Unterschied');
  }
  rest(): Uint8Array {
    return this.buf.subarray(this.pos);
  }
}

export function encodeDiff(base: Uint16Array, now: Uint16Array, entities: BlockEntityData[] = []): Uint8Array {
  const runs: number[] = [];
  let last = 0;
  for (let i = 0; i < COLUMN_VOLUME; ) {
    if (base[i] === now[i]) {
      i++;
      continue;
    }
    const id = now[i];
    let j = i + 1;
    while (j < COLUMN_VOLUME && now[j] === id && base[j] !== id) j++;
    runs.push(i - last, j - i, id);
    last = j;
    i = j;
  }
  const w = new Writer();
  w.varint(runs.length / 3);
  for (const r of runs) w.varint(r);
  if (entities.length) w.bytes(strToU8(JSON.stringify(entities)));
  return w.done();
}

/** Trägt den Unterschied in die erzeugte Spalte ein (verändert `blocks`) und gibt die Block-Entities zurück. */
export function applyDiff(blocks: Uint16Array, diff: Uint8Array): BlockEntityData[] {
  const r = new Reader(diff);
  const n = r.varint();
  let at = 0;
  for (let k = 0; k < n; k++) {
    at += r.varint();
    const len = r.varint();
    const id = r.varint();
    if (at + len > COLUMN_VOLUME) throw new Error('Unterschied ausserhalb der Spalte');
    if (isValidBlock(id)) blocks.fill(id, at, at + len);
    at += len;
  }
  const rest = r.rest();
  if (!rest.length) return [];
  try {
    const list = JSON.parse(strFromU8(rest)) as BlockEntityData[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
