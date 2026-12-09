// main.js — boot, render loop, input, state machine, debug hooks
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { createWorld } from './world.js';
import { finishWorld, finishEffects } from './finish.js';
import { refineCity, refineFeedback, refineLighting } from './refinement.js';
import { createFX } from './fx.js';
import { createFleets } from './fleets.js';
import { createCapitals } from './capital.js';
import { createBattle } from './battle.js';
import { createCamera } from './camera.js';
import { createAudio } from './audio.js';
import { createUI } from './ui.js';
import { clamp } from './util.js';
import { browserPreferences } from './preferences.js';
import { createSession } from './session.js';
import { createObservatory } from './observatory.js';

const canvas = document.getElementById('view');
const preferences=browserPreferences();

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
refineLighting(renderer, scene);
const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 1, 42000);
camera.position.set(0, 2200, 4000);

// ---------- world & systems ----------
const world = createWorld(scene);
finishWorld(scene, world);
refineCity(world, scene);
const fx = createFX(scene, world);
finishEffects(scene, fx);
refineFeedback(scene, fx);
const fleets = createFleets(scene, fx, world);
const caps = createCapitals(scene, fx, world, fleets);
fleets.attachCaps(caps);
const audio = createAudio();

const ui = createUI({
  begin: (mode) => startGame(mode),
  select: (i) => battle.selectClass(i),
  ability: (n) => battle.ability(n),
  summon: (s, w) => battle.summon(s, w),
  breakShip: (s) => battle.breakShip(s),
});

const battle = createBattle({ world, fleets, caps, fx, audio, ui });
ui.bind();

// ---------- camera ----------
const cam = createCamera(camera, canvas, world);
cam.onOrder = (pt, btn) => {
  if (battle.phase === 'running') battle.order(pt);
};
cam.onModeChange = (m) => {
  document.body.classList.toggle('cine', m === 'cinematic');
};
cam.setAnchor(fleets.sides[0].anchor);

// ---------- postprocessing ----------
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight), 0.48, 0.45, 0.95
);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------- state ----------
let state = 'title';         // 'title' | 'playing'
let speed = 1;
let paused = false;
let simTime = 0;
let modalWasPaused=false, contextLost=false;
const session=createSession({audio,cam,renderer,composer,bloom,preferences,ui});
let observatory;
observatory=createObservatory({scene,world,battle,cam,preferences,
  onSettings:patch=>{session.apply(patch);observatory?.settingsChanged();},
  onModal:open=>{if(open){modalWasPaused=paused;paused=true;ui.setPaused(false);}else{paused=modalWasPaused;ui.setPaused(paused);}}
});
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();contextLost=true;paused=true;audio.mute(true);window.dispatchEvent(new Event('heavens:context-lost'));});


function startGame(mode) {
  try{audio.init();}catch(error){console.warn('Audio unavailable; continuing silently.',error);}
  ui.setPaused(false);
  document.body.classList.toggle('sandbox-session',mode==='sandbox');
  battle.start(mode);
  ui.showHUD(mode);
  state = 'playing';
  speed = 1;
  paused = false;
  cam.special = null;
  if (mode === 'battle') {
    cam.setMode('observatory');
  } else {
    cam.setMode('command');
    cam.yaw = 0.1; cam.pitch = 0.26; cam.dist = 1400;
  }
  ui.announce(mode === 'battle' ? 'TAKE THE OBSERVATORY POST' : 'SANDBOX — STAGE THE SPECTACLE');
}

