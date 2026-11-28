/**
 * A survey site: the types and the file format. The schema string and the JSON keys match the
 * Android app (`plantplanner.site/1`), so a site saved in either place opens in the other.
 *
 * Sites are per-browser state, like the outbox (ADR-0011). They are not part of the design log
 * (I7) and they do not change any design. Moving a site between devices is done with a .sitescan.
 */

export const SITE_SCHEMA = 'plantplanner.site/1';

/** One surveyed point. The first point is the origin (0, 0); every later point is measured from the one before it. */
export interface SurveyPoint {
  id: string;
  label: string;
  /** Metres east of the origin. */
  x: number;
  /** Metres north of the origin. */
  y: number;
  /** Measured distance from the previous point, in metres. Null for the origin. */
  distanceM: number | null;
  /** Bearing from north, clockwise, 0 to 360. Null for the origin. */
  bearingDeg: number | null;
  /** Height above the origin's ground, in metres. Null when not measured. */
  heightM: number | null;
  note: string;
}

/** A planned plant, from a planting plan (`placements.csv`) or from a design. Positions are metres from the plan origin. */
export interface PlantPlacement {
  id: string;
  speciesUrn: string;
  commonName: string;
  scientificName: string;
  xM: number;
  yM: number;
  footprintM: number;
  pinned: boolean;
}

/** An asset put on the site. Its base sits at (eastM, northM, upM); a plant in a pot or bed has parentId set. */
export interface PlacedObject {
  id: string;
  assetId: string;
  eastM: number;
  northM: number;
  upM: number;
  /** Clockwise from north, 0 to 360. */
  yawDeg: number;
  parentId: string | null;
}

export interface Site {
  id: string;
  name: string;
  /** ISO-8601 UTC instant. */
  createdAt: string;
  points: SurveyPoint[];
  plants: PlantPlacement[];
  placed: PlacedObject[];
}

/** A problem a person can act on. The message is shown as it is. */
export class SurveyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SurveyError';
  }
}

/** A new id with a short prefix, for example p1a2b3c4d. */
export function newId(prefix: string): string {
  return `${prefix}${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
}

export function emptySite(name: string, now: Date = new Date()): Site {
  return {
    id: crypto.randomUUID(),
    name,
    createdAt: now.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    points: [],
    plants: [],
    placed: [],
  };
}

export function siteToJson(site: Site): Record<string, unknown> {
  return {
    schema: SITE_SCHEMA,
    id: site.id,
    name: site.name,
    createdAt: site.createdAt,
    points: site.points.map((p) => ({
      id: p.id,
      label: p.label,
      x: p.x,
      y: p.y,
      distanceM: p.distanceM,
      bearingDeg: p.bearingDeg,
      heightM: p.heightM,
      note: p.note,
    })),
    plants: site.plants.map((p) => ({
      id: p.id,
      speciesUrn: p.speciesUrn,
      commonName: p.commonName,
      scientificName: p.scientificName,
      xM: p.xM,
      yM: p.yM,
      footprintM: p.footprintM,
      pinned: p.pinned,
    })),
    placed: site.placed.map((o) => ({
      id: o.id,
      assetId: o.assetId,
      eastM: o.eastM,
      northM: o.northM,
      upM: o.upM,
      yawDeg: o.yawDeg,
      parentId: o.parentId,
    })),
  };
}

/** The site file as text. Keys are written in the same order as the Android app. */
export function siteToText(site: Site): string {
  return `${JSON.stringify(siteToJson(site), null, 2)}\n`;
}

/**
 * Reads a site from parsed JSON. Throws [SurveyError] with a readable message when the file is
 * not a site this app can read. The `plants` and `placed` keys are optional, as in older files.
 */
export function siteFromJson(value: unknown): Site {
  if (!isRecord(value) || value.schema !== SITE_SCHEMA) {
    throw new SurveyError('This file is not a site file this app can read.');
  }
  const id = requireString(value, 'id');
  const name = requireString(value, 'name');
  const createdAt = requireString(value, 'createdAt');
  const points = requireArray(value, 'points').map((raw, i) => pointFromJson(raw, i));
  const plants = optionalArray(value, 'plants').map((raw, i) => plantFromJson(raw, i));
  const placed = optionalArray(value, 'placed').map((raw, i) => placedFromJson(raw, i));
  return { id, name, createdAt, points, plants, placed };
}

export function siteFromText(text: string): Site {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new SurveyError('This file is not valid JSON.');
  }
  return siteFromJson(parsed);
}

function pointFromJson(raw: unknown, i: number): SurveyPoint {
  if (!isRecord(raw)) throw new SurveyError(`Point ${i + 1} is not an object.`);
  return {
    id: requireString(raw, 'id', `point ${i + 1}`),
    label: requireString(raw, 'label', `point ${i + 1}`),
    x: requireNumber(raw, 'x', `point ${i + 1}`),
    y: requireNumber(raw, 'y', `point ${i + 1}`),
    distanceM: nullableNumber(raw, 'distanceM', `point ${i + 1}`),
    bearingDeg: nullableNumber(raw, 'bearingDeg', `point ${i + 1}`),
    heightM: nullableNumber(raw, 'heightM', `point ${i + 1}`),
    note: typeof raw.note === 'string' ? raw.note : '',
  };
}

function plantFromJson(raw: unknown, i: number): PlantPlacement {
  if (!isRecord(raw)) throw new SurveyError(`Plant ${i + 1} is not an object.`);
  const where = `plant ${i + 1}`;
  return {
    id: requireString(raw, 'id', where),
    speciesUrn: typeof raw.speciesUrn === 'string' ? raw.speciesUrn : '',
    commonName: typeof raw.commonName === 'string' ? raw.commonName : '',
    scientificName: typeof raw.scientificName === 'string' ? raw.scientificName : '',
    xM: requireNumber(raw, 'xM', where),
    yM: requireNumber(raw, 'yM', where),
    footprintM: requireNumber(raw, 'footprintM', where),
    pinned: raw.pinned === true,
  };
}

function placedFromJson(raw: unknown, i: number): PlacedObject {
  if (!isRecord(raw)) throw new SurveyError(`Placed object ${i + 1} is not an object.`);
  const where = `placed object ${i + 1}`;
  return {
    id: requireString(raw, 'id', where),
    assetId: requireString(raw, 'assetId', where),
    eastM: requireNumber(raw, 'eastM', where),
    northM: requireNumber(raw, 'northM', where),
    upM: requireNumber(raw, 'upM', where),
    yawDeg: requireNumber(raw, 'yawDeg', where),
    parentId: typeof raw.parentId === 'string' ? raw.parentId : null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireString(obj: Record<string, unknown>, key: string, where = 'the site'): string {
  const value = obj[key];
  if (typeof value !== 'string') throw new SurveyError(`The ${where} has no text value for ${key}.`);
  return value;
}

function requireNumber(obj: Record<string, unknown>, key: string, where: string): number {
  const value = obj[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new SurveyError(`The ${where} has no number for ${key}.`);
  }
  return value;
}

function nullableNumber(obj: Record<string, unknown>, key: string, where: string): number | null {
  if (obj[key] === undefined || obj[key] === null) return null;
  return requireNumber(obj, key, where);
}

function requireArray(obj: Record<string, unknown>, key: string): unknown[] {
  const value = obj[key];
  if (!Array.isArray(value)) throw new SurveyError(`The site file has no list for ${key}.`);
  return value;
}

function optionalArray(obj: Record<string, unknown>, key: string): unknown[] {
  const value = obj[key];
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new SurveyError(`The site file has a bad list for ${key}.`);
  return value;
}
