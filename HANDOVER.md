# HANDOVER.md: state snapshot

**Last updated**: 2026-11-28 by agent (Claude, desktop Survey window and the ModelMistress live check)
**Phase**: 0 (nearly complete) and the first half of Phase 1. See [PLAN.md](PLAN.md).
**Git**: public repository https://github.com/LoopyLuci/PlantPlannerPlatform on `main`, at `b29a5a4`. Committed on `feat/android-plan-editor` since then: the durability watchdog and `design.export_planting_plan` (`0490212`), the Android survey app and its later commits, the ModelMistress ranking (`374d0e0`), the desktop Survey window (`556958f`), and the Android AR assets, undo and settings (`20c5c89`). Hosted CI passed on `4995c9e` and `7cdeb13`. The design transcript export stays out of the repository (B-006).

## Read this first

An agent starting here must read this file after [AGENTS.md](AGENTS.md). Update it at the
end of every session, not the start.

## What exists now

| Area | State | Where |
|---|---|---|
| Capability registry | 22 capabilities. 12 are MCP read tools (limit 15). Validated by tests. | `packages/registry` |
| Core logic | Rules engine `rules-1.0` (thresholds from a file), knowledge-graph loader with an edge index, design reducer, feedback router, canonical JSON | `packages/core` |
| Storage | Hash-chained NDJSON per design, snapshots, projection cache, integrity check, torn-tail repair, feedback log, plain-text archive | `packages/store` |
| Services | `dispatch()`, one handler per capability, starter template | `packages/services` |
| HTTP API | `POST /api/v1/capabilities/{id}`, `GET /api/v1/openapi.json`, `GET /api/v1/health`, static web app | `apps/server` |
| CLI | `npm run cli -- <capability> [--flags]`, generated from the registry | `apps/cli` |
| MCP | stdio JSON-RPC, read-only tools | `apps/mcp` |
| Web editor | Ten windows in a side navigation (Plan, 3D view, Side elevation, Site, Survey, Plant library, Placed plants, Plant details, Designs, Data health). Survey is the desktop version of the phone's survey app; its sites are kept in this browser (see TODO P1). Live rules, undo, suggestions, feedback form. Offline: service worker, IndexedDB outbox for placement writes (ADR-0011), export of waiting changes, warning on leaving with changes waiting. 3D module prefetched and shaders compiled when idle (ADR-0013). | `apps/web` |
| Knowledge graph | `kg-2026.10`, status `seed-unreviewed`, 12 species, 10 companion edges, 4 sources (unchanged) | `data/knowledge-graph` |
| Rule thresholds | `rules-1.0`, in a versioned file | `config/rules/rules-1.0.json` |
| Local pipeline | `npm run ci` (tiers quick, standard, full) with preflight, lock, logs in `.ci/`. Pre-push hook installed on this clone (`.githooks/`, `core.hooksPath`). | `scripts/ci.ts`, `.githooks/` |
| Tests | 154 unit tests across packages and the web model (`npm run check` passes). Browser journeys in `e2e/` (run by `npm run e2e`). Process-kill test and `npm run bench`. Perf measurements in `e2e/perf/` (run by `npm run perf:3d`, not in CI). | `packages/*/test`, `apps/*/test`, `apps/web/test`, `e2e/`, `scripts/` |

## Environment

- Windows 10, Git for Windows (Git Bash), PowerShell 7. In PowerShell, set an environment variable with `$env:NAME = "value"`, not `NAME=value`.
- Node 24.11.1, npm 11.15.0. The project supports Node 20.11 and later.
- Ports: the server uses `127.0.0.1:4010` by default. Environment variables: `PPP_DATA_DIR`, `PPP_KNOWLEDGE_DIR`, `PPP_RULES_FILE`, `PPP_HOST`, `PPP_PORT`, `PPP_ACTOR`, `PPP_E2E_CHANNEL`.
- Scratch data during testing lives in `E:\tmp\ppp-*` or the Playwright temp directory. The real store is `data/designs/` (gitignored).
- `.gitattributes` keeps text files in LF.
- Google Chrome is not installed on this machine. Microsoft Edge is at `C:\Program Files (x86)\Microsoft\Edge`. End-to-end tests use it with `PPP_E2E_CHANNEL=msedge`. Without that variable they use the Chromium that `npx playwright install chromium` downloads.
- The server on port 4010 was restarted by the owner on 2026-11-01 with `npm start`. The server runs from source, so restart it after server-side changes. The web app is served from `apps/web/dist`, so run `npm run build` after web changes.

