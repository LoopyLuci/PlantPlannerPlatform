import { describe, expect, it } from 'vitest';
import { EditHistory } from '../src/survey/history';
import { parsePlacementsCsv, splitRows } from '../src/survey/csv';
import {
  SITE_SCHEMA,
  SurveyError,
  emptySite,
  siteFromText,
  siteToText,
  type Site,
} from '../src/survey/model';
import { feedbackUrl, validateFeedback, MAX_BODY } from '../src/survey/feedback';
import { DEFAULT_SETTINGS, parseSettings, saveSettings, loadSettings, validTurnStep } from '../src/survey/settings';

function sample(): Site {
  return {
    id: 'site-123',
    name: 'Front garden',
    createdAt: '2026-11-28T10:00:00Z',
    points: [
      { id: 'p1', label: 'Origin', x: 0, y: 0, distanceM: null, bearingDeg: null, heightM: 0, note: '' },
      { id: 'p2', label: 'Tree, A', x: 3, y: 4, distanceM: 5, bearingDeg: 36.8699, heightM: 1.2, note: 'say "hi"' },
    ],
    plants: [
      { id: 'pl1', speciesUrn: 'urn:x', commonName: 'Herb', scientificName: 'Herba', xM: 1, yM: 2, footprintM: 0.3, pinned: true },
    ],
    placed: [
      { id: 'o1', assetId: 'terracotta-pot', eastM: 1, northM: 1, upM: 0, yawDeg: 45, parentId: null },
    ],
  };
}

describe('site file', () => {
  it('round-trips a site through the Android schema', () => {
    const site = sample();
    const text = siteToText(site);
    expect(JSON.parse(text).schema).toBe(SITE_SCHEMA);
    expect(siteFromText(text)).toEqual(site);
  });

  it('reads older files that have no plants or placed objects', () => {
    const older = JSON.stringify({ schema: SITE_SCHEMA, id: 'a', name: 'b', createdAt: 'c', points: [] });
    expect(siteFromText(older)).toEqual({ id: 'a', name: 'b', createdAt: 'c', points: [], plants: [], placed: [] });
  });

  it('refuses another schema, bad JSON and a broken point with a readable message', () => {
    expect(() => siteFromText('{"schema":"other/1"}')).toThrow(SurveyError);
    expect(() => siteFromText('not json')).toThrow('not valid JSON');
    const broken = JSON.stringify({ schema: SITE_SCHEMA, id: 'a', name: 'b', createdAt: 'c', points: [{ id: 'p', label: 'x', x: 'no', y: 0 }] });
    expect(() => siteFromText(broken)).toThrow(/point 1/);
  });

  it('starts an empty site with a UTC timestamp to the second', () => {
    const site = emptySite('Yard', new Date('2026-11-28T10:00:00.123Z'));
    expect(site.createdAt).toBe('2026-11-28T10:00:00Z');
    expect(site.points).toEqual([]);
  });
});

describe('planting plan CSV', () => {
  const header = 'placement_id,species_urn,common_name,scientific_name,x_m,y_m,footprint_m,pinned';

  it('reads the export written by design.export_planting_plan', () => {
    const plants = parsePlacementsCsv(`${header}\np1,urn:a,"Sage, common",Salvia,1.5,2,0.5,true\np2,urn:b,Mint,Mentha,3,4,0.3,false\n`);
    expect(plants).toEqual([
      { id: 'p1', speciesUrn: 'urn:a', commonName: 'Sage, common', scientificName: 'Salvia', xM: 1.5, yM: 2, footprintM: 0.5, pinned: true },
      { id: 'p2', speciesUrn: 'urn:b', commonName: 'Mint', scientificName: 'Mentha', xM: 3, yM: 4, footprintM: 0.3, pinned: false },
    ]);
  });

  it('refuses a file with missing columns, a bad number or no plants, and imports nothing from it', () => {
    expect(() => parsePlacementsCsv('a,b\n1,2\n')).toThrow(/Missing columns/);
    expect(() => parsePlacementsCsv(`${header}\np1,u,c,s,oops,2,0.5,true\n`)).toThrow(/x_m is not a number/);
    expect(() => parsePlacementsCsv(`${header}\n`)).toThrow(/no plants/);
    expect(() => parsePlacementsCsv('')).toThrow(/empty/);
  });

  it('handles quotes, doubled quotes, CRLF and an unclosed quote', () => {
    expect(splitRows('a,"b ""c""",d\r\n1,2,3\r\n')).toEqual([['a', 'b "c"', 'd'], ['1', '2', '3']]);
    expect(() => splitRows('a,"b')).toThrow(/unclosed quote/);
  });
});

describe('edit history', () => {
  it('undoes and redoes, and a new edit clears the redo stack', () => {
    const h = new EditHistory<number>(10);
    h.record('add', 0);
    h.record('move', 1);
    expect(h.undoLabel).toBe('move');
    expect(h.undo(2)).toEqual({ label: 'move', state: 1 });
    expect(h.redoLabel).toBe('move');
    expect(h.redo(1)).toEqual({ label: 'move', state: 2 });
    h.undo(2);
    h.record('turn', 1);
    expect(h.canRedo).toBe(false);
  });

  it('drops the oldest step once the limit is reached', () => {
    const h = new EditHistory<number>(2);
    h.record('a', 0);
    h.record('b', 1);
    h.record('c', 2);
    expect(h.undo(3)?.state).toBe(2);
    expect(h.undo(2)?.state).toBe(1);
    expect(h.undo(1)).toBeNull();
  });

  it('keeps at least one step', () => {
    expect(() => new EditHistory<number>(0)).toThrow();
  });
});

describe('settings', () => {
  it('keeps only the turn steps the settings offer', () => {
    expect(validTurnStep(90)).toBe(90);
    expect(validTurnStep(30)).toBe(45);
    expect(parseSettings({ turnStepDeg: 'x', snapPlants: 'yes' })).toEqual(DEFAULT_SETTINGS);
  });

  it('reads and writes through storage, and survives storage that throws', () => {
    const store = new Map<string, string>();
    const fake = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    saveSettings({ turnStepDeg: 15, snapPlants: false }, fake);
    expect(loadSettings(fake)).toEqual({ turnStepDeg: 15, snapPlants: false });
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); } };
    expect(loadSettings(broken)).toEqual(DEFAULT_SETTINGS);
    expect(() => saveSettings(DEFAULT_SETTINGS, broken)).not.toThrow();
  });
});

describe('feedback', () => {
  it('asks for a title and details before sending', () => {
    expect(validateFeedback({ kind: 'bug', title: 'short', details: 'x' })).toHaveLength(2);
    expect(validateFeedback({ kind: 'feature', title: 'Add a grid to the plan', details: 'Please add a grid.' })).toEqual([]);
  });

  it('builds a GitHub new-issue link with the labels and a cut body', () => {
    const url = feedbackUrl({ kind: 'bug', title: 'Undo loses a point', details: 'It happened.' }, '0.1.0', 'Chrome');
    const params = new URL(url).searchParams;
    expect(url.startsWith('https://github.com/LoopyLuci/PlantPlannerPlatform/issues/new?')).toBe(true);
    expect(params.get('title')).toBe('[Bug] Undo loses a point');
    expect(params.get('labels')).toBe('bug,from-app');
    expect(params.get('body')).toContain('version 0.1.0');
    const long = feedbackUrl({ kind: 'feature', title: 'A long request', details: 'x'.repeat(5000) }, '0.1.0', 'Chrome');
    expect(new URL(long).searchParams.get('body')!.length).toBeLessThanOrEqual(MAX_BODY);
  });
});
