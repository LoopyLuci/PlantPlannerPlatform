/**
 * Reads the planting-plan CSV that `design.export_planting_plan` writes (placements.csv). A port of
 * the Android app's PlacementsCsv. Rows are never partly imported: one bad row refuses the file.
 */
import { type PlantPlacement, SurveyError } from './model';

export const PLACEMENTS_HEADER = [
  'placement_id',
  'species_urn',
  'common_name',
  'scientific_name',
  'x_m',
  'y_m',
  'footprint_m',
  'pinned',
] as const;

/** Largest file accepted, in bytes. A real planting plan is a few kilobytes. */
export const MAX_PLAN_BYTES = 5 * 1024 * 1024;

export function parsePlacementsCsv(text: string): PlantPlacement[] {
  const rows = splitRows(text).filter((row) => row.some((cell) => cell.trim() !== ''));
  if (rows.length === 0) throw new SurveyError('The file is empty.');
  const header = rows[0].map((h) => h.trim());
  const index = new Map(PLACEMENTS_HEADER.map((name) => [name, header.indexOf(name)]));
  const missing = PLACEMENTS_HEADER.filter((name) => (index.get(name) ?? -1) < 0);
  if (missing.length > 0) {
    throw new SurveyError(`This is not a planting plan file. Missing columns: ${missing.join(', ')}.`);
  }

  const plants = rows.slice(1).map((row, i): PlantPlacement => {
    const line = i + 2;
    const cell = (name: (typeof PLACEMENTS_HEADER)[number]): string => (row[index.get(name) ?? -1] ?? '').trim();
    const number = (name: (typeof PLACEMENTS_HEADER)[number]): number => {
      const value = Number(cell(name));
      if (cell(name) === '' || !Number.isFinite(value)) throw new SurveyError(`Line ${line}: ${name} is not a number.`);
      return value;
    };
    const id = cell('placement_id');
    if (id === '') throw new SurveyError(`Line ${line}: placement_id is empty.`);
    const footprint = number('footprint_m');
    if (footprint < 0) throw new SurveyError(`Line ${line}: footprint_m is negative.`);
    return {
      id,
      speciesUrn: cell('species_urn'),
      commonName: cell('common_name'),
      scientificName: cell('scientific_name'),
      xM: number('x_m'),
      yM: number('y_m'),
      footprintM: footprint,
      pinned: cell('pinned').toLowerCase() === 'true',
    };
  });
  if (plants.length === 0) throw new SurveyError('The plan has no plants.');
  return plants;
}

/** RFC 4180 style: quoted cells may hold commas, line breaks and doubled quotes. */
export function splitRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        cell += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\r') {
      // Carriage returns are dropped; the line feed ends the row.
    } else if (c === '\n') {
      row.push(cell);
      cell = '';
      rows.push(row);
      row = [];
    } else {
      cell += c;
    }
  }
  if (quoted) throw new SurveyError('The file has an unclosed quote.');
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}
