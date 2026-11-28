import { describe, expect, it } from 'vitest';
import {
  areaM2,
  bearingDeg,
  elevationProfile,
  heightRangeM,
  hitIndex,
  measureFromLast,
  moveTo,
  nextPoint,
  perimeterM,
  planFrame,
  profileLengthM,
  scaleBarM,
  toScreen,
  toWorld,
  zoomAbout,
  FIT_VIEW,
  MAX_ZOOM,
  MIN_ZOOM,
} from '../src/survey/geometry';
import type { SurveyPoint } from '../src/survey/model';
import { SurveyError } from '../src/survey/model';

function point(id: string, x: number, y: number, extra: Partial<SurveyPoint> = {}): SurveyPoint {
  return { id, label: id, x, y, distanceM: null, bearingDeg: null, heightM: null, note: '', ...extra };
}

describe('bearings', () => {
  it('measures clockwise from north in [0, 360)', () => {
    expect(bearingDeg(0, 0, 0, 1)).toBeCloseTo(0);
    expect(bearingDeg(0, 0, 1, 0)).toBeCloseTo(90);
    expect(bearingDeg(0, 0, 0, -1)).toBeCloseTo(180);
    expect(bearingDeg(0, 0, -1, 0)).toBeCloseTo(270);
  });
});

describe('nextPoint', () => {
  it('puts the first point at the origin and ignores its distance and bearing', () => {
    const p = nextPoint([], { id: 'o', label: '', distanceM: 5, bearingDeg: 90, heightM: 0.5, note: ' hi ' });
    expect(p).toMatchObject({ x: 0, y: 0, distanceM: null, bearingDeg: null, heightM: 0.5, note: 'hi', label: 'P1' });
  });

  it('places a later point by distance and bearing from the last one', () => {
    const origin = point('o', 0, 0);
    const p = nextPoint([origin], { id: 'b', label: 'East', distanceM: 10, bearingDeg: 90, heightM: null, note: '' });
    expect(p.x).toBeCloseTo(10);
    expect(p.y).toBeCloseTo(0);
    expect(p.distanceM).toBe(10);
    expect(p.label).toBe('East');
  });

  it('refuses values that cannot be a measurement', () => {
    const origin = [point('o', 0, 0)];
    const base = { id: 'x', label: '', heightM: null, note: '' };
    expect(() => nextPoint(origin, { ...base, distanceM: 0, bearingDeg: 0 })).toThrow(SurveyError);
    expect(() => nextPoint(origin, { ...base, distanceM: 1, bearingDeg: 361 })).toThrow(SurveyError);
    expect(() => nextPoint([], { ...base, distanceM: 1, bearingDeg: 0, heightM: -1 })).toThrow(SurveyError);
  });

  it('round-trips with measureFromLast', () => {
    const origin = [point('o', 0, 0), point('a', 3, 4, { distanceM: 5, bearingDeg: bearingDeg(0, 0, 3, 4) })];
    const m = measureFromLast(origin, 0, 4);
    const p = nextPoint(origin, { id: 'b', label: '', distanceM: m.distanceM, bearingDeg: m.bearingDeg, heightM: null, note: '' });
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(4);
  });
});

describe('moveTo', () => {
  const line = [point('o', 0, 0), point('a', 10, 0, { distanceM: 10, bearingDeg: 90 }), point('b', 10, 10, { distanceM: 10, bearingDeg: 0 })];

  it('recomputes the moved point and the one after it', () => {
    const moved = moveTo(line, 1, 0, 10);
    expect(moved).not.toBeNull();
    expect(moved![1]).toMatchObject({ x: 0, y: 10, bearingDeg: 0 });
    expect(moved![1].distanceM).toBeCloseTo(10);
    expect(moved![2].distanceM).toBeCloseTo(10);
    expect(moved![2].bearingDeg).toBeCloseTo(90);
  });

  it('never moves the origin and refuses a move onto a neighbour', () => {
    expect(moveTo(line, 0, 1, 1)).toBeNull();
    expect(moveTo(line, 1, 0.01, 0)).toBeNull();
  });
});

