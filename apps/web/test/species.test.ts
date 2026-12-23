import { describe, expect, it } from 'vitest';
import type { SpeciesSummary } from '../src/api';
import { loadAllSpecies } from '../src/species';

/** Placeholders for this test only: just enough of a summary to count and tell apart. */
const catalogue = (size: number) =>
  Array.from({ length: size }, (_, i) => ({ urn: `urn:test:species:${i}` }) as SpeciesSummary);

/** A search that pages like `plants.search`, and remembers what it was asked. */
function server(all: SpeciesSummary[], count = all.length) {
  const asked: number[] = [];
  return {
    asked,
    search: async ({ limit, offset }: { limit: number; offset: number }) => {
      asked.push(offset);
      return { ok: true, capability: 'plants.search', data: { count, items: all.slice(offset, offset + limit) } };
    },
  };
}

describe('loading the species list (ADR-0016)', () => {
  it('asks for pages until it holds every species, and no further', async () => {
    const all = catalogue(250);
    const { search, asked } = server(all);
    expect(await loadAllSpecies(search)).toEqual(all);
    expect(asked).toEqual([0, 100, 200]);
  });

  it('asks once for a list that fits one page', async () => {
    const { search, asked } = server(catalogue(100));
    expect(await loadAllSpecies(search)).toHaveLength(100);
    expect(asked).toEqual([0]);
  });

  it('gives nothing, not a short list, when a later page fails', async () => {
    const good = server(catalogue(250));
    const result = await loadAllSpecies(async (page) =>
      page.offset === 0 ? good.search(page) : { ok: false, capability: 'plants.search' },
    );
    expect(result).toBeNull();
  });

  it('stops at an empty page when the count is wrong', async () => {
    const { search, asked } = server(catalogue(120), 500);
    expect(await loadAllSpecies(search)).toHaveLength(120);
    expect(asked).toEqual([0, 100, 120]);
  });
});
