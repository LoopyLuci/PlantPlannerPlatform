# ADR-0016: `plants.search` gives the whole catalogue in pages

**Status**: Accepted
**Date**: 2026-12-22
**Deciders**: agent proposed, project owner accepted on 2026-12-23
**Affects invariant(s)**: I9 (capability contract)

## Context

The web app loads the species list once, at start-up, with `plants.search { limit: 100 }`. 100 is also the largest
`limit` the capability accepts, and there is no way to ask for the rest. The graph has 12 species today, so nothing
shows. The planned size is about 500 (TODO P0). Past 100 species the app would be wrong without saying so:

- the plant library would list the first 100 by common name and report "100 of 100 species";
- `placement.suggest` ranks every species on the server, so it can suggest one the app does not know. That plant would
  be labelled "plant" and drawn with a default footprint;
- the copy of the list kept for offline use would be just as short.

`count` in the result already reports the true total, so a client can tell that the list is short, but cannot fetch the
remainder.

## Decision

Add an optional input `offset` (integer, 0 or more, default 0) to `plants.search`. Keep the largest `limit` at 100.
Order the matches by common name and then by URN, so that pages do not overlap or skip. `count` stays the total number of
matches. The web app asks for pages until it holds `count` species, and keeps the whole list for offline use.

## Consequences

The change is additive: existing CLI, HTTP and MCP calls behave as before, and the CLI flag and the MCP schema are
generated from the registry. At 500 species the app makes five requests at start-up instead of one. Responses to agents
over MCP stay bounded. This does not make the library fit for thousands of species, where search has to move to the
server; that needs its own decision.

## Alternatives considered

| Alternative | Why rejected |
|---|---|
| Raise the largest `limit` to 2,000 | One request, but any agent can then pull a very large result into its context, and the same limit returns again later |
| Search on the server as the person types | Fixes the library only. Names and footprints of placed and suggested plants would still be missing |
| Fetch each missing species with `plants.get_profile` when first seen | Many requests, and offline use depends on what happened to be seen |
| Leave it, and warn when the list is short | Honest, but the plants past 100 stay unusable |

## Implementation notes

`packages/registry/src/capabilities.ts` (the input), `packages/services/src/handlers.ts` (ordering and slicing),
`apps/web/src/App.tsx` (load all pages). Do this before the graph grows past 100 species.

## Verification

A services test over a generated graph of more than 100 placeholder species: the pages together equal the matches, with
no repeats. A web test: the loader stops when it holds `count` items, and the library shows the true total.
`e2e/perf/search-timing.spec.ts` already times the library with 500 placeholder species.