describe('plan measures', () => {
  const square = [point('a', 0, 0), point('b', 4, 0), point('c', 4, 4), point('d', 0, 4)];

  it('computes area and perimeter', () => {
    expect(areaM2(square)).toBeCloseTo(16);
    expect(perimeterM(square)).toBeCloseTo(16);
    expect(areaM2(square.slice(0, 2))).toBe(0);
  });

  it('reports the height range, or null when nothing is measured', () => {
    expect(heightRangeM(square)).toBeNull();
    expect(heightRangeM([point('a', 0, 0, { heightM: 1 }), point('b', 0, 1, { heightM: 3 })])).toEqual({ min: 1, max: 3 });
  });
});

describe('plan view', () => {
  it('fits every point and keeps at least a 2 m span', () => {
    const one = planFrame([point('a', 5, 5)], 400, 300);
    expect(one.centerX).toBe(5);
    expect(one.fitPxPerM).toBeGreaterThan(0);
    const frame = planFrame([point('a', 0, 0), point('b', 0.1, 0)], 400, 300);
    // The smaller of the two fits wins: the height (300 - 2 x 28 px) over a 2 m span.
    expect(frame.fitPxPerM).toBeCloseTo(Math.min((400 - 56) / 2, (300 - 56) / 2));
  });

  it('round-trips screen and world coordinates', () => {
    const frame = planFrame([point('a', 0, 0), point('b', 10, 6)], 500, 400);
    const view = { zoom: 2, panX: 15, panY: -8 };
    const [sx, sy] = toScreen(3.5, 2.25, frame, view, 500, 400);
    const [wx, wy] = toWorld(sx, sy, frame, view, 500, 400);
    expect(wx).toBeCloseTo(3.5);
    expect(wy).toBeCloseTo(2.25);
  });

  it('keeps the point under the pointer fixed when zooming', () => {
    const frame = planFrame([point('a', 0, 0), point('b', 10, 6)], 500, 400);
    const focus = [120, 90] as const;
    const before = toWorld(focus[0], focus[1], frame, FIT_VIEW, 500, 400);
    const zoomed = zoomAbout(FIT_VIEW, 2, focus[0], focus[1], 500, 400);
    const after = toWorld(focus[0], focus[1], frame, zoomed, 500, 400);
    expect(after[0]).toBeCloseTo(before[0]);
    expect(after[1]).toBeCloseTo(before[1]);
  });

  it('clamps zoom to its limits', () => {
    expect(zoomAbout(FIT_VIEW, 1000, 0, 0, 300, 300).zoom).toBe(MAX_ZOOM);
    expect(zoomAbout(FIT_VIEW, 0.0001, 0, 0, 300, 300).zoom).toBe(MIN_ZOOM);
  });

  it('finds the nearest point within the radius', () => {
    const pts = [point('a', 0, 0), point('b', 10, 0)];
    const frame = planFrame(pts, 400, 300);
    const [bx, by] = toScreen(10, 0, frame, FIT_VIEW, 400, 300);
    expect(hitIndex(pts, frame, FIT_VIEW, 400, 300, bx + 2, by, 14)).toBe(1);
    expect(hitIndex(pts, frame, FIT_VIEW, 400, 300, 2, 2, 4)).toBeNull();
  });

  it('picks a round scale bar', () => {
    expect(scaleBarM(100)).toBe(1);
    expect(scaleBarM(20)).toBe(5);
  });
});

describe('side view', () => {
  it('accumulates the path length and keeps heights', () => {
    const pts = [point('a', 0, 0, { heightM: 0 }), point('b', 3, 4, { heightM: 2 }), point('c', 3, 10, { heightM: null })];
    const profile = elevationProfile(pts);
    expect(profile.map((p) => p.distanceM)).toEqual([0, 5, 11]);
    expect(profileLengthM(profile)).toBe(11);
    expect(profileLengthM([])).toBe(1);
  });
});
