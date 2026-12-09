# Runtime asset inventory

No runtime CDN, downloaded stock art, hosted font, model service or generated-media endpoint is used. The style is procedural celestial warfare, not a claim of photorealism or AAA studio parity.

| Asset family | Runtime owner | Provenance / lifecycle |
|---|---|---|
| Stars, planets, nebulae, terrain, clouds, city, observatory | src/world.js + src/util.js | Original project procedural geometry and canvas textures; retained for page lifetime. |
| GPU sparks, smoke, streaks, beams, debris | src/fx.js | Original project bounded, recycled attribute pools. No particles accumulate beyond pool capacity. |
| Fleet meshes / procedural capital hulls, turrets, shields | src/fleets.js, src/capital.js | Original project, instancing and procedural hull families; capital geometry/materials removed and disposed on restart. |
| Armor panels / material texture / city traffic | src/finish.js | Procedural canvas texture shared across hulls; retained for page lifetime. |
| Engine exhaust / bevel armor / registries / civic details | src/refinement.js | Procedural shapes and shaders; per-capital registry textures explicitly owned and disposed; no external marks/font files. |
| Reflection field | src/refinement.js | Six 64px procedural canvases prefiltered once by Three.js PMREM; raw cubemap/generator disposed. Static environment, not real-time reflection capture. |
| Sector circuits, measured impact patches, observation instrument | src/observatory.js | Local Three.js/canvas resources. Six patches maximum, reused per sector; sectors derive from actual damage. No predicted casualties, fake history, or fake telemetry. |
| UI icons | index.html | Inline stroke SVG, decorative paths marked aria-hidden; control labels supply accessible names. |
| Spatial SFX, ambience, score | src/audio.js | Procedural Web Audio. Quarter-level output default. One-shot source/filter/gain/panner chains explicitly disconnect on ended. |
| Fonts | CSS / canvas | System fonts only (Segoe UI/Arial/Georgia/monospace fallbacks); no font downloads or unlicensed font redistribution. |
| Rendering runtime | lib/ | Vendored Three.js r160 and official addons; MIT. See THIRD-PARTY-NOTICES.md. |

The interface describes infrastructure, not population or human casualty estimates. New observational sector labels are geometric grid labels, not invented historical canon. The watch record is live evidence, not a replay or a persisted campaign.

## Verification
`npm run check` verifies syntax and local runtime imports. `npm run test:release` builds into a fresh isolated temporary directory, checks every runtime hash, blocks off-origin browser requests and starts the actual packaged game. `release/manifest.json` identifies exact runtime source contents. See tests/observatory.test.mjs for sector, settings, visual, context-loss and lifecycle validation.
