/** Gemeinsame Kollisions-Bewegung für Spieler, Kreaturen, Items und fallende Blöcke. */
import { collisionBoxes } from '../world/shapes';
import type { World } from '../world/World';
import { AABB } from './aabb';

/** Alle Kollisionsquader, die `area` berühren könnten (Zäune ragen einen halben Block nach oben). */
export function solidBoxes(world: World, area: AABB): AABB[] {
  const out: AABB[] = [];
  const minX = Math.floor(area.minX);
  const maxX = Math.floor(area.maxX);
  const minY = Math.floor(area.minY) - 1;
  const maxY = Math.floor(area.maxY);
  const minZ = Math.floor(area.minZ);
  const maxZ = Math.floor(area.maxZ);
  const get = (x: number, y: number, z: number): number => world.getBlockOrUnloaded(x, y, z);
  for (let y = minY; y <= maxY; y++)
    for (let z = minZ; z <= maxZ; z++)
      for (let x = minX; x <= maxX; x++) {
        const id = get(x, y, z);
        if (id === 0) continue;
        const boxes = collisionBoxes(id, get, x, y, z);
        for (const b of boxes) {
          if (y === minY && b[4] <= 16) continue;
          out.push(new AABB(x + b[0] / 16, y + b[1] / 16, z + b[2] / 16, x + b[3] / 16, y + b[4] / 16, z + b[5] / 16));
        }
      }
  return out;
}

export function collides(world: World, box: AABB): boolean {
  for (const b of solidBoxes(world, box)) if (b.intersects(box)) return true;
  return false;
}

export interface MoveResult {
  box: AABB;
  dx: number;
  dy: number;
  dz: number;
  hitX: boolean;
  hitY: boolean;
  hitZ: boolean;
  onGround: boolean;
}

function sweep(box: AABB, boxes: AABB[], dx: number, dy: number, dz: number): { box: AABB; dx: number; dy: number; dz: number } {
  for (const b of boxes) dy = box.clipY(b, dy);
  box = box.offset(0, dy, 0);
  for (const b of boxes) dx = box.clipX(b, dx);
  box = box.offset(dx, 0, 0);
  for (const b of boxes) dz = box.clipZ(b, dz);
  box = box.offset(0, 0, dz);
  return { box, dx, dy, dz };
}

/** Bewegt `box` mit Kollision (Y, X, Z). `step` = Höhe, die automatisch erklommen wird (nur am Boden). */
export function moveBox(world: World, box: AABB, dx: number, dy: number, dz: number, step = 0, grounded = false): MoveResult {
  const area = box.expandTowards(dx, dy, dz);
  let boxes = solidBoxes(world, area);
  const r = sweep(box, boxes, dx, dy, dz);
  let out = r;
  const hitY = r.dy !== dy;
  const onGround = hitY && dy < 0;
  if (step > 0 && (grounded || onGround) && (r.dx !== dx || r.dz !== dz)) {
    // Stufe versuchen: hoch, seitwärts, wieder runter
    boxes = solidBoxes(world, box.expandTowards(dx, step, dz));
    let up = step;
    for (const b of boxes) up = box.clipY(b, up);
    let sb = box.offset(0, up, 0);
    let sx = dx;
    let sz = dz;
    for (const b of boxes) sx = sb.clipX(b, sx);
    sb = sb.offset(sx, 0, 0);
    for (const b of boxes) sz = sb.clipZ(b, sz);
    sb = sb.offset(0, 0, sz);
    let down = -up;
    for (const b of boxes) down = sb.clipY(b, down);
    sb = sb.offset(0, down, 0);
    if (sx * sx + sz * sz > r.dx * r.dx + r.dz * r.dz + 1e-9) out = { box: sb, dx: sx, dy: up + down, dz: sz };
  }
  return { ...out, hitX: out.dx !== dx, hitY, hitZ: out.dz !== dz, onGround: onGround || (out !== r) };
}
