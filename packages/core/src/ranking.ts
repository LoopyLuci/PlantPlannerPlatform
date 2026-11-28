import type { SuggestionCandidate } from './rules';

/**
 * Model-assisted ordering (ADR-0014). Pure: no I/O, no clock, no network.
 *
 * The rules decide which candidates exist, with their scores, verdicts and
 * rejections. A model may only propose the order of the candidates the rules
 * kept. The prompt carries the task and the candidate data from the knowledge
 * graph; it states no horticultural fact of its own (invariant I1).
 */

export interface RankingPrompt {
  system: string;
  user: string;
}

export const RANKING_SYSTEM_PROMPT =
  'You order plant candidates for one spot in a garden plan. The rules have already accepted every ' +
  'candidate, so do not remove, add or judge any of them, and do not state any plant fact. Order them from ' +
  'most suitable to least suitable, using only the fields you are given. Reply with only a JSON object of the ' +
  'form {"order": ["c1", "c2"]} that lists every id exactly once.';

/** Stable short ids for the candidates, in the rules' order. The model answers with these, never with names. */
export function candidateIds(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `c${index + 1}`);
}

export function rankingPrompt(point: { x: number; y: number }, candidates: readonly SuggestionCandidate[]): RankingPrompt {
  const items = candidates.map((candidate, index) => ({
    id: `c${index + 1}`,
    common_name: candidate.commonName,
    scientific_name: candidate.scientificName,
    companion_score: candidate.companionScore,
    status: candidate.status,
  }));
  return { system: RANKING_SYSTEM_PROMPT, user: JSON.stringify({ point, candidates: items }) };
}

export type OrderRefusal = 'empty_reply' | 'invalid_json' | 'not_an_order_object' | 'not_a_permutation';

export type OrderReply = { ok: true; order: string[] } | { ok: false; reason: OrderRefusal };

/**
 * Checks a model's reply. It must be a JSON object `{"order": [...]}` (a
 * Markdown code fence around it is allowed) listing every id exactly once.
 * Anything else is refused, and the caller keeps the rules' order.
 */
export function parseOrderReply(text: string, ids: readonly string[]): OrderReply {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: false, reason: 'empty_reply' };
  const unfenced = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let parsed: unknown;
  try {
    parsed = JSON.parse(unfenced);
  } catch {
    return { ok: false, reason: 'invalid_json' };
  }
  const order = typeof parsed === 'object' && parsed !== null ? (parsed as { order?: unknown }).order : undefined;
  if (!Array.isArray(order) || !order.every((value) => typeof value === 'string')) {
    return { ok: false, reason: 'not_an_order_object' };
  }
  const expected = new Set(ids);
  const seen = new Set(order as string[]);
  const isPermutation =
    order.length === ids.length && seen.size === ids.length && [...seen].every((id) => expected.has(id));
  if (!isPermutation) return { ok: false, reason: 'not_a_permutation' };
  return { ok: true, order: [...(order as string[])] };
}

/** Reorders `items` (in the rules' order, matched to `ids`) by the model's order. Same items, new sequence. */
export function applyOrder<T>(items: readonly T[], ids: readonly string[], order: readonly string[]): T[] {
  const byId = new Map(ids.map((id, index) => [id, items[index]] as const));
  return order.map((id) => {
    const item = byId.get(id);
    if (item === undefined) throw new Error(`applyOrder: unknown id ${id}`);
    return item;
  });
}
