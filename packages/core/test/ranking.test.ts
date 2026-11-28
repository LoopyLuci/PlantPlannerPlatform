import { describe, expect, it } from 'vitest';
import {
  type SuggestionCandidate,
  applyOrder,
  candidateIds,
  parseOrderReply,
  rankingPrompt,
} from '../src/index';

function candidate(urn: string, commonName: string, companionScore: number): SuggestionCandidate {
  return {
    speciesUrn: urn,
    footprintM: 0.5,
    status: 'pass',
    companionScore,
    verdicts: [{ rule: 'secret_rule_name', result: 'pass', reason: 'a verdict text the model must not receive' }] as never,
    collidesWith: [],
    commonName,
    scientificName: `${commonName} scientificus`,
  };
}

const CANDIDATES = [candidate('urn:a', 'Alpha', 0.9), candidate('urn:b', 'Beta', 0.4), candidate('urn:c', 'Gamma', 0.1)];
const IDS = candidateIds(3);

describe('model-assisted ordering (ADR-0014)', () => {
  it('numbers the candidates in the rules order with stable short ids', () => {
    expect(candidateIds(3)).toEqual(['c1', 'c2', 'c3']);
    expect(candidateIds(0)).toEqual([]);
  });

  it('sends the task and the candidate data, and nothing else', () => {
    const prompt = rankingPrompt({ x: 2, y: 3 }, CANDIDATES);
    const sent = JSON.parse(prompt.user) as { point: unknown; candidates: Record<string, unknown>[] };
    expect(sent.point).toEqual({ x: 2, y: 3 });
    expect(sent.candidates.map((c) => c.id)).toEqual(IDS);
    expect(sent.candidates[0]).toEqual({
      id: 'c1',
      common_name: 'Alpha',
      scientific_name: 'Alpha scientificus',
      companion_score: 0.9,
      status: 'pass',
    });
    // Verdict text and rule names are rules' business; the model is not given them.
    expect(prompt.user).not.toContain('secret_rule_name');
    expect(prompt.user).not.toContain('a verdict text');
    expect(prompt.system).toContain('do not remove, add or judge');
  });

  it('accepts a plain JSON order that lists every id once', () => {
    expect(parseOrderReply('{"order": ["c3", "c1", "c2"]}', IDS)).toEqual({ ok: true, order: ['c3', 'c1', 'c2'] });
  });

  it('accepts the same object inside a Markdown code fence', () => {
    expect(parseOrderReply('```json\n{"order": ["c2", "c3", "c1"]}\n```', IDS)).toEqual({
      ok: true,
      order: ['c2', 'c3', 'c1'],
    });
  });

  it('refuses an empty reply, prose and non-JSON', () => {
    expect(parseOrderReply('   ', IDS)).toEqual({ ok: false, reason: 'empty_reply' });
    expect(parseOrderReply('The best order is c3, c1, c2.', IDS)).toEqual({ ok: false, reason: 'invalid_json' });
  });

  it('refuses an object without a string order array', () => {
    expect(parseOrderReply('{"ranking": ["c1", "c2", "c3"]}', IDS)).toEqual({ ok: false, reason: 'not_an_order_object' });
    expect(parseOrderReply('{"order": [1, 2, 3]}', IDS)).toEqual({ ok: false, reason: 'not_an_order_object' });
    expect(parseOrderReply('null', IDS)).toEqual({ ok: false, reason: 'not_an_order_object' });
  });

  it('refuses any order that is not a permutation of the candidates', () => {
    const cases = [
      '{"order": ["c1", "c2"]}', // missing one
      '{"order": ["c1", "c2", "c3", "c3"]}', // extra and repeated
      '{"order": ["c1", "c1", "c2"]}', // repeated, one missing
      '{"order": ["c1", "c2", "c9"]}', // unknown id
      '{"order": []}', // nothing
    ];
    for (const text of cases) {
      expect(parseOrderReply(text, IDS), text).toEqual({ ok: false, reason: 'not_a_permutation' });
    }
  });

  it('reorders the same candidates by the model order, changing nothing else', () => {
    const reordered = applyOrder(CANDIDATES, IDS, ['c3', 'c1', 'c2']);
    expect(reordered.map((c) => c.speciesUrn)).toEqual(['urn:c', 'urn:a', 'urn:b']);
    expect(reordered.map((c) => c.companionScore).sort()).toEqual(CANDIDATES.map((c) => c.companionScore).sort());
    expect(new Set(reordered)).toEqual(new Set(CANDIDATES));
  });
});
