# ADR-0015: Design Brief: typed goals, weights and biome context

**Status**: Proposed
**Date**: 2026-12-20
**Deciders**: agent proposed, human to accept
**Affects invariant(s)**: I1, I4, I6, I7, I9 (and ADR-0005, ADR-0008 as constraints)

## Context

PLAN phase 3 and TODO P2 call for a Design Brief: the goals a design is judged against, how much each one counts, and
the place the design is for. Nothing stores this yet. A design is judged by the fixed rules in the rules engine, whose
thresholds live in a versioned file (ADR-0008). The next P2 item, variant generation, has to optimise against an explicit
objective. Without a brief it would optimise a hidden one, and nobody could inspect or change what it was asked to do.

Three constraints shape the options. The brief holds goals and weights, not horticultural facts, so it cannot carry
claims about plants (I1). A brief edit changes results, so it must be recorded and versioned (I4, I7). Writes go through
`dispatch()` (I9), and MCP stays read-only (ADR-0005).

## Decision

1. A brief is a record attached to one design. It holds:
   - `goals`: a list. Each goal has a `kind` from a closed list and a `weight` from 0 to 1.
   - `biome`: a reference to a biome node in the knowledge graph, or none.
   - `note`: free text for people. Rules never read it.
2. Weights are relative. The engine normalises them when it uses them, so weights 2, 1, 1 mean the same as 0.5, 0.25,
   0.25. A goal with weight 0 is kept and ignored.
3. The closed list of goal kinds is data in a versioned file (ADR-0008), not code. Adding a kind is a reviewed change to
   that file. The engine ships with no kinds until the owner names them (see question 1).
4. Biome context cites a graph node by id. A brief cannot state a horticultural fact. A design whose biome has no graph
   node records `none`, and the engine reports that it used no biome.
5. Every change is one event, `design.brief_set`, appended to the design log (I7). The brief's version is its position in
   that log. A result that used a brief records that version.
6. Two capabilities, both defined once in `packages/registry` (I9):
   - `design.brief_get`: read, exposed over MCP.
   - `design.brief_set`: write, human-facing API and CLI only, with an idempotency key and confirmation, as other writes.

No model is involved, so nothing here depends on one (I2).

## Consequences

- Results that use a brief need a version to show which brief they used. The version triple in I4 has no slot for it. Adding
  one changes I4's wording, which needs its own ADR, as ADR-0012 did for I5. Results for a design with no brief keep the
  triple unchanged.
- The brief is inspectable and editable through the existing design log, so a person can see what a variant was optimised
  for, and replay gives the same brief at any point (I6).
- Variant generation (the next P2 item) depends on this record and must not start before it is accepted.

## Open questions for the owner

1. Which goal kinds exist first? The draft names none. A brief with no goals scores nothing, and that is the only
   behaviour until the list is agreed.
2. Does `briefVersion` join the version triple (I4), or do results only record the design log position they read?
3. Can a design exist with no brief? The draft says yes, and the current fixed rules apply in that case.

## Alternatives considered

- **Free-text brief read by a model.** Rejected: the model would decide the objective, which breaks I1 and I2.
- **One brief shared by all designs.** Rejected: designs sit in different places and need different goals.
- **Brief stored in the design file, outside the log.** Rejected: an edit would not be recorded or replayable (I7).

## Verification a build must show first

Written before the code, and each failing without it:

- Weights normalise: 2, 1, 1 gives the same result as 0.5, 0.25, 0.25.
- A goal with weight 0 has no effect on the score.
- An unknown goal kind is refused with a message that names it.
- A biome that is not a graph node is refused, or recorded as `none` and reported.
- One `design.brief_set` appends one event, and replaying the log gives the same brief.
- `design.brief_get` is exposed over MCP and `design.brief_set` is not (ADR-0005).