## Known issues

- **Clearing site data loses queued changes.** Closing or reloading the page with changes waiting asks the person first. Clearing this origin's storage in the browser's settings removes the queue, and the page cannot detect or warn about it. The browser is asked to persist storage on start, which only reduces eviction under pressure. The export button saves the queue as a file. A decision is needed (B-008).
- **The first 3D open is at the 100 ms gate, not reliably under it.** Before the fixes it took about 398 ms. Two causes: `React.lazy` suspended for about 330 ms even with the module cached, and the first draw compiled every shader. The module is now prefetched when idle and held in state, and a hidden scene compiles the shaders in idle time (`warmUpScene`). Three runs of `npm run perf:3d` on this machine gave first opens of 84, 98 and 104 ms, and later opens of 61 to 68 ms. Reference hardware is still needed (B-009).
- **ADR-0013 is accepted, but its text is out of date.** Its implementation notes describe the import being discarded, and it has no warm-up. The ADR is not edited, so a follow-up ADR should record the state-held module and the shader warm-up.
- The 100 ms gate in `perf:3d` covers the scene update and the first frame, plus the write. The design fetch that precedes a mount is not timed, and the numbers come from one headless machine.
- The page has one banner, and the last message wins. An offline error from a background call can replace the archive message, so the archive test accepts either offline message.
- Two tabs share one queue and drain it under a Web Lock (`withOutboxLock`). The browser test passes with the lock bypassed too, because idempotency keys absorb a duplicate send. The lock stops duplicate requests; it is not shown to be needed for correctness.
- Offline create and archive of a design are refused. Archive now shows a message, but there is no offline path for either.
- The local pipeline does not regenerate the archive; it verifies the committed checksums. The GitHub workflow regenerates and then checks. A decision is needed on whether CI should call `npm run ci` so the two cannot drift.
- `loadState` replays the log on a cache miss. Fine at this size.
- The web app loads all species at start-up (about 12). Move search to the server before the library grows. The search gate at 500 species is not measured in the browser; the synthetic core test passes at 500.
- The sun value is one number for the whole site. It is not computed from geometry yet.
- Companion radius (2.5 m), canopy-overlap threshold (0.25 m) and the other `rules-1.0` values are unvalidated.
- The seed values are unverified (see B-004). Every trait is graded C on purpose.
- The server has no authentication. It is safe only because it binds to localhost. Do not bind it to a network address.
- The kill test never produced a partial final line in 1,000 kills. Torn-line repair is covered by unit tests that write a partial line by hand.
- The 3D view has no labels. Plants are listed beside it.
- The 3D chunk (about 560 kB, three.js) triggers Vite's size warning.
- The 200-plant test design overlaps heavily, so the side elevation draws one mass. It is a test artefact, not a planning case.
- Mobile layout: checked at 375 px for the side elevation (no horizontal scroll). The 3D view was not checked at phone width.
- **Survey sites exist only in this browser.** The desktop Survey window keeps sites in IndexedDB (`ppp-survey`). Clearing this origin's site data removes them, and nothing warns about it. The `.sitescan` export is the copy; there is no server-side copy and no import on the desktop yet (Q5).
- **The desktop Survey window is partly checked.** Browser checks on 2026-11-28 covered points, plan clicks, assets, snapping, undo and redo, reload, export and the design import. Dragging a point, turn and remove are run by the journey `e2e/survey.spec.ts` (2026-11-28, Edge). Not run: dragging an object on the plan, and the 3D view (no WebGL here; the view shows its fallback message, as the main 3D view does in this sandbox).
- `PLAN.md` status was corrected by ADR-0012, which was accepted and applied in `8d6a5de`.