// ---------- input ----------
const held = new Set();
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  // Focused forms and the modal own their keys; Arrow/Home/End remain native range/select input.
  if(e.target instanceof Element&&e.target.closest('input,select,textarea,[contenteditable=true],dialog'))return;
  if(observatory.modalOpen||contextLost)return;
  const k = e.key.toLowerCase();
  held.add(k);
  if (state !== 'playing') return;
  switch (k) {
    case '?': observatory.openManual();break;
    case 'h': session.apply({quiet:!preferences.value.quiet});break;
    case 'o': observatory.toggleRecord();break;
    case '5': observatory.inspectCity();break;
    case '1': battle.selectClass(0); break;
    case '2': battle.selectClass(1); break;
    case '3': battle.selectClass(2); break;
    case 'a': battle.selectClass(3); break;
    case 'f': battle.cycleFormation(); break;
    case 'r': battle.ability('lance'); break;
    case 'v': battle.ability('volley'); break;
    case 't': battle.ability('focus'); break;
    case 'g': cam.toggleGround(); break;
    case 'c': cam.setMode(cam.mode === 'cinematic' ? 'command' : 'cinematic'); break;
    case '4': {
      const pf = battle.playerFlagship;
      if (pf && pf.state !== 'dead') cam.follow(pf);
      break;
    }
    case 'escape': cam.setMode('command'); break;
    case '+': case '=': speed = clamp(speed * 1.5, 0.5, 8); break;
    case '-': case '_': speed = clamp(speed / 1.5, 0.5, 8); break;
    case 'p': paused = !paused; ui.setPaused(paused); break;
    case 'm': audio.mute(!audio.muted); break;
  }
});
window.addEventListener('keyup', (e) => held.delete(e.key.toLowerCase()));

window.addEventListener('resize', () => {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
});

// ---------- loop ----------
const clock = new THREE.Clock();
let frameCount = 0;
// deterministic sim advance (used by the test harness to fast-forward)
function advanceSim(dt) {
  simTime += dt;
  battle.update(dt);
  fleets.update(dt, simTime);
  caps.update(dt, simTime);
  fx.update(dt, simTime);
  world.update(dt, simTime);
  observatory.updateVisuals(simTime);
}

function tick() {
  requestAnimationFrame(tick);
  if(contextLost)return;
  const elapsed = clock.getDelta();
  const rawDt = Math.min(0.05, elapsed);
  session.updateQuality(elapsed);
  const simDt = paused ? 0 : rawDt * speed;

  if (simDt > 0) {
    advanceSim(simDt);

    // camera features the dying capital in cinematic mode
    if (cam.mode === 'cinematic' && (!cam.special || cam.special.state === 'dead')) {
      for (const s of caps.ships) {
        if (s.state === 'dying' && s.deathPhase >= 0) { cam.special = s; cam._shotT = 99; break; }
      }
      if (cam.special && cam.special.state === 'dead') {
        // linger a moment on the debris field, then release
        cam._specialHold = (cam._specialHold || 0) + simDt;
        if (cam._specialHold > 14) { cam.special = null; cam._specialHold = 0; cam._shotT = 99; }
      } else cam._specialHold = 0;
    }
  }

  cam._pf = battle.playerFlagship;
  cam._ef = battle.enemyFlagship;
  cam.update(rawDt, fx, battle);
  if (audio.ready) audio.update(camera);

  // HUD
  const status = state === 'playing' ? battle.status() : null;
  if (status) status.speed = speed;
  ui.update(Math.min(elapsed,1), status, { world, fleets, caps });

  observatory.updateUI(Math.min(elapsed,1));
  composer.render();

  frameCount++;
  if (frameCount === 2) { ui.ready(); window.__gameReady = true; }
}
tick();

// ---------- debug / test hooks ----------
window.__game = {
  get state() { return state; },
  get phase() { return battle.phase; },
  get speed() { return speed; },
  start: (mode) => startGame(mode),
  setSpeed: (s) => { speed = clamp(s, 0.5, 12); },
  setPaused: (p) => { paused = !!p; ui.setPaused(paused); },
  select: (i) => battle.selectClass(i),
  ability: (n) => battle.ability(n),
  order: (x, y, z) => battle.order(new THREE.Vector3(x, y, z)),
  cameraMode: (m) => cam.setMode(m),
  status: () => battle.status(),
  // advance the simulation deterministically, independent of render fps
  stepSim: (seconds) => {
    const dt = 0.05;
    let t = 0;
    const max = Math.min(seconds, 400);
    while (t < max) { advanceSim(dt); t += dt; }
    return battle.status();
  },
  debugView: (pos, look, fov) => {
    cam.debug = pos ? { pos, look, fov: fov || 55 } : null;
  },
  refs: { world, fx, fleets, caps, battle, cam, ui, camera, renderer, audio, preferences, session, observatory },
};

