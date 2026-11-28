/**
 * Survey arithmetic and the plan and side-view mapping. A port of the Android app's Survey,
 * PlanGeometry and ElevationGeometry, so both apps measure the same way. Pure: no DOM, no storage.
 */
import { SurveyError, type SurveyPoint } from './model';

/** The shortest gap allowed between two neighbouring points, in metres. */
export const MIN_SEGMENT_M = 0.05;

/** Bearing from north, clockwise, in [0, 360), from one point to another. */
export function bearingDeg(fromX: number, fromY: number, toX: number, toY: number): number {
  let degrees = (Math.atan2(toX - fromX, toY - fromY) * 180) / Math.PI;
  if (degrees < 0) degrees += 360;
  return degrees;
}

/**
 * Moves the point at [index] to (x, y). The distance and bearing of that point and of the one
 * after it are recomputed, so the stored measurements still match the coordinates. The origin
 * (index 0) cannot move. Returns null when the move is not allowed, for example onto a neighbour.
 */
export function moveTo(points: readonly SurveyPoint[], index: number, x: number, y: number): SurveyPoint[] | null {
  if (index < 1 || index >= points.length || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  const prev = points[index - 1];
  const gapBefore = Math.hypot(x - prev.x, y - prev.y);
  if (gapBefore < MIN_SEGMENT_M) return null;
  const moved = points.map((p) => ({ ...p }));
  moved[index] = {
    ...points[index],
    x,
    y,
    distanceM: gapBefore,
    bearingDeg: bearingDeg(prev.x, prev.y, x, y),
  };
  if (index + 1 < points.length) {
    const next = points[index + 1];
    const gapAfter = Math.hypot(next.x - x, next.y - y);
    if (gapAfter < MIN_SEGMENT_M) return null;
    moved[index + 1] = {
      ...next,
      distanceM: gapAfter,
      bearingDeg: bearingDeg(x, y, next.x, next.y),
    };
  }
  return moved;
}

export interface NewPointInput {
  id: string;
  label: string;
  distanceM: number;
  bearingDeg: number;
  heightM: number | null;
  note: string;
}

/**
 * The point that follows the last one. For an empty site it is the origin, and the distance and
 * bearing are ignored. Throws [SurveyError] for a value that cannot be a measurement.
 */
export function nextPoint(points: readonly SurveyPoint[], input: NewPointInput): SurveyPoint {
  if (input.heightM !== null && (!Number.isFinite(input.heightM) || input.heightM < 0)) {
    throw new SurveyError('Height must be 0 m or more.');
  }
  const label = input.label.trim() || `P${points.length + 1}`;
  const note = input.note.trim();
  const last = points[points.length - 1];
  if (!last) {
    return { id: input.id, label, x: 0, y: 0, distanceM: null, bearingDeg: null, heightM: input.heightM, note };
  }
  if (!Number.isFinite(input.distanceM) || input.distanceM <= 0) {
    throw new SurveyError('Distance must be greater than 0 m.');
  }
  if (!Number.isFinite(input.bearingDeg) || input.bearingDeg < 0 || input.bearingDeg > 360) {
    throw new SurveyError('Bearing must be between 0 and 360 degrees.');
  }
  const radians = (input.bearingDeg * Math.PI) / 180;
  return {
    id: input.id,
    label,
    x: last.x + input.distanceM * Math.sin(radians),
    y: last.y + input.distanceM * Math.cos(radians),
    distanceM: input.distanceM,
    bearingDeg: input.bearingDeg,
    heightM: input.heightM,
    note,
  };
}

/**
 * The distance and bearing from the last point to a place on the plan. Used when a point is
 * added by clicking the plan. Throws [SurveyError] when the place is on top of the last point.
 */
export function measureFromLast(points: readonly SurveyPoint[], x: number, y: number): { distanceM: number; bearingDeg: number } {
  const last = points[points.length - 1];
  if (!last) throw new SurveyError('The first point is the origin. Add it with the form.');
  const distanceM = Math.hypot(x - last.x, y - last.y);
  if (distanceM < MIN_SEGMENT_M) throw new SurveyError('That place is too close to the last point.');
  return { distanceM, bearingDeg: bearingDeg(last.x, last.y, x, y) };
}

/** Area of the polygon through the points in order, closed back to the first. Zero below 3 points. */
export function areaM2(points: readonly SurveyPoint[]): number {
  if (points.length < 3) return 0;
  let twice = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    twice += a.x * b.y - b.x * a.y;
  }
  return Math.abs(twice) / 2;
}

/** Length of the path through the points, closed back to the first once there are three or more. */
export function perimeterM(points: readonly SurveyPoint[]): number {
  if (points.length < 2) return 0;
  let length = 0;
  for (let i = 0; i < points.length - 1; i++) {
    length += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
  }
  if (points.length >= 3) {
    const first = points[0];
    const last = points[points.length - 1];
    length += Math.hypot(first.x - last.x, first.y - last.y);
  }
  return length;
}

/** Lowest and highest measured height, or null when no point has a height. */
export function heightRangeM(points: readonly SurveyPoint[]): { min: number; max: number } | null {
  const heights = points.map((p) => p.heightM).filter((h): h is number => h !== null);
  if (heights.length === 0) return null;
  return { min: Math.min(...heights), max: Math.max(...heights) };
}

