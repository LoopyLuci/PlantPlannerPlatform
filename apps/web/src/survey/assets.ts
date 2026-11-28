/**
 * The assets a person can place on a survey: beds, pots and plant stand-ins, each a few simple
 * solids. A port of the Android app's AssetCatalog and AssetLayout. An asset carries no growth or
 * species data; it only shows where things stand.
 */

export type AssetCategory = 'bed' | 'pot' | 'plant';
export type PartShape = 'box' | 'cylinder' | 'cone' | 'sphere';

export const CATEGORY_LABEL: Record<AssetCategory, string> = { bed: 'Bed', pot: 'Pot', plant: 'Plant' };

/**
 * One solid in an asset, in metres. The asset frame has x east, y up and z north, with the middle of
 * its base at the origin when it faces north. For a box, width is east-west, height is up and depth
 * is north-south. For a cylinder, cone or sphere, width is the diameter and depth is unused.
 */
export interface AssetPart {
  shape: PartShape;
  cx: number;
  cy: number;
  cz: number;
  width: number;
  height: number;
  depth: number;
  /** Colour as 0xRRGGBB. */
  color: number;
}

/** Where a plant sits inside an asset: the height of its soil and the inner radius that takes a plant. */
export interface PlantingSurface {
  heightM: number;
  radiusM: number;
}

export interface Asset {
  id: string;
  name: string;
  category: AssetCategory;
  parts: AssetPart[];
  plantingSurface: PlantingSurface | null;
}

export interface AssetSize {
  widthM: number;
  depthM: number;
  heightM: number;
}

const WOOD = 0x8b5e3c;
const WOOD_GREY = 0x9c8e7a;
const SOIL = 0x4a3424;
const TERRACOTTA = 0xb5532f;
const SLATE = 0x5b6b7a;
const SHRUB = 0x4e8f3a;
const HERB = 0x6ba34c;
const TOPIARY = 0x3e7d34;
const BARK = 0x6d4c2f;

function box(color: number, cy: number, width: number, height: number, depth: number): AssetPart {
  return { shape: 'box', cx: 0, cy, cz: 0, width, height, depth, color };
}
function cylinder(color: number, cy: number, diameter: number, height: number): AssetPart {
  return { shape: 'cylinder', cx: 0, cy, cz: 0, width: diameter, height, depth: diameter, color };
}
function cone(color: number, cy: number, diameter: number, height: number): AssetPart {
  return { shape: 'cone', cx: 0, cy, cz: 0, width: diameter, height, depth: diameter, color };
}
function sphere(color: number, cy: number, diameter: number): AssetPart {
  return { shape: 'sphere', cx: 0, cy, cz: 0, width: diameter, height: diameter, depth: diameter, color };
}

export const ASSETS: readonly Asset[] = [
  {
    id: 'raised-bed', name: 'Raised bed', category: 'bed',
    parts: [box(WOOD, 0.15, 1.2, 0.3, 0.6), box(SOIL, 0.29, 1.12, 0.02, 0.52)],
    plantingSurface: { heightM: 0.3, radiusM: 0.4 },
  },
  {
    id: 'round-bed', name: 'Round bed', category: 'bed',
    parts: [cylinder(WOOD_GREY, 0.15, 1.0, 0.3), cylinder(SOIL, 0.29, 0.92, 0.02)],
    plantingSurface: { heightM: 0.3, radiusM: 0.42 },
  },
  {
    id: 'small-pot', name: 'Small pot', category: 'pot',
    parts: [cylinder(TERRACOTTA, 0.065, 0.15, 0.13), cylinder(SOIL, 0.125, 0.13, 0.01)],
    plantingSurface: { heightM: 0.13, radiusM: 0.06 },
  },
  {
    id: 'terracotta-pot', name: 'Terracotta pot', category: 'pot',
    parts: [cylinder(TERRACOTTA, 0.14, 0.3, 0.28), cylinder(SOIL, 0.27, 0.27, 0.02)],
    plantingSurface: { heightM: 0.28, radiusM: 0.13 },
  },
  {
    id: 'tub', name: 'Tub', category: 'pot',
    parts: [cylinder(SLATE, 0.2, 0.5, 0.4), cylinder(SOIL, 0.39, 0.46, 0.02)],
    plantingSurface: { heightM: 0.4, radiusM: 0.22 },
  },
  { id: 'shrub', name: 'Shrub', category: 'plant', parts: [sphere(SHRUB, 0.3, 0.6)], plantingSurface: null },
  { id: 'herb', name: 'Herb', category: 'plant', parts: [sphere(HERB, 0.125, 0.25)], plantingSurface: null },
  { id: 'topiary', name: 'Cone topiary', category: 'plant', parts: [cone(TOPIARY, 0.5, 0.5, 1)], plantingSurface: null },
  {
    id: 'small-tree', name: 'Small tree', category: 'plant',
    parts: [cylinder(BARK, 0.5, 0.12, 1), sphere(SHRUB, 1.6, 1.2)],
    plantingSurface: null,
  },
];