## Open questions

| # | Question | Blocks | Needs |
|---|---|---|---|
| Q1 | Should the sun engine cache per solar hour or per placement point? | Phase 2 design | ADR + human decision |
| Q2 | Federated training: Flower or a custom gRPC and FedAvg? | Phase 3 | ADR |
| Q3 | Should archived designs be included in the plain-text archive by default? (Currently yes, marked `archived: true`.) | archive format | Human decision |
| Q4 | Should the 3D view get a density summary above a plant count, or labels for selected plants only? | Phase 1 polish | Human decision |
| Q5 | Should the desktop Survey window import a `.sitescan` (or `site.json`) made on the phone, so a site can be finished on the desktop? | Survey parity, sites in two places | Human decision (suggested: yes, read-only copy into the browser store, never back to the phone) |

## Blocked on human

- **B-001** (resolved): ADRs `0001` to `0012` accepted by the project owner on 2026-11-01. **ADR-0013** accepted by the owner on 2026-11-01 (its text is out of date; see Known issues). Accepted ADRs are immutable; a change needs a new ADR.
- **B-002** (resolved): Licences adopted as proposed. Apache-2.0 for the software (`LICENSE`), CC-BY-4.0 for the knowledge graph (`data/knowledge-graph/LICENSE`).
- **B-003** (resolved): Git initialised on `main` with the owner's approval; commits follow the approval rule in `CONTRIBUTING.md` (ADR-0010).
- **B-004**: Verify or replace the two placeholder citations for `SRC-EXT-FAMILY` and `SRC-EXT-GENERIC`, and supply per-trait handbook references for `SRC-SEED`. `SRC-LORE` stays graded C. Why: traits and edges that cite placeholders stay C-grade, and the seed expansion waits on real sources. Candidate leads are in [docs/curation/citation-candidates.md](docs/curation/citation-candidates.md); none is a citation yet. Suggested decision: a curator reads the candidates and starts with about 12 species and one handbook.
- **B-005**: Confirm the feedback routes in ADR-0007 and who reviews the curation queue. Why: feedback is only useful if someone reads the queue. Suggested decision: accept the four routes; the project owner reviews the curation queue until a curator is named.
- **B-006**: Keep the design transcript export out of the repository. The files `We_are_going_to_design_and_develop_a_next_generation_and.md` and `.json` at the repo root are ignored by `.gitignore`, and git has never tracked them. Why: they are the raw chat export the requirements came from and may contain personal material. Suggested decision: keep them ignored, and move them to private storage.
- **B-008**: Decide whether to accept the site-data risk, or keep a server-side copy of queued changes. Why: clearing browser data loses queued offline changes, and the page cannot warn about it. Suggested decision: accept the risk, with the export button as mitigation. A server-side copy needs its own ADR, because it changes how offline writes apply.
- **B-009**: Run `npm run perf:3d` on the target laptop and record the numbers in the docs. Why: the 100 ms gate and the 60 fps gate are only measured on this machine. Suggested decision: run it once with the browser installed, and send the contents of `test-results/perf-3d.json` and `test-results/perf-plan-to-3d.json`.
- **B-010** (resolved 2026-11-28): ADR-0014 (ModelMistress as an optional ranking hub, `placement.rank`) was accepted by the project owner on 2026-11-27. The owner's ModelMistress session then created the peer key `ppp-garden` on the live hub (30 requests a minute, 200000 tokens a day, 2 concurrent, model pattern `qwen3*`). The key value is kept outside every repository and is not written here. Live run: a scratch design in `D:\ClaudeCodeTemp\PlantPlannerPlatform\rank-check` (through `PPP_DATA_DIR`, so the owner's `data/` was not written), then `placement.rank` at (2, 3) with limit 6 and `PPP_MODEL_NAME=Qwen3VL-4B-Instruct-Q4_K_M`. The result had `ranking.source` `model` and `modelVersion` `modelmistress:Qwen3VL-4B-Instruct-Q4_K_M`. The first call hit `model_timeout` at the default 30 s while the model loaded, so the check passed with `PPP_MODEL_TIMEOUT_MS=180000`. Decided by the owner on 2026-11-28: the key keeps all three models the pattern `qwen3*` matches (`Qwen3.5-0.8B-UD-IQ2_XXS`, `Qwen3.8-27B-UD-Q5_K_XL`, `Qwen3VL-4B-Instruct-Q4_K_M`), so the one-model allow-list in the original B-010 wording is not used. The platform selects `Qwen3VL-4B-Instruct-Q4_K_M` through `PPP_MODEL_NAME`. Timing measured again on 2026-11-28 with a scratch design: two calls at the 30 s default both timed out (about 31 s each), and the model was not loaded by them. A call at 180 s then took about 60 s, which was the load, and the next call took about 1.3 s. The default stays at 30 s. `docs/runbooks/model-hub.md` (step 4) says to warm the model with one call at 180 s. Not measured: how long the hub keeps an idle model loaded. The order returned matched the rules order for this spot, so the run shows the path works; it does not show the model ranks well, and ranking quality is not evaluated.

