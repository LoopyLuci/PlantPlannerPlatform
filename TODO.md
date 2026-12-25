# TODO.md

Read [PLAN.md](PLAN.md) first. Legend: `[ ]` open · `[~]` in progress or partly done · `[x]` done · `[!]` blocked on a human.
Priority: `P0` blocks the current phase gate · `P1` next · `P2` scheduled · `P3` later.

## P0: finish the Phase 0 gate

- [x] `P0` Process-kill test: 1,000 SIGKILLs at random points during writes, 0 failures (`npm run kill-test -- --iterations 1000 --seed 20261101`). Caveat: no kill in that run left a partial line, so torn-line repair is covered only by unit tests.
- [x] `P0` Performance check: a 50-plant design evaluates in 0.34 ms (median; gate 50 ms), `npm run bench`. Plan drawing at 60 fps is still unmeasured on a reference laptop.
- [x] `P0` Projection cache: per design, invalidated by any write to the log file (`packages/store`).
- [!] `P0` Expand the seed graph toward ~500 species with cited traits. Blocked on curation (B-004): an agent must not add facts without sources (AGENTS.md sections 2 and 6).
- [~] `P0` End-to-end browser tests with Playwright (`npm run e2e`): J1 and J5 pass, plus the feedback journey and the offline journeys (J3): moves, adds from the library, refused change, remove and undo, archive refused offline, and two tabs sharing one queue. The scale check of search at the planned 500 species was run on 2026-12-22 with placeholder species (`npm run perf:3d`, or `npx playwright test --config playwright.perf.config.ts search-timing`): median 9.6 ms, worst 41 ms, gate 50 ms. It times the library's filter and redraw only; the app cannot yet load more than 100 species (see Discovered, 2026-12-22, and ADR-0016). The suite runs in CI as the `e2e` job. Chrome is not installed on this machine; Edge (`PPP_E2E_CHANNEL=msedge`) is used here.
- [x] `P0` Commit the work to git once a human approves (B-003). Done: `1091e96`.

## P1: next phase work

- [~] `P1` Offline app shell: service worker registered in production builds (`apps/web/public/sw.js`). Verified offline in Chromium through Playwright (`e2e/offline.spec.ts`): the editor reopens with the server unreachable. Checked in the built-in pane on 2026-12-20: the service worker registers and is active, and with the server stopped the editor reopens and says it shows the copy saved on this device. Placement moves, adds and removes queue offline in an outbox (ADR-0011, accepted). Species opened online can be added offline (profiles are cached on this device). Archiving waits for the server. Two tabs share one queue, drained under a Web Lock. Closing the page with changes waiting asks first. Not done: offline create or archive of a design; clearing site data with changes queued cannot be warned about from the page.
- [ ] `P1` Companion mechanism table: evidence grades and citations for every edge; add effect sizes where published (curation).
- [ ] `P1` Sun and shadow engine: compute hours of direct sun per placement from site geometry (Phase 2). Blocked on Q1 in HANDOVER.
- [x] `P1` Feedback log with reason tags and a deterministic router (ADR-0007; I7). The form is in Plant details, and `feedback.list` shows the routes.
- [x] `P1` Plain-text archive: feedback records and rule thresholds are included, and a cold-storage check runs in `npm test`. Scan folders are added when they exist.
- [x] `P1` Add a `LICENSE` file (Apache-2.0) and `data/knowledge-graph/LICENSE` (CC-BY-4.0). Done with B-002.
- [~] `P1` Rule config as data: thresholds in `config/rules/rules-1.0.json`, validated at start-up (ADR-0008). The dual-evaluation swap is not built.

