import { appendFile, cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DesignStore,
  FeedbackLog,
  exportPlainArchive,
  exportRepositoryArchive,
  readKnowledgeGraph,
  repositoryArchiveProblems,
} from '../src/index';

/**
 * The archive committed to the repository is an export of the repository's own data: the knowledge
 * graph and the rule file, with no designs and no feedback. These tests cover the comparison that
 * the local pipeline runs on it.
 */

const REPO = join(import.meta.dirname, '..', '..', '..');

let root: string;
let knowledgeDir: string;
let rulesFile: string;
let archiveDir: string;

const problems = () => repositoryArchiveProblems({ archiveDir, knowledgeDir, rulesFile });

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'ppp-repo-archive-'));
  knowledgeDir = join(root, 'knowledge-graph');
  rulesFile = join(root, 'rules-1.0.json');
  archiveDir = join(root, 'archive');
  await cp(join(REPO, 'data', 'knowledge-graph'), knowledgeDir, { recursive: true });
  await cp(join(REPO, 'config', 'rules', 'rules-1.0.json'), rulesFile);
  await exportRepositoryArchive({ knowledgeDir, rulesFile, outDir: archiveDir, generatedAt: '2026-11-01T00:00:00.000Z' });
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('repository archive check', () => {
  it('finds nothing wrong with an archive that matches its data', async () => {
    expect(await problems()).toEqual([]);
  });

  it('reports a knowledge-graph file that changed after the export', async () => {
    await appendFile(join(knowledgeDir, 'species.csv'), '\n');
    const found = await problems();
    expect(found).toContain('knowledge-graph/species.csv is out of date');
    expect(found).toContain('checksums.sha256 is out of date');
  });

  it('reports a rule file that changed after the export', async () => {
    await appendFile(rulesFile, '\n');
    expect(await problems()).toContain('rules/rules-1.0.json is out of date');
  });

  it('reports a missing file and a file that does not belong', async () => {
    await rm(join(archiveDir, 'knowledge-graph', 'traits.csv'));
    await writeFile(join(archiveDir, 'notes.txt'), 'left behind');
    const found = await problems();
    expect(found).toContain('knowledge-graph/traits.csv is missing');
    expect(found).toContain('notes.txt does not belong in the repository copy');
  });

  it('reports local designs exported into the repository copy', async () => {
    const store = new DesignStore(join(root, 'designs'));
    await store.append(
      'd_0123456789abcdef',
      {
        type: 'DesignCreated',
        actor: { id: 'someone', interface: 'test' },
        idempotency_key: 'create',
        payload: {
          designId: 'd_0123456789abcdef',
          name: 'A private bed',
          site: { name: 'A private bed', widthM: 6, depthM: 4, sunHours: 6, soilPh: 7, hardinessZone: 7 },
          placements: [],
        },
      },
      { expectedSeq: 0 },
    );
    await exportPlainArchive({
      store,
      feedback: new FeedbackLog(join(root, 'feedback', 'feedback.ndjson')),
      knowledgeDir,
      rulesFile,
      outDir: archiveDir,
      kg: await readKnowledgeGraph(knowledgeDir),
      generatedAt: '2026-11-01T00:00:00.000Z',
    });
    expect(await problems()).toContain('designs/d_0123456789abcdef/events.ndjson does not belong in the repository copy');
  });

  it('says so when the README does not tell when the archive was generated', async () => {
    const readme = join(archiveDir, 'README.md');
    await writeFile(readme, (await readFile(readme, 'utf8')).replace(/^Generated .*$/m, ''));
    expect(await problems()).toEqual(['README.md has no "Generated <time>" line']);
  });
});