## Latest verification (2026-12-20)

- 2026-12-20: `npm run check` clean: typecheck, 237 of 237 unit tests in 22 files, and the production build. `npm run e2e` 13 of 13 on four full runs in a row (before the J1 fix, two of four runs failed on J1). The J1 fix is on branch `feat/undo-survey-journey`, not yet pushed; the pre-push gate runs the same e2e suite.
- 2026-11-28: `npm run check` clean: typecheck, 237 of 237 unit tests in 22 files (the Survey tests are `apps/web/test/survey-*.test.ts`, 45 in all), and the production build. The build still warns that the three.js chunk is over 500 kB. Browser checks of the desktop Survey window ran on the Vite dev server (`ppp-web-dev`), not on the built app.
- 2026-11-28 (later): `npm run check` clean again, 237 web tests. `npm run e2e` 13 of 13 on Edge, including the new Survey journey (`e2e/survey.spec.ts`). Android `testDebugUnitTest assembleDebug`: 129 unit tests, 0 failures (two new, for the Undo fix).
- 2026-11-26: `npm run typecheck` clean and `npm test` 167 of 167 passing, including the watchdog and planting-plan export tests. `npm run build` was not re-run in this pass.
- `npm run check` clean on 2026-11-21, before the export work: typecheck, 164 unit tests, build.
- Watchdog capability `durability.watchdog_status` over the live HTTP API: status
  healthy with six probes (`chainIntegrity`, `tornTail`, `snapshotConsistent`,
  `eventLoopLag`, `memoryRss`, `heartBeat`) and the version triple. Server boots
  with a background watchdog process (`PPP_WATCHDOG=1`).

- Hosted CI: `4995c9e` and `7cdeb13` passed on GitHub. `26cc26f` was not checked.
- `npm run perf:3d` (headless Chromium, this Windows machine): 200 plants: frame median 16.7 ms (59.9 fps), worst 16.8 ms over 180 frames; write median 12 to 14 ms; scene update plus first frame 60 to 66 ms; search median 10.2 ms at 12 species (worst 12 ms, gate 50 ms).
- Plan-to-3D (`e2e/perf/plan-to-3d.spec.ts`): first open 84, 98 and 104 ms across three runs; later opens 61 to 68 ms.
- `npm run kill-test -- --iterations 1000 --seed 20261101` (2026-11-01): 1,000 kills, 21,746 acknowledged writes, 0 failed, 0 interrupted lines repaired.
- `npm run bench` (2026-11-01): 50 plants evaluate in 0.34 ms (median) against a 50 ms gate; 200 plants in 5.7 ms.
- Not verified: the 100 ms gate on reference hardware; the 60 fps gate on reference hardware; search at 500 species in the browser; a species never opened online cannot be added offline.

## Session log (most recent first)

