# THE HEAVENS ARE AT WAR

A playable, local-first Three.js fleet battle from a mountain observatory. Command the AEON fleet, protect ISS ASHERAH and the city, and break THE ADVERSARY. The destruction overhead can still become a disaster below.

## Run immediately

No runtime install or compilation is required. Serve this directory over HTTP:

```sh
python3 -m http.server 8766 --bind 0.0.0.0
```

Open that server's index page. Opening index.html directly via file:// is unsupported because the game uses ES modules. WebGL and JavaScript are required. All runtime resources are local. Audio starts on the Battle/Sandbox user gesture, at one quarter of the original mix by default.

With Node 20 or later, `npm start` runs the included static server. Set `PORT` to choose a port. The server binds 0.0.0.0 and does not require an allowlisted preview host.

## Controls

- Drag: orbit/look. Click: order selected fleet wing(s). Scroll: zoom.
- 1 / 2 / 3: select interceptors / frigates / capitals; A: all; F: formation.
- T: focus hostile flagship (frigates); R: orbital lance; V: broadside with frigates in contact.
- G: ground/fleet; C: cinematic director; 4: follow flagship; Escape: command.
- **5: inspect city. O: watch record. H: hide/show instruments. ?: field manual/settings.**
- P: pause. M: mute/unmute. + / −: battle speed.
- Buttons expose camera, formation, city observation, pause and abilities on touch screens.

Battle wins by destroying the hostile flagship while the player flagship and city survive. Retreating and abandoning the city can lose the battle. Sandbox retains fleet summoning and staged capital breakup without victory/defeat objectives. No puzzles or archive-reading progression.

## Observatory evidence

The six grid sectors reflect actual infrastructure damage. Falling wreckage starts at its measured impact sector; unlocated bombardment is distributed city-wide rather than pretending to have a measured position. Damage can spill to the next connected grid when a sector is exhausted. Overall city damage, combat damage formulas, AI, wave timing and win/loss conditions are unchanged.

The watch record stores at most 48 events for the current engagement and shows the most recent 12. Located entries move the camera to the **recorded position**, not an event replay. The record resets on a new engagement. No invented casualty counts, chronology or impact predictions are displayed.

The field manual pauses combat while it is open and restores the previous pause state when closed. A compact mobile downlink expands on tap. H provides an unobstructed view with an always-available restore control.

## Preferences and recovery

The browser remembers validated volume, motion, graphics and instrument-visibility preferences. Denied or corrupt storage falls back to usable session defaults. Combat progress is deliberately not saved. Reduced motion lowers shake/drift; it does not disable the explicitly selected cinematic director.

- Automatic graphics: adaptive raster resolution.
- Balanced: 1× raster resolution with bloom.
- Low: .75× raster resolution without bloom.

A missing renderer or WebGL context interruption produces an actionable recovery overlay. Context loss pauses combat and mutes audio. Reloading starts a **new** engagement, retaining station preferences. Audio availability is nonessential: unsupported Web Audio does not prevent play.

## Validate / package

Development tests need the existing locked dependencies:

```sh
npm ci
npx playwright install chromium
npm test
npm run build
npm run test:release
```

`npm test` checks syntax/local runtime imports, pure logic boundaries, then uses a fresh local test server for the protected battle regression and the new real-browser observatory/session tests. Browser tests use headless Chromium/SwiftShader; this is functional proof, not a physical GPU FPS certification. No new dependencies were added.

`npm run build` creates a static `release/` from an explicit runtime allowlist, with a SHA-256 identity/manifest. `npm run test:release` builds to a fresh isolated directory and boots that artifact with off-origin requests blocked. Runtime paths are relative, not machine-specific. `quality/` holds baseline/final evidence and the quality report.

## Boundaries

Clouds use layered transparency; reflections are a small prefiltered procedural environment, not ray tracing or per-frame capture. Full assistive-technology access to spatial 3D combat is not implemented. Physical mobile/touchscreen hardware and gaming-GPU frame rates are not certified. No backend service, repository remote, CI or hosting service is assumed.

See ASSETS.md and THIRD-PARTY-NOTICES.md for asset/runtime provenance. VISUAL-OVERHAUL.md records earlier visual passes; the current behavior is specified here and in the final quality closure report.

## GitHub deployment

Live site: https://westkitty.github.io/heavens_war/ (check Actions for deployment status). Pages builds the runtime allowlist; CI separately runs the packaged browser smoke test. Historical QA evidence in quality/ is not fresh CI evidence. See [operational state](OPERATIONAL_STATE.md) and [evidence](EVIDENCE.md).
