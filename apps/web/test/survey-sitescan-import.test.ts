import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { SurveyError, type Site, siteToText } from '../src/survey/model';
import { SITESCAN_FORMAT, buildSitescan, crc32, sha256Hex } from '../src/survey/sitescan';
import { MAX_SITESCAN_BYTES, importSitescan } from '../src/survey/sitescan-import';

const SAMPLE_TIME = '2026-11-28T10:00:00Z';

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

interface Part {
  name: string;
  data: Uint8Array;
  /** Store the entry deflated, with the data descriptor flag, as Java's ZipOutputStream does. */
  deflate?: boolean;
  encrypted?: boolean;
}

/** Writes a zip the way the Android app does: entries after the local header, sizes in the central directory. */
function zipOf(parts: Part[]): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const part of parts) {
    const name = encoder.encode(part.name);
    const packed = part.deflate ? new Uint8Array(deflateRawSync(part.data)) : part.data;
    const method = part.deflate ? 8 : 0;
    const flags = (part.encrypted ? 1 : 0) | 0x0800 | (part.deflate ? 0x0008 : 0);
    const crc = crc32(part.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, flags, true);
    local.setUint16(8, method, true);
    if (!part.deflate) {
      local.setUint32(14, crc, true);
      local.setUint32(18, packed.length, true);
      local.setUint32(22, part.data.length, true);
    }
    local.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(local.buffer), name, packed);

    const dir = new DataView(new ArrayBuffer(46));
    dir.setUint32(0, 0x02014b50, true);
    dir.setUint16(4, 20, true);
    dir.setUint16(6, 20, true);
    dir.setUint16(8, flags, true);
    dir.setUint16(10, method, true);
    dir.setUint32(16, crc, true);
    dir.setUint32(20, packed.length, true);
    dir.setUint32(24, part.data.length, true);
    dir.setUint16(28, name.length, true);
    dir.setUint32(42, offset, true);
    central.push(new Uint8Array(dir.buffer), name);
    offset += 30 + name.length + packed.length;
  }
  const centralSize = central.reduce((n, b) => n + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, parts.length, true);
  end.setUint16(10, parts.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Uint8Array(Buffer.concat([...chunks, ...central, new Uint8Array(end.buffer)]));
}

/** A .sitescan as the Android app writes it: a manifest with a checksum for each file. */
async function sitescanOf(
  site: Site,
  options: { format?: string; siteJson?: string; tamperSiteJson?: boolean; deflate?: boolean; manifest?: boolean } = {},
): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const siteBytes = encoder.encode(options.siteJson ?? siteToText(site));
  const pointsBytes = encoder.encode('label,x_m,y_m\n');
  const files: Record<string, { sha256: string; bytes: number }> = {
    'site.json': { sha256: await sha256Hex(siteBytes), bytes: siteBytes.length },
    'points.csv': { sha256: await sha256Hex(pointsBytes), bytes: pointsBytes.length },
  };
  const manifest = {
    format: options.format ?? SITESCAN_FORMAT,
    appVersion: '0.1.2',
    exportedAt: SAMPLE_TIME,
    siteId: site.id,
    siteName: site.name,
    pointCount: site.points.length,
    files,
  };
  const deflate = options.deflate ?? false;
  // An edit of the same length: the size still matches, so only the checksum can catch it.
  const shipped = options.tamperSiteJson ? encoder.encode(siteToText(site).replace('Front garden', 'Front Garden')) : siteBytes;
  const parts: Part[] = [
    { name: 'site.json', data: shipped, deflate },
    { name: 'points.csv', data: pointsBytes, deflate },
  ];
  if (options.manifest !== false) {
    parts.unshift({ name: 'manifest.json', data: encoder.encode(JSON.stringify(manifest, null, 2)), deflate });
  }
  return zipOf(parts);
}

describe('importing a .sitescan', () => {
  it('reads an archive the desktop writes, as a new site with the same survey', async () => {
    const original = sample();
    const bytes = await buildSitescan(original, '0.1.0', SAMPLE_TIME);
    const { site, sourceName } = await importSitescan(bytes, 'Front-garden.sitescan');

    expect(sourceName).toBe('Front-garden.sitescan');
    expect(site.name).toBe(original.name);
    expect(site.createdAt).toBe(original.createdAt);
    expect(site.points).toEqual(original.points);
    expect(site.plants).toEqual(original.plants);
    expect(site.placed).toEqual(original.placed);
  });

  it('gives the copy a new id, so importing a file twice keeps two sites', async () => {
    const bytes = await sitescanOf(sample());
    const first = await importSitescan(bytes, 'a.sitescan');
    const second = await importSitescan(bytes, 'a.sitescan');
    expect(first.site.id).not.toBe(sample().id);
    expect(second.site.id).not.toBe(first.site.id);
  });

  it('reads the real .sitescan the Android app wrote, with deflated entries and data descriptors', async () => {
    const bytes = new Uint8Array(readFileSync(new URL('./fixtures/android-plant-survey.sitescan', import.meta.url)));
    const { site } = await importSitescan(bytes, 'android-plant-survey.sitescan');
    expect(site.name).toBe('Undo test');
    expect(site.points.length).toBeGreaterThan(0);
    expect(site.points[0].label).toBe('Origin');
  });

  it('reads deflated entries written the way Java writes them', async () => {
    const bytes = await sitescanOf(sample(), { deflate: true });
    const { site } = await importSitescan(bytes, 'deflated.sitescan');
    expect(site.points).toEqual(sample().points);
  });

  it('refuses a file whose site.json does not match its checksum, and names the file', async () => {
    const bytes = await sitescanOf(sample(), { tamperSiteJson: true });
    const error = await importSitescan(bytes, 'edited.sitescan').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SurveyError);
    expect((error as Error).message).toMatch(/site\.json does not match its checksum/);
  });

  it('refuses an archive that is not a Plant Survey export', async () => {
    const bytes = await sitescanOf(sample(), { format: 'someone-else/1' });
    await expect(importSitescan(bytes, 'other.sitescan')).rejects.toThrow(/not a Plant Survey export/);
  });

  it('refuses an archive with no manifest, since nothing can be checked', async () => {
    const bytes = await sitescanOf(sample(), { manifest: false });
    await expect(importSitescan(bytes, 'nomanifest.sitescan')).rejects.toThrow(/no manifest\.json/);
  });

  it('refuses a file that is not a zip archive', async () => {
    const bytes = new TextEncoder().encode('this is a plain text file, not a survey');
    await expect(importSitescan(bytes, 'notes.sitescan')).rejects.toThrow(/not a .sitescan archive/);
  });

  it('refuses a site.json that is valid JSON but not a site', async () => {
    const bytes = await sitescanOf(sample(), { siteJson: '{"schema":"something-else"}' });
    await expect(importSitescan(bytes, 'bad.sitescan')).rejects.toThrow(/not a site file this app can read/);
  });

  it('refuses an encrypted entry, which this app cannot read', async () => {
    const encoder = new TextEncoder();
    const bytes = zipOf([{ name: 'manifest.json', data: encoder.encode('{}'), encrypted: true }]);
    await expect(importSitescan(bytes, 'secret.sitescan')).rejects.toThrow(/encrypted/);
  });

  it('refuses a file larger than the limit before reading it', async () => {
    const bytes = new Uint8Array(MAX_SITESCAN_BYTES + 1);
    await expect(importSitescan(bytes, 'huge.sitescan')).rejects.toThrow(/too large/);
  });
});