- [~] `P1` Android survey app (`apps/android`), MVP for device testing: offline sites, survey points, `.sitescan` export, self-updater. Version 0.1.0 is built, unit-tested (22 tests), and tested on the Redmi Note 12 Pro 5G over wireless debugging. Branch `feat/android-plan-editor` (head 4fdaf11) adds the touch plan editor, the side elevation, and the Feedback screen (56 unit tests). Committed in `20c5c89` (127 unit tests pass as of 2026-11-28; the counts below are from earlier runs): native 3D view (SceneView 4.18.0, Filament; ground, plant placeholders from the footprint, survey markers; tested on the Redmi over luci), plant import from `placements.csv`, and AR capture (ARCore floor taps). AR assets (beds, pots, plants; an Assets panel) are placed on the floor, plants go into pots and beds, placed objects are saved and drawn in 3D, and a saved site is lined up again by two taps (114 unit tests pass). On the Nokia 7.2 over USB the asset panel, the AR screen, Undo, Redo and the AR settings were checked (the settings were saved on the phone); placement on a floor is not yet, because the camera was not on a floor during the run. Undo during a pending move now cancels the move instead of reverting the last turn (code fix, 2026-11-28; check it on the Nokia). Not done: on-device checks of AR placement on a floor, the feedback submit link and the elevation drawing; sphere thumbnails are flat discs; no cast shadows (a flat contact patch only); depth occlusion depends on the device; north is the start heading, not compass north; a public release key; update/share checks that need a release newer than 0.1.2; canopy heights (the export has none). Issue triage: `docs/runbooks/issue-triage.md`.
- [~] `P1` Desktop Survey window (`apps/web/src/survey`, `#/survey`): the phone app's survey features except AR capture and the updater. Built: sites in this browser, points by distance and bearing, plan (select, drag, pan, zoom, add point on plan), side elevation, beds, pots and plants with snapping, turn, move and remove, undo and redo, plant import from `placements.csv` and from the open design, a 3D view, `.sitescan` export, settings, feedback link. Browser-checked on 2026-11-28 on the dev server: form and plan points, placing a bed, a pot and a snapped herb, undo and redo, reload keeps the site, export read back with CRC and SHA-256 checks, plants from the design, delete (after confirming). Dragging a point, turn and remove are covered by the journey `e2e/survey.spec.ts` (run 2026-11-28 on Edge). The desktop imports a phone-made `.sitescan` as a new copy (2026-12-20; unit tests use a real file from the Android app, and `e2e/survey.spec.ts` imports it). Plant Survey on the phone imports only `placements.csv`, not `.sitescan`, so a desktop export cannot be opened on a phone; adding that needs a decision. Not checked: the 3D view (no WebGL in this sandbox; it shows its fallback). Committed in `556958f`.

## P2: scheduled

- [ ] `P2` Authentication, roles and the gateway policy layer across all four interfaces (single principal model).
- [~] `P2` 3D perspective and side-elevation windows (Phase 1; ADR-0009). Built: perspective view with drag-to-move through the same write as the plan, side elevation, and a side-by-side fallback without WebGL. Measured with `npm run perf:3d` in headless Chromium on this machine (not reference hardware): 200 plants held 60 fps while the camera orbited (worst frame 16.8 ms, 180 frames sampled); a plan-edit write takes a median of 12 ms to acknowledge. A plan edit followed by opening the 3D view: the first open is 84 to 104 ms (three runs), down from 398 ms, after holding the prefetched module in state and compiling the shaders in idle time (ADR-0013). Later opens are 61 to 68 ms. It is at the 100 ms gate, not reliably under it, so the gate is not yet shown on reference hardware (`e2e/perf/plan-to-3d.spec.ts`). The render part of the 100 ms gate is measured: the scene update plus one frame at 200 plants takes 60 to 66 ms in headless Chromium (`sceneRenderMs`; four runs on this Windows machine, last 65.6 ms). The write takes 12 to 14 ms and the fetch is not measured, so the full gate is not shown. Not done: frame time on reference hardware, labels in 3D, distance-based LOD.
- [ ] `P2` Variant generation: CP-SAT or annealing over region constraints, returning Pareto-diverse layouts (Phase 3).
- [ ] `P2` Design Brief: typed goals, objective weights and biome context, editable and inspectable. Proposed as ADR-0015 on 2026-12-20; build waits for the owner to accept it and answer its three questions.
- [~] `P2` Durability watchdog as a running process: six probes (chain integrity,
  torn tail, snapshot consistency, event-loop lag, memory RSS, self heartbeat),
  tri-state classification, graduated advisory remediation, external beacon. Built
  as a capability `durability.watchdog_status` and a background process in the
  server; zero design-log writes, zero auto-remediation of human decisions.
  Built and tested (2026-11-26); committed in `0490212`.
