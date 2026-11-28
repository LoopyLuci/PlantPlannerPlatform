/**
 * The `.sitescan` export: a zip with four entries, the same as the Android app writes.
 *  - manifest.json: format, app version, export time, the site id and name, and for every other
 *    entry its SHA-256 and size
 *  - site.json: the full survey, readable by Plant Survey again
 *  - points.csv: one row per point, for a spreadsheet
 *  - README.txt: what the files are, in plain words
 * It needs no software from this project to read (invariant I10). The zip is written with no
 * compression, which every unzip tool reads and keeps the file small enough for a survey.
 */
import { type Site, siteToText } from './model';
import { areaM2, perimeterM } from './geometry';

export const SITESCAN_FORMAT = 'plantplanner.sitescan/1';
export const SITESCAN_EXTENSION = 'sitescan';

/** A file name that is safe on Windows, Android and macOS, for example Front-garden-1a2b3c4d.sitescan. */
export function sitescanFileName(site: Site): string {
  const safe =
    site.name
      .trim()
      .replace(/[^A-Za-z0-9 _-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 40) || 'site';
  return `${safe}-${site.id.slice(0, 8)}.${SITESCAN_EXTENSION}`;
}

export function pointsCsv(site: Site): string {
  const lines = ['label,x_m,y_m,distance_m,bearing_deg,height_m,note'];
  for (const p of site.points) {
    lines.push(
      [
        csvCell(p.label),
        String(p.x),
        String(p.y),
        p.distanceM === null ? '' : String(p.distanceM),
        p.bearingDeg === null ? '' : String(p.bearingDeg),
        p.heightM === null ? '' : String(p.heightM),
        csvCell(p.note),
      ].join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function readmeText(site: Site): string {
  return [
    `Plant Survey export: ${site.name}`,
    '',
    'Files in this archive:',
    '- manifest.json: what was exported, when, by which app version, with a SHA-256 for each file.',
    '- site.json: the full survey. Open it again in Plant Survey.',
    '- points.csv: one row per point. x and y are metres east and north of the first point.',
    '',
    'Distances are measured along the bearing from the previous point, in metres.',
    'Bearings are degrees clockwise from north. Heights are metres above the first point.',
    '',
  ].join('\n');
}

/** Builds the `.sitescan` bytes. `exportedAt` is an ISO-8601 instant and `appVersion` the app's version. */
export async function buildSitescan(site: Site, appVersion: string, exportedAt: string): Promise<Uint8Array<ArrayBuffer>> {
  const encoder = new TextEncoder();
  const payload: [string, Uint8Array][] = [
    ['site.json', encoder.encode(siteToText(site))],
    ['points.csv', encoder.encode(pointsCsv(site))],
    ['README.txt', encoder.encode(readmeText(site))],
  ];
  const files: Record<string, { sha256: string; bytes: number }> = {};
  for (const [name, bytes] of payload) {
    files[name] = { sha256: await sha256Hex(bytes), bytes: bytes.length };
  }
  const manifest = {
    format: SITESCAN_FORMAT,
    appVersion,
    exportedAt,
    siteId: site.id,
    siteName: site.name,
    pointCount: site.points.length,
    areaM2: areaM2(site.points),
    perimeterM: perimeterM(site.points),
    files,
  };
  const manifestBytes = encoder.encode(`${JSON.stringify(manifest, null, 2)}\n`);
  return makeZip([['manifest.json', manifestBytes], ...payload], new Date(exportedAt));
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', toArrayBuffer(bytes));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

// ---- A minimal zip writer (stored entries, CRC-32 and DOS times). ----

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Builds a zip from named entries. Entries are stored without compression, in the order given. */
export function makeZip(entries: [string, Uint8Array][], when: Date): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const { dosTime, dosDate } = dosStamp(when);
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const nameBytes = encoder.encode(name);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true); // stored
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);
    locals.push(new Uint8Array(local.buffer), nameBytes, data);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(8, 0x0800, true);
    central.setUint16(10, 0, true);
    central.setUint16(12, dosTime, true);
    central.setUint16(14, dosDate, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, data.length, true);
    central.setUint32(24, data.length, true);
    central.setUint16(28, nameBytes.length, true);
    central.setUint16(30, 0, true);
    central.setUint16(32, 0, true);
    central.setUint16(34, 0, true);
    central.setUint16(36, 0, true);
    central.setUint32(38, 0, true);
    central.setUint32(42, offset, true);
    centrals.push(new Uint8Array(central.buffer), nameBytes);

    offset += 30 + nameBytes.length + data.length;
  }
  const centralSize = centrals.reduce((n, b) => n + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return concat([...locals, ...centrals, new Uint8Array(end.buffer)]);
}

function dosStamp(when: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(when.getUTCFullYear(), 1980);
  const dosTime = (when.getUTCHours() << 11) | (when.getUTCMinutes() << 5) | Math.floor(when.getUTCSeconds() / 2);
  const dosDate = ((year - 1980) << 9) | ((when.getUTCMonth() + 1) << 5) | when.getUTCDate();
  return { dosTime, dosDate };
}

function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
