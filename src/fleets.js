// fleets.js — instanced fleet units: steering, formations, targeting, combat
import * as THREE from 'three';
import {
  clamp, lerp, damp, rand, randRange, TAU, composeMatrix, tmpV1, tmpV2, tmpV3, tmpM, tmpQ, tmpS,
} from './util.js';

export const CLASSES = [
  { key: 'int', name: 'INTERCEPTORS', max: 170, speed: 105, accel: 240, range: 95, dmg: 5, cd: 0.5, hp: 26, scale: 1 },
  { key: 'frig', name: 'FRIGATES', max: 60, speed: 54, accel: 80, range: 360, dmg: 26, cd: 1.15, hp: 240, scale: 1 },
];

const SIDE_COLORS = [new THREE.Color(0.55, 0.85, 1.0), new THREE.Color(1.0, 0.45, 0.38)];
const SIDE_BOLT = [0x9fe8ff, 0xff8a6a];

function buildInterceptorGeo() {
  const parts = [];
  const body = new THREE.ConeGeometry(0.55, 3.2, 5);
  body.rotateX(Math.PI / 2); parts.push(body);
  const wing = new THREE.BoxGeometry(3.0, 0.14, 1.3);
  wing.translate(0, 0, -0.6); parts.push(wing);
  const fin = new THREE.BoxGeometry(0.14, 1.1, 1.0);
  fin.translate(0, 0.4, -0.7); parts.push(fin);
  const pod = new THREE.BoxGeometry(0.5, 0.5, 1.4);
  pod.translate(1.1, -0.1, -0.5); parts.push(pod);
  const pod2 = pod.clone(); pod2.translate(-2.2, 0, 0); parts.push(pod2);
  // merge manually
  return mergeSimple(parts);
}

function buildFrigateGeo() {
  const parts = [];
  const hull = new THREE.BoxGeometry(2.6, 2.0, 15);
  parts.push(hull);
  const prow = new THREE.ConeGeometry(1.5, 5, 4);
  prow.rotateX(Math.PI / 2); prow.rotateZ(Math.PI / 4); prow.translate(0, 0, 9.5);
  parts.push(prow);
  const spine = new THREE.BoxGeometry(1.0, 1.0, 18);
  spine.translate(0, 1.4, -1); parts.push(spine);
  const podL = new THREE.BoxGeometry(1.6, 1.4, 8);
  podL.translate(2.4, -0.3, -3); parts.push(podL);
  const podR = podL.clone(); podR.translate(-4.8, 0, 0); parts.push(podR);
  const engL = new THREE.BoxGeometry(1.0, 1.0, 2.2);
  engL.translate(2.4, -0.3, -7.6); parts.push(engL);
  const engR = engL.clone(); engR.translate(-4.8, 0, 0); parts.push(engR);
  const fin = new THREE.BoxGeometry(0.3, 2.6, 5);
  fin.translate(0, 2.2, -5); parts.push(fin);
  return mergeSimple(parts);
}