- [ ] `P2` ACP command pack under `agent/commands/` (plan-bed, review-placement, audit-design) with human gates.
- [~] `P2` Export: plain-text planting plan. Built: `design.export_planting_plan` writes per-design CSV, GeoJSON, README and `checksums.sha256` into a directory, with byte-identical output on re-run and no design-log writes (`packages/services/test/export-planting-plan.test.ts`). Not done: PDF, and a decision on whether the export belongs in the archive.
- [ ] `P2` Structure and rainwater: manual footprints and roof outlines first, then roof-plane recognition.
- [~] `P2` Model-assisted ranking through ModelMistress (ADR-0014, Accepted 2026-11-27). Built: `placement.rank` (read, model-backed) runs the rules, then a local model orders the candidates through a peer key on loopback. The rules keep the set, scores and verdicts; a refused or missing answer keeps the rules order and says why. Tested with a stub hub (25 tests, `npm run check` passes). Done 2026-11-28: a live run on the hub with the peer key `ppp-garden` (model Qwen3VL-4B-Instruct-Q4_K_M), which returned `ranking.source` `model`. The first call needed more than 30 s, so it passed with `PPP_MODEL_TIMEOUT_MS=180000` (B-010). Not done: a web control that calls it; and the other uses ADR-0014 leaves out (embedding search for the plant library, feedback reason suggestions, verdict explanations), each of which needs its own decision.

## P3: later

- [ ] `P3` Ivy learned model: two-tower baseline first, then the graph encoder only if it beats the baseline by 10% on cold-start species.
- [ ] `P3` Android scanner, the desktop viewer, and the stream protocol (their contracts go in the registry first).
- [ ] `P3` Ecosystem profiles, ecoregion context, native and keystone flags, and GIS parcel import.
- [ ] `P3` Encyclopedia as a `.flora` bundle with full-text search, plus the image store with pinning and restore.
- [ ] `P3` Calendar, journal and harvest log (event-sourced, with phenology from the graph).
- [ ] `P3` Bill of materials and nursery import with review gates.
- [ ] `P3` Collaboration (CRDT) and per-author undo.
- [ ] `P3` Optional AI layer as an MCP and ACP client only (Phase 6).

## Discovered during build (add with date, do not reorder)

