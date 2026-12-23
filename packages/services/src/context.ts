import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { KnowledgeGraph, RuleConfig } from '@ppp/core';
import { DesignStore, FeedbackLog, readKnowledgeGraph, readRuleConfig } from '@ppp/store';
import { type ModelHubStatus, modelHubFromEnv } from './model-hub';

export const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
/** Where the repository keeps the knowledge graph and the rule file in use. */
export const DEFAULT_KNOWLEDGE_DIR = join(REPO_ROOT, 'data', 'knowledge-graph');
export const DEFAULT_RULES_FILE = join(REPO_ROOT, 'config', 'rules', 'rules-1.0.json');

export interface ServiceContext {
  dataDir: string;
  knowledgeDir: string;
  rulesFile: string;
  archiveDir: string;
  store: DesignStore;
  feedback: FeedbackLog;
  kg: KnowledgeGraph;
  rules: RuleConfig;
  now: () => Date;
  /** The optional ModelMistress link (ADR-0014). Disabled unless configured. */
  modelHub: ModelHubStatus;
}

export interface ContextOptions {
  dataDir?: string;
  knowledgeDir?: string;
  rulesFile?: string;
  now?: () => Date;
  /** Overrides the environment's model settings; tests use it to point at a stub hub. */
  modelHub?: ModelHubStatus;
}

/**
 * Builds the shared service context once per process. Every adapter (HTTP,
 * CLI, MCP) builds it the same way, so they all see the same data.
 */
export async function createContext(options: ContextOptions = {}): Promise<ServiceContext> {
  const dataDir = options.dataDir ?? process.env.PPP_DATA_DIR ?? join(REPO_ROOT, 'data');
  const knowledgeDir = options.knowledgeDir ?? process.env.PPP_KNOWLEDGE_DIR ?? DEFAULT_KNOWLEDGE_DIR;
  const rulesFile = options.rulesFile ?? process.env.PPP_RULES_FILE ?? DEFAULT_RULES_FILE;
  const kg = await readKnowledgeGraph(knowledgeDir);
  const rules = await readRuleConfig(rulesFile);
  return {
    dataDir,
    knowledgeDir,
    rulesFile,
    archiveDir: join(dataDir, 'archive'),
    store: new DesignStore(join(dataDir, 'designs')),
    feedback: new FeedbackLog(join(dataDir, 'feedback', 'feedback.ndjson')),
    kg,
    rules,
    now: options.now ?? (() => new Date()),
    modelHub: options.modelHub ?? modelHubFromEnv(process.env),
  };
}
