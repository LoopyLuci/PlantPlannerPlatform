# ADR-0014: ModelMistress as an optional ranking hub

**Status**: Accepted
**Date**: 2026-11-27
**Deciders**: agent proposed; accepted by the project owner on 2026-11-27 (HANDOVER B-010)
**Affects invariant(s)**: I1, I2, I4, I9 (and ADR-0004, ADR-0005, ADR-0007 as constraints)

## Context

ADR-0004 says a learned model may only rank or propose candidates and must never produce a verdict. Until now no model
was connected, and `modelVersion` is `none` everywhere. ModelMistress (a sibling repository, `X:\Projects\ModelMistress`)
serves local models behind an OpenAI-compatible API on loopback, with per-peer keys, allow-lists, quotas and usage
accounting. That is the shape the platform needs: a model it can reach without holding the model itself, a key that
can be revoked, and limits that stop a bug from using the machine.

Two things would be wrong. Calling a model from the web UI would bypass `dispatch()` (I9). Reading ModelMistress's
`control.json` would hand the platform the owner's token, which can load and unload models and change every setting.

## Decision

1. ModelMistress is an optional external service. The platform reaches it only through its OpenAI-compatible route
   `POST /v1/chat/completions`, with a **peer key** (`mmk_...`) that the owner creates with an allow-list and quotas. The
   platform never reads the owner token. Without the three settings (`PPP_MODEL_URL`, `PPP_MODEL_KEY`, `PPP_MODEL_NAME`)
   the model path is off and nothing changes (I2).
2. The URL must be loopback (`127.0.0.1`, `localhost`, `::1`). The peer key is a bearer secret, so the platform refuses
   any other host rather than send it over a network it does not control.
3. A new read capability `placement.rank` takes the same input as `placement.suggest`. The rules run first and decide
   the candidate set, the companion scores, the verdicts and every rejection, exactly as before. The model may only
   propose an order for the candidates the rules kept. Its reply must be a permutation of those candidates; anything
   else (non-JSON, a missing or repeated id, an unknown id, a timeout, an HTTP error, no model configured) keeps the
   rules' order and says why in `ranking.reason`. A result that a model ordered has `ranking.reason` set to null.
4. The version triple records what decided the order (I4). When a model ordered the candidates, `modelVersion` is
   `modelmistress:<model name>` on that result. Otherwise it stays `none`. The handler sets this through a
   non-enumerable marker that `dispatch()` reads, so the marker never reaches a client's JSON.
5. Prompts carry only the task and the candidate data from the knowledge graph (ids, names, scores and status). No
   horticultural fact is written into a prompt or into code (I1).
6. The model has no write path. `placement.rank` is a read, MCP-exposed like its neighbours, and nothing it returns is
   stored in a design log, the feedback log or the archive (I3, ADR-0005, ADR-0007).
7. The capability is registered as `determinism: 'model-backed'`, so a caller can see that its order may change with the
   model, and a caller that needs a fixed answer keeps using `placement.suggest`.

## Consequences

- Easier: the platform gets a language model for ranking and, later, for search and explanations, without any model
  being installed, and without any model being able to change a verdict.
- Harder: `placement.rank` needs a running hub and a key, and a cold model load can take longer than a normal request.
  The default timeout is 30 seconds; a caller that cannot wait should use `placement.suggest`.
- Ruled out: a model deciding whether a plant may go somewhere (ADR-0004); the platform holding the owner token; a web
  page calling the hub directly.
- The owner must create the peer key and run the hub. The runbook lists the commands. The platform does not create keys.

## Alternatives considered

| Alternative | Why rejected |
|---|---|
| Read `control.json` for the owner token | Gives the platform every power of the owner; a peer key scopes it to the chat routes |
| Call the hub from the web UI | Bypasses `dispatch()`, validation and the version triple (I9) |
| Run llama.cpp inside the platform | Duplicates ModelMistress, which already manages GPU memory, loading and quotas |
| Let the model choose the candidates as well as the order | Turns a model into a source of verdicts (ADR-0004) |
| Make ranking the default for `placement.suggest` | Changes an existing deterministic answer for every caller; an opt-in capability keeps it visible |

## Implementation notes

- `packages/core/src/ranking.ts`: pure prompt building and reply checking. No I/O.
- `packages/core/src/versions.ts`: `withModelVersion` and `modelVersionOf`, the non-enumerable marker.
- `packages/services/src/model-hub.ts`: the HTTP client, loopback check and environment reading. It logs nothing about the
  key and returns only status codes, never the reply body, in errors.
- `packages/services/src/context.ts`: `modelHub` on the service context, set once at start-up (or by a test option).
- `packages/services/src/handlers.ts`: `placement.rank`. `packages/services/src/dispatch.ts`: reads the marker.
- `packages/registry/src/capabilities.ts`: `placement.rank` (one new read capability; the MCP read count goes from 11 to 12,
  under the limit of 15).
- Out of scope for this ADR and listed in TODO: embedding search for the plant library, reason suggestions for feedback
  (which must stay a suggestion a person confirms), and explanations of verdicts (which would need their own ADR).

## Verification

- `packages/core/test/ranking.test.ts`: the prompt holds only candidate data; valid, fenced, and malformed replies are
  classified; a reply that is not a permutation is refused.
- `packages/services/test/rank.test.ts`: with no model the candidates equal `placement.suggest`; a non-loopback URL is
  refused; a stub hub that reverses the order is used and recorded in `modelVersion`; bad JSON, a 401, an unreachable
  port and a timeout each keep the rules' order and name the reason; the key never appears in any output.
- The existing parity test (one handler per registered capability) and `validateRegistry` cover the new capability.
