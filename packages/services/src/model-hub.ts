import {
  type SuggestionCandidate,
  applyOrder,
  candidateIds,
  parseOrderReply,
  rankingPrompt,
} from '@ppp/core';

/**
 * The optional link to ModelMistress (ADR-0014). The platform calls the hub's
 * OpenAI-compatible chat route with a peer key. Without the three settings the
 * link is off, and every answer is the rules' order (invariant I2).
 *
 * Settings come from the environment: PPP_MODEL_URL (loopback only),
 * PPP_MODEL_KEY (a peer key, never the owner token), PPP_MODEL_NAME (a model the
 * key may use) and optionally PPP_MODEL_TIMEOUT_MS. Nothing here logs the key,
 * and errors name a status code, never a reply body.
 */

export const DEFAULT_MODEL_TIMEOUT_MS = 30_000;

export interface ModelHubConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
}

export type ModelHubOffReason =
  | 'model_not_configured'
  | 'model_url_invalid'
  | 'model_url_not_loopback'
  | 'model_timeout_invalid';

export type ModelHubStatus = { enabled: true; config: ModelHubConfig } | { enabled: false; reason: ModelHubOffReason };

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export interface ModelHubSettings {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs?: number;
}

/** Checks the settings once, at start-up. A refused setting turns the link off and names the reason. */
export function modelHubFromSettings(settings: ModelHubSettings): ModelHubStatus {
  let url: URL;
  try {
    url = new URL(settings.baseUrl);
  } catch {
    return { enabled: false, reason: 'model_url_invalid' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { enabled: false, reason: 'model_url_invalid' };
  if (!LOOPBACK_HOSTS.has(url.hostname)) return { enabled: false, reason: 'model_url_not_loopback' };
  const timeoutMs = settings.timeoutMs ?? DEFAULT_MODEL_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs < 100 || timeoutMs > 600_000) {
    return { enabled: false, reason: 'model_timeout_invalid' };
  }
  return {
    enabled: true,
    config: { baseUrl: url.origin, apiKey: settings.apiKey, model: settings.model, timeoutMs },
  };
}

export function modelHubFromEnv(env: Record<string, string | undefined>): ModelHubStatus {
  const baseUrl = env.PPP_MODEL_URL?.trim();
  const apiKey = env.PPP_MODEL_KEY?.trim();
  const model = env.PPP_MODEL_NAME?.trim();
  if (!baseUrl || !apiKey || !model) return { enabled: false, reason: 'model_not_configured' };
  const rawTimeout = env.PPP_MODEL_TIMEOUT_MS?.trim();
  const timeoutMs = rawTimeout ? Number(rawTimeout) : DEFAULT_MODEL_TIMEOUT_MS;
  return modelHubFromSettings({ baseUrl, apiKey, model, timeoutMs });
}

/** The version triple's modelVersion for a result ordered by this model (I4). */
export function modelVersionFor(modelId: string): string {
  return `modelmistress:${modelId}`;
}

export interface ModelCallOk {
  ok: true;
  text: string;
}

export interface ModelCallFailed {
  ok: false;
  reason: string;
}

/** One chat completion, non-streaming, at temperature 0. Failures carry a reason, never the key or a reply body. */
export async function askModel(
  config: ModelHubConfig,
  system: string,
  user: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ModelCallOk | ModelCallFailed> {
  let response: Response;
  try {
    response = await fetchImpl(`${config.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({
        model: config.model,
        stream: false,
        temperature: 0,
        max_tokens: 256,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    return { ok: false, reason: timedOut ? 'model_timeout' : 'model_unreachable' };
  }
  if (!response.ok) {
    await response.body?.cancel();
    return { ok: false, reason: `model_http_${response.status}` };
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { ok: false, reason: 'model_bad_response' };
  }
  const content = (body as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') return { ok: false, reason: 'model_bad_response' };
  return { ok: true, text: content };
}

export interface RankOutcome {
  candidates: SuggestionCandidate[];
  source: 'model' | 'rules';
  modelId: string | null;
  /** Why the rules' order is used, when it is. Null when a model ordered the candidates. */
  reason: string | null;
}

function rulesOrder(candidates: SuggestionCandidate[], reason: string): RankOutcome {
  return { candidates, source: 'rules', modelId: null, reason };
}

/**
 * Orders the rules' candidates with the model, when one is configured. The
 * candidates, their scores and their verdicts are never changed: the model only
 * sets the sequence. Any refusal keeps the rules' order and says why.
 */
export async function orderCandidates(
  hub: ModelHubStatus,
  point: { x: number; y: number },
  candidates: SuggestionCandidate[],
  fetchImpl: typeof fetch = fetch,
): Promise<RankOutcome> {
  if (candidates.length < 2) return rulesOrder(candidates, 'fewer_than_two_candidates');
  if (!hub.enabled) return rulesOrder(candidates, hub.reason);
  const ids = candidateIds(candidates.length);
  const prompt = rankingPrompt(point, candidates);
  const called = await askModel(hub.config, prompt.system, prompt.user, fetchImpl);
  if (!called.ok) return rulesOrder(candidates, called.reason);
  const reply = parseOrderReply(called.text, ids);
  if (!reply.ok) return rulesOrder(candidates, reply.reason);
  return {
    candidates: applyOrder(candidates, ids, reply.order),
    source: 'model',
    modelId: hub.config.model,
    reason: null,
  };
}
