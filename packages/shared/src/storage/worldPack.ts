/**
 * Eine ganze Welt als kurzer Text: Kopf (JSON) und die Unterschiede aller veränderten Spalten,
 * zusammen gepackt und als Base64 geschrieben. Passt so in `localStorage` und in Tokis Sicherung.
 */
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';

export interface PackedColumn {
  cx: number;
  cz: number;
  diff: Uint8Array;
}

const MAGIC = 0x57; // «W»
const VERSION = 1;
/** Mehr entpacken wir nie (Schutz vor kaputten oder bösartigen Daten). */
const MAX_RAW = 64 * 1024 * 1024;

export function packWorld(head: unknown, columns: PackedColumn[]): string {
  const json = strToU8(JSON.stringify(head));
  let size = 2 + 4 + json.length + 4;
  for (const c of columns) size += 12 + c.diff.length;
  const raw = new Uint8Array(size);
  const v = new DataView(raw.buffer);
  raw[0] = MAGIC;
  raw[1] = VERSION;
  v.setUint32(2, json.length, true);
  raw.set(json, 6);
  let o = 6 + json.length;
  v.setUint32(o, columns.length, true);
  o += 4;
  for (const c of columns) {
    v.setInt32(o, c.cx, true);
    v.setInt32(o + 4, c.cz, true);
    v.setUint32(o + 8, c.diff.length, true);
    raw.set(c.diff, o + 12);
    o += 12 + c.diff.length;
  }
  return toBase64(deflateSync(raw, { level: 9 }));
}

export function unpackWorld<T>(text: string): { head: T; columns: PackedColumn[] } {
  const packed = fromBase64(text);
  const raw = inflateSync(packed);
  if (raw.length > MAX_RAW || raw[0] !== MAGIC || raw[1] !== VERSION) throw new Error('Unbekanntes Format der Welt-Sicherung');
  const v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const len = v.getUint32(2, true);
  const head = JSON.parse(strFromU8(raw.subarray(6, 6 + len))) as T;
  let o = 6 + len;
  const n = v.getUint32(o, true);
  o += 4;
  const columns: PackedColumn[] = [];
  for (let i = 0; i < n; i++) {
    const size = v.getUint32(o + 8, true);
    if (o + 12 + size > raw.length) throw new Error('Welt-Sicherung unvollständig');
    columns.push({ cx: v.getInt32(o, true), cz: v.getInt32(o + 4, true), diff: raw.slice(o + 12, o + 12 + size) });
    o += 12 + size;
  }
  return { head, columns };
}

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const CODE = new Uint8Array(64);
const BITS = new Int16Array(128).fill(-1);
for (let i = 0; i < 64; i++) {
  CODE[i] = ABC.charCodeAt(i);
  BITS[CODE[i]] = i;
}

/** Eigene Umsetzung statt `btoa`/`atob`: läuft überall gleich (Browser, Worker, Node) und ohne Umweg über Strings. */
export function toBase64(data: Uint8Array): string {
  const out = new Uint8Array(Math.ceil(data.length / 3) * 4);
  let o = 0;
  for (let i = 0; i < data.length; i += 3) {
    const v = (data[i] << 16) | ((data[i + 1] ?? 0) << 8) | (data[i + 2] ?? 0);
    out[o++] = CODE[v >> 18];
    out[o++] = CODE[(v >> 12) & 63];
    out[o++] = i + 1 < data.length ? CODE[(v >> 6) & 63] : 61;
    out[o++] = i + 2 < data.length ? CODE[v & 63] : 61;
  }
  let s = '';
  for (let i = 0; i < out.length; i += 0x4000) s += String.fromCharCode(...out.subarray(i, i + 0x4000));
  return s;
}

export function fromBase64(text: string): Uint8Array {
  let len = text.length;
  while (len > 0 && text.charCodeAt(len - 1) === 61) len--;
  const out = new Uint8Array(Math.floor((len * 3) / 4));
  let o = 0;
  let acc = 0;
  let bits = 0;
  for (let i = 0; i < len; i++) {
    const b = BITS[text.charCodeAt(i) & 127];
    if (b < 0 || text.charCodeAt(i) > 127) throw new Error('Kein gültiges Base64');
    acc = (acc << 6) | b;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 255;
    }
  }
  return out;
}
