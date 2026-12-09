// camera.js — cinematic camera: observatory ⇄ fleet command ⇄ cinematic director ⇄ ship follow
import * as THREE from 'three';
import { clamp, lerp, damp, rand, randRange, TAU, tmpV1, tmpV2, tmpV3 } from './util.js';

export function createCamera(cam3, dom, world) {
  const cam = {
    mode: 'cinematic',
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    yaw: 0.15, pitch: 0.18, dist: 900,
    pos: new THREE.Vector3(0, 1800, 2400),
    look: new THREE.Vector3(0, 1800, -800),
    fov: 55,
    onOrder: null,        // (point, button) => void
    onModeChange: null,
    shake: 0,
    special: null,        // ship to feature in cinematic mode
    _shotT: 0, _shotIdx: 0, _shotDur: 10,
    _dragging: false, _moved: 0, _btn: -1,
    _pivotSmooth: new THREE.Vector3(0, 1650, 950),
    enabled: true,
  };

  const pivots = {
    // mountaintop lookout: behind the dome, high on the southern ridge,
    // framing the dome below, the city mid-frame, and the war in the sky above
    observatory: new THREE.Vector3(world.observatory.position.x, world.observatory.position.y+80, world.observatory.position.z+180),
    command: new THREE.Vector3(0, 1650, 950),
  };
  cam.debug = null; // {pos:{x,y,z}, look:{x,y,z}, fov} used by tests/cinematics

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const orderPlane = new THREE.Plane();

  // ---------- input ----------
  let px = 0, py = 0;
  const onDown = (e) => {
    if (!cam.enabled) return;
    cam._dragging = true; cam._moved = 0; cam._btn = e.button;
    px = e.clientX; py = e.clientY;
  };
  const onMove = (e) => {
    if (!cam._dragging || !cam.enabled) return;
    const dx = e.clientX - px, dy = e.clientY - py;
    px = e.clientX; py = e.clientY;
    cam._moved += Math.abs(dx) + Math.abs(dy);
    if (cam._moved > 4) {
      cam.yaw -= dx * 0.0042;
      cam.pitch = clamp(cam.pitch + dy * 0.0032, cam.mode === 'observatory' ? -0.5 : -1.2, cam.mode === 'observatory' ? 0.9 : 1.25);
      if (cam.mode === 'cinematic' || cam.mode === 'survey') cam.setMode('command');
    }
  };
  const onUp = (e) => {
    if (!cam.enabled) { cam._dragging = false; return; }
    const wasClick = cam._dragging && cam._moved < 6;
    cam._dragging = false;
    if (wasClick && cam.onOrder) {
      ndc.set((e.clientX / dom.clientWidth) * 2 - 1, -(e.clientY / dom.clientHeight) * 2 + 1);
      raycaster.setFromCamera(ndc, cam3);
      // try terrain first
      const hits = raycaster.intersectObject(world.terrain, false);
      let pt = null;
      if (hits.length) pt = hits[0].point;
      if (!pt || pt.y > 4500) {
        // plane through current pivot facing camera
        const n = tmpV1.subVectors(cam3.position, cam.look).normalize();
        orderPlane.setFromNormalAndCoplanarPoint(n, pivots.command);
        const p = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(orderPlane, p)) pt = p;
      }
      if (pt) cam.onOrder(pt, e.button);
    }
  };
  const onWheel = (e) => {
    if (!cam.enabled) return;
    e.preventDefault();
    const f = Math.exp(e.deltaY * 0.0011);
    cam.dist = clamp(cam.dist * f, cam.minDist(), cam.maxDist());
    if (cam.mode === 'cinematic' || cam.mode === 'survey') cam.setMode('command');
  };
  dom.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  dom.addEventListener('wheel', onWheel, { passive: false });
  dom.addEventListener('contextmenu', e => e.preventDefault());

  cam.minDist = () => cam.mode === 'observatory' ? 14 : (cam.mode === 'follow' ? 120 : 260);
  cam.maxDist = () => cam.mode === 'observatory' ? 140 : (cam.mode === 'follow' ? 4000 : 5200);

  cam.setMode = function (m) {
    if (cam.mode === m) return;
    const from = cam.mode;
    cam.mode = m;
    if (m === 'cinematic') { cam._shotT = 0; cam._shotIdx = -1; cam._shotDur = 0; }
    if (m === 'observatory') { cam.yaw = Math.PI; cam.pitch = 0.10; cam.dist = 30; }
    if (m === 'command') {
      // establish a proper fleet-command framing when arriving from ground/follow
      if (from === 'observatory' || from === 'follow') { cam.yaw = 0; cam.pitch = 0.34; }
      if (cam.dist < 400 || cam.dist > 5000) cam.dist = 1500;
      if (cam.pitch < 0.03) cam.pitch = 0.25;
    }
    if (cam.onModeChange) cam.onModeChange(m);
  };

  cam.survey=function(pos,look,fov=52){
    cam._survey={pos:new THREE.Vector3(pos.x,pos.y,pos.z),look:new THREE.Vector3(look.x,look.y,look.z),fov};
    cam.setMode('survey');
  };

  cam.toggleGround = function () {
    cam.setMode(cam.mode === 'observatory' ? 'command' : 'observatory');
    if (cam.mode === 'observatory') cam.dist = 46;
    return cam.mode;
  };

  // ---------- cinematic shot list ----------
  function shotAt(idx, t, out) {
    // out: {pos, look, fov}
    const T = world.WORLD;
    const pf = out._pf, ef = out._ef;
    switch (idx % 7) {
      case 0: { // slow orbit over the city looking up at the war
        const a = 0.6 + t * 0.05;
        out.pos.set(T.cityCenter.x + Math.cos(a) * 1500, 700 + Math.sin(t * 0.3) * 60, T.cityCenter.z + Math.sin(a) * 1500 + 700);
        out.look.set(0, 2200, -700); out.fov = 52; break;
      }
      case 1: { // wide establishing: entire battlefield
        out.pos.set(-2400 + Math.sin(t * 0.07) * 300, 2500, 2600);
        out.look.set(0, 2100, -1400); out.fov = 48; break;
      }
      case 2: { // low angle beneath the battle line
        out.pos.set(Math.sin(t * 0.08) * 900, 900, -400 + Math.cos(t * 0.08) * 500);
        out.look.set(0, 2500, -1800); out.fov = 58; break;
      }
      case 3: { // flagship orbit
        const s = pf && pf.state !== 'dead' ? pf : (ef && ef.state !== 'dead' ? ef : null);
        if (s) {
          const a = t * 0.16;
          const r = s.length * 1.6;
          out.pos.set(s.p.x + Math.cos(a) * r, s.p.y + s.length * 0.35 + Math.sin(t * 0.4) * 20, s.p.z + Math.sin(a) * r);
          out.look.copy(s.p); out.fov = 50;
        } else { out.pos.set(0, 2400, 2200); out.look.set(0, 2200, -900); out.fov = 50; }
        break;
      }
      case 4: { // deep space: enemy fleet emerging past the gas giant
        out.pos.set(1800, 3200, -5200);
        out.look.set(0, 2500, -2400); out.fov = 46; break;
      }
      case 5: { // from behind the observatory dome — the player's vantage
        const O = T.obsPeak;
        out.pos.set(O.x + 60 + Math.sin(t * 0.1) * 30, O.y + 90, O.z + 120);
        out.look.set(0, 2200, -900); out.fov = 55; break;
      }
      case 6: { // tracking shot across the fleet
        out.pos.set(-1600 + t * 120 % 3200, 2100 + Math.sin(t * 0.2) * 120, 1400);
        out.look.set(-600 + t * 60 % 1200, 2200, -1200); out.fov = 54; break;
      }
    }
  }

  // ---------- per-frame desired transform ----------
  const desiredPos = new THREE.Vector3(), desiredLook = new THREE.Vector3();
  let desiredFov = 55;
  const _shot = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 55, _pf: null, _ef: null };

  cam.update = function (dt, fx, battle) {
    const m = cam.mode;

    if (cam.debug) {
      desiredPos.set(cam.debug.pos.x, cam.debug.pos.y, cam.debug.pos.z);
      desiredLook.set(cam.debug.look.x, cam.debug.look.y, cam.debug.look.z);
      desiredFov = cam.debug.fov || 55;
      const lambda = 12;
      cam.pos.x = damp(cam.pos.x, desiredPos.x, lambda, dt);
      cam.pos.y = damp(cam.pos.y, desiredPos.y, lambda, dt);
      cam.pos.z = damp(cam.pos.z, desiredPos.z, lambda, dt);
      cam.look.x = damp(cam.look.x, desiredLook.x, lambda, dt);
      cam.look.y = damp(cam.look.y, desiredLook.y, lambda, dt);
      cam.look.z = damp(cam.look.z, desiredLook.z, lambda, dt);
      cam.fov = damp(cam.fov, desiredFov, 4, dt);
      const s2 = 0;
      cam3.position.copy(cam.pos);
      cam3.lookAt(cam.look);
      if (Math.abs(cam3.fov - cam.fov) > 0.01) { cam3.fov = cam.fov; cam3.updateProjectionMatrix(); }
      return;
    }

    if(m==='survey'&&cam._survey){
      desiredPos.copy(cam._survey.pos);desiredLook.copy(cam._survey.look);desiredFov=cam._survey.fov;
    } else if (m === 'cinematic') {
      // forced feature shot when something is dying
      let feature = cam.special;
      if (!feature && battle) {
        for (const s of (battle._caps ? battle._caps.ships : [])) { }
      }
      cam._shotT += dt;
      if (cam._shotT > cam._shotDur || cam._shotIdx < 0) {
        cam._shotT = 0;
        // pick next shot (avoid repeating)
        let next = (cam._shotIdx + 1 + Math.floor(rand() * 3)) % 7;
        cam._shotIdx = next;
        cam._shotDur = 9 + rand() * 5;
        if (feature && feature.state !== 'dead') {
          // orbit the featured ship (dying capital!)
          cam._shotIdx = 3; cam._shotDur = 12;
        }
      }
      _shot._pf = cam._pf || null; _shot._ef = cam._ef || null;
      if (cam.special && cam.special.state !== 'dead') {
        const s = cam.special;
        const a = cam._shotT * 0.22;
        const r = s.length * 2.0;
        _shot.pos.set(s.p.x + Math.cos(a) * r, s.p.y + s.length * 0.3, s.p.z + Math.sin(a) * r);
        _shot.look.copy(s.p); _shot.fov = 46;
      } else {
        shotAt(cam._shotIdx, cam._shotT + cam._shotIdx * 7.3, _shot);
      }
      desiredPos.copy(_shot.pos); desiredLook.copy(_shot.look); desiredFov = _shot.fov;
      // ease from the current camera position into the new shot (no hard cuts)
      const blend = clamp(cam._shotT / 2.4, 0, 1);
      desiredPos.lerpVectors(cam.pos, desiredPos, blend);
      desiredLook.lerpVectors(cam.look, desiredLook, blend);
    } else if (m === 'observatory') {
      // free-look from a fixed mountaintop post: small head-orbit, view along gaze
      const P = pivots.observatory;
      const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
      tmpV1.set(Math.sin(cam.yaw) * cp, sp, Math.cos(cam.yaw) * cp);
      desiredPos.copy(P).addScaledVector(tmpV1, cam.dist);
      desiredLook.copy(P).addScaledVector(tmpV1, 5000);
      desiredFov = 68;
    } else if (m === 'follow') {
      const s = cam.followTarget;
      if (s && (s.state === undefined || s.state !== 'dead')) {
        const a = cam.yaw + (cam.reducedMotion ? 0 : performance.now() * 0.00006);
        const r = Math.max(cam.dist, s.length * 1.4);
        desiredPos.set(s.p.x + Math.cos(a) * r, s.p.y + r * cam.pitch * 0.6 + s.length * 0.2, s.p.z + Math.sin(a) * r);
        desiredLook.copy(s.p);
        desiredFov = 52;
      } else { cam.setMode('command'); return cam.update(dt, fx, battle); }
    } else { // command
      const A = pivots.command;
      if (battle && battle.mode) {
        // pivot follows player fleet anchor
      }
      // smooth pivot toward the player anchor
      const anchor = cam._anchor || A;
      cam._pivotSmooth.x = damp(cam._pivotSmooth.x, anchor.x, 2.0, dt);
      cam._pivotSmooth.y = damp(cam._pivotSmooth.y, anchor.y, 2.0, dt);
      cam._pivotSmooth.z = damp(cam._pivotSmooth.z, anchor.z, 2.0, dt);
      const P = cam._pivotSmooth;
      const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
      desiredPos.set(
        P.x + Math.sin(cam.yaw) * cp * cam.dist,
        P.y + sp * cam.dist,
        P.z + Math.cos(cam.yaw) * cp * cam.dist
      );
      desiredLook.copy(P);
      desiredFov = 55;
    }

    // Terrain clearance for commanded/cinematic orbits. Observatory has its fixed perch.
    if(m !== 'observatory') desiredPos.y = Math.max(desiredPos.y, world.heightAt(desiredPos.x,desiredPos.z)+65);

    // spring toward desired — slower over long distances (cinematic travel)
    const d = cam.pos.distanceTo(desiredPos);
    const lambda = clamp(2400 / Math.max(1, d), 1.4, 5.0);
    cam.pos.x = damp(cam.pos.x, desiredPos.x, lambda, dt);
    cam.pos.y = damp(cam.pos.y, desiredPos.y, lambda, dt);
    cam.pos.z = damp(cam.pos.z, desiredPos.z, lambda, dt);
    cam.look.x = damp(cam.look.x, desiredLook.x, lambda * 1.15, dt);
    cam.look.y = damp(cam.look.y, desiredLook.y, lambda * 1.15, dt);
    cam.look.z = damp(cam.look.z, desiredLook.z, lambda * 1.15, dt);
    cam.fov = damp(cam.fov, desiredFov, 2.5, dt);

    // shake (from fx)
    let shake = fx ? fx.shake : 0;
    cam.shake = damp(cam.shake, shake, 8, dt);
    const s = cam.shake * cam.shake * (cam.reducedMotion ? 0.1 : 1);
    const tt = performance.now() * 0.001;
    const ox = Math.sin(tt * 61.7) * s * 26 + Math.sin(tt * 133.1) * s * 12;
    const oy = Math.sin(tt * 71.3 + 2) * s * 22 + Math.sin(tt * 171.7) * s * 9;
    const oz = Math.sin(tt * 51.9 + 4) * s * 18;

    cam3.position.set(cam.pos.x + ox, cam.pos.y + oy, cam.pos.z + oz);
    cam3.lookAt(cam.look.x + ox * 0.4, cam.look.y + oy * 0.4, cam.look.z + oz * 0.4);
    if (Math.abs(cam3.fov - cam.fov) > 0.01) { cam3.fov = cam.fov; cam3.updateProjectionMatrix(); }
  };

  // helpers for main
  cam.setAnchor = (v) => { cam._anchor = v; };
  cam.follow = (ship) => { cam.followTarget = ship; cam.setMode('follow'); };
  cam.feature = (ship) => { cam.special = ship; };

  return cam;
}
