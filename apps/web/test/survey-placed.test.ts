import { describe, expect, it } from 'vitest';
import { ASSETS, assetById, assetSize, drawParts, footprintRadiusM, sizeLabel } from '../src/survey/assets';
import {
  descendantIds,
  hitTest,
  moveObject,
  normaliseDegrees,
  removeObject,
  snapTarget,
  turnObject,
} from '../src/survey/placed';
import type { PlacedObject } from '../src/survey/model';

function obj(id: string, assetId: string, east: number, north: number, up = 0, parentId: string | null = null, yaw = 0): PlacedObject {
  return { id, assetId, eastM: east, northM: north, upM: up, yawDeg: yaw, parentId };
}

describe('asset catalog', () => {
  it('has the nine assets the Android app offers, with unique ids', () => {
    expect(ASSETS.map((a) => a.id)).toEqual([
      'raised-bed', 'round-bed', 'small-pot', 'terracotta-pot', 'tub', 'shrub', 'herb', 'topiary', 'small-tree',
    ]);
    expect(new Set(ASSETS.map((a) => a.id)).size).toBe(ASSETS.length);
  });

  it('measures the raised bed and its reach', () => {
    const bed = assetById('raised-bed')!;
    const size = assetSize(bed);
    expect(size.widthM).toBeCloseTo(1.2);
    expect(size.depthM).toBeCloseTo(0.6);
    expect(size.heightM).toBeCloseTo(0.3);
    expect(footprintRadiusM(bed)).toBeCloseTo(0.6);
    expect(sizeLabel(bed)).toBe('1.20 × 0.60 × 0.30 m');
  });

  it('turns parts about the base: east maps to south at 90 degrees', () => {
    const synthetic = { id: 's', name: 's', category: 'plant' as const, plantingSurface: null, parts: [
      { shape: 'box' as const, cx: 1, cy: 0, cz: 0, width: 1, height: 1, depth: 1, color: 0 },
    ] };
    const turned = drawParts(synthetic, 90)[0];
    expect(turned.x).toBeCloseTo(0);
    expect(turned.z).toBeCloseTo(1);
    expect(turned.rotationYDeg).toBeCloseTo(-90);
  });
});

describe('planting rules', () => {
  const bed = obj('bed', 'raised-bed', 0, 0);
  const pot = obj('pot', 'terracotta-pot', 5, 5, 0);

  it('snaps a plant onto the nearest planting surface and lifts it to the soil', () => {
    const snap = snapTarget([bed, pot], 0.1, 0.1);
    expect(snap).toEqual({ parentId: 'bed', eastM: 0, northM: 0, upM: 0.3 });
    expect(snapTarget([bed, pot], 2, 2)).toBeNull();
  });

  it('never snaps onto something that is itself in a pot', () => {
    const plant = obj('plant', 'herb', 5, 5, 0.28, 'pot');
    expect(snapTarget([plant], 5, 5)).toBeNull();
  });

  it('lets a plant in a pot win a tap over the pot', () => {
    const plant = obj('plant', 'herb', 5.02, 5, 0.28, 'pot');
    expect(hitTest([pot, plant], 5.02, 5)?.id).toBe('plant');
    expect(hitTest([pot, plant], 9, 9)).toBeNull();
  });

  it('removes an object together with everything in it', () => {
    const plant = obj('plant', 'herb', 5, 5, 0.28, 'pot');
    const deeper = obj('deeper', 'herb', 5, 5, 0.3, 'plant');
    const other = obj('other', 'shrub', 9, 9);
    expect(descendantIds([pot, plant, deeper, other], 'pot')).toEqual(new Set(['plant', 'deeper']));
    expect(removeObject([pot, plant, deeper, other], 'pot').map((o) => o.id)).toEqual(['other']);
  });

  it('turns an object and keeps the yaw between 0 and 360', () => {
    expect(turnObject([obj('a', 'tub', 0, 0, 0, null, 350)], 'a', 45)[0].yawDeg).toBeCloseTo(35);
    expect(turnObject([obj('a', 'tub', 0, 0, 0, null, 0)], 'a', -15)[0].yawDeg).toBeCloseTo(345);
    expect(normaliseDegrees(720)).toBe(0);
  });

  it('moves a pot and carries the plants in it', () => {
    const plant = obj('plant', 'herb', 5, 5, 0.28, 'pot');
    const moved = moveObject([pot, plant], 'pot', 7, 8, 0, null);
    expect(moved.find((o) => o.id === 'pot')).toMatchObject({ eastM: 7, northM: 8, parentId: null });
    expect(moved.find((o) => o.id === 'plant')).toMatchObject({ eastM: 7, northM: 8, upM: 0.28, parentId: 'pot' });
  });

  it('moves a plant into a surface when a snap is given', () => {
    const snap = snapTarget([bed], 0, 0)!;
    const plant = obj('plant', 'herb', 3, 3);
    const moved = moveObject([bed, plant], 'plant', 3, 3, 0, snap);
    expect(moved.find((o) => o.id === 'plant')).toMatchObject({ eastM: 0, northM: 0, upM: 0.3, parentId: 'bed' });
  });
});