// ---- Plan view: survey metres to screen pixels. Screen y grows downward and north is up. ----

export interface PlanView {
  zoom: number;
  panX: number;
  panY: number;
}

export interface PlanFrame {
  centerX: number;
  centerY: number;
  fitPxPerM: number;
}

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 40;
const PAD_PX = 28;
const EMPTY_PX_PER_M = 20;

export const FIT_VIEW: PlanView = { zoom: 1, panX: 0, panY: 0 };

/** The centre of the points and the scale that fits them on screen at zoom 1. */
export function planFrame(points: readonly SurveyPoint[], width: number, height: number): PlanFrame {
  if (points.length === 0) return { centerX: 0, centerY: 0, fitPxPerM: EMPTY_PX_PER_M };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  // A span of at least 2 m stops one point from filling the whole plan.
  const spanX = Math.max(maxX - minX, 2);
  const spanY = Math.max(maxY - minY, 2);
  const fit = Math.max(Math.min((width - 2 * PAD_PX) / spanX, (height - 2 * PAD_PX) / spanY), 1e-3);
  return { centerX: (minX + maxX) / 2, centerY: (minY + maxY) / 2, fitPxPerM: fit };
}

export function pxPerM(frame: PlanFrame, view: PlanView): number {
  return frame.fitPxPerM * view.zoom;
}

export function toScreen(x: number, y: number, frame: PlanFrame, view: PlanView, width: number, height: number): [number, number] {
  const s = pxPerM(frame, view);
  return [width / 2 + view.panX + (x - frame.centerX) * s, height / 2 + view.panY - (y - frame.centerY) * s];
}

export function toWorld(sx: number, sy: number, frame: PlanFrame, view: PlanView, width: number, height: number): [number, number] {
  const s = pxPerM(frame, view);
  return [frame.centerX + (sx - width / 2 - view.panX) / s, frame.centerY - (sy - height / 2 - view.panY) / s];
}

/** Zooms by [factor] so the point under (focusX, focusY) stays under the pointer. Clamped to the zoom limits. */
export function zoomAbout(view: PlanView, factor: number, focusX: number, focusY: number, width: number, height: number): PlanView {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.zoom * factor));
  const f = zoom / view.zoom;
  const cx = width / 2;
  const cy = height / 2;
  return {
    zoom,
    panX: (focusX - cx) * (1 - f) + view.panX * f,
    panY: (focusY - cy) * (1 - f) + view.panY * f,
  };
}

/** The index of the point nearest to the screen position, within radiusPx, or null. */
export function hitIndex(
  points: readonly SurveyPoint[],
  frame: PlanFrame,
  view: PlanView,
  width: number,
  height: number,
  sx: number,
  sy: number,
  radiusPx: number,
): number | null {
  let best: number | null = null;
  let bestDistance = radiusPx;
  points.forEach((p, i) => {
    const [px, py] = toScreen(p.x, p.y, frame, view, width, height);
    const d = Math.hypot(px - sx, py - sy);
    if (d <= bestDistance) {
      best = i;
      bestDistance = d;
    }
  });
  return best;
}

/** A round length for the scale bar, close to targetPx on screen. */
export function scaleBarM(pxPerMetre: number, targetPx = 100): number {
  const candidates = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100];
  let best = candidates[0];
  for (const c of candidates) {
    if (Math.abs(c * pxPerMetre - targetPx) < Math.abs(best * pxPerMetre - targetPx)) best = c;
  }
  return best;
}

// ---- Side view: how far along the path each point is, and its height. ----

export interface ElevationPoint {
  distanceM: number;
  heightM: number | null;
}

const ELEVATION_PAD_PX = 24;

/** Distance is the length of the path from the origin, following the order the points were taken. */
export function elevationProfile(points: readonly SurveyPoint[]): ElevationPoint[] {
  let along = 0;
  return points.map((p, i) => {
    if (i > 0) {
      const prev = points[i - 1];
      along += Math.hypot(p.x - prev.x, p.y - prev.y);
    }
    return { distanceM: along, heightM: p.heightM };
  });
}

/** Length of the whole path, at least 1 m so a single point still gets a scale. */
export function profileLengthM(profile: readonly ElevationPoint[]): number {
  return Math.max(profile.length ? profile[profile.length - 1].distanceM : 0, 1);
}

/** The tallest measured height, at least 1 m so a flat survey still gets a scale. */
export function profileMaxHeightM(profile: readonly ElevationPoint[]): number {
  const heights = profile.map((p) => p.heightM).filter((h): h is number => h !== null);
  return Math.max(heights.length ? Math.max(...heights) : 0, 1);
}

export function elevationX(distanceM: number, lengthM: number, width: number): number {
  const usable = Math.max(width - 2 * ELEVATION_PAD_PX, 1);
  return ELEVATION_PAD_PX + (distanceM / lengthM) * usable;
}

/** Zero sits on the ground line at the bottom, the tallest height at the top. */
export function elevationY(heightM: number, maxHeightM: number, height: number): number {
  const usable = Math.max(height - 2 * ELEVATION_PAD_PX, 1);
  return height - ELEVATION_PAD_PX - (heightM / maxHeightM) * usable;
}
