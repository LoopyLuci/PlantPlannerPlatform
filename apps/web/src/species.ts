import type { Envelope, SpeciesSummary } from './api';

/** The largest page `plants.search` gives. */
const PAGE_SIZE = 100;

type Search = (page: {
  limit: number;
  offset: number;
}) => Promise<Envelope<{ count: number; items: SpeciesSummary[] }>>;

/**
 * Every species in the catalogue, read page by page (ADR-0016). Gives null when any page is refused, so that a short
 * list is never shown or kept for offline use as if it were whole.
 */
export async function loadAllSpecies(search: Search): Promise<SpeciesSummary[] | null> {
  const items: SpeciesSummary[] = [];
  for (;;) {
    const envelope = await search({ limit: PAGE_SIZE, offset: items.length });
    if (!envelope.ok || !envelope.data) return null;
    items.push(...envelope.data.items);
    // An empty page also ends the loop: a wrong count must not make it run for ever.
    if (items.length >= envelope.data.count || envelope.data.items.length === 0) return items;
  }
}
