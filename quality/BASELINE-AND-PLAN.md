# Quality uplift: baseline, preflight and selected portfolio

Recorded before application changes. Baseline sources are SHA-256 indexed in baseline/source-hashes.json; original regression captures and logs are in baseline/.

## Preflight
- Actual root: /home/user/heavens. Purpose: THE HEAVENS ARE AT WAR, direct-command real-time celestial fleet battle above a defended city, with observatory/fleet/cinematic/follow cameras and a sandbox.
- Repository: absent. `git status`, `branch`, `log`, `remote` all report not a repository. No HEAD, branch, upstream, ahead/behind state, Git history, CI or deployment configuration exists. No repository or branch is fabricated. Commit/push/remote-CI gates are unavailable, not passed.
- All existing files are pre-existing workspace work. Nothing is reset, removed or staged. Source hash inventory protects inspection of the delta.
- Runtime: Node 20.20.2 / npm 10.8.2; Python static server; local Three.js r160, ES modules/importmap; Playwright 1.65.2 installed. No compilation required for runtime. package-lock.json exists.
- Baseline full real-browser regression: PASS (baseline/playtest.log). Carrier/enemy/city/mobile and audio checks: PASS (baseline/runtime.log). Software-rendered Chromium, not hardware-FPS proof.
- `npm test`: FAIL, placeholder command. No README, explicit shipping build, asset inventory, supported recovery contract, or local preference persistence found.

## Baseline quality scorecard
Each score is an integer. VERIFIED means runtime inspection/test, STRONG_EVIDENCE means source and/or artifact inspection, PARTIAL_EVIDENCE indicates incomplete coverage. All dimensions apply to the client-side simulation; there is no application server to invent.

|ID|Dimension|Score /4|Confidence|Reason/evidence|
|---|---|---:|---|---|
|UI-1|Hierarchy & composition|3|VERIFIED|Objective, command and radar groups are coherent; representative desktop screenshots.|
|UI-2|Visual-system cohesion|3|VERIFIED|Consistent cyan/brass system and line icons; two stylesheets accumulate overrides.|
|UI-3|Readability & density|2|VERIFIED|Small text and verbose floating event log compete with the battlefield; no concise consequence view.|
|UI-4|Responsive quality|2|VERIFIED|390px layout works but stacked HUD occupies much of the view; mobile screenshot.|
|UI-5|States & feedback|3|VERIFIED|Selection, numeric ability cooldowns and battle outcomes are functional; no renderer failure state.|
|WOW-1|Project identity|3|VERIFIED|Celestial factions, observatory and debris cascade are distinctive, with some generic box silhouettes.|
|WOW-2|Meaningful reactivity|3|VERIFIED|Real combat, shields, death sequence, global city percentage; city illumination loss is arbitrary index slicing.|
|WOW-3|Tactility / immersion|3|VERIFIED|Spatial audio, animated beams and smooth camera modes verified; city view lacks local consequence.|
|WOW-4|Surprise / intelligence|2|VERIFIED|Cinematic mode features capital death; no inspectable relationship between cascade and what it hits.|
|WOW-5|Authorial finish|3|VERIFIED|Cohesive atmosphere and bespoke carrier details; useful information still spread across transient log lines.|
|BACK-1|Correctness & integration|3|VERIFIED|Full regression passes. City/global damage, battle states and abilities actually run.|
|BACK-2|Reliability & recovery|1|STRONG_EVIDENCE|No WebGL failure/recovery UI or preference storage; defeat effects use uncancelled wall-clock timers.|
|BACK-3|Performance & lifecycle|2|STRONG_EVIDENCE|Instancing and pools exist; per-impact terrain FBM and audio connected one-shots have avoidable repeated work/lifetimes.|
|BACK-4|Architecture & maintainability|2|STRONG_EVIDENCE|Useful modules, but main owns boot, adaptive rendering, settings controls and input; visual wrappers have accumulated.|
|BACK-5|Build/security/observability|1|VERIFIED|npm test fails; scripts hard-code workspace paths; no clean release gate or full asset-integrity check.|
|ASSET-1|Completeness|3|VERIFIED|Local procedural geometry/materials/audio cover all major states; no missing network assets.|
|ASSET-2|Cohesion/art direction|3|VERIFIED|Palette, faction materials and icon family belong together; observed desktop/mobile frames.|
|ASSET-3|Technical quality|3|STRONG_EVIDENCE|Shared textures, bounded particles and instanced geometry; r160 shaders compile in browser.|
|ASSET-4|Integration/lifecycle|2|STRONG_EVIDENCE|Capital disposal exists, but many runtime consequences are transient; audio node chains not explicitly disconnected.|
|ASSET-5|Reuse/provenance/accessibility|2|STRONG_EVIDENCE|Procedural assets and vendored license header; no consolidated provenance/license manifest or semantic asset verification.|
|UX-1|Task efficiency|2|VERIFIED|Orders/abilities efficient; inspecting city versus returning to fleet requires manual orbit and unlabelled shortcuts.|
|UX-2|Discoverability/onboarding|2|VERIFIED|Title lists controls, but battle context and casualty implication not made available on demand.|
|UX-3|Feedback/recovery|2|VERIFIED|Outcome/log feedback exists; no stable event record, context recovery or error UI.|
|UX-4|Accessibility/input|2|VERIFIED|Cards keyboard-activated, touch tools exist; game hotkeys capture focused range/control keys and there is no contextual dialog/focus model.|
|UX-5|Predictability/persistence|1|VERIFIED|Volume resets on page reload; no remembered motion/graphics preferences or bounded validated storage.|

