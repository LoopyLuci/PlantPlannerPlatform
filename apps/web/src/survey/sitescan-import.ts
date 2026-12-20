/**
 * Reads a `.sitescan` made by the phone app or by this window, and returns it as a new site for the
 * browser store. The file is only read: nothing is written back to it or to the phone.
 *
 * Every entry the manifest lists must be present, the right length, with the SHA-256 the manifest gives,
 * and with the CRC-32 the zip central directory gives. The zip reader takes sizes and offsets from the
 * central directory, because the Android app writes its entries with a data descriptor (the local header
 * has zeros). Only stored and deflated entries are read, which are the two methods the two apps write.
 */
import { SurveyError, type Site, newId, siteFromText } from './model';
import { SITESCAN_FORMAT, crc32, sha256Hex } from './sitescan';

/** Largest file accepted. A survey of a few hundred points is far below this. */
export const MAX_SITESCAN_BYTES = 20 * 1024 * 1024;

/** Largest entry accepted once unpacked, which stops a small file from expanding without limit. */
const MAX_ENTRY_BYTES = 50 * 1024 * 1024;

const NOT_A_SITESCAN = 'This file is not a .sitescan archive.';

export interface SitescanImport {
  /** A new site, with a new id, ready to save in this browser. */
  site: Site;
  /** The file name the person chose. */
  sourceName: string;
  /** The export time from the manifest, or null when the manifest does not give one. */
  exportedAt: string | null;
  /** The app version that wrote the file, or null when the manifest does not give one. */
  appVersion: string | null;
}

interface ManifestFile {
  sha256: string;
  bytes: number;
}

/** Reads a .sitescan. Throws [SurveyError] with a message the person can act on. */
export async function importSitescan(bytes: Uint8Array, sourceName: string): Promise<SitescanImport> {
  if (bytes.length > MAX_SITESCAN_BYTES) {
    throw new SurveyError('This file is too large to be a survey export (more than 20 MB).');
  }
  const entries = await readZip(bytes);

  const manifestBytes = entries.get('manifest.json');
  if (!manifestBytes) {
    throw new SurveyError('The archive has no manifest.json, so its files cannot be checked.');
  }
  const manifest = parseManifest(manifestBytes);

  if (!('site.json' in manifest.files)) {
    throw new SurveyError('The manifest does not list site.json, so the survey cannot be read.');
  }
  for (const [name, expected] of Object.entries(manifest.files)) {
    const data = entries.get(name);
    if (!data) throw new SurveyError(`${name} is listed in manifest.json but is missing from the archive.`);
    if (data.length !== expected.bytes) {
      throw new SurveyError(`${name} is ${data.length} bytes, but manifest.json says ${expected.bytes}.`);
    }
    if ((await sha256Hex(data)) !== expected.sha256) {
      throw new SurveyError(`${name} does not match its checksum in manifest.json. The file may be damaged or edited.`);
    }
  }

  const siteBytes = entries.get('site.json');
  if (!siteBytes) throw new SurveyError('The archive has no site.json, so the survey cannot be read.');
  const site = siteFromText(new TextDecoder().decode(siteBytes));
  return {
    site: { ...site, id: crypto.randomUUID() },
    sourceName,
    exportedAt: stringField(manifest.raw, 'exportedAt'),
    appVersion: stringField(manifest.raw, 'appVersion'),
  };
}

function parseManifest(bytes: Uint8Array): { raw: Record<string, unknown>; files: Record<string, ManifestFile> } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new SurveyError('manifest.json is not valid JSON.');
  }
  if (!isRecord(parsed) || parsed.format !== SITESCAN_FORMAT) {
    throw new SurveyError('This archive is not a Plant Survey export (its manifest names another format).');
  }
  if (!isRecord(parsed.files)) throw new SurveyError('manifest.json does not list any files.');
  const files: Record<string, ManifestFile> = {};
  for (const [name, value] of Object.entries(parsed.files)) {
    if (!isRecord(value) || typeof value.sha256 !== 'string' || typeof value.bytes !== 'number') {
      throw new SurveyError(`manifest.json has no usable checksum for ${name}.`);
    }
    files[name] = { sha256: value.sha256, bytes: value.bytes };
  }
  return { raw: parsed, files };
}

/** Reads every entry of a zip, checking each one's length and CRC-32. Returns the data by name. */
async function readZip(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = findEndOfCentralDirectory(view, bytes.length);
  if (end < 0) throw new SurveyError(NOT_A_SITESCAN);
  const count = view.getUint16(end + 10, true);
  const dirSize = view.getUint32(end + 12, true);
  const dirOffset = view.getUint32(end + 16, true);
  if (count === 0xffff || dirOffset === 0xffffffff) throw new SurveyError('This archive is too large for this reader (zip64).');
  if (dirOffset + dirSize > bytes.length) throw new SurveyError(NOT_A_SITESCAN);

  const decoder = new TextDecoder();
  const out = new Map<string, Uint8Array>();
  let at = dirOffset;
  for (let i = 0; i < count; i++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw new SurveyError(NOT_A_SITESCAN);
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const packedSize = view.getUint32(at + 20, true);
    const unpackedSize = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const localOffset = view.getUint32(at + 42, true);
    const nameStart = at + 46;
    if (nameStart + nameLength > bytes.length) throw new SurveyError(NOT_A_SITESCAN);
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    at = nameStart + nameLength + extraLength + commentLength;

    if (flags & 1) throw new SurveyError(`${name} is encrypted, and this app cannot read encrypted files.`);
    if (out.has(name)) throw new SurveyError(`${name} appears more than once in the archive.`);
    if (unpackedSize > MAX_ENTRY_BYTES) throw new SurveyError(`${name} is too large to unpack.`);

    if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new SurveyError(NOT_A_SITESCAN);
    }
    const dataStart = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
    if (dataStart + packedSize > bytes.length) throw new SurveyError(NOT_A_SITESCAN);
    const packed = bytes.subarray(dataStart, dataStart + packedSize);

    let data: Uint8Array;
    if (method === 0) {
      data = packed;
    } else if (method === 8) {
      data = await inflateRaw(packed, name);
    } else {
      throw new SurveyError(`${name} uses a compression method this app cannot read.`);
    }
    if (data.length !== unpackedSize) throw new SurveyError(`${name} unpacks to the wrong length.`);
    if (crc32(data) !== crc) throw new SurveyError(`${name} fails its CRC-32 check in the archive.`);
    out.set(name, data);
  }
  return out;
}

/** The end-of-central-directory record is the last 22 bytes, or before a comment of up to 64 KB. */
function findEndOfCentralDirectory(view: DataView, length: number): number {
  const lowest = Math.max(0, length - 22 - 0xffff);
  for (let at = length - 22; at >= lowest; at--) {
    if (view.getUint32(at, true) === 0x06054b50) return at;
  }
  return -1;
}

async function inflateRaw(packed: Uint8Array, name: string): Promise<Uint8Array> {
  try {
    const copy = new Uint8Array(packed.length);
    copy.set(packed);
    const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    throw new SurveyError(`${name} is damaged and could not be unpacked.`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringField(obj: Record<string, unknown>, key: string): string | null {
  const value = obj[key];
  return typeof value === 'string' ? value : null;
}
