import { describe, expect, it } from 'vitest';
import { buildSitescan, crc32, makeZip, sha256Hex, sitescanFileName } from '../src/survey/sitescan';
import type { Site } from '../src/survey/model';

/** Reads the stored entries of a zip written by makeZip: local headers in order, names and data. */
function readStoredZip(bytes: Uint8Array): { name: string; data: Uint8Array; crc: number }[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const out: { name: string; data: Uint8Array; crc: number }[] = [];
  let at = 0;
  while (at + 4 <= bytes.length && view.getUint32(at, true) === 0x04034b50) {
    const method = view.getUint16(at + 8, true);
    expect(method).toBe(0);
    const crc = view.getUint32(at + 14, true);
    const size = view.getUint32(at + 18, true);
    const nameLength = view.getUint16(at + 26, true);
    const extraLength = view.getUint16(at + 28, true);
    const nameStart = at + 30;
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    const dataStart = nameStart + nameLength + extraLength;
    out.push({ name, data: bytes.subarray(dataStart, dataStart + size), crc });
    at = dataStart + size;
  }
  return out;
}

function sample(): Site {
  return {
    id: 'abcdef12-3456-7890-abcd-ef1234567890',
    name: 'Front garden, north',
    createdAt: '2026-11-28T10:00:00Z',
    points: [
      { id: 'p1', label: 'Origin', x: 0, y: 0, distanceM: null, bearingDeg: null, heightM: 0, note: '' },
      { id: 'p2', label: 'B', x: 0, y: 6, distanceM: 6, bearingDeg: 0, heightM: null, note: 'a, b' },
      { id: 'p3', label: 'C', x: 6, y: 6, distanceM: 6, bearingDeg: 90, heightM: 2, note: '' },
    ],
    plants: [],
    placed: [],
  };
}

describe('CRC-32', () => {
  it('matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
});

describe('.sitescan file', () => {
  it('names the file from the site name and id, as the Android app does', () => {
    expect(sitescanFileName(sample())).toBe('Front-garden-north-abcdef12.sitescan');
    expect(sitescanFileName({ ...sample(), name: '///' })).toBe('site-abcdef12.sitescan');
  });

  it('writes four entries in order, and the manifest checksums match each file', async () => {
    const bytes = await buildSitescan(sample(), '0.1.0', '2026-11-28T10:00:00Z');
    const entries = readStoredZip(bytes);
    expect(entries.map((e) => e.name)).toEqual(['manifest.json', 'site.json', 'points.csv', 'README.txt']);

    const manifest = JSON.parse(new TextDecoder().decode(entries[0].data));
    expect(manifest.format).toBe('plantplanner.sitescan/1');
    expect(manifest.appVersion).toBe('0.1.0');
    expect(manifest.pointCount).toBe(3);
    expect(manifest.areaM2).toBeCloseTo(18);
    for (const entry of entries.slice(1)) {
      expect(manifest.files[entry.name].bytes).toBe(entry.data.length);
      expect(manifest.files[entry.name].sha256).toBe(await sha256Hex(entry.data));
      expect(entry.crc).toBe(crc32(entry.data));
    }
  });

  it('puts the survey back in site.json and quotes notes in points.csv', async () => {
    const entries = readStoredZip(await buildSitescan(sample(), '0.1.0', '2026-11-28T10:00:00Z'));
    const siteJson = JSON.parse(new TextDecoder().decode(entries[1].data));
    expect(siteJson.points).toHaveLength(3);
    const csv = new TextDecoder().decode(entries[2].data);
    expect(csv.split('\n')[0]).toBe('label,x_m,y_m,distance_m,bearing_deg,height_m,note');
    expect(csv).toContain('B,0,6,6,0,,"a, b"');
  });

  it('builds a valid zip with a central directory and end record', () => {
    const bytes = makeZip([['a.txt', new TextEncoder().encode('hello')]], new Date('2026-11-28T10:00:00Z'));
    const view = new DataView(bytes.buffer);
    const end = bytes.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(1);
    expect(view.getUint32(end + 16, true)).toBe(bytes.length - 22 - (46 + 5));
  });
});