Totals: UI 13/20; WOW 14/20; BACKEND 9/20; ASSETS 13/20; UX 9/20. **58/100 — FUNCTIONAL.** These are conservative assessment judgments, not objective benchmarks.

## Protected capabilities
- INV-01 Local HTTP launch initializes WebGL and all local dependencies.
- INV-02 Battle starts with player 84 interceptors/26 frigates, enemy fleet and named flagships.
- INV-03 Pointer and keyboard order/selection/formation controls remain, with anchor movement.
- INV-04 Lance, broadside and focus behavior and cooldowns remain unchanged.
- INV-05 Ground, command, cinematic and flagship-follow modes remain available; Escape returns command.
- INV-06 Victory reachable through combat; retreat can lose city; result/restart/sandbox paths survive.
- INV-07 Sandbox summons and staged capital shield failure/fracture/breakup/reentry survive.
- INV-08 Hundreds of instanced units, particle/debris bounds and city instance count survive.
- INV-09 Default final audio is .25 of prior mix; mute/unmute retains it; volume slider works.
- INV-10 No runtime CDN, new lore chronology, puzzles, authentication or network-service dependency.

## Opportunity map and selected interventions
Every sub-4 dimension is covered by a candidate below. Selection is by leverage, not count.

### IMP-001 — Session foundation and recovery (selected)
- Targets: BACK-1/2/3/4/5; UX-3/4/5; UI-5; ASSET-4.
- Observed weakness -> intervention -> benefit -> proof: uncancelled real-time defeat effects, nonpersistent settings and no renderer recovery -> simulation-owned scheduled effects, validated bounded preferences, safe boot/context-loss UI, input ownership and audio node cleanup -> restart/pause correctness and predictable sessions -> pure boundary tests plus real-browser storage/context/restart/focus tests.
- Expected delta: meaningful 1->3 recovery/persistence/build opportunities, 2->3 lifecycle/input. Cost medium; regression risk medium (session wiring). No new dependency. Keep combat math/AI unchanged.

### IMP-002 — Observatory consequence instrument (selected)
- Targets: WOW-1/2/3/4/5; UI-1/3; UX-1/2/3; BACK-1; ASSET-1/2/4.
- Weakness -> intervention -> benefit -> proof: city damage visually darkens arbitrary building indices; cascade effects have no persistent spatial meaning -> spatial six-sector infrastructure record, bounded real-event journal, sector-local illumination/fire/scar response, one-button city/battle scale views and an in-fiction live instrument -> comprehend that destroyed ships can still harm the city; inspect actual rather than scripted consequences -> damage conservation/location tests, production damage/impact route tests, before/after rendered sector evidence, camera-return test.
- No invented population, history, dates, factions or omniscient impact predictions. All readouts must derive from existing combat state and actual impact positions. Infrastructure, not human casualty estimates.
- Expected delta: 2->3 discoverability/density and contextual intelligence; preserve identity strengths, rather than promise 4s. Cost medium/high; risk medium (damage presentation). Do not change HP, ability damage, AI, wave timing or objectives.

### IMP-003 — Designed observation and asset finish (selected)
- Targets: UI-2/3/4; ASSET-1/2/3/5; WOW-3/5; UX-4.
- Weakness -> intervention -> benefit -> proof: HUD accumulation and tiny mobile text; ground overlook lacks intimate foreground scale -> consolidated observation tray with responsive disclosure, quiet HUD mode, contextual legend/help, observatory instrument/rail detail and consistent signal icons -> better view of playable world with a recognisable observatory instrument -> desktop/390/768 rendered inspection, accessible controls, no-overlay checks, resource bounds.
- Cost medium; risk low/medium. Use existing Three.js primitives and inline SVG; no downloaded art.

### IMP-004 — Honest release machinery (selected)
- Targets: BACK-4/5; ASSET-3/4/5; UX-3.
- Weakness -> intervention -> benefit -> proof: npm test fails and paths are machine-specific -> portable checks/test runner/static package generator, exact runtime allowlist, hash manifest, local dependency/license inventory, README and evidence report -> developers can validate and ship the same source -> clean isolated package smoke with requests restricted to local origin and manifest comparison.
- Cost medium; risk low. No new dependencies or fabricated deployment infrastructure.

### Rejected candidates (all other potential 3->4 work)
- Raymarched clouds, shadow-map fleet lighting, larger particle counts: cost/risk greater than expected clarity gain on software renderer; no hardware budget proof.
- Additional enemy species, lore archive with invented chronology, enormous new alien entity: weakens established canon and distracts from existing core loop.
- Multiplayer, server API, login, cloud save: no product need or infrastructure; not a client reliability repair.
- New postprocessing stack and global CSS rewrite: risks protected views; prioritise causal feedback and bounded layout changes.

## Checkpoint policy
Baseline -> foundation -> integrated consequence instrument -> visual/runtime QA -> bounded repair -> final adversarial score. Do not award 4 from code inspection or inflate to reach 85. No known Git gate will be represented as passed.
