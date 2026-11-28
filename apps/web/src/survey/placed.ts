/**
 * Rules for the assets on a survey: where a plant goes, what a tap hits, what is removed with an
 * object, how it turns and moves. A port of the Android app's PlacedObjects. Pure, so it is tested
 * without the DOM.
 */
import { type PlacedObject } from './model';
import { assetById, footprintRadiusM } from './assets';

export interface Snap {
  parentId: string;
  eastM: number;
  northM: number;
  upM: number;
}

function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

/**
 * The planting surface that a plant dropped at (east, north) lands on, or null when none is close
 * enough. The nearest surface wins. Only objects on the ground take plants.
 */
export function snapTarget(objects: readonly PlacedObject[], east: number, north: number): Snap | null {
  let best: Snap | null = null;
  let bestDistance = Number.MAX_VALUE;
  for (const obj of objects) {
    if (obj.parentId !== null) continue;
    const surface = assetById(obj.assetId)?.plantingSurface;
    if (!surface) continue;
    const d = distance(east, north, obj.eastM, obj.northM);
    if (d <= surface.radiusM && d < bestDistance) {
      bestDistance = d;
      best = { parentId: obj.id, eastM: obj.eastM, northM: obj.northM, upM: obj.upM + surface.heightM };
    }
  }
  return best;
}

/**
 * The object a tap at (east, north) lands on, or null. A plant in a pot wins over the pot; otherwise
 * the nearest object wins.
 */
export function hitTest(objects: readonly PlacedObject[], east: number, north: number): PlacedObject | null {
  let best: PlacedObject | null = null;
  let bestKey: [number, number] = [Number.MAX_VALUE, Number.MAX_VALUE];
  for (const obj of objects) {
    const asset = assetById(obj.assetId);
    if (!asset) continue;
    const d = distance(east, north, obj.eastM, obj.northM);
    if (d > footprintRadiusM(asset)) continue;
    const key: [number, number] = [obj.parentId !== null ? 0 : 1, d];
    if (key[0] < bestKey[0] || (key[0] === bestKey[0] && key[1] < bestKey[1])) {
      best = obj;
      bestKey = key;
    }
  }
  return best;
}

/** The ids of everything that sits in `id`, directly or through another object. */
export function descendantIds(objects: readonly PlacedObject[], id: string): Set<string> {
  const found = new Set<string>();
  let frontier = [id];
  while (frontier.length > 0) {
    const next = objects.filter((o) => frontier.includes(o.parentId ?? '') && !found.has(o.id)).map((o) => o.id);
    next.forEach((n) => found.add(n));
    frontier = next;
  }
  return found;
}

/** The objects without `id` and without anything that sits in it. */
export function removeObject(objects: readonly PlacedObject[], id: string): PlacedObject[] {
  const gone = descendantIds(objects, id);
  gone.add(id);
  return objects.filter((o) => !gone.has(o.id));
}

/** Turns the object by deltaDeg clockwise, keeping the result between 0 and 360. */
export function turnObject(objects: readonly PlacedObject[], id: string, deltaDeg: number): PlacedObject[] {
  return objects.map((o) => (o.id === id ? { ...o, yawDeg: normaliseDegrees(o.yawDeg + deltaDeg) } : o));
}

/**
 * Moves an object to (east, north) at height up, or into `snap` when one is given. Objects in it
 * follow, and stay on its planting surface.
 */
export function moveObject(
  objects: readonly PlacedObject[],
  id: string,
  east: number,
  north: number,
  up: number,
  snap: Snap | null,
): PlacedObject[] {
  const moved = objects.map((o): PlacedObject => {
    if (o.id !== id) return o;
    if (snap) return { ...o, eastM: snap.eastM, northM: snap.northM, upM: snap.upM, parentId: snap.parentId };
    return { ...o, eastM: east, northM: north, upM: up, parentId: null };
  });
  const mover = moved.find((o) => o.id === id);
  const surface = mover ? assetById(mover.assetId)?.plantingSurface : undefined;
  if (!mover || !surface) return moved;
  return moved.map((child) =>
    child.parentId === id
      ? { ...child, eastM: mover.eastM, northM: mover.northM, upM: mover.upM + surface.heightM }
      : child,
  );
}

export function normaliseDegrees(deg: number): number {
  return ((deg % 360) + 360) % 360;
}
