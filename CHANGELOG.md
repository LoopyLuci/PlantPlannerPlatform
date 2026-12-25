# CHANGELOG

All notable changes. Format: [Keep a Changelog](https://keepachangelog.com/). Versions: [VERSIONING.md](VERSIONING.md).

## [Unreleased]

### Changed
- The local pipeline's `archive` stage now also compares `data/archive/` with a fresh export of the knowledge graph and the rule file, so a stale or locally filled archive stops a push. New `npm run archive:repo` regenerates the committed copy without this machine's designs or feedback. `docs/DATA_FORMATS.md` section 4 says what that copy holds.
- The 3D view's module is prefetched when the app is idle, after the first design loads (ADR-0013), and held in state instead of a `React.lazy` component. Skipped on data-saver and 2G connections. The first 3D open fell from about 398 ms to 84 to 104 ms in headless Chromium, which is at the 100 ms gate but not reliably under it (see HANDOVER).
- A hidden scene compiles the 3D shaders in idle time after the module loads (`warmUpScene`, `PlantScene.warmUp`), so the first open does not wait for them. It runs at once if the person is already on the 3D view.

### Added
- `.devplat/ci.yml`: a DevPlat pipeline that runs `npm ci` and `npm run ci` on the external runner pool `ar-win`, which AutoRunners serves on the owner's machine. It does nothing until that pool exists and pipelines are turned on in DevPlat.
- `plants.search` takes `offset` (ADR-0016, accepted 2026-12-23), so a catalogue of more than 100 species can be read in pages. Matches are ordered by common name, then by URN. The web app asks for pages until it holds every species; before this it kept the first 100 and reported them as the whole list. Tests in `packages/services/test/services.test.ts` and `apps/web/test/species.test.ts`; `e2e/perf/search-timing.spec.ts` now answers its 500 placeholder species in pages.
- Perf: `e2e/perf/search-timing.spec.ts` also times the plant library with 500 placeholder species, which exist only inside the test. On 2026-12-22, headless Edge on this machine with the processor busy: median 9.6 ms, worst 41 ms (gate 50 ms).
- Web: Survey window (`#/survey`), the desktop version of the Android survey app. Sites are kept in this browser (IndexedDB) and work without a connection. Points by distance and bearing with heights; a plan to select, drag, pan and zoom, with points added by clicking; side elevation; area and perimeter; beds, pots and plants placed on the plan, with plant snapping, turn, move and remove; undo and redo (100 steps); plant import from `placements.csv` or from the open design; a 3D view (three.js, where WebGL works); `.sitescan` export in the format of DATA_FORMATS.md section 10; turn step and snapping settings; a feedback link that opens a new GitHub issue. Not included: AR capture and the APK updater, which need the phone. Tests: `apps/web/test/survey-*.test.ts` (45 tests).
- Web: import a `.sitescan` in the Survey window, from the phone app or the desktop. It becomes a new site in this browser; the file is only read, and nothing is sent back to the phone. Each file in the manifest must match its length, SHA-256 and CRC-32, or the import is refused with the file named. Stored and deflated entries are read, so the phone's archives work. Code in `apps/web/src/survey/sitescan-import.ts`; tests in `apps/web/test/survey-sitescan-import.test.ts` (11 tests, one of them on a real file from the Android app).
- Web: `e2e/survey.spec.ts` now also drags a bed on the plan and undoes the move, and imports the phone's `.sitescan` through the file input, refusing a file that is not one.
- Docs: ADR-0015 (Design Brief: typed goals, weights and biome context) is **Proposed**, not accepted. Nothing is built from it yet; variant generation waits for it.
- Web: a Survey plan journey in `e2e/survey.spec.ts`. It creates a site, places a raised bed, turns it, removes it, adds a point 5 m north and drags it on the plan, checking each step in the page and the Undo label. It runs in `npm run e2e` on the production build.
- ModelMistress as an optional ranking hub (ADR-0014, Accepted 2026-11-27). New read capability `placement.rank` (MCP-exposed) runs the same rules as `placement.suggest`, then asks a local model to order the candidates. The model can only set the order: candidates, scores, verdicts and rejections come from the rules, and nothing it returns is written. It uses a peer key on loopback (`PPP_MODEL_URL`, `PPP_MODEL_KEY`, `PPP_MODEL_NAME`, optional `PPP_MODEL_TIMEOUT_MS`); with none of those set the answer is the rules order and `ranking.reason` says `model_not_configured`. A refused, slow or malformed answer keeps the rules order and names the reason. A result the model ordered carries `modelVersion: modelmistress:<model>`; `dispatch` takes it from a non-enumerable mark. Also: `packages/core/src/ranking.ts` (the prompt and the reply check), `packages/services/src/model-hub.ts`, the runbook `docs/runbooks/model-hub.md`, and a section in `docs/ARCHITECTURE.md`. 25 new tests (core and services, the services ones against a stub hub). Live check on 2026-11-28 with a peer key on the owner's hub: a cold model load took about 60 s, a warm call about 1.3 s, and calls at the 30 s default do not finish the load (runbook step 4).
- Android: undo and redo for every AR edit (survey points, placements, moves, turns and removals). The Undo and Redo buttons sit under the map beside Assets, and a status line names the change that was undone or redone. Undo is cleared when a saved site is lined up again. A Settings button in the AR top bar opens the AR settings: the turn step (15°, 45° or 90°) and whether a plant snaps into a pot or bed (on by default; off places it where it is tapped). Selected objects have Turn left, Turn right, Move, Remove and Deselect. Tests in `EditHistoryTest` and `ArSettingsTest`.
- Android: AR assets. An Assets panel slides in from the right and lists each asset with a picture, name, category and size (raised and round beds, small pot, terracotta pot, tub, shrub, herb, cone topiary, small tree). Tap an asset, then tap the floor to place it. A plant tapped inside a pot or bed goes into it. Tap a placed object to select it, then turn it, move it or remove it. Placed objects are saved in `site.json` and drawn in the 3D view. Tests in `AssetCatalogTest`, `AssetLayoutTest`, `IsoThumbnailTest`, `PlacedObjectsTest` and `SiteJsonPlacedTest`.
- Android: a saved site can be lined up again in AR. Tap its origin, then its second point, and the saved points and objects return to the room. Tests in `ArFrameTest`.
- Android: native 3D view of a site (SceneView 4.18.0, Filament). Shows the ground, a placeholder canopy per imported plant sized from its footprint, and a marker at each survey point. Orbit with drag and pinch. Plants are drawn up to 800.
- Android: plant import from `placements.csv` (the file `design.export_planting_plan` writes), picked with the system file picker. Imported plants are stored in the site file and can be removed without touching the points. Tests in `PlacementsCsvTest` and `SiteJsonPlantsTest`.
- Android: AR capture. Tap the floor to place points with ARCore; the first tap is the origin and heights are measured up from its ground. North is the heading the phone had when AR started, not a compass bearing. Tests in `ArCaptureTest`.
- Issue triage runbook (`docs/runbooks/issue-triage.md`): labels, severity mapping, and the steps from an app report to the work queue.
- Android: Feedback screen for feature requests and bug reports. The report is filled in on a GitHub new-issue page (labels `enhancement` or `bug`, plus `from-app`); the person presses Submit there, so the app holds no GitHub token. Drafts are kept per kind on the phone, and a list of reports opened is shown. Copy text is the fallback. Tests in `apps/android/app/src/test/.../feedback`.
- Android: side view under the plan, with each point's height against its distance along the survey. Points without a height sit on the ground as hollow markers. Tests in `ElevationGeometryTest`.
- Android 0.1.2: touch plan editor. Tap a point to select it, drag a point to move it (its distance and bearing are recomputed, and so are the next point's), drag the background to pan, pinch to zoom, Fit to reset. A north arrow and scale bar are drawn.
- Android: two build flavors from the same code. `api29` (minimum Android 10, the default device target) and `api28` (minimum Android 9, for the OnePlus 3 / A3000 and similar phones). Build with `assembleApi29Debug` or `assembleApi28Debug`; see `apps/android/README.md`. On Android 9, exports go to the app's external folder, because MediaStore Downloads does not exist there and the shared Downloads folder needs a storage permission. The export message shows the folder used.

### Fixed
- Web: "Add to plan" clicked before the design has loaded now says "The design is still loading", instead of doing nothing and opening the plan with no plant selected.
- Web: the J1 journey (`e2e/journeys.spec.ts`) no longer flakes. It waits for the starter garden before it clicks Add to plan, and it follows the plant it added, because the starter garden already holds an English lavender.
- Android: Undo during a pending move cancels the move, as its Cancel button does, instead of reverting the last turn. The Undo button is enabled while a move waits. The rule is `undoCancelsMove` in `EditHistory.kt`, tested in `EditHistoryTest`; checked on a Nokia 7.2 (Android 11): Move, then Undo, cancels the move and keeps the bed.
- Android: after a second camera refusal, AR capture offers "Open app settings". Before, its Allow camera button did nothing, because Android stops asking then.
- Android: AR anchors are released when an object is removed or moved, and when the AR screen closes.
- Android: undo never removes the origin while objects are placed, since they are measured from it. Undo goes back one change at a time, so the origin cannot be removed before the objects placed after it.
- Android: AR capture asks for camera permission with an Allow camera button. Before, it showed "Camera permission is not granted" and gave no way to allow it.
- Android 0.1.1: a saved `.sitescan` kept its name. Saving with a zip MIME type made Android add `.zip` (`x.sitescan.zip`).

### Added
- Android survey app 0.1.0 (`apps/android`): offline sites, points by distance and bearing with heights, plan view, area and perimeter, `.sitescan` export saved to Downloads or shared, and a self-updater (Manual by default; Download only; Download and install) that reads GitHub releases tagged `android-v<version>` and shows installed and available versions. Unit tests in `apps/android/app/src/test`.
- `design.export_planting_plan`: writes one design as a planting plan into a directory (`placements.csv`, `placements.geojson`, `design.json`, `README.md`) with `checksums.sha256`. Output is byte-identical on re-run, and the design log is not modified. Tests in `packages/services/test/export-planting-plan.test.ts`.
- "Export waiting changes" saves the outbox as a JSON file while changes wait to sync, so they can be kept if this browser's data is lost. Browser test in `e2e/offline.spec.ts`.
- Plan-to-3D timing (`e2e/perf/plan-to-3d.spec.ts`, `npm run perf:3d`): a keyboard move in the plan, saved, then the 3D view opened. Warm open 61 to 68 ms; the first open took 394 ms before the module was prefetched and the shaders compiled in idle time, and 84 to 104 ms after. Results go to `test-results/perf-plan-to-3d.json`.
- 3D render timing for the 100 ms gate: the scene update plus the next frame is written to the stage's `data-render-ms` attribute, and `npm run perf:3d` reports it as `sceneRenderMs` (60 to 66 ms at 200 plants in headless Chromium).
- Closing or reloading the page while changes wait for the server asks the person to confirm. Clearing site data in the browser's settings cannot be intercepted, so it is not covered. Browser test in `e2e/offline.spec.ts`.
- Scale check at 500 synthetic species (`packages/core/test/scale.test.ts`): the loader and the rules engine at 50 and 200 plants, under the 50 ms gate. The species are generated fixtures, not horticultural data.
- Browser test for removing a plant offline and undoing it: the server ends where it started after two log events.
- Candidate citations for the placeholder sources in `docs/curation/citation-candidates.md` (leads for curators, not citations).
- Local CI pipeline (`scripts/ci.ts`): `npm run ci`, `ci:quick`, `ci:full`. Preflight checks (Node version, pinned Node, required files, installed dependencies, free port, browser, working-tree state), parallel stages, per-stage timeouts that kill the process tree, a run lock with stale-lock recovery, a cross-platform archive checksum check, and a JSON report in `.ci/`. `ci:hooks` installs an opt-in pre-push hook.
- Performance measurement (`npm run perf:3d`, `e2e/perf/`): 200 plants in the 3D view while orbiting, and plan-edit write latency. Kept out of the pipeline; the journey suite ignores `e2e/perf/`.
- ADR-0012 (Accepted): corrects the PLAN Phase 0 and Phase 1 status, the I5 enforcement wording, and the git sentence in AGENTS section 3.
- CI workflow runs the local pipeline: the check job runs `npm run ci -- --skip e2e`, and the e2e job builds and then runs `npm run ci -- --only e2e`.
- Browser test for a refused offline change: shown as a conflict, and discarding it clears the queue.
- Plant-library search timing in `e2e/perf/search-timing.spec.ts`.
- Species profiles are cached on this device when they load, so a species opened online can be added offline.
- Offline outbox (ADR-0011): placement moves, adds and removes made while the server is unreachable are kept in IndexedDB, shown at once, and sent in order with their idempotency keys when the server returns. A refused change is shown as a conflict with a discard action. The last copy of each design, its checks and the species list are cached for an offline start. Unit tests in `apps/web/test/outbox.test.ts`; the journey test is in `e2e/offline.spec.ts`.
- The durability watchdog (P2): a background process with six probes
  (data-log chain integrity, torn-tail detection, snapshot consistency, event-loop
  lag, memory RSS, self heartbeat). It classifies the platform as healthy,
  degraded, or critical, returns a graduated advisory-action list, and reports
  to a sidecar JSONL plus an optional external beacon. It never repairs data and
  never applies a human decision. Full details: `packages/services/src/watchdog.ts`,
  capability `durability.watchdog_status`, runbook `docs/runbooks/durability-incident.md`.
- CI job `e2e`: installs Chromium with Playwright and runs `npm run e2e` on Ubuntu, Node 24; uploads traces on failure.
- End-to-end tests with Playwright (`npm run e2e`, which builds the web app first): journeys J1 (place, correct by keyboard, reload) and J5 (search, profile), the feedback journey, and the offline shell (J3, shell only). They run against a server on port 4411 with a fresh scratch data directory. Set `PPP_E2E_CHANNEL=msedge` (or `chrome`) to use an installed browser. Typecheck covers the tests.
- Feedback on verdicts: `feedback.record` and `feedback.list` capabilities, a hash-chained feedback log, a pure router to four suggested routes, and a form in Plant details (ADR-0007).
- Rule thresholds in `config/rules/rules-1.0.json`, loaded at start-up and validated; `PPP_RULES_FILE` overrides the path (ADR-0008).
- 3D view window (three.js, loaded on demand): instanced plants, drag to move (saved through the same write as the plan), and a fallback to the side elevation without WebGL (ADR-0009).
- Side elevation window, from the south or the west, with mature heights and a keyboard-accessible plant list.
- Offline app shell: a production-only service worker that keeps the app's files and never caches `/api/`.
- Per-design projection cache in the store, invalidated by any write to the log file.
- `npm run kill-test`: a process-kill test (SIGKILL at random points during writes), with a short version in `npm test`.
- `npm run bench`: a 50-plant evaluation gate and a 200-plant timing.
- Cold-storage readability test: reads the archive with Node only and recomputes every hash from the documented rule.
- Archive: `feedback/feedback.ndjson`, `feedback/feedback.csv`, and `rules/rules-1.0.json`.
- Capability registry (`packages/registry`) with 17 capabilities, validation, and JSON Schema generation. (19 after the feedback capabilities.)
- Pure core (`packages/core`): rules engine `rules-1.0` with cited verdicts, companion score, candidate checks and suggestions; knowledge-graph loader that refuses uncited facts; design event reducer.
- Store (`packages/store`): hash-chained append-only design logs, idempotent writes, optimistic `base_seq` guard, torn-tail quarantine, snapshots with verification, integrity report, plain-text archive export.
- Services (`packages/services`): `dispatch()` shared by all adapters, handlers for every capability, the Starter Garden template.
- HTTP adapter (`apps/server`): capability routes, OpenAPI document, health route, static hosting, input guards.
- CLI adapter (`apps/cli`): flags generated from the registry, `--table` output, stable exit codes.
- MCP adapter (`apps/mcp`): read-only stdio JSON-RPC server, 10 tools.
- Web editor (`apps/web`): seven windows in a side navigation (Plan, Site, Plant library, Placed plants, Plant details, Designs, Data health), live verdicts, undo toasts, suggestions for a spot, and a getting-started checklist.
- Seed knowledge graph `kg-2026.10` (`data/knowledge-graph`), status `seed-unreviewed`, with four sources and a schema document.
- Planning and agent documents: README, AGENTS, PLAN, TODO, HANDOVER, VERSIONING, architecture, principles, data formats, glossary, ADRs 0000-0006, agent protocols, longevity audit, durability runbook.

### Changed
- Companion-edge lookup uses an index built once per graph. Evaluating 200 plants with 500 species and 1,000 edges fell from about 118 ms to under 50 ms. The results are unchanged.
- The editor was split from one continuous workspace into side-navigation windows (user request).
- `DEFAULT_RULE_CONFIG` and `RULE_CONFIG_VERSION` are removed. Every rule function takes the configuration explicitly, and `versionTriple` takes `ruleConfigVersion`.
- The MCP server exposes 11 read tools (`feedback.list` added). The limit is 15.
- The main web bundle no longer includes three.js. The 3D window is fetched when it is first opened.

### Fixed
- Issue templates: `blank_issues_enabled` is now `true`, so the Android Feedback link opens a prefilled new issue rather than the template chooser, which drops the prefill.
- Archiving while offline failed without a message. It now says the design was not archived, and archiving waits until queued changes have synced, since the server copy is behind the local view.
- Two tabs could both drain the same queue. Each drain now takes a Web Lock, so one tab sends at a time; a tab that finds the lock held skips the round. The browser test passes with and without the lock, because idempotency keys already make a duplicate send harmless. The lock avoids the duplicate requests.
- The browser is asked to keep this origin's storage (`navigator.storage.persist`), so queued changes are less likely to be evicted under storage pressure. Clearing site data by hand still removes the queue.
- A change queued offline did not offer Undo; the undo toast is now shown for queued changes too.
- `x` and `y` are required on placement capabilities, so a missing coordinate can no longer be stored as `NaN`.
- Undo sent a stale `base_seq`, which returned a conflict. Writes now run through a queue that reads the latest sequence.
- `design.get` returns its fields at the top level, matching the registry.

### Deprecated
- None.

### Removed
- Single-column editor panels (replaced by the windows).

### Security
- Design and placement ids are validated before use as file names or object keys.
- The HTTP adapter requires JSON content type and validates Idempotency-Key format.
- The server binds to 127.0.0.1 by default. There is no authentication yet (TODO P2).
- The service worker never caches `/api/` responses, so a stale design is never served as current.
- Feedback cannot change a design, the knowledge graph or a rule. Every route ends with a human action.