| Date | Agent | Summary | State after |
|---|---|---|---|
| 2026-11-28 | agent (Claude, Undo fix and Survey journey) | Android: Undo during a pending move now cancels the move, as its Cancel button does (`undoCancelsMove` in `EditHistory.kt`); the Undo button is enabled while a move waits. The 2026-11-27 device run had found that Undo reverted the last turn instead. Unit tests: 129 pass (20 suites), 0 failures. Desktop: `e2e/survey.spec.ts` places a raised bed, turns it, removes it, adds a point 5 m north and drags it on the plan; it passes on Edge, and `npm run e2e` is 13 of 13. Not committed. | Device check of the Undo fix on the Nokia still open. Survey object drag and the 3D view are still unchecked. |
| 2026-11-28 | agent (Claude, desktop Survey window) | A Survey window in `apps/web` (`#/survey`), the desktop version of the phone's survey app minus AR capture and the updater. Sites are kept in this browser (IndexedDB `ppp-survey`), so they are not design events. It has points by distance and bearing with heights, a plan (select, add point on plan, drag, pan, zoom), side elevation, area and perimeter, beds, pots and plants with snapping, turn, move and remove, undo and redo (100 steps), plant import from `placements.csv` and from the open design, a 3D view, `.sitescan` export in the phone's format (DATA_FORMATS.md section 10), settings, and a feedback link. The pure modules are in `apps/web/src/survey` and tested (45 tests). Browser checks on the dev server: points by form and by plan click, a bed, a pot and a herb snapped into the pot, undo and redo, reload (the site stayed), export (the zip's CRC-32 and each SHA-256 in the manifest checked out), and the design plants import. The one defect found in review, object drags that accumulated their deltas, was fixed before the checks. Delete (after confirming) was run on the test site, which was then removed. Not run: plan drags, turn, remove, and the 3D view (no WebGL here). Survey sites exist only in the browser; Q5 asks whether the desktop should import a phone `.sitescan`. | Committed as `556958f` on `feat/android-plan-editor`. `npm run check` passes. |
| 2026-11-28 | agent (Claude, ModelMistress live check) | Live run of `placement.rank` on the owner's hub. The owner's ModelMistress session created peer key `ppp-garden` (its value is not in this log). The check design was made with the CLI in a scratch data folder (`PPP_DATA_DIR` under `D:\ClaudeCodeTemp`), so `data/` was not written. First call: `model_timeout` at 30 s, and the rules order was kept, as designed. Second call with `PPP_MODEL_TIMEOUT_MS=180000`: `ranking.source` `model`, `modelVersion` `modelmistress:Qwen3VL-4B-Instruct-Q4_K_M`, and the order matched the rules order for this spot. The scratch folder was removed afterwards. | Passed. The owner kept all three models on the key (B-010). The ranking code it checked is committed as `374d0e0`. |
| 2026-11-27 | agent (Claude, ModelMistress ranking) | Optional ModelMistress link for ranking. New read capability `placement.rank` runs the same rules as `placement.suggest`, then asks a local model (through a ModelMistress peer key, on loopback only) to order the candidates. The model can only set the order; it cannot add, remove, score or write anything. A complete valid order is applied and recorded as `modelVersion: modelmistress:<model>`; any refusal (no model, unreachable, timeout, bad JSON, a non-permutation, an HTTP error) keeps the rules order and sets `ranking.reason`. `dispatch` reads the version from a non-enumerable mark, so it never reaches the JSON. ADR-0014 accepted by the owner the same day. Runbook: `docs/runbooks/model-hub.md`. Tests: 25 new (8 core, 17 services, the services ones use a stub hub on loopback); `npm run check` passes with 192 tests. Not run against a live hub, because no peer key exists yet. | Committed as `374d0e0`. B-010 was resolved on 2026-11-28 (the owner created the peer key). |
| 2026-11-27 | agent (Claude, Android, AR undo, redo and settings) | Undo and redo for every AR edit (survey points, placements, moves, turns, removals), with Undo and Redo buttons under the map. Turn left and Turn right, with a turn step of 15°, 45° or 90° set in AR settings (Settings button in the top bar). Plant snapping can be turned off in the same settings. Settings are kept on the device. Undo is cleared when a saved site is lined up again. Unit tests: 127 pass (20 suites), including `EditHistoryTest` and `ArSettingsTest`. On the Nokia 7.2 over USB: installed, the Settings dialog checked and saved (turn step 90°, snapping on; the phone was left at 90°). Placement on a floor, undo and redo on a floor, snapping, move and the 3D view not yet run, because the camera had no floor in view. Later the same day the Nokia was not on USB; after reconnecting, the device tests ran on the "Placement test" site. Gradle `testDebugUnitTest assembleDebug`: BUILD SUCCESSFUL, 127 tests, 0 failures. Results: the camera found a desk surface, not the floor, so every placement was on the desk. Round bed, Terracotta pot and Shrub placed; Undo and Redo worked for each; the shrub went into the pot ("Shrub is in the Terracotta pot"). Taps on placed objects did not select them at first. Reopening the AR screen needs the site lined up again (an origin tap, then a second tap at least 20 cm away); after that, taps select the shrub. On the device: Turn right, undo and redo worked; Remove and undo worked; Move, undo and redo worked. The 3D view showed the two plants but not the pot or the bed. Found: while a move is waiting for its target, Undo reverted the last turn instead of cancelling the move. Two test objects (the pot and the shrub) remain in "Placement test". | Committed as `20c5c89` on `feat/android-plan-editor`. Floor run (phone pointed at the floor): Raised bed placed; Undo and Redo worked. Terracotta pot and Shrub placed, and the shrub snapped into the pot; Undo and Redo worked. Turn left worked, and its undo worked. Deselect worked. The 3D view shows the bed and plants. Found, not explained: before this run the site showed a second survey point (point 2, 0.72 m above the origin ground) and two more objects. Source unknown. Clean-up: on request, the floor bed, the floor pot with its shrub, and the stray point were removed from "Placement test". The site file on the phone was edited directly (the app was stopped first; the original is kept in the scratchpad). The site then had 1 point and 5 objects (herb, small tree, small pot, terracotta pot, raised bed), which were not identified as test items. On the user's yes, those five were removed as well, by the same method. "Placement test" now has 1 point (the origin) and 0 objects; the app shows "1 points · 0 objects" in AR. The file before the last edit is in the scratchpad. Open: the pot in the 3D view (not clearly visible) and Undo during a pending move. |
| 2026-11-26 | agent (Claude, Android, AR assets) | AR assets: an Assets panel (picture, name, category and size for each of nine assets), tap to pick and tap the floor to place, plants snapped into pots and beds, select, turn 45°, move and remove, placed objects saved in `site.json` and drawn in the 3D view, a saved site lined up again by two taps, anchors released, and a settings button after a second camera refusal. Unit tests: 114 pass (18 suites). On the Nokia 7.2 over USB: the asset panel and the AR screen checked; floor placement not yet checked, since the camera had no floor in view. | Committed as `20c5c89` with the 2026-11-27 Android row. Floor placement, snapping and move on the device are still to check. |
|| 2026-11-26 | agent (Claude, Android) | Built the Android survey app in `apps/android` (offline MVP, version 0.1.0 / code 2). Unit tests: 22 pass. Tested on the Redmi Note 12 Pro 5G over Tailscale and wireless debugging. Updater checked against GitHub: "none published yet" before the first release. Release `android-v0.1.0` published with the APK. Gradle note: the build fails on this machine unless spaces are removed from PATH for the Gradle run (the test JVM puts PATH into its command line). | Released; device testing of update and share in progress. |
|| 2026-11-26 | agent (Claude, Android, 3D and AR) | Added native 3D (SceneView 4.18.0, Filament; compileSdk 36, Kotlin 2.2.21; 4.76.0 needs AGP 9.4), plant import from `placements.csv` (stored in the site file), and AR capture (ARCore floor taps, origin = first tap; heights up from origin ground; north = heading at AR start, not compass). Unit tests: 74 pass. The 3D view renders on the Redmi via luci. Plant import and AR capture are coded but not run on the phone. Changes are uncommitted until the commit that follows this entry. | Committed to `feat/android-plan-editor`; plant import and AR capture still need on-device checks. |
|| 2026-11-26 | agent (Claude, session with the user) | Fixed the two failing export tests and made the export deterministic: file contents no longer carry a timestamp, the response does, and `replayed` is `false` because the export regenerates. Test corrected to compare the log before and after and to drop the impossible self-listing in the checksum file. Gitignored `data/durability/`. Recorded the watchdog and export in TODO and CHANGELOG. | Typecheck clean; 167 of 167 tests pass. Watchdog and export are uncommitted, awaiting approval. |
|| 2026-11-21 | agent:8f3a1c2b | Built and verified the P2 durability watchdog: six-probes module (`packages/services/src/watchdog.ts`), a `durability.watchdog_status` capability that returns healthy/degraded/critical with the version triple, a background process in `apps/server/src/main.ts`, and a sidecar JSONL beacon. Verified: `npm run check` clean (typecheck, 164 tests, build), plus an end-to-end POST over the live HTTP API returning status healthy with six probes and the version triple. Open: reference-hardware measurements still outstanding. | Not committed (found 2026-11-26: git shows the files untracked). |
|| 2026-11-02 | agent (6d7b425e, seventh pass) | Handover audit: corrected stale statements (hook installed, e2e in CI, stale server restarted, PLAN status resolved by ADR-0012, verification record), recorded B-008 and B-009, and refreshed the current state. | Committed with this pass. Human decisions open: B-004, B-005, B-008, B-009. |
| 2026-11-02 | agent (6d7b425e, sixth pass) | ADR-0013 accepted by the owner and built: the 3D module is prefetched when idle and held in state, and a hidden scene compiles the shaders in idle time. First open cut from 398 ms to 84 to 104 ms (three runs), at the 100 ms gate. Docs brought up to date. | First-open gate at the line, not reliably under it. |
| 2026-11-01 | agent (6d7b425e, fifth pass) | Offline archive refused with a message, and refused while changes wait; Web Lock around the drain; persistent storage requested; two-tab and offline-archive browser tests. Hosted CI for 5dcfdac, 61be4ab and 2934993 is green. `npm run ci:full` passes. | Lock not shown to be needed; see Known issues. |
| 2026-11-01 | agent (6d7b425e, fourth pass) | Added Playwright end-to-end tests (`npm run e2e`): J1, J5, feedback and the offline shell. Typecheck now covers the tests. | Superseded by later passes. |
| 2026-11-01 | agent (6d7b425e, third pass) | Approved by the user (B-003): `git init` on `main`, first commit `1091e96` with the Co-Authored-By line. `.gitattributes` (LF) added; `data/feedback/` added to `.gitignore`. Design transcript export left untracked (B-006). | Committed. |
| 2026-11-01 | agent (6d7b425e, second pass) | Projection cache; performance check; 1,000-kill test; rule thresholds in a versioned file; feedback log, router and form; archive additions and cold-storage test; offline shell; 3D view and side elevation; lazy loading. Three ADRs (0007 to 0009) proposed. | Superseded by later passes. |
| 2026-11-01 | agent (6d7b425e) | Built the foundation (registry, rules, store, services, adapters, editor). Reorganised the editor into side-navigation windows after user feedback. Fixed a stale-sequence undo bug. Wrote the planning documents. | Foundation working. |
| 2026-10-31 | agent | Read the design transcript (about 8,900 lines) and recorded its requirements in this repo's plan | Design captured in PLAN and TODO |

## Postmortem notes

None this session. The 3D pick fault and the stale server are logged under Known issues and TODO "Discovered".

## Template for new entries

```
## State at last session end
Branch / commit:
Last green check: (npm run check output summary)
Known issues:
## Open questions
| # | Question | Blocks | Needs |
## Blocked on human
- **B-00N**: <item>. Why: <reason>. Suggested decision: <default>.
## Session log entry
| YYYY-MM-DD | agent:<id> | <one-line summary> | <state change> |
```
