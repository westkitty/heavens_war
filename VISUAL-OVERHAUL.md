# THE HEAVENS ARE AT WAR — Visual finishing pass

## Play
Serve this directory over HTTP, then open index.html. No build step, account, or CDN is required.

    python3 -m http.server 8765 --bind 0.0.0.0

Existing keyboard, mouse, battle rules, fleet classes, abilities and modes are preserved. Added on-screen Ground/Fleet, Director, Flagship, Formation and Pause buttons invoke the existing controls. Command cards support keyboard focus and Enter/Space activation.

## Implemented
- Blue-hour atmospheric dome; reduced nebula/star intensity; readable gas-giant shading; restrained bloom.
- Stronger warm/cool directional hull lighting, tinted translucent cloud layers, continuous layered distant ridgelines, terrain mineral/strata shading.
- Shared procedural armor and bump texture; instanced dorsal armor plates and lateral ribs on both factions' capital ships. Details remain attached to the independently breaking hull sections.
- Fixed a pre-existing critical scene-attachment omission: capital hulls now actually render, including turrets, engines, halo rings, shields and staged fracture.
- Instanced animated city traffic and transit lanes; observatory terraces, rail rings and posts.
- Fixed-size recycled pressure-wave rings for larger explosions; existing GPU sparks, smoke, beams and debris remain functional.
- Cohesive obsidian/cyan/brass menus, results, HUD, objective bars, command cards, logs and sandbox controls. Responsive narrow-screen layout, focus states, touch camera controls, reduced-motion CSS support.
- Adaptive raster resolution under sustained frame load, shared procedural texture, instanced geometry, pooled effects; capital geometry/material disposal on restart.
- Fixed pause overlay intercepting touch controls.

## Validation
`node playtest.mjs` — final full suite PASS, no recorded browser console/page errors:
- Start battle; issue fleet movement orders; cycle formations and select classes.
- Activate abilities; ground/command/cinematic camera transitions.
- Complete victory path and retreat/defeat path.
- Sandbox spawning and capital breakup/debris reentry.

`node visual-check.mjs` — PASS: close-up camera inspection, 390 x 844 layout capture, on-screen Ground/Fleet activation; no recorded browser errors.
Screenshots are in shots/. Final suite transcript: finish-test.log.

## Limits
This is a procedural WebGL finishing pass, not a replacement engine or a claim of AAA production parity. Clouds remain layered transparency rather than raymarched volumes. No real-time shadow maps, ray tracing, SSR, or downloaded art were added. Existing spatial audio and combat simulation are preserved.

Tests ran in headless Chromium using SwiftShader software rendering. Actual desktop/mobile GPU frame rates and touchscreen hardware were not benchmarked. Adaptive quality currently steps resolution down only; it does not auto-raise quality. Reduced-motion support covers interface animation, reduces camera shake and disables automatic follow-camera drift; the explicitly activated cinematic director still moves.


## Second finishing pass and quieter audio

### Audio
- The final output now defaults to exactly 0.25x the previous mix, using a gain stage after the existing dynamics compressor. The internal SFX/music/ambience mix is unchanged.
- Mute/unmute retains this quieter output level. A master slider starts at 25% and can restore up to the previous mix level at 100%.
- Browser autoplay restrictions still apply: audio begins on the existing Battle/Sandbox user gesture, not before interaction.

### Additional implemented visuals
- One-time 64px procedural cubemap prefilter for environment reflections; no per-frame reflection capture.
- More readable hull materials with controlled view-dependent edge illumination.
- Beveled carrier buttresses and separated raider blades, shared armor textures, instanced flank apertures, painted registry decals.
- Procedural animated tapered engine exhaust, nozzle collars, calmer engine glow and halo motion, subtle inertial banking.
- Less intrusive shields with a narrower Fresnel edge and lower resting strength.
- Seamless tiled terrain microrelief; window emission limited to walls with storey-scaled UVs; instanced roof caps and equipment; civic terraces and localized city haze.
- Persistent segmented move-order reticle; ability line icons, numeric cooldown feedback, selection/accessibility states; actual result-screen kill total.
- Higher ground-view gaze, improved initial command distance/pitch, terrain clearance for cinematic and command desired camera positions.
- Volume slider and collapsible mobile sandbox staging preserve the central play area. Touch orbit no longer triggers browser panning.
- Per-ship registry textures disposed on restart in addition to hull geometry/material cleanup.

### Second-pass validation
- `node playtest.mjs` -> PASS after final changes: battle start, orders, formations, abilities, cameras, victory, defeat, sandbox, staged breakup and debris cascade. Transcript: refinement-test.log.
- `node refinement-check.mjs` -> PASS: default final audio output 0.25; output remains 0.25 after mute/unmute; slider set to 40% produces 0.400000006; visible capital scene attachment, engine materials and environment map; desktop carrier/enemy/city inspection captures; 390x844 mobile layout and staging controls. No recorded console/page errors. Transcript: refinement-check.log.
- Screenshots in shots/: refined-carrier.png, refined-host.png, refined-city.png, refined-mobile.png; full battle states in 01–11 captures.

Software-rendered Chromium verification is not a hardware GPU/mobile FPS certification. Clouds remain layered approximations and there are no new real-time shadow maps or ray-traced reflections. All changes are procedural/local, with no new network dependencies or downloaded art.