const BY_ID = new Map(ASSETS.map((a) => [a.id, a]));

export function assetById(id: string): Asset | undefined {
  return BY_ID.get(id);
}

/** The asset's size from all its parts together. */
export function assetSize(asset: Asset): AssetSize {
  const minX = Math.min(...asset.parts.map((p) => p.cx - halfX(p)));
  const maxX = Math.max(...asset.parts.map((p) => p.cx + halfX(p)));
  const minY = Math.min(...asset.parts.map((p) => p.cy - halfY(p)));
  const maxY = Math.max(...asset.parts.map((p) => p.cy + halfY(p)));
  const minZ = Math.min(...asset.parts.map((p) => p.cz - halfZ(p)));
  const maxZ = Math.max(...asset.parts.map((p) => p.cz + halfZ(p)));
  return { widthM: maxX - minX, depthM: maxZ - minZ, heightM: maxY - minY };
}

/** How far the asset reaches from its centre along the ground, in metres. Used to hit-test it. */
export function footprintRadiusM(asset: Asset): number {
  return Math.max(...asset.parts.map((p) => Math.max(Math.abs(p.cx) + halfX(p), Math.abs(p.cz) + halfZ(p))));
}

/** Size as "1.20 × 0.60 × 0.30 m". */
export function sizeLabel(asset: Asset): string {
  const s = assetSize(asset);
  return `${s.widthM.toFixed(2)} × ${s.depthM.toFixed(2)} × ${s.heightM.toFixed(2)} m`;
}

function halfX(p: AssetPart): number {
  return p.width / 2;
}
function halfZ(p: AssetPart): number {
  return p.shape === 'box' ? p.depth / 2 : p.width / 2;
}
function halfY(p: AssetPart): number {
  return p.shape === 'sphere' ? p.width / 2 : p.height / 2;
}

/** A part ready to draw. (x, y, z) is its centre relative to the base, in scene axes: x east, y up, z minus north. */
export interface DrawPart {
  shape: PartShape;
  width: number;
  height: number;
  depth: number;
  color: number;
  x: number;
  y: number;
  z: number;
  /** Turn about the vertical axis in degrees, used for boxes. */
  rotationYDeg: number;
}

/** The parts of an asset turned clockwise by yawDeg from north. Shared by the plan, the 3D view and the list. */
export function drawParts(asset: Asset, yawDeg: number): DrawPart[] {
  const theta = (yawDeg * Math.PI) / 180;
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return asset.parts.map((p) => {
    // Clockwise from north on the map: east maps to south at 90 degrees.
    const east = p.cx * c + p.cz * s;
    const north = -p.cx * s + p.cz * c;
    return {
      shape: p.shape,
      width: p.width,
      height: p.height,
      depth: p.depth,
      color: p.color,
      x: east,
      y: p.cy,
      z: -north,
      rotationYDeg: -yawDeg,
    };
  });
}
