// capital.js — monumental capital ships: modular hulls, animated components, staged destruction
import * as THREE from 'three';
import { armorTexture, detailHull } from './finish.js';
import { refineHull } from './refinement.js';
import {
  clamp, lerp, damp, rand, randRange, randInt, TAU, glowTexture,
  tmpV1, tmpV2, tmpV3, tmpQ, tmpM, tmpS,
} from './util.js';

const ACCENT = [new THREE.Color(0.35, 0.85, 1.0), new THREE.Color(1.0, 0.32, 0.22)];

export function createCapitals(scene, fx, world, fleets) {
  const caps = { ships: [], time: 0 };
  caps.damageFn = null;
  caps.audio = null;
  caps.onEvent = null; // (type, ship) => {}

  // ---------- materials ----------
  const glowTex = glowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 128);

  function hullMat(side) {
    const mat = new THREE.MeshStandardMaterial({
      color: side === 0 ? 0xbbccd7 : 0x85625c,
      map: armorTexture(), bumpMap: armorTexture(), bumpScale: 0.32,
      metalness: 0.52, roughness: 0.55, envMapIntensity: 0.45,
      emissive: side === 0 ? 0x081420 : 0x180705, emissiveIntensity: 1,
    });
    mat.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        float edgeLight = pow(1.-max(0.,dot(normalize(normal),normalize(vViewPosition))),3.);
        outgoingLight += vec3(0.07,0.13,0.18)*edgeLight*.5;
        #include <opaque_fragment>`);
    };
    return mat;
  }
  function accentMat(side) {
    return new THREE.MeshBasicMaterial({ color: ACCENT[side] });
  }
  function darkMat() { return new THREE.MeshStandardMaterial({ color: 0x1c1f28, metalness: 0.4, roughness: 0.7 }); }

  // ---------- builders ----------
  function makeTurret(scale, side) {
    const g = new THREE.Group();
    const yaw = new THREE.Group(); g.add(yaw);
    const pitch = new THREE.Group(); yaw.add(pitch);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(6 * scale, 8 * scale, 5 * scale, 10), darkMat());
    base.position.y = 2 * scale; yaw.add(base);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(9 * scale, 6 * scale, 12 * scale), hullMat(side));
    housing.position.y = 7 * scale; pitch.add(housing);
    const barrels = [];
    for (const sx of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(1.1 * scale, 1.4 * scale, 22 * scale, 6), darkMat());
      b.rotation.x = Math.PI / 2;
      b.position.set(sx * 3 * scale, 7 * scale, 12 * scale);
      pitch.add(b); barrels.push(b);
    }
    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, 7 * scale, 24 * scale);
    pitch.add(muzzle);
    // muzzle flash sprite
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: side === 0 ? 0x9fe8ff : 0xff8a6a,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0,
    }));
    flash.scale.setScalar(14 * scale);
    muzzle.add(flash);
    return { group: g, yaw, pitch, muzzle, flash, cd: rand() * 1.2, scale };
  }

  function engineSprite(color, size) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    }));
    s.scale.setScalar(size);
    return s;
  }

  function buildHull(side, flagship) {
    // returns { root, bow, stern, length, turrets[], engines[], glowSprites[], core?, ring?, accentMats[] }
    const L = flagship ? (side === 0 ? 560 : 700) : 340;
    const S = L / 560; // design scale
    const root = new THREE.Group();
    const bow = new THREE.Group();   // forward section (splits off)
    const stern = new THREE.Group(); // rear section
    root.add(bow, stern);
    const hm = hullMat(side), dm = darkMat(), am = accentMat(side);
    const turrets = [], engines = [], glows = [], accentMats = [am];
    detailHull(bow, stern, L, S, side, hm, dm, am);

    if (side === 0) {
      // ---- AEON: sleek angelic carrier ----
      const spine = new THREE.Mesh(new THREE.BoxGeometry(44 * S, 26 * S, L * 0.62), hm);
      spine.position.z = L * 0.06; bow.add(spine);
      const prow = new THREE.Mesh(new THREE.CylinderGeometry(4 * S, 22 * S, L * 0.3, 4), hm);
      prow.rotation.x = Math.PI / 2; prow.rotation.y = Math.PI / 4;
      prow.position.z = L * 0.4; bow.add(prow);
      // flight deck
      const deck = new THREE.Mesh(new THREE.BoxGeometry(66 * S, 6 * S, L * 0.5), dm);
      deck.position.set(0, 16 * S, L * 0.04); bow.add(deck);
      // runway light strip
      for (let i = 0; i < 14; i++) {
        const light = new THREE.Mesh(new THREE.BoxGeometry(2.4 * S, 1.2 * S, 6 * S), am);
        light.position.set(0, 19.6 * S, L * 0.26 - i * (L * 0.035));
        bow.add(light);
      }
      // bridge
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(20 * S, 14 * S, 34 * S), hm);
      bridge.position.set(0, 26 * S, -L * 0.1); bow.add(bridge);
      const bDome = new THREE.Mesh(new THREE.SphereGeometry(8 * S, 12, 8, 0, TAU, 0, Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0xbfeaff }));
      bDome.position.set(0, 33 * S, -L * 0.1); bow.add(bDome);
      // stern: engines + pylons
      const tail = new THREE.Mesh(new THREE.BoxGeometry(50 * S, 30 * S, L * 0.28), hm);
      tail.position.z = -L * 0.34; stern.add(tail);
      for (const sx of [-1, 1]) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(34 * S, 6 * S, 60 * S), dm);
        pylon.position.set(sx * 42 * S, 0, -L * 0.3); stern.add(pylon);
        const nac = new THREE.Mesh(new THREE.CylinderGeometry(13 * S, 15 * S, 110 * S, 10), hm);
        nac.rotation.x = Math.PI / 2;
        nac.position.set(sx * 62 * S, 0, -L * 0.32); stern.add(nac);
        const eg = engineSprite(side === 0 ? 0x6fd8ff : 0xff7050, 46 * S);
        eg.position.set(sx * 62 * S, 0, -L * 0.42); stern.add(eg); glows.push(eg);
        engines.push({ sprite: eg, phase: sx });
        const egCore = new THREE.Mesh(new THREE.CircleGeometry(10 * S, 16),
          new THREE.MeshBasicMaterial({ color: 0xd8f4ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
        egCore.position.set(sx * 62 * S, 0, -L * 0.415);
        egCore.rotation.y = Math.PI; stern.add(egCore); glows.push(egCore);
      }
      // center engine
      const egC = engineSprite(0x6fd8ff, 56 * S);
      egC.position.set(0, 0, -L * 0.5); stern.add(egC); glows.push(egC);
      engines.push({ sprite: egC, phase: 0 });
      // halo ring (rotates independently)
      const ring = new THREE.Mesh(new THREE.TorusGeometry(96 * S, 3.2 * S, 8, 64), am);
      ring.position.set(0, 10 * S, -L * 0.12);
      ring.rotation.x = Math.PI / 2 - 0.28;
      root.add(ring);
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(120 * S, 1.6 * S, 6, 64),
        new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
      ring2.position.copy(ring.position); ring2.rotation.x = ring.rotation.x; ring2.rotation.y = 0.4;
      root.add(ring2);
      // accent strips
      for (const sx of [-1, 1]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(1.6 * S, 2 * S, L * 0.5), am);
        strip.position.set(sx * 23 * S, -6 * S, L * 0.05); bow.add(strip);
      }
      // turrets: 2 dorsal fore, 2 lateral, 2 ventral rear
      const tPos = flagship ? [
        [0, 20, 0.30], [0, 20, 0.14], [30, 6, -0.04], [-30, 6, -0.04], [16, -14, -0.26], [-16, -14, -0.26],
      ] : [[0, 20, 0.24], [26, 4, -0.1], [-26, 4, -0.1]];
      for (const [tx, tz, tzz] of tPos) {
        const t = makeTurret((flagship ? 2.4 : 1.7) * S, side);
        t.group.position.set(tx * S, (tzz > 0 ? 0 : 4) * S, tzz * L);
        (tzz > 0 ? bow : stern).add(t.group);
        turrets.push(t);
      }
      return { root, bow, stern, length: L, turrets, engines, glows, accentMats, ring, ring2, side, flagship, style: 'aeon' };
    } else {
      // ---- HOST: brutalist jagged raider ----
      const core = new THREE.Mesh(new THREE.BoxGeometry(56 * S, 40 * S, L * 0.55), hm);
      core.position.z = L * 0.02; bow.add(core);
      const ram = new THREE.Mesh(new THREE.ConeGeometry(20 * S, L * 0.34, 5), dm);
      ram.rotation.x = Math.PI / 2; ram.position.z = L * 0.42; bow.add(ram);
      // spine fins
      for (let i = 0; i < 5; i++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(3 * S, (34 + i * 8) * S, 26 * S), hm);
        const sxi = (i % 2 ? 1 : -1);
        fin.position.set(sxi * (26 + i * 4) * S, (14 + i * 5) * S, (L * 0.16 - i * L * 0.075));
        fin.rotation.z = sxi * 0.5;
        bow.add(fin);
      }
      // exposed core (pulses)
      const coreGlow = new THREE.Mesh(new THREE.SphereGeometry(17 * S, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0xff3a22, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
      coreGlow.position.set(0, 0, L * 0.06); bow.add(coreGlow); glows.push(coreGlow);
      // stern
      const tail = new THREE.Mesh(new THREE.BoxGeometry(64 * S, 34 * S, L * 0.3), hm);
      tail.position.z = -L * 0.33; stern.add(tail);
      for (const sx of [-1, 1]) {
        const pod = new THREE.Mesh(new THREE.BoxGeometry(20 * S, 20 * S, 80 * S), dm);
        pod.position.set(sx * 44 * S, sx * 10 * S, -L * 0.3); stern.add(pod);
        const eg = engineSprite(0xff5a3a, 44 * S);
        eg.position.set(sx * 44 * S, sx * 10 * S, -L * 0.4); stern.add(eg); glows.push(eg);
        engines.push({ sprite: eg, phase: sx });
      }
      const egC = engineSprite(0xff5a3a, 52 * S);
      egC.position.set(0, -6 * S, -L * 0.48); stern.add(egC); glows.push(egC);
      engines.push({ sprite: egC, phase: 0 });
      // accent: jagged emissive vents
      for (let i = 0; i < 6; i++) {
        const vent = new THREE.Mesh(new THREE.BoxGeometry(1.8 * S, 6 * S, 22 * S), am);
        const sxi = i % 2 ? 1 : -1;
        vent.position.set(sxi * 29 * S, -8 * S, (L * 0.18 - i * L * 0.07));
        bow.add(vent);
      }
      const tPos = flagship ? [
        [0, 26, 0.34], [34, 10, 0.12], [-34, 10, 0.12], [30, -14, -0.14], [-30, -14, -0.14], [0, -22, -0.3], [0, 26, -0.02],
      ] : [[0, 24, 0.26], [30, 6, -0.08], [-30, 6, -0.08]];
      for (const [tx, ty, tzz] of tPos) {
        const t = makeTurret((flagship ? 2.6 : 1.8) * S, side);
        t.group.position.set(tx * S, ty * S, tzz * L);
        (tzz > 0 ? bow : stern).add(t.group);
        turrets.push(t);
      }
      return { root, bow, stern, length: L, turrets, engines, glows, accentMats, coreGlow, side, flagship, style: 'host' };
    }
  }

  // shield bubble
  function makeShield(side, radius) {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: {
        uStrength: { value: 0 }, uHit: { value: 0 },
        uColor: { value: ACCENT[side].clone() },
      },
      vertexShader: `
        varying vec3 vN; varying vec3 vV;
        void main(){ vN = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `
        uniform float uStrength; uniform float uHit; uniform vec3 uColor;
        varying vec3 vN; varying vec3 vV;
        void main(){
          float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.7);
          float a = fres * uStrength;
          vec3 c = uColor * (0.5 + uHit * 3.0);
          gl_FragColor = vec4(c, a * 0.85);
        }`,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 16), mat);
    mesh.visible = false; mesh.renderOrder = 14;
    return mesh;
  }

  // ---------- spawn ----------
  caps.spawn = function ({ side, flagship = false, pos, name }) {
    const hull = buildHull(side, flagship);
    refineHull(hull, name || (flagship ? 'FLAGSHIP' : 'ESCORT'));
    const L = hull.length;
    const group = hull.root;
    group.position.copy(pos);
    const shield = makeShield(side, L * 0.42);
    group.add(shield);
    scene.add(group);

    const ship = {
      isCapital: true, side, flagship, name: name || (flagship ? 'FLAGSHIP' : 'ESCORT'),
      group, hull, shield, p: group.position, v: new THREE.Vector3(),
      length: L, radius: L * 0.4,
      maxHp: flagship ? (side === 0 ? 11500 : 12000) : 4400,
      hp: flagship ? (side === 0 ? 11500 : 12000) : 4400,
      state: 'alive', target: null, shieldHit: 0, shieldStrength: 0,
      deathT: 0, deathPhase: -1, breakAnnounced: false, atmoAnnounced: false,
      overrideGoal: null, index: 0, bombs: 0,
      alive: true,
    };
    // hp alias
    Object.defineProperty(ship, 'alive', { get: () => ship.state !== 'dead', configurable: true });
    caps.ships.push(ship);
    if (caps.onEvent) caps.onEvent('spawn', ship);
    return ship;
  };

  // ---------- damage ----------
  caps.applyDamage = function (ship, dmg, src) {
    if (ship.state !== 'alive') return;
    ship.hp -= dmg;
    ship.shieldHit = 1;
    // impact sparks on hull
    const hitP = tmpV1.copy(ship.p);
    if (src && src.p) {
      tmpV2.subVectors(src.p, ship.p).normalize();
      hitP.addScaledVector(tmpV2, ship.radius * 0.95);
    } else hitP.x += randRange(-1, 1) * ship.radius;
    fx.sparks(hitP, tmpV3.set(0, 6, 0), {
      n: 8, spread: 45, life: 0.8, size: 8, color: ACCENT[ship.side].clone().multiplyScalar(0.6).addScalar(0.5),
      colorJitter: true, grav: 12, drag: 1.5,
    });
    if (ship.hp <= 0 && ship.state === 'alive') {
      ship.hp = 0;
      caps.beginDeath(ship);
    } else if (ship.hp < ship.maxHp * 0.35 && rand() < 0.12) {
      // hull breach sparks
      fx.smokePuff(hitP, tmpV3.set(0, 10, 0), { n: 2, jitter: 14, life: 5, size: 30, grow: 18, color: new THREE.Color(0.1, 0.09, 0.1) });
    }
  };

  caps.beginDeath = function (ship) {
    if (ship.state !== 'alive') return;
    ship.state = 'dying';
    ship.deathT = 0;
    ship.deathPhase = -1;
    ship.target = null;
    if (caps.onEvent) caps.onEvent('deathStart', ship);
    if (caps.audio) caps.audio.capitalDeathStart(ship.p);
    world.flash(1.0, ship.side === 0 ? 0x9fe8ff : 0xff8a6a);
    fx.addShake(0.5);
  };

  // ---------- targeting ----------
  function pickTarget(ship) {
    // prefer enemy capitals, then frigates, then anything
    let best = null, bestScore = Infinity;
    for (const s of caps.ships) {
      if (s.side === ship.side || s.state !== 'alive') continue;
      const d = ship.p.distanceTo(s.p);
      if (d < 2400 && d < bestScore) { bestScore = d * 0.5; best = s; }
    }
    const enemies = fleets.unitsBySide[1 - ship.side];
    for (const e of enemies) {
      if (!e.alive) continue;
      const d = ship.p.distanceTo(e.p);
      if (d > 1500) continue;
      // capitals rarely bother with fighters
      const score = d + (e.cls === 1 ? -260 : 340);
      if (score < bestScore) { bestScore = score; best = e; }
    }
    // city bombing for the enemy flagship
    if (ship.side === 1 && ship.flagship) {
      const dCity = ship.p.distanceTo(world.WORLD.cityCenter);
      if (dCity < 2600 && (!best || best.isCapital !== true)) {
        return { city: true, p: world.WORLD.cityCenter.clone().setY(30), v: null, alive: true, isCity: true };
      }
    }
    return best;
  }

  // ---------- update ----------
  const _local = new THREE.Vector3(), _mzl = new THREE.Vector3(), _aimP = new THREE.Vector3();
  const _q = new THREE.Quaternion(), _e = new THREE.Euler();

  function updateTurrets(ship, dt) {
    const inv = _q.copy(ship.group.quaternion).invert();
    for (const t of ship.hull.turrets) {
      t.cd -= dt;
      t.flash.material.opacity = Math.max(0, t.flash.material.opacity - dt * 8);
      const tgt = ship.target;
      if (!tgt) continue;
      // muzzle world pos
      t.muzzle.getWorldPosition(_mzl);
      _aimP.copy(tgt.p);
      if (tgt.v) {
        const d = _mzl.distanceTo(_aimP);
        _aimP.addScaledVector(tgt.v, d / 1500 * 0.7);
      }
      tmpV1.subVectors(_aimP, _mzl);
      // to ship-local direction
      tmpV1.applyQuaternion(inv);
      const yawT = Math.atan2(tmpV1.x, tmpV1.z);
      const pitchT = -Math.asin(clamp(tmpV1.y / (tmpV1.length() || 1), -1, 1));
      t.yaw.rotation.y = damp(t.yaw.rotation.y, yawT, 6, dt);
      t.pitch.rotation.x = damp(t.pitch.rotation.x, pitchT, 6, dt);

      const d = ship.p.distanceTo(tgt.p);
      const range = ship.flagship ? 1300 : 1100;
      if (d < range && t.cd <= 0 && Math.abs(t.yaw.rotation.y - yawT) < 0.25) {
        t.cd = (ship.flagship ? 0.9 : 1.1) * (0.85 + rand() * 0.3);
        t.flash.material.opacity = 1;
        t.muzzle.getWorldPosition(_mzl);
        fx.beam(_mzl, _aimP, {
          radius: ship.flagship ? 2.4 : 1.6,
          color: ship.side === 0 ? 0x9fe8ff : 0xff8a6a,
          duration: 0.3, core: 0.5, lightInt: 1.1, light: d < 900,
        });
        // capital vs capital shots are heavier
        const vsCap = !!tgt.isCapital;
        if (caps.damageFn) caps.damageFn(tgt, (ship.flagship ? 46 : 30) * (vsCap ? 1.0 : 1.6), ship);
        if (caps.audio) caps.audio.beam(ship.p, ship.side, d, true);
        // muzzle sparks
        fx.sparks(_mzl, tmpV2.subVectors(_aimP, _mzl).normalize().multiplyScalar(60), {
          n: 3, spread: 20, life: 0.4, size: 10, color: ACCENT[ship.side], grav: 6, drag: 2,
        });
      }
    }
  }

  function updateAlive(ship, dt, time) {
    if(ship.hull.plumeMaterial)ship.hull.plumeMaterial.uniforms.uTime.value=time;
    // movement toward anchor/goal
    const S = fleets.sides[ship.side];
    const goal = ship.overrideGoal || S.anchor;
    tmpV1.subVectors(goal, ship.p);
    const d = tmpV1.length();
    if (d > 30) {
      tmpV1.multiplyScalar(1 / d);
      const sp = clamp(d * 0.14, 0, 27);
      ship.v.x = damp(ship.v.x, tmpV1.x * sp, 0.7, dt);
      ship.v.y = damp(ship.v.y, tmpV1.y * sp, 0.7, dt);
      ship.v.z = damp(ship.v.z, tmpV1.z * sp, 0.7, dt);
    } else ship.v.multiplyScalar(Math.pow(0.2, dt));
    ship.p.addScaledVector(ship.v, dt);
    // face fleet facing (or city for scripted flagship)
    let fx0 = S.facing.x, fz = S.facing.z;
    if (ship.overrideGoal) {
      tmpV2.subVectors(world.WORLD.cityCenter, ship.p); tmpV2.y = 0;
      if (tmpV2.lengthSq() > 1) { tmpV2.normalize(); fx0 = tmpV2.x; fz = tmpV2.z; }
    }
    const yawT = Math.atan2(fx0, fz);
    const yawC = ship.group.rotation.y;
    let dy = yawT - yawC;
    while (dy > Math.PI) dy -= TAU; while (dy < -Math.PI) dy += TAU;
    ship.group.rotation.y = yawC + dy * (1 - Math.exp(-0.8 * dt));

    // Small inertial bank; movement/aim controls remain unchanged.
    ship.group.rotation.z = damp(ship.group.rotation.z, clamp(-dy*.075,-.055,.055), 1.6, dt);
    // targeting
    if (!ship.target || (ship.target.alive === false) || (ship.target.state && ship.target.state !== 'alive') || (ship.target.isCity)) {
      ship.target = pickTarget(ship);
      if (ship.target && ship.target.isCity) ship.target = ship.target; // keep city target briefly
    } else if (rand() < dt * 0.5) {
      const t = pickTarget(ship);
      if (t) ship.target = t;
    }
    if (ship.target && ship.target.isCity) {
      // bombing runs on the city: heavy beam cadence handled by turrets (aim at city point)
    }
    updateTurrets(ship, dt);

    // animated components
    if (ship.hull.ring) { ship.hull.ring.rotation.z += dt * 0.12; ship.hull.ring2.rotation.z -= dt * 0.08; }
    if (ship.hull.coreGlow) {
      const pulse = 0.75 + 0.25 * Math.sin(time * 3.1);
      ship.hull.coreGlow.scale.setScalar(pulse);
      ship.hull.coreGlow.material.opacity = 0.65 + 0.3 * pulse;
    }
    for (const e of ship.hull.engines) {
      const pulse = 0.85 + 0.3 * Math.sin(time * 6 + e.phase * 2);
      e.sprite.scale.setScalar(32 * (0.95 + 0.05 * Math.sin(time * 3 + e.phase * 2)) * (ship.length / 560));
    }
    // running lights blink via glows opacity subtle
    // shield
    ship.shieldHit = Math.max(0, ship.shieldHit - dt * 2.4);
    const targetStrength = ship.hp < ship.maxHp ? 0.16 : 0.025;
    ship.shieldStrength = damp(ship.shieldStrength, targetStrength + ship.shieldHit * 0.6, 4, dt);
    ship.shield.material.uniforms.uStrength.value = ship.shieldStrength;
    ship.shield.material.uniforms.uHit.value = ship.shieldHit;
    ship.shield.visible = ship.shieldStrength > 0.02;

    // low-hp damage smoke
    if (ship.hp < ship.maxHp * 0.5 && rand() < dt * 6) {
      const a = rand() * TAU;
      tmpV3.copy(ship.p).add(new THREE.Vector3(Math.cos(a) * ship.radius * 0.6, randRange(-20, 30), Math.sin(a) * ship.radius * 0.6));
      fx.smokePuff(tmpV3, new THREE.Vector3(0, 12, 0), { n: 1, jitter: 10, life: 5.5, size: 34, grow: 22, color: new THREE.Color(0.09, 0.08, 0.09) });
      if (rand() < 0.4) fx.sparks(tmpV3, new THREE.Vector3(0, 20, 0), { n: 4, spread: 30, life: 0.7, size: 8, color: ACCENT[ship.side], colorJitter: true, grav: 15, drag: 1 });
    }
  }

  // ---------- staged death ----------
  function updateDying(ship, dt, time) {
    ship.deathT += dt;
    const T = ship.deathT;
    const L = ship.length;

    // drift
    ship.v.y -= 4 * dt;
    ship.p.addScaledVector(ship.v, dt);

    // engines die out over time
    const engFade = clamp(1 - T / 3, 0, 1);
    for (const g of ship.hull.glows) {
      if (g.material) { g.material.opacity = (g.material.userData.baseOp ?? (g.material.userData.baseOp = g.material.opacity)) * engFade; }
    }

    if (T < 2.2) {
      // PHASE 0 — systems cascade failure
      if (ship.deathPhase < 0) { ship.deathPhase = 0; if (caps.onEvent) caps.onEvent('shieldFail', ship); }
      ship.shieldStrength = Math.max(0, (1 - T / 1.6)) * (0.4 + 0.6 * Math.abs(Math.sin(T * 18)));
      ship.shield.material.uniforms.uStrength.value = ship.shieldStrength;
      ship.shield.material.uniforms.uHit.value = 1;
      ship.shield.visible = ship.shieldStrength > 0.02;
      if (rand() < dt * 9) {
        const a = rand() * TAU, r = ship.radius * randRange(0.4, 0.9);
        tmpV3.copy(ship.p).add(new THREE.Vector3(Math.cos(a) * r, randRange(-0.25, 0.25) * L, Math.sin(a) * r));
        fx.explosion(tmpV3, { scale: randRange(0.7, 1.5), sparks: 24 });
        if (caps.audio) caps.audio.explosion(tmpV3, 0.9);
      }
    } else if (T < 4.6) {
      // PHASE 1 — structural fracture: bow and stern tear apart
      if (ship.deathPhase < 1) {
        ship.deathPhase = 1;
        if (caps.onEvent) caps.onEvent('fracture', ship);
        world.flash(1.2, ship.side === 0 ? 0x9fe8ff : 0xff8a6a);
        fx.addShake(0.8);
        if (caps.audio) caps.audio.bigExplosion(ship.p);
        const seam = tmpV3.copy(ship.p);
        fx.explosion(seam, { scale: 3.2, sparks: 70, smoke: true });
      }
      const u = (T - 2.2) / 2.4;
      const ease = u * u;
      // separate sections
      ship.hull.bow.position.z = ease * L * 0.35;
      ship.hull.bow.position.y = ease * L * 0.10;
      ship.hull.bow.rotation.x = ease * 0.35;
      ship.hull.bow.rotation.z = ease * 0.22;
      ship.hull.stern.position.z = -ease * L * 0.3;
      ship.hull.stern.position.y = -ease * L * 0.07;
      ship.hull.stern.rotation.x = -ease * 0.3;
      ship.hull.stern.rotation.z = -ease * 0.18;
      // exposed core: glowing column at the seam
      if (!ship._seamBeam) {
        ship._seamBeam = new THREE.Mesh(
          new THREE.CylinderGeometry(6 * (L / 560), 9 * (L / 560), 1, 10, 1, true),
          new THREE.MeshBasicMaterial({ color: 0xffdca8, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
        );
        ship.group.add(ship._seamBeam);
      }
      const seamLen = L * (0.25 + ease * 0.5);
      ship._seamBeam.visible = true;
      ship._seamBeam.scale.set(1, seamLen, 1);
      ship._seamBeam.position.z = L * 0.03;
      ship._seamBeam.material.opacity = 0.75 + 0.25 * Math.sin(time * 30);
      // periodic blasts along hull
      if (rand() < dt * 7) {
        tmpV3.copy(ship.p).add(new THREE.Vector3(randRange(-1, 1) * L * 0.3, randRange(-0.1, 0.1) * L, randRange(-1, 1) * L * 0.3));
        fx.explosion(tmpV3, { scale: randRange(0.9, 1.8), sparks: 30 });
      }
    } else if (T < 8.5) {
      // PHASE 2 — total breakup into debris
      if (ship.deathPhase < 2) {
        ship.deathPhase = 2;
        if (caps.onEvent) caps.onEvent('breakup', ship);
        if (caps.audio) caps.audio.bigExplosion(ship.p);
        world.flash(1.4, 0xffc070);
        fx.addShake(1.0);
        // the signature burst
        fx.debrisBurst(ship.p, ship.v, Math.min(220, 60 + Math.floor(ship.length / 4)), {
          spread: 90, jitter: ship.radius * 0.8, size: ship.length / 260, big: true, hot: 1, life: 90, grav: 7, city: ship.p.z < -400,
        });
        fx.explosion(ship.p, { scale: 4, sparks: 90, smoke: true });
      }
      // hide sections progressively while feeding debris
      const u = (T - 4.6) / 3.9;
      ship.hull.bow.scale.setScalar(Math.max(0.001, 1 - u * 1.15));
      ship.hull.stern.scale.setScalar(Math.max(0.001, 1 - Math.max(0, u - 0.12) * 1.15));
      if (ship._seamBeam) ship._seamBeam.visible = u < 0.4;
      if (rand() < dt * 10) {
        tmpV3.copy(ship.p).add(new THREE.Vector3(randRange(-1, 1) * L * 0.35 * (1 - u), randRange(-1, 1) * L * 0.2, randRange(-1, 1) * L * 0.35 * (1 - u)));
        fx.debrisBurst(tmpV3, ship.v, 3, { spread: 60, size: ship.length / 300, hot: 1, life: 90, grav: 7, city: ship.p.z < -400 });
        if (rand() < 0.5) fx.explosion(tmpV3, { scale: randRange(0.6, 1.4), sparks: 22 });
      }
    } else {
      // PHASE 3 — hull gone; wreckage re-enters atmosphere (handled by fx debris)
      if (ship.deathPhase < 3) {
        ship.deathPhase = 3;
        ship.state = 'dead';
        ship.group.visible = false;
        if (caps.onEvent) caps.onEvent('hullGone', ship);
      }
    }
  }

  // ---------- main update ----------
  caps.update = function (dt, time) {
    caps.time = time;
    for (const ship of caps.ships) {
      if (ship.state === 'dead') continue;
      if (ship.state === 'alive') updateAlive(ship, dt, time);
      else updateDying(ship, dt, time);
    }
    // prune fully dead after their event fired (keep list for UI counts)
  };

  caps.aliveShips = (side) => caps.ships.filter(s => s.side === side && s.state === 'alive');
  caps.flagship = (side) => caps.ships.find(s => s.side === side && s.flagship);

  return caps;
}
