// fx.js — GPU particles, streak trails, energy beams, debris cascades, markers, shake
import * as THREE from 'three';
import {
  clamp, lerp, rand, randRange, randInt, mulberry32, TAU,
  glowTexture, smokeTexture, mergeGeoms, tmpV1, tmpV2, tmpQ, tmpS,
} from './util.js';

const INTEGRATE = `
  vec3 integrate(vec3 p0, vec3 v, float t, float g, float drag){
    float k = drag;
    vec3 disp = (k > 0.001) ? v * ((1.0 - exp(-k * t)) / k) : v * t;
    return p0 + disp + vec3(0.0, -g * t * t * 0.5, 0.0);
  }`;

export function createFX(scene, world) {
  const fx = { time: 0, shake: 0 };
  fx.addShake = (a) => { fx.shake = clamp(fx.shake + a, 0, 1.6); };

  // =================== SPARKS (additive, GPU-integrated) ===================
  const SPARK_N = 5000;
  const sparkGeo = new THREE.BufferGeometry();
  const sP0 = new Float32Array(SPARK_N * 3), sV = new Float32Array(SPARK_N * 3),
        sT0 = new Float32Array(SPARK_N).fill(-1e9), sLife = new Float32Array(SPARK_N).fill(1),
        sSize = new Float32Array(SPARK_N), sCol = new Float32Array(SPARK_N * 3),
        sGrav = new Float32Array(SPARK_N), sDrag = new Float32Array(SPARK_N);
  sparkGeo.setAttribute('aP0', new THREE.BufferAttribute(sP0, 3));
  sparkGeo.setAttribute('aV', new THREE.BufferAttribute(sV, 3));
  sparkGeo.setAttribute('aT0', new THREE.BufferAttribute(sT0, 1));
  sparkGeo.setAttribute('aLife', new THREE.BufferAttribute(sLife, 1));
  sparkGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1));
  sparkGeo.setAttribute('aCol', new THREE.BufferAttribute(sCol, 3));
  sparkGeo.setAttribute('aGrav', new THREE.BufferAttribute(sGrav, 1));
  sparkGeo.setAttribute('aDrag', new THREE.BufferAttribute(sDrag, 1));
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARK_N * 3), 3));
  sparkGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const sparkMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPix: { value: 1 } },
    vertexShader: `
      attribute vec3 aP0; attribute vec3 aV; attribute float aT0; attribute float aLife;
      attribute float aSize; attribute vec3 aCol; attribute float aGrav; attribute float aDrag;
      uniform float uTime; uniform float uPix;
      varying vec3 vCol; varying float vA;
      ${INTEGRATE}
      void main(){
        float t = uTime - aT0;
        float alive = step(0.0, t) * step(t, aLife);
        vec3 p = integrate(aP0, aV, max(t, 0.0), aGrav, aDrag);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float lifeF = 1.0 - clamp(t / aLife, 0.0, 1.0);
        vA = alive * lifeF * lifeF;
        vCol = aCol;
        gl_PointSize = aSize * uPix * alive * (260.0 / max(1.0, -mv.z));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vCol; varying float vA;
      void main(){
        vec2 d = gl_PointCoord - 0.5;
        float r = length(d);
        float a = smoothstep(0.5, 0.06, r) * vA;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vCol * (1.0 + vA * 1.6), a);
      }`,
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false; sparks.renderOrder = 20;
  scene.add(sparks);
  let sHead = 0, sparkDirty = false;

  // =================== SMOKE (alpha, GPU-integrated) ===================
  const SMOKE_N = 2600;
  const smokeGeo = new THREE.BufferGeometry();
  const kP0 = new Float32Array(SMOKE_N * 3), kV = new Float32Array(SMOKE_N * 3),
        kT0 = new Float32Array(SMOKE_N).fill(-1e9), kLife = new Float32Array(SMOKE_N).fill(1),
        kSize = new Float32Array(SMOKE_N), kCol = new Float32Array(SMOKE_N * 3), kGrow = new Float32Array(SMOKE_N);
  smokeGeo.setAttribute('aP0', new THREE.BufferAttribute(kP0, 3));
  smokeGeo.setAttribute('aV', new THREE.BufferAttribute(kV, 3));
  smokeGeo.setAttribute('aT0', new THREE.BufferAttribute(kT0, 1));
  smokeGeo.setAttribute('aLife', new THREE.BufferAttribute(kLife, 1));
  smokeGeo.setAttribute('aSize', new THREE.BufferAttribute(kSize, 1));
  smokeGeo.setAttribute('aCol', new THREE.BufferAttribute(kCol, 3));
  smokeGeo.setAttribute('aGrow', new THREE.BufferAttribute(kGrow, 1));
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SMOKE_N * 3), 3));
  smokeGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const smokeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 }, uPix: { value: 1 },
      uMap: { value: smokeTexture(9) }, uFlash: world._flashU,
    },
    vertexShader: `
      attribute vec3 aP0; attribute vec3 aV; attribute float aT0; attribute float aLife;
      attribute float aSize; attribute vec3 aCol; attribute float aGrow;
      uniform float uTime; uniform float uPix;
      varying vec3 vCol; varying float vA; varying float vR;
      ${INTEGRATE}
      void main(){
        float t = uTime - aT0;
        float alive = step(0.0, t) * step(t, aLife);
        vec3 p = integrate(aP0, aV, max(t, 0.0), 2.0, 1.4);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float u = clamp(t / aLife, 0.0, 1.0);
        vA = alive * smoothstep(0.0, 0.12, u) * (1.0 - smoothstep(0.55, 1.0, u)) * 0.85;
        vCol = aCol; vR = u;
        gl_PointSize = (aSize + aGrow * t) * uPix * alive * (300.0 / max(1.0, -mv.z));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D uMap; uniform vec3 uFlash;
      varying vec3 vCol; varying float vA; varying float vR;
      void main(){
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float a = tex.a * vA;
        if (a < 0.01) discard;
        vec3 col = vCol * (1.0 - vR * 0.55) + uFlash * (0.35 + tex.a * 0.5);
        gl_FragColor = vec4(col, a);
      }`,
  });
  const smoke = new THREE.Points(smokeGeo, smokeMat);
  smoke.frustumCulled = false; smoke.renderOrder = 15;
  scene.add(smoke);
  let kHead = 0, smokeDirty = false;

  // =================== STREAKS (instanced quads: bolts + entry trails) ===================
  const STREAK_N = 2200;
  const streakGeo = new THREE.InstancedBufferGeometry();
  {
    // unit quad: x in [-0.5..0.5] (along velocity), y in [-0.5..0.5]
    const corners = new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5]);
    const idx = new Uint16Array([0, 1, 2, 0, 2, 3]);
    streakGeo.setAttribute('aCorner', new THREE.BufferAttribute(corners, 2));
    streakGeo.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  const stP = new Float32Array(STREAK_N * 3), stV = new Float32Array(STREAK_N * 3),
        stT0 = new Float32Array(STREAK_N).fill(-1e9), stLife = new Float32Array(STREAK_N).fill(1),
        stLen = new Float32Array(STREAK_N), stWid = new Float32Array(STREAK_N),
        stCol = new Float32Array(STREAK_N * 3), stType = new Float32Array(STREAK_N),
        stGrav = new Float32Array(STREAK_N);
  streakGeo.setAttribute('aP', new THREE.InstancedBufferAttribute(stP, 3));
  streakGeo.setAttribute('aV', new THREE.InstancedBufferAttribute(stV, 3));
  streakGeo.setAttribute('aT0', new THREE.InstancedBufferAttribute(stT0, 1));
  streakGeo.setAttribute('aLife', new THREE.InstancedBufferAttribute(stLife, 1));
  streakGeo.setAttribute('aLen', new THREE.InstancedBufferAttribute(stLen, 1));
  streakGeo.setAttribute('aWid', new THREE.InstancedBufferAttribute(stWid, 1));
  streakGeo.setAttribute('aCol', new THREE.InstancedBufferAttribute(stCol, 3));
  streakGeo.setAttribute('aType', new THREE.InstancedBufferAttribute(stType, 1));
  streakGeo.setAttribute('aGrav', new THREE.InstancedBufferAttribute(stGrav, 1));
  streakGeo.instanceCount = STREAK_N;
  streakGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const streakMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      attribute vec2 aCorner;
      attribute vec3 aP; attribute vec3 aV; attribute float aT0; attribute float aLife;
      attribute float aLen; attribute float aWid; attribute vec3 aCol; attribute float aType; attribute float aGrav;
      uniform float uTime;
      varying vec2 vUV; varying vec3 vCol; varying float vA; varying float vType; varying float vU;
      void main(){
        float t = uTime - aT0;
        float alive = step(0.0, t) * step(t, aLife);
        vec3 p = aP + aV * t + vec3(0.0, -aGrav * t * t * 0.5, 0.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        // velocity in view space for billboard stretch
        vec3 vView = (modelViewMatrix * vec4(aV, 0.0)).xyz;
        vec2 dir = vView.xy;
        float dl = length(dir);
        dir = dl > 1e-5 ? dir / dl : vec2(0.0, 1.0);
        vec2 perp = vec2(-dir.y, dir.x);
        float u = clamp(t / aLife, 0.0, 1.0);
        float len = aLen * (0.35 + 0.65 * smoothstep(0.0, 0.25, u)) * alive;
        float wid = aWid * (0.5 + 0.5 * (1.0 - u)) * alive;
        // head at +0.5
        vec2 off = dir * (aCorner.x + 0.5) * len + perp * aCorner.y * wid;
        mv.xy += off;
        vUV = aCorner + 0.5;
        vU = u;
        vCol = aCol; vType = aType;
        vA = alive * (1.0 - smoothstep(0.6, 1.0, u));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec2 vUV; varying vec3 vCol; varying float vA; varying float vType; varying float vU;
      void main(){
        if (vA < 0.01) discard;
        float across = 1.0 - abs(vUV.y * 2.0 - 1.0);
        float along = vUV.x; // 0 tail → 1 head
        float core = smoothstep(0.0, 0.85, across);
        vec3 col = vCol;
        float a;
        if (vType < 1.5) {
          // fire/reentry trail: hot head, ember tail
          vec3 hot = mix(vCol * 0.5, vec3(1.0, 0.95, 0.85), pow(along, 2.2));
          col = hot;
          a = core * (0.25 + 0.75 * pow(along, 1.6)) * vA;
        } else if (vType < 2.5) {
          // energy bolt
          col = mix(vCol, vec3(1.0), pow(along, 3.0) * 0.85);
          a = core * vA;
        } else {
          // thin tracer
          col = vCol;
          a = core * core * vA;
        }
        gl_FragColor = vec4(col * (1.2 + pow(along, 4.0) * 2.0), a);
      }`,
  });
  const streaks = new THREE.Mesh(streakGeo, streakMat);
  streaks.frustumCulled = false; streaks.renderOrder = 18;
  scene.add(streaks);
  let stHead = 0, streakDirty = false;

  // =================== BEAMS ===================
  const BEAM_N = 26;
  const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
  const beams = [];
  for (let i = 0; i < BEAM_N; i++) {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(1, 1, 1) }, uT: { value: 1 }, uCore: { value: 0 } },
      vertexShader: `
        varying vec3 vN; varying vec3 vV; varying vec2 vUv;
        void main(){ vUv = uv; vN = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `
        uniform vec3 uColor; uniform float uT; uniform float uCore;
        varying vec3 vN; varying vec3 vV; varying vec2 vUv;
        void main(){
          float fres = abs(dot(normalize(vN), normalize(vV)));
          float body = pow(fres, 1.6);
          float capFade = smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.94, vUv.y);
          float a = body * (1.0 - uT) * capFade;
          vec3 c = uColor * (1.0 + uCore * 2.5) * (0.75 + 0.6 * body);
          gl_FragColor = vec4(c, a);
        }`,
    });
    const mesh = new THREE.Mesh(beamGeo, mat);
    mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 16;
    scene.add(mesh);
    beams.push({ mesh, mat, t: 0, dur: 0, active: false, pos: new THREE.Vector3() });
  }
  let beamHead = 0;
  const beamLight = new THREE.PointLight(0xffffff, 0, 0, 0);
  beamLight.decay = 0;
  scene.add(beamLight);
  let beamLightLife = 0;

  // =================== DEBRIS (instanced chunks with CPU state) ===================
  const DEBRIS_N = 640;
  const debrisBase = (() => {
    const g = new THREE.IcosahedronGeometry(1, 0);
    const p = g.attributes.position;
    const R = mulberry32(21);
    // irregular chunk: squash + jitter vertices (non-indexed so jitter per vertex creates cracks — acceptable at small scale, but better: jitter via scale only)
    const out = mergeGeoms([
      (() => { const b = new THREE.BoxGeometry(1.6, 0.7, 1.1); return b; })(),
      (() => { const t = new THREE.TetrahedronGeometry(0.9); t.scale(1.4, 0.8, 1); t.translate(0.4, 0.1, 0.2); return t; })(),
    ]);
    return out;
  })();
  // basic material: per-instance color drives the heat glow directly
  // (hot chunks render HDR-bright and bloom; cold wreckage goes dark)
  const debrisMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const debrisMesh = new THREE.InstancedMesh(debrisBase, debrisMat, DEBRIS_N);
  debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  debrisMesh.frustumCulled = false;
  debrisMesh.count = 0;
  debrisMesh.renderOrder = 12;
  scene.add(debrisMesh);
  const dCol = new THREE.InstancedBufferAttribute(new Float32Array(DEBRIS_N * 3), 3);
  dCol.setUsage(THREE.DynamicDrawUsage);
  debrisMesh.instanceColor = dCol;
  const D = [];
  for (let i = 0; i < DEBRIS_N; i++) D.push({
    alive: false, p: new THREE.Vector3(), v: new THREE.Vector3(),
    q: new THREE.Quaternion(), ax: new THREE.Vector3(), spin: 0,
    size: 1, hot: 0, trailCd: 0, life: 0, drag: 0, grav: 10, city: false,
  });
  let dAlive = 0;

  // =================== one-shot lights ===================
  const pulseLights = [];
  for (let i = 0; i < 3; i++) {
    const L = new THREE.PointLight(0xffffff, 0, 0, 0);
    L.decay = 0; scene.add(L);
    pulseLights.push({ L, life: 0, dur: 1, max: 0 });
  }
  let plHead = 0;

  // =================== order marker ===================
  const marker = new THREE.Mesh(
    new THREE.RingGeometry(0.86, 1, 48),
    new THREE.MeshBasicMaterial({ color: 0x7ff0ff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  marker.rotation.x = -Math.PI / 2;
  marker.visible = false;
  scene.add(marker);
  let markerT = 0;

  // =================== spawn APIs ===================
  fx.sparks = function (p, v, opts = {}) {
    const n = opts.n || 1;
    const spread = opts.spread ?? 1;
    const life = opts.life ?? 1, size = opts.size ?? 6;
    const col = opts.color || new THREE.Color(1, 0.8, 0.4);
    const grav = opts.grav ?? 22, drag = opts.drag ?? 0.6;
    for (let i = 0; i < n; i++) {
      const idx = sHead = (sHead + 1) % SPARK_N;
      sP0[idx * 3] = p.x + (opts.jitter ?? 0) * (rand() - 0.5);
      sP0[idx * 3 + 1] = p.y + (opts.jitter ?? 0) * (rand() - 0.5);
      sP0[idx * 3 + 2] = p.z + (opts.jitter ?? 0) * (rand() - 0.5);
      sV[idx * 3] = v.x + (rand() - 0.5) * spread;
      sV[idx * 3 + 1] = v.y + (rand() - 0.5) * spread;
      sV[idx * 3 + 2] = v.z + (rand() - 0.5) * spread;
      sT0[idx] = fx.time;
      sLife[idx] = life * (0.6 + rand() * 0.7);
      sSize[idx] = size * (0.5 + rand() * 0.9);
      const c = opts.colorJitter ? col.clone().multiplyScalar(0.7 + rand() * 0.6) : col;
      sCol[idx * 3] = c.r; sCol[idx * 3 + 1] = c.g; sCol[idx * 3 + 2] = c.b;
      sGrav[idx] = grav; sDrag[idx] = drag;
    }
    sparkDirty = true;
  };

  fx.smokePuff = function (p, v, opts = {}) {
    const n = opts.n || 1;
    for (let i = 0; i < n; i++) {
      const idx = kHead = (kHead + 1) % SMOKE_N;
      kP0[idx * 3] = p.x + (opts.jitter ?? 4) * (rand() - 0.5);
      kP0[idx * 3 + 1] = p.y + (opts.jitter ?? 4) * (rand() - 0.5);
      kP0[idx * 3 + 2] = p.z + (opts.jitter ?? 4) * (rand() - 0.5);
      kV[idx * 3] = v.x + (rand() - 0.5) * (opts.spread ?? 3);
      kV[idx * 3 + 1] = v.y + (rand() - 0.5) * (opts.spread ?? 3) + 1.5;
      kV[idx * 3 + 2] = v.z + (rand() - 0.5) * (opts.spread ?? 3);
      kT0[idx] = fx.time;
      kLife[idx] = (opts.life ?? 4) * (0.7 + rand() * 0.6);
      kSize[idx] = (opts.size ?? 30) * (0.6 + rand() * 0.8);
      kGrow[idx] = (opts.grow ?? 14) * (0.6 + rand() * 0.8);
      const c = opts.color || new THREE.Color(0.1, 0.1, 0.12);
      kCol[idx * 3] = c.r; kCol[idx * 3 + 1] = c.g; kCol[idx * 3 + 2] = c.b;
    }
    smokeDirty = true;
  };

  fx.streak = function (p, v, opts = {}) {
    const idx = stHead = (stHead + 1) % STREAK_N;
    stP.set([p.x, p.y, p.z], idx * 3);
    stV.set([v.x, v.y, v.z], idx * 3);
    stT0[idx] = fx.time;
    stLife[idx] = opts.life ?? 2;
    stLen[idx] = opts.len ?? 30;
    stWid[idx] = opts.width ?? 3;
    const c = opts.color || new THREE.Color(1, 0.7, 0.3);
    stCol.set([c.r, c.g, c.b], idx * 3);
    stType[idx] = opts.type ?? 1;
    stGrav[idx] = opts.grav ?? 0;
    streakDirty = true;
    return idx;
  };

  fx.beam = function (a, b, opts = {}) {
    const B = beams[beamHead = (beamHead + 1) % BEAM_N];
    const dir = tmpV1.subVectors(b, a);
    const len = dir.length();
    if (len < 1e-3) return;
    dir.normalize();
    B.mesh.position.copy(a).addScaledVector(dir, len / 2);
    tmpQ.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    B.mesh.quaternion.copy(tmpQ);
    const r = opts.radius ?? 1.4;
    B.mesh.scale.set(r, len, r);
    B.mat.uniforms.uColor.value.set(opts.color ?? 0x9fe8ff);
    B.mat.uniforms.uCore.value = opts.core ?? 0;
    B.mat.uniforms.uT.value = 0;
    B.t = 0; B.dur = opts.duration ?? 0.22; B.active = true;
    B.pos.copy(a).add(b).multiplyScalar(0.5);
    B.mesh.visible = true;
    if (opts.light !== false) {
      beamLight.position.copy(B.pos);
      beamLight.color.set(opts.color ?? 0x9fe8ff);
      beamLight.intensity = Math.max(beamLight.intensity, (opts.lightInt ?? 1.6));
      beamLightLife = 0.35;
    }
  };

  fx.explosion = function (p, opts = {}) {
    const scale = opts.scale ?? 1;
    const hot = opts.color ? new THREE.Color(opts.color) : new THREE.Color(1, 0.72, 0.32);
    const n = Math.floor((opts.sparks ?? 26) * scale);
    fx.sparks(p, new THREE.Vector3(), {
      n, spread: 55 * scale, jitter: 6 * scale, life: 1.4, size: 9 * scale,
      color: hot, colorJitter: true, grav: 26, drag: 1.1,
    });
    fx.sparks(p, new THREE.Vector3(), {
      n: Math.floor(n * 0.4), spread: 18 * scale, jitter: 3 * scale, life: 0.5, size: 16 * scale,
      color: new THREE.Color(1, 0.95, 0.8), colorJitter: true, grav: 8, drag: 2,
    });
    if (opts.smoke !== false) {
      fx.smokePuff(p, new THREE.Vector3(0, 6 * scale, 0), {
        n: Math.max(2, Math.floor(6 * scale)), jitter: 8 * scale, spread: 10 * scale,
        life: 4.5, size: 26 * scale, grow: 20 * scale, color: new THREE.Color(0.13, 0.12, 0.14),
      });
    }
    if (scale >= 0.8) {
      world.flash(Math.min(1.2, 0.35 + scale * 0.4), opts.flashColor ?? 0xffc070);
      fx.addShake(Math.min(0.5, 0.1 * scale));
      const PL = pulseLights[plHead = (plHead + 1) % pulseLights.length];
      PL.L.position.copy(p);
      PL.L.color.set(opts.flashColor ?? 0xffc070);
      PL.L.intensity = 2.5 * scale;
      PL.life = 0; PL.dur = 0.5 + 0.3 * scale; PL.max = 2.5 * scale;
    }
  };

  fx.debrisBurst = function (p, v, n, opts = {}) {
    let spawned = 0;
    for (let i = 0; i < DEBRIS_N && spawned < n; i++) {
      const d = D[i];
      if (d.alive) continue;
      d.alive = true;
      spawned++;
      d.p.copy(p).add(new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(opts.jitter ?? 10));
      d.v.copy(v).add(new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(opts.spread ?? 40));
      d.q.setFromEuler(new THREE.Euler(rand() * TAU, rand() * TAU, rand() * TAU));
      d.ax.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
      d.spin = randRange(0.4, 3.5) * (opts.spin ?? 1);
      d.size = randRange(0.5, 1.6) * (opts.size ?? 1) * (opts.big ? randRange(2, 4.5) : 1);
      d.hot = opts.hot ?? 1;
      d.trailCd = 0;
      d.life = opts.life ?? 60;
      d.drag = opts.drag ?? 0;
      d.grav = opts.grav ?? 9;
      d.city = opts.city ?? false;
    }
    return spawned;
  };

  fx.markerAt = function (p, color = 0x7ff0ff) {
    marker.position.copy(p);
    marker.material.color.set(color);
    marker.visible = true; markerT = 0;
  };

  // =================== update ===================
  const _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _col = new THREE.Color();
  fx.update = function (dt, time) {
    fx.time = time;
    sparkMat.uniforms.uTime.value = time;
    smokeMat.uniforms.uTime.value = time;
    streakMat.uniforms.uTime.value = time;

    if (sparkDirty) {
      for (const k of ['aP0', 'aV', 'aT0', 'aLife', 'aSize', 'aCol', 'aGrav', 'aDrag']) sparkGeo.attributes[k].needsUpdate = true;
      sparkDirty = false;
    }
    if (smokeDirty) {
      for (const k of ['aP0', 'aV', 'aT0', 'aLife', 'aSize', 'aCol', 'aGrow']) smokeGeo.attributes[k].needsUpdate = true;
      smokeDirty = false;
    }
    if (streakDirty) {
      for (const k of ['aP', 'aV', 'aT0', 'aLife', 'aLen', 'aWid', 'aCol', 'aType', 'aGrav']) streakGeo.attributes[k].needsUpdate = true;
      streakDirty = false;
    }

    // beams
    for (const B of beams) {
      if (!B.active) continue;
      B.t += dt;
      const u = B.t / B.dur;
      if (u >= 1) { B.active = false; B.mesh.visible = false; continue; }
      B.mat.uniforms.uT.value = u;
    }
    if (beamLightLife > 0) {
      beamLightLife -= dt;
      beamLight.intensity *= Math.pow(0.001, dt / 0.35);
      if (beamLightLife <= 0) beamLight.intensity = 0;
    }

    // pulse lights
    for (const PL of pulseLights) {
      if (PL.max <= 0) continue;
      PL.life += dt;
      const u = PL.life / PL.dur;
      if (u >= 1) { PL.L.intensity = 0; PL.max = 0; continue; }
      PL.L.intensity = PL.max * (1 - u) * (1 - u);
    }

    // debris
    dAlive = 0;
    let colDirty = false;
    for (let i = 0; i < DEBRIS_N; i++) {
      const d = D[i];
      if (!d.alive) {
        // park dead instances at zero scale
        _m.makeScale(0, 0, 0);
        debrisMesh.setMatrixAt(i, _m);
        continue;
      }
      d.life -= dt;
      const inAtmo = d.p.y < world.WORLD.cloudAlt;
      // physics: gravity + atmospheric drag
      d.v.y -= d.grav * dt;
      if (inAtmo) {
        const sp = d.v.length();
        const dragK = d.drag + 0.0016 * sp;
        d.v.multiplyScalar(Math.max(0, 1 - dragK * dt));
        // ablation heats chunks falling through atmosphere
        d.hot = clamp(d.hot + dt * (0.25 + sp * 0.0006), 0, 1.6);
      } else {
        d.hot = Math.max(0, d.hot - dt * 0.08);
      }
      d.p.addScaledVector(d.v, dt);
      // spin
      const ang = d.spin * dt;
      tmpQ.setFromAxisAngle(d.ax, ang);
      d.q.premultiply(tmpQ);

      // atmospheric entry trail
      if (inAtmo && d.p.y > 60) {
        d.trailCd -= dt;
        if (d.trailCd <= 0) {
          d.trailCd = randRange(0.03, 0.09);
          const sp = d.v.length();
          if (sp > 28) {
            fx.streak(d.p, d.v, {
              life: randRange(0.9, 2.2), len: clamp(sp * 0.7, 45, 260) * (0.55 + d.hot * 0.5),
              width: clamp(d.size * 3.4, 3, 12),
              color: new THREE.Color().setHSL(0.055 + rand() * 0.05, 1, 0.6 + d.hot * 0.3),
              type: 1, grav: 6,
            });
            if (rand() < 0.5) fx.sparks(d.p, d.v.clone().multiplyScalar(0.4), {
              n: 2, spread: 12, life: 0.7, size: 7, color: new THREE.Color(1, 0.6, 0.25), colorJitter: true, grav: 10, drag: 0.8,
            });
          }
        }
      }

      // ground impact
      const groundY = world.heightAt(d.p.x, d.p.z);
      if (d.p.y <= groundY + d.size) {
        const overCity = d.city || (Math.hypot(d.p.x - world.WORLD.cityCenter.x, d.p.z - world.WORLD.cityCenter.z) < world.WORLD.cityRadius);
        fx.explosion(d.p.clone().setY(groundY + 4), { scale: clamp(d.size * (overCity ? 0.7 : 0.5), 0.4, 2.4), sparks: 30 });
        if (fx.onImpact) fx.onImpact(d.p.clone(), overCity, d.size);
        d.alive = false;
        continue;
      }
      if (d.life <= 0) { d.alive = false; continue; }

      // write matrix + color
      _s.setScalar(d.size);
      _m.compose(d.p, d.q, _s);
      debrisMesh.setMatrixAt(i, _m);
      const heat = clamp(d.hot, 0, 1);
      _col.setRGB(
        lerp(0.10, 2.6, heat),
        lerp(0.10, 1.15, heat * heat),
        lerp(0.13, 0.45, heat * heat)
      );
      debrisMesh.setColorAt(i, _col);
      colDirty = true;
      dAlive++;
    }
    debrisMesh.count = DEBRIS_N;
    debrisMesh.instanceMatrix.needsUpdate = true;
    if (colDirty && debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;

    // marker
    if (marker.visible) {
      markerT += dt;
      const u = markerT / 1.1;
      if (u >= 1) marker.visible = false;
      else {
        const s = lerp(6, 46, 1 - Math.pow(1 - u, 3));
        marker.scale.setScalar(s);
        marker.material.opacity = (1 - u) * 0.9;
      }
    }

    // shake decay
    fx.shake = Math.max(0, fx.shake - dt * 1.4);
  };

  fx.reset = function () {
    for (const d of D) d.alive = false;
    for (const B of beams) { B.active = false; B.mesh.visible = false; }
    beamLight.intensity = 0; beamLightLife = 0;
    for (const PL of pulseLights) { PL.max = 0; PL.L.intensity = 0; }
    marker.visible = false;
    fx.shake = 0;
    // clear particle buffers
    sT0.fill(-1e9); kT0.fill(-1e9); stT0.fill(-1e9);
    sparkGeo.attributes.aT0.needsUpdate = true;
    smokeGeo.attributes.aT0.needsUpdate = true;
    streakGeo.attributes.aT0.needsUpdate = true;
    for (let i = 0; i < DEBRIS_N; i++) { _m.makeScale(0, 0, 0); debrisMesh.setMatrixAt(i, _m); }
    debrisMesh.instanceMatrix.needsUpdate = true;
  };

  fx.stats = () => {
    let streaksAlive = 0;
    for (let i = 0; i < STREAK_N; i++) {
      const t = fx.time - stT0[i];
      if (t >= 0 && t <= stLife[i]) streaksAlive++;
    }
    return { debris: dAlive, streaks: streaksAlive, sparksTime: fx.time };
  };
  return fx;
}