// minimal merge: convert to non-indexed, concat position/normal/uv
function mergeSimple(list) {
  const ni = list.map(g => g.index ? g.toNonIndexed() : g);
  let total = 0;
  for (const g of ni) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  let o = 0;
  for (const g of ni) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    o += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

export function createFleets(scene, fx, world) {
  const fleets = {};
  let capsModule = null;
  fleets.attachCaps = (c) => { capsModule = c; };
  fleets.time = 0;
  fleets.damageFn = null;      // set by battle: (target, dmg, src) => {}
  fleets.audio = null;         // set by battle
  fleets.selected = new Set([0, 1, 2]); // class indices selected for orders (0=int,1=frig,2=caps)
  fleets.formationNames = ['WEDGE', 'SPHERE', 'LINE', 'BOX'];
  fleets.formation = 0;

  // per side state
  const sides = [0, 1].map(s => ({
    anchor: new THREE.Vector3(s === 0 ? 0 : 0, s === 0 ? 1600 : 2600, s === 0 ? 900 : -3400),
    anchorGoal: new THREE.Vector3(),
    facing: new THREE.Vector3(0, 0, s === 0 ? -1 : 1),
    facingGoal: new THREE.Vector3(0, 0, s === 0 ? -1 : 1),
  }));
  sides[0].anchorGoal.copy(sides[0].anchor);
  sides[1].anchorGoal.copy(sides[1].anchor);
  fleets.sides = sides;

  // unit storage + instanced meshes per side/class
  const meshes = [];
  const unitsBySide = [[], []];
  const geoCache = [buildInterceptorGeo(), buildFrigateGeo()];

  for (let s = 0; s < 2; s++) {
    for (let c = 0; c < 2; c++) {
      const def = CLASSES[c];
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff, roughness: 0.45, metalness: 0.5,
        emissive: s === 0 ? 0x16394d : 0x3d140d, emissiveIntensity: 1.0,
      });
      const im = new THREE.InstancedMesh(geoCache[c], mat, def.max);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false;
      im.count = 0;
      im.name = `fleet_${s}_${c}`;
      scene.add(im);
      const slot = {
        side: s, cls: c, mesh: im, max: def.max, count: 0,
        units: [], def,
      };
      meshes.push(slot);
      // preallocate unit objects
      for (let i = 0; i < def.max; i++) {
        const u = {
          id: `u${s}${c}${i}`, side: s, cls: c, alive: false,
          p: new THREE.Vector3(), v: new THREE.Vector3(), home: new THREE.Vector3(),
          hp: def.hp, maxHp: def.hp, cd: rand() * def.cd, target: null,
          flash: 0, bank: 0, slotIdx: i, retarget: rand() * 0.4,
          flee: 0, born: 0,
        };
        slot.units.push(u);
        unitsBySide[s].push(u);
      }
    }
  }
  fleets.meshes = meshes;
  fleets.unitsBySide = unitsBySide;

  const aliveCount = (s, c) => meshes[s * 2 + c].units.reduce((a, u) => a + (u.alive ? 1 : 0), 0);
  fleets.aliveCount = aliveCount;
  fleets.totalAlive = (s) => aliveCount(s, 0) + aliveCount(s, 1);

  // ---------- spawning ----------
  fleets.spawn = function (side, cls, n, center) {
    const slot = meshes[side * 2 + cls];
    const def = CLASSES[cls];
    const anchor = center || sides[side].anchor;
    let spawned = 0;
    for (const u of slot.units) {
      if (spawned >= n) break;
      if (u.alive) continue;
      u.alive = true;
      u.hp = u.maxHp;
      u.flash = 0; u.target = null; u.flee = 0;
      u.cd = rand() * def.cd;
      u.p.copy(anchor).add(new THREE.Vector3(randRange(-260, 260), randRange(-160, 160), randRange(-260, 260)));
      u.v.set(0, 0, 0);
      u.born = fleets.time;
      spawned++;
    }
    slot.mesh.count = slot.max;
    return spawned;
  };

  // ---------- formations ----------
  const _slot = new THREE.Vector3();
  function getSlot(cls, i, n, formation, out) {
    const f = fleets.formationNames[formation] || 'WEDGE';
    if (cls === 0) {
      // interceptors: cloud ahead of anchor
      if (f === 'LINE') {
        const cols = Math.ceil(n / 2);
        const row = i % 2, col = Math.floor(i / 2);
        out.set((col - (cols - 1) / 2) * 46, (row - 0.5) * 70, 330 + row * 60);
      } else if (f === 'BOX') {
        const cols = Math.ceil(Math.sqrt(n));
        out.set(((i % cols) - (cols - 1) / 2) * 60, (Math.floor(i / cols) % 4 - 1.5) * 55, 260 + Math.floor(i / (cols * 4)) * 70);
      } else if (f === 'SPHERE') {
        // fibonacci shell
        const R = 340;
        const phi = Math.acos(1 - 2 * (i + 0.5) / n);
        const th = Math.PI * (1 + Math.sqrt(5)) * i;
        out.set(R * Math.sin(phi) * Math.cos(th), R * Math.cos(phi) * 0.6, R * Math.sin(phi) * Math.sin(th) * 0.8 + 200);
      } else {
        // wedge cloud: spread wings ahead
        const half = Math.ceil(n / 2);
        const k = Math.floor(i / 2), sideSign = (i % 2) ? 1 : -1;
        const t = n > 1 ? k / (half - 1 || 1) : 0;
        out.set(sideSign * (60 + t * 380), Math.sin(i * 2.4) * 90, 380 - t * 160 + Math.cos(i * 1.7) * 70);
      }
    } else {
      // frigates: line/wedge of battle line
      if (f === 'SPHERE') {
        const R = 230;
        const phi = Math.acos(1 - 2 * (i + 0.5) / n);
        const th = Math.PI * (1 + Math.sqrt(5)) * i;
        out.set(R * Math.sin(phi) * Math.cos(th), R * Math.cos(phi) * 0.5, R * Math.sin(phi) * Math.sin(th) * 0.7);
      } else if (f === 'LINE') {
        out.set((i - (n - 1) / 2) * 95, 0, 60);
      } else if (f === 'BOX') {
        const cols = Math.ceil(n / 2);
        out.set((i % cols - (cols - 1) / 2) * 110, (Math.floor(i / cols) - 0.5) * 60, 40);
      } else {
        // wedge: V pointing forward (+Z)
        const half = Math.ceil(n / 2);
        const k = Math.floor(i / 2) + ((n % 2 === 1 && i === n - 1) ? 1 : 0);
        const sideSign = (i % 2) ? 1 : -1;
        if (n % 2 === 1 && i === n - 1) { out.set(0, 0, 30); }
        else out.set(sideSign * (55 + k * 88), 0, 70 - k * 74);
      }
    }
    return out;
  }

  // ---------- orders ----------
  fleets.orderMove = function (point, opts = {}) {
    const side = opts.side ?? 0;
    const classes = opts.classes || fleets.selected;
    const s = sides[side];
    s.anchorGoal.copy(point);
    s.anchorGoal.y = clamp(point.y, 500, 5200);
    if (fleets.audio) fleets.audio.order();
    return classes;
  };

  fleets.setFormation = function (idx) {
    fleets.formation = ((idx % fleets.formationNames.length) + fleets.formationNames.length) % fleets.formationNames.length;
    if (fleets.audio) fleets.audio.ui();
    return fleets.formationNames[fleets.formation];
  };
  fleets.cycleFormation = () => fleets.setFormation(fleets.formation + 1);

  fleets.getFleetCenter = function (side, out = new THREE.Vector3()) {
    out.copy(sides[side].anchor);
    return out;
  };

  // ---------- targeting ----------
  fleets.focus = null; // {target, until} — focus-fire directive
  function findTarget(u) {
    const enemies = unitsBySide[1 - u.side];

    // 1) self-defense first: anything hostile within point-blank range
    let close = null, closeD = Infinity;
    for (const e of enemies) {
      if (!e.alive) continue;
      const d = u.p.distanceToSquared(e.p);
      if (d < 650 * 650 && d < closeD) { close = e; closeD = d; }
    }
    if (close) return close;

    // 2) focus-fire directive — frigates only, when nothing is on top of them
    if (fleets.focus && u.side === 0 && u.cls === 1 &&
        fleets.focus.target && fleets.focus.target.alive !== false &&
        fleets.focus.target.state !== 'dead') {
      const d = u.p.distanceTo(fleets.focus.target.p);
      if (d < 3200) return fleets.focus.target;
    }

    // 3) normal engagement: hold the battle line, prefer counter-class
    let best = null, bestD = Infinity;
    const prefer = u.cls === 0 ? 0 : 1;
    const aggro = 2400;
    let capBest = null, capBestD = Infinity;
    if (capsModule) {
      for (const ship of capsModule.ships) {
        if (ship.side === u.side || ship.state !== 'alive') continue;
        const d = u.p.distanceToSquared(ship.p);
        if (d < capBestD) { capBestD = d; capBest = ship; }
      }
    }
    for (const e of enemies) {
      if (!e.alive) continue;
      const d = u.p.distanceToSquared(e.p);
      if (d > aggro * aggro) continue;
      if (d < bestD && (e.cls === prefer || best === null || best.cls !== prefer)) {
        if (e.cls === prefer || best === null) { best = e; bestD = d; }
        else if (best && best.cls !== prefer && e.cls === prefer) { best = e; bestD = d; }
      }
    }
    // frigates hunt capitals when the line closes
    if (u.cls === 1 && capBest && capBestD < 2600 * 2600) {
      if (!best || capBestD < bestD * 1.4) return capBest;
    }
    return best;
  }

  // ---------- fire ----------
  const _aim = new THREE.Vector3();
  function fire(u, tgt) {
    const def = CLASSES[u.cls];
    u.cd = def.cd * (0.85 + rand() * 0.3);
    const tgtP = tgt.p;
    const dist = u.p.distanceTo(tgtP);
    _aim.copy(tgtP);
    if (tgt.v) _aim.addScaledVector(tgt.v, dist / (u.cls === 0 ? 700 : 1400) * 0.8);
    if (u.cls === 0) {
      // tracer bolt
      tmpV1.subVectors(_aim, u.p).normalize();
      fx.streak(
        tmpV2.copy(u.p).addScaledVector(tmpV1, 6),
        tmpV1.multiplyScalar(760),
        { life: dist / 760 + 0.08, len: clamp(dist * 0.5, 26, 150), width: 2.0, color: new THREE.Color(SIDE_BOLT[u.side]), type: 2 }
      );
      if (fleets.audio) fleets.audio.blaster(u.p, u.side, dist);
    } else {
      fx.beam(u.p, _aim, {
        radius: 0.85, color: SIDE_BOLT[u.side], duration: 0.26, core: 0.4, lightInt: 0.5, light: dist < 1400,
      });
      if (fleets.audio) fleets.audio.beam(u.p, u.side, dist, false);
    }
    const vsCap = tgt.isCapital ? (u.cls === 1 ? 2.3 : 1.8) : 1;
    if (fleets.damageFn) fleets.damageFn(tgt, def.dmg * vsCap, u);
  }

  // ---------- damage ----------
  fleets.applyDamage = function (u, dmg) {
    if (!u.alive) return;
    u.hp -= dmg;
    u.flash = 1;
    if (u.hp <= 0) {
      u.alive = false;
      const def = CLASSES[u.cls];
      fx.explosion(u.p, { scale: u.cls === 0 ? 0.45 : 1.3, sparks: u.cls === 0 ? 14 : 30 });
      if (u.cls === 1) fx.debrisBurst(u.p, u.v, 4, { spread: 30, size: 0.45, life: 25, grav: 16 });
      if (fleets.audio) fleets.audio.explosion(u.p, u.cls === 0 ? 0.4 : 1.0);
      if (u.target) { /* release */ }
      u.target = null;
    }
  };

  // ---------- update ----------
  const _des = new THREE.Vector3(), _steer = new THREE.Vector3(), _right = new THREE.Vector3(),
        _slotW = new THREE.Vector3(), _dir = new THREE.Vector3(), _col = new THREE.Color();

  fleets.update = function (dt, time) {
    fleets.time = time;

    // smooth anchors + facing
    for (let s = 0; s < 2; s++) {
      const S = sides[s];
      dampV3(S.anchor, S.anchorGoal, 0.55, dt);
      // face: toward opposing anchor
      tmpV1.subVectors(sides[1 - s].anchor, S.anchor); tmpV1.y = 0;
      if (tmpV1.lengthSq() > 1) {
        S.facingGoal.copy(tmpV1).normalize();
        S.facing.x = damp(S.facing.x, S.facingGoal.x, 1.2, dt);
        S.facing.z = damp(S.facing.z, S.facingGoal.z, 1.2, dt);
        S.facing.normalize();
      }
    }

    const facing = [sides[0].facing, sides[1].facing];

    for (let mi = 0; mi < meshes.length; mi++) {
      const slot = meshes[mi];
      const def = slot.def;
      const S = sides[slot.side];
      let anyAlive = false;
      let meshDirtyColor = false;

      for (let i = 0; i < slot.max; i++) {
        const u = slot.units[i];
        if (!u.alive) {
          // park dead instances at zero scale so they vanish
          tmpM.makeScale(0, 0, 0);
          slot.mesh.setMatrixAt(i, tmpM);
          continue;
        }
        anyAlive = true;

        // retarget (staggered)
        u.retarget -= dt;
        if (u.retarget <= 0) {
          u.retarget = 0.3 + rand() * 0.25;
          const t = findTarget(u);
          u.target = t;
        }
        if (u.target && (u.target.alive === false || (u.target.state && u.target.state !== 'alive'))) u.target = null;

        const hasTarget = u.target && u.target.alive !== false;
        if (hasTarget) {
          // combat steering: approach to preferred stand-off
          const stand = u.target.isCapital ? 310 : (u.cls === 0 ? 55 : 210);
          tmpV1.subVectors(u.target.p, u.p);
          const d = tmpV1.length();
          tmpV1.normalize();
          _des.copy(u.target.p).addScaledVector(tmpV1, -stand);
          // strafe component for interceptors
          if (u.cls === 0) {
            const orbit = Math.sin(time * 0.7 + i * 1.7) * 40;
            _right.set(-tmpV1.z, 0, tmpV1.x);
            _des.addScaledVector(_right, orbit);
          }
          if (d < def.range && u.cd <= 0) fire(u, u.target);
        } else {
          // formation slot
          const n = slot.count || 1;
          getSlot(u.cls, i, slot.countAlive || 1, fleets.formation, _slot);
          // local → world using facing
          const f = facing[slot.side];
          // rotate around Y: forward = f, right = (f.z, 0, -f.x)
          _slotW.set(
            S.anchor.x + _slot.x * f.z - _slot.z * f.x,
            S.anchor.y + _slot.y,
            S.anchor.z - _slot.x * f.x - _slot.z * f.z
          );
          _des.copy(_slotW);
        }

        // steering
        _steer.subVectors(_des, u.p);
        const distDes = _steer.length();
        if (distDes > 0.001) _steer.multiplyScalar(1 / distDes);
        const arrive = clamp(distDes / 140, 0, 1);
        const maxV = def.speed * (hasTarget ? 1.0 : (0.35 + 0.65 * arrive));
        // desired velocity
        tmpV2.copy(_steer).multiplyScalar(maxV).sub(u.v);
        const accel = def.accel * dt;
        if (tmpV2.length() > accel) tmpV2.setLength(accel);
        u.v.add(tmpV2);
        // soft altitude clamp
        if (u.p.y < 380) u.v.y += (380 - u.p.y) * 2.2 * dt;
        if (u.p.y > 5600) u.v.y -= (u.p.y - 5600) * 2.2 * dt;
        u.p.addScaledVector(u.v, dt);

        u.cd -= dt;
        u.flash = Math.max(0, u.flash - dt * 3.2);

        // orientation: face velocity, bank into turns
        _dir.copy(u.v);
        const sp = _dir.length();
        if (sp < 0.5) _dir.copy(facing[slot.side]);
        else _dir.multiplyScalar(1 / sp);
        // banking: lateral acceleration
        _right.set(-_dir.z, 0, _dir.x);
        const lat = tmpV3.subVectors(_steer, _dir).dot(_right);
        u.bank = damp(u.bank, clamp(-lat * 1.6, -0.9, 0.9), 3.5, dt);
        composeMatrix(tmpM, u.p, _dir, def.scale, u.bank);
        slot.mesh.setMatrixAt(i, tmpM);

        // color: side tint × damage + flash
        const hpF = u.hp / u.maxHp;
        _col.copy(SIDE_COLORS[slot.side]).multiplyScalar(0.5 + 0.5 * hpF);
        if (u.flash > 0) _col.lerp(WHITE, u.flash * 0.85);
        slot.mesh.setColorAt(i, _col);
        meshDirtyColor = true;
      }

      slot.mesh.count = slot.max;
      slot.mesh.instanceMatrix.needsUpdate = true;
      if (meshDirtyColor && slot.mesh.instanceColor) slot.mesh.instanceColor.needsUpdate = true;
      slot.countAlive = slot.units.reduce((a, u) => a + (u.alive ? 1 : 0), 0);
    }
  };

  const WHITE = new THREE.Color(1, 1, 1);

  function dampV3(cur, tgt, lambda, dt) {
    const k = 1 - Math.exp(-lambda * dt);
    cur.x += (tgt.x - cur.x) * k;
    cur.y += (tgt.y - cur.y) * k;
    cur.z += (tgt.z - cur.z) * k;
  }

  // count helper for UI
  fleets.counts = function (side) {
    return { int: aliveCount(side, 0), frig: aliveCount(side, 1) };
  };

  return fleets;
}
