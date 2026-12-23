#!/usr/bin/env tsx
/**
 * Regenerates the copy of the plain-text archive that is committed to the repository (data/archive):
 * the knowledge graph and the rule file, with no designs and no feedback from this machine.
 * Run it after changing either, as `npm run archive:repo`. The local pipeline compares the two.
 */
import { join } from 'node:path';
import { DEFAULT_KNOWLEDGE_DIR, DEFAULT_RULES_FILE, REPO_ROOT } from '@ppp/services';
import { exportRepositoryArchive } from '@ppp/store';

const summary = await exportRepositoryArchive({
  knowledgeDir: DEFAULT_KNOWLEDGE_DIR,
  rulesFile: DEFAULT_RULES_FILE,
  outDir: join(REPO_ROOT, 'data', 'archive'),
  generatedAt: new Date().toISOString(),
});
console.log(`data/archive: ${summary.files.length} files, ${summary.species} species, no local designs or feedback`);
