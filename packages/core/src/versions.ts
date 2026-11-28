/**
 * The version triple travels with every result (invariant I4).
 * - modelVersion: the learned model in use. "none" until Ivy exists; the
 *   platform is fully functional without it (invariant I2).
 * - graphVersion: the curated knowledge graph, read from its manifest.
 * - ruleConfigVersion: the version of the rule configuration file in use
 *   (config/rules/), read at start-up.
 */
export const MODEL_VERSION = 'none';

export interface VersionTriple {
  modelVersion: string;
  graphVersion: string;
  ruleConfigVersion: string;
}

export function versionTriple(graphVersion: string, ruleConfigVersion: string): VersionTriple {
  return { modelVersion: MODEL_VERSION, graphVersion, ruleConfigVersion };
}

const MODEL_VERSION_MARK = Symbol.for('ppp.modelVersion');

/**
 * Records which model ordered a result (ADR-0014, invariant I4). The mark is a
 * non-enumerable symbol, so it never reaches a client's JSON; dispatch() reads
 * it and stamps the envelope's modelVersion.
 */
export function withModelVersion<T extends object>(data: T, modelVersion: string): T {
  Object.defineProperty(data, MODEL_VERSION_MARK, { value: modelVersion, enumerable: false });
  return data;
}

export function modelVersionOf(data: object): string | undefined {
  const value = (data as unknown as Record<symbol, unknown>)[MODEL_VERSION_MARK];
  return typeof value === 'string' ? value : undefined;
}