- 2026-10-31: `design.get` output shape was nested under `design`; flattened to match the registry. Done.
- 2026-10-31: `x` and `y` were not marked required on placement capabilities, so a missing coordinate could store `NaN`. Fixed in the registry, and `requireInside` now rejects non-finite values. Done.
- 2026-11-01: The Ctrl+Z undo sent a stale `base_seq` (409). Undo closures captured an old design. Fixed by a serialized write queue and a design ref. Verified in the browser.
- 2026-11-01: The first version put every panel in one column. Replaced by side-navigation windows. Done.
- 2026-11-01: The 3D view missed a plant on the first press after page load, and a missed press orbited the camera. The instanced mesh caches its bounding sphere, which goes stale after plants move, and OrbitControls also received the press. Fixed: the sphere is recomputed before each pick, and a press on a plant is stopped before the orbit controls. Verified in the browser.
- 2026-11-01: A server started earlier this session (old code, PID 22416) still held port 4010. It lacks `feedback.record` and `feedback.list`. Stopping it was denied by the automation classifier, so it was not forced. Restart the server to use the new capabilities.
- 2026-11-01: The built-in browser pane refused service-worker registration ("An unknown error occurred when fetching the script"), although `/sw.js` returns 200 as JavaScript. Cause not known. It may be the pane, not the file.
- 2026-11-01: The browser checks ran against the old server's scratch data (`E:/tmp/ppp-browser`), not `data/designs`. The real store was not changed.
- 2026-11-01: The main bundle was 841 kB with three.js. Lazy-loading the 3D window brings it to 277 kB. The three.js chunk (562 kB) still triggers Vite's size warning.
- 2026-11-01: 200 plants overlap in a 6 by 4 m plot, so the side elevation draws one mass. A density summary above a count threshold would help.
- 2026-11-01: Git initialised. `.gitattributes` keeps text files in LF, and `data/feedback/` is ignored like `data/designs/`. Done.
- Open: the plant library filters the species list in the browser (all species are loaded once). That is fine at 12 species, but it will need server-side search at a few thousand.
- Open: the rule thresholds (2.5 m companion radius, 0.25 m canopy overlap) are unvalidated. They now live in `config/rules/rules-1.0.json`. Check them against source data before the seed grows.
- 2026-12-22: the web app loads the species list once with `limit: 100`, which is also the most `plants.search` accepts (`apps/web/src/App.tsx`). Past 100 species the library, plant names, footprints and the offline copy would be cut off, and the library would report "100 of 100". Not visible at 12 species. Proposed fix: ADR-0016. Do it before the graph grows past 100. Done 2026-12-23: `plants.search` takes `offset`, and the app loads every page.
- 2026-12-23: `npm run archive` writes local designs and feedback into `data/archive/`, which is tracked in a public repository. The pipeline now stops a push while they are there. Open: whether the local export should go to a folder git ignores instead.

## Blocked on human (`[!]`)

- [x] B-001 ADRs 0001 to 0012 accepted by the project owner on 2026-11-01 (see [docs/adr/INDEX.md](docs/adr/INDEX.md)).
- [x] B-002 Licences adopted as proposed: Apache-2.0 for code, CC-BY-4.0 for the knowledge graph.
- [x] B-007 Public repository is `LoopyLuci/PlantPlannerPlatform`.
- [x] B-003 Approved and done: `git init` on `main`, first commit `1091e96`.
- [!] B-006 Decide whether the design transcript export at the repo root belongs in the repository. It is untracked for now.
- [!] B-004 Verify the seed citations in `data/knowledge-graph/sources.csv`. Four sources are placeholders (`needs_specific_citation`, `not_a_citable_source`). This also blocks the P0 seed expansion. Leads for two of the placeholders (Solanaceae disease sharing, nutrient competition) are in [docs/curation/citation-candidates.md](docs/curation/citation-candidates.md); they need full-text checks before use.
- [!] B-005 Confirm the feedback routes (ADR-0007) and who reviews the curation queue.
- [!] B-013 Turn on DevPlat CI: pipelines on, runner pool `ar-win`, AutoRunners pointed at it, repository pushed to DevPlat. See HANDOVER.

## Done (recent)

- Capability registry with 19 capabilities and validation (registry tests)
- Hash-chained event log, snapshots, torn-tail quarantine, integrity report (store tests)
- Process-kill test (1,000 kills), projection cache, performance check
- Rules engine with cited verdicts and companion score; thresholds in a versioned file (core tests)
- Feedback log, router, `feedback.record` and `feedback.list`, and the form in Plant details
- Plain-text archive with checksums, feedback and rule files, and a cold-storage readability test
- HTTP API with OpenAPI, CLI with generated flags, MCP stdio server with 11 read tools (adapter tests)
- Web editor with nine side-navigation windows, including 3D and side elevation (browser verified), live verdicts, undo, and suggestions
- Offline shell service worker (production build; verified offline in Chromium and in the built-in pane on 2026-12-20)
