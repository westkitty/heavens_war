// world.js — sky theater: stars, nebulae, planets, terrain, civilization, clouds, observatory
import * as THREE from 'three';
import { createTerrainSampler } from './terrain-sampling.js';
import {
  clamp, lerp, damp, fbm2, mulberry32, rand, randRange, smoothstep,
  glowTexture, cloudTexture, nebulaTexture, planetTexture, ringTexture,
  windowTexture, cityGlowTexture, makeCanvas, canvasTexture, TAU,
} from './util.js';

export const WORLD = {
  cityCenter: new THREE.Vector3(0, 0, -1500),
  cityRadius: 620,
  obsPeak: new THREE.Vector3(0, 760, 620),      // observatory sits here
  battleCenter: new THREE.Vector3(0, 2200, -900),
  cloudAlt: 1250,
};

export function createWorld(scene) {
  const world = { WORLD, scene, flashStrength: 0, flashColor: new THREE.Color(0.6, 0.8, 1.0), time: 0 };

  // ---------- lighting ----------
  const amb = new THREE.AmbientLight(0x567b9a, 0.85);
  scene.add(amb);
  const hemi = new THREE.HemisphereLight(0x4a6a9a, 0x241c16, 0.85);
  scene.add(hemi);

  const moonDir = new THREE.Vector3(-0.45, 0.35, -0.82).normalize(); // light from the gas giant
  const sunLight = new THREE.DirectionalLight(0xffd9a8, 2.1);        // low warm rim sun
  sunLight.position.set(4200, 900, 5200);
  scene.add(sunLight);
  const giantLight = new THREE.DirectionalLight(0x7fa8ff, 1.7);
  giantLight.position.copy(moonDir).multiplyScalar(5000);
  scene.add(giantLight);

  // "beam flash" light — global-ish, decay-free, driven by world.flash()
  const flashLight = new THREE.PointLight(0x9fd8ff, 0, 0, 0);
  flashLight.decay = 0;
  flashLight.position.set(0, 2400, -900);
  scene.add(flashLight);

  scene.fog = new THREE.FogExp2(0x0a0e1a, 0.000052);

  // ---------- stars ----------
  {
    const N = 3600;
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), siz = new Float32Array(N), ph = new Float32Array(N);
    const R = mulberry32(11);
    const c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      // sphere distribution biased away from terrain plane
      const u = R() * 2 - 1, th = R() * TAU, r = Math.sqrt(1 - u * u);
      const y = Math.abs(u) * 0.95 + 0.05;
      const v = new THREE.Vector3(r * Math.cos(th), y, r * Math.sin(th)).multiplyScalar(14000);
      pos.set([v.x, v.y, v.z], i * 3);
      const t = R();
      c.setHSL(t < 0.7 ? 0.58 + R() * 0.08 : (t < 0.9 ? 0.09 : 0.02), 0.5 + R() * 0.4, 0.65 + R() * 0.35);
      col.set([c.r, c.g, c.b], i * 3);
      siz[i] = 0.6 + Math.pow(R(), 5) * 2.1;
      ph[i] = R() * TAU;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(siz, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        attribute vec3 aColor; attribute float aSize; attribute float aPhase;
        uniform float uTime; varying vec3 vC; varying float vTw;
        void main(){
          vC = aColor;
          vTw = 0.65 + 0.35 * sin(uTime * (0.6 + fract(aPhase)*1.4) + aPhase*7.0);
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = aSize;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 vC; varying float vTw;
        void main(){
          vec2 d = gl_PointCoord - 0.5;
          float a = smoothstep(0.5, 0.05, length(d));
          gl_FragColor = vec4(vC * vTw, a * vTw);
        }`,
    });
    world.stars = new THREE.Points(g, m);
    world.stars.frustumCulled = false;
    scene.add(world.stars);
  }

  // ---------- nebulae ----------
  {
    const group = new THREE.Group();
    const defs = [
      { hue: 265, pos: [-6000, 4200, -7000], size: 9000, seed: 5, op: 0.18 },
      { hue: 190, pos: [7000, 3000, -5000], size: 7000, seed: 12, op: 0.14 },
      { hue: 330, pos: [2000, 6500, 6000], size: 8000, seed: 21, op: 0.10 },
      { hue: 220, pos: [-5000, 1500, 6500], size: 6000, seed: 33, op: 0.10 },
    ];
    for (const d of defs) {
      const tex = nebulaTexture(d.seed, d.hue, d.hue + 40);
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: d.op, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      const s = new THREE.Sprite(mat);
      s.position.set(...d.pos); s.scale.setScalar(d.size);
      group.add(s);
    }
    scene.add(group);
  }

  // ---------- planets ----------
  {
    const g = new THREE.Group();

    // Gas giant Vesper
    const gasGeo = new THREE.SphereGeometry(950, 64, 48);
    const gasMat = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: planetTexture('gas') },
        sunDir: { value: new THREE.Vector3(0.55, 0.12, 0.82).normalize() },
        rim: { value: new THREE.Color(0.65, 0.78, 1.0) },
      },
      vertexShader: `
        varying vec2 vUv; varying vec3 vN; varying vec3 vW;
        void main(){ vUv = uv; vN = normalize(normalMatrix * normal);
          vec4 wp = modelMatrix * vec4(position,1.0); vW = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `
        uniform sampler2D map; uniform vec3 sunDir; uniform vec3 rim;
        varying vec2 vUv; varying vec3 vN; varying vec3 vW;
        void main(){
          vec3 tex = texture2D(map, vUv).rgb;
          vec3 n = normalize(vW - cameraPosition);
          vec3 wn = normalize(vW); // approx normal for light (planet far away)
          float ndl = dot(normalize(vec3(0.55,0.12,0.82)), normalize(-wn + vec3(0.0)));
          // terminator shading based on view-space normal vs light
          float lambert = clamp(dot(normalize(vN), normalize((viewMatrix * vec4(sunDir,0.0)).xyz)), -0.2, 1.0);
          float light = smoothstep(-0.25, 0.55, lambert);
          float rimF = pow(1.0 - abs(dot(normalize(vN), vec3(0.0,0.0,1.0))), 2.5);
          vec3 col = tex * (0.025 + light * 0.48) + rim * rimF * (0.06 + 0.18*light);
          gl_FragColor = vec4(col, 1.0);
        }`,
      fog: false,
    });
    const gas = new THREE.Mesh(gasGeo, gasMat);
    g.add(gas);

    // ring
    const ringGeo = new THREE.RingGeometry(1250, 2150, 128, 1);
    // remap uv so texture spans radially
    {
      const p = ringGeo.attributes.position, uv = ringGeo.attributes.uv;
      const v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const r = v.length();
        uv.setXY(i, (r - 1250) / (2150 - 1250), 0.5);
      }
    }
    const ringMat = new THREE.MeshBasicMaterial({
      map: ringTexture(), transparent: true, side: THREE.DoubleSide,
      depthWrite: false, opacity: 0.48, fog: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2 - 0.42; ring.rotation.z = 0.3;
    g.add(ring);

    g.position.set(-5200, 3400, -9500);
    g.rotation.z = 0.18;
    world.gasGiant = g;
    scene.add(g);

    // ice planet + moon
    const ice = new THREE.Mesh(
      new THREE.SphereGeometry(240, 40, 30),
      new THREE.MeshStandardMaterial({ map: planetTexture('ice'), roughness: 0.9, metalness: 0, fog: false, emissive: 0x0a1626, emissiveIntensity: 0.6 })
    );
    ice.position.set(6800, 2600, -8200);
    scene.add(ice);
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(60, 24, 18),
      new THREE.MeshStandardMaterial({ color: 0x9aa4b5, roughness: 1, fog: false })
    );
    moon.position.set(6100, 3100, -7700);
    scene.add(moon);

    // distant sun sprite
    const sunSpr = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture('rgba(255,236,200,1)', 'rgba(255,180,90,0)', 128),
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.95, transparent: true,
    }));
    sunSpr.position.set(6300, 700, 7600); sunSpr.scale.setScalar(1600);
    scene.add(sunSpr);
    world.planetGroup = g;
  }

  // ---------- terrain ----------
  const terrain = (() => {
    const SIZE = 16000, SEG = 220;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    const colors = new Float32Array(p.count * 3);
    const cRock = new THREE.Color(0x464c5e), cDark = new THREE.Color(0x272b38),
          cSnow = new THREE.Color(0xd4dfef), cValley = new THREE.Color(0x2a2f3d);
    const tmp = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      let h = fbm2(x * 0.00028 + 7, z * 0.00028 + 3, 5) * 520 - 140;
      h += fbm2(x * 0.0011, z * 0.0011, 3) * 90;
      // mountain ridge around observatory (south), keep plains flat for city (north)
      const dObs = Math.hypot(x - WORLD.obsPeak.x, z - WORLD.obsPeak.z);
      const obsMask = Math.exp(-(dObs * dObs) / (2 * 620 * 620));
      h += obsMask * 780;
      // radial roll-off at edges
      const dC = Math.hypot(x, z) / (SIZE * 0.5);
      h *= 1 - smoothstep(0.72, 1.0, dC) * 0.85;
      // flat city basin
      const dCity = Math.hypot(x - WORLD.cityCenter.x, z - WORLD.cityCenter.z);
      const cityMask = smoothstep(WORLD.cityRadius + 500, WORLD.cityRadius - 100, dCity);
      h = lerp(h, -8, cityMask);
      // gentle plain between city and mountains
      const plainMask = smoothstep(300, 1400, Math.abs(z - 100)) * smoothstep(2600, 1200, Math.abs(z + 400));
      p.setY(i, h);
      // vertex color
      const slopeish = fbm2(x * 0.004, z * 0.004, 3);
      tmp.copy(cDark).lerp(cRock, slopeish);
      tmp.lerp(cValley, clamp(1 - (h + 60) / 300, 0, 1));
      if (h > 560) tmp.lerp(cSnow, smoothstep(560, 760, h) * (0.5 + slopeish * 0.5));
      colors.set([tmp.r, tmp.g, tmp.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.02 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'terrain';
    scene.add(mesh);
    return mesh;
  })();
  world.terrain = terrain;

  // ---------- civilization ----------
  const city = (() => {
    const group = new THREE.Group();
    group.position.copy(WORLD.cityCenter);
    const R = mulberry32(77);
    // window texture emissive punch
    const winTex = windowTexture(3);
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    boxGeo.translate(0, 0.5, 0);
    const bMat = new THREE.MeshStandardMaterial({
      color: 0x1a1f2c, roughness: 0.85, metalness: 0.1,
      emissive: 0xffffff, emissiveMap: winTex, emissiveIntensity: 3.2,
    });
    const spots = [];
    const grid = 26, cell = (WORLD.cityRadius * 2) / grid;
    for (let gx = 0; gx < grid; gx++) for (let gz = 0; gz < grid; gz++) {
      const px = -WORLD.cityRadius + cell * (gx + 0.5) + (R() - 0.5) * cell * 0.4;
      const pz = -WORLD.cityRadius + cell * (gz + 0.5) + (R() - 0.5) * cell * 0.4;
      const d = Math.hypot(px, pz);
      if (d > WORLD.cityRadius) continue;
      if (R() < 0.16) continue; // streets
      const downtown = 1 - smoothstep(80, WORLD.cityRadius, d);
      const h = 14 + R() * 40 + downtown * downtown * (90 + R() * 160);
      const w = cell * (0.4 + R() * 0.34), dep = cell * (0.4 + R() * 0.34);
      spots.push({ px, pz, h, w, dep, rot: (R() < 0.85 ? 0 : Math.PI / 4), tint: 0.85 + R() * 0.35 });
    }
    const inst = new THREE.InstancedMesh(boxGeo, bMat, spots.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), v = new THREE.Vector3();
    const baseCols = [];
    spots.forEach((b, i) => {
      e.set(0, b.rot, 0); q.setFromEuler(e);
      v.set(b.px, 0, b.pz); s.set(b.w, b.h, b.dep);
      m.compose(v, q, s); inst.setMatrixAt(i, m);
      inst.setColorAt(i, new THREE.Color(b.tint, b.tint, b.tint * 1.05));
      baseCols.push(b.tint);
    });
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
    world.cityBuildings = inst;
    world.cityBaseCols = baseCols;

    // landmark spires
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.4, d = 90 + R() * 130;
      const hgt = 220 + R() * 240;
      const spire = new THREE.Mesh(
        new THREE.CylinderGeometry(3, 14, hgt, 6),
        new THREE.MeshStandardMaterial({ color: 0x0d1018, roughness: 0.7, emissive: 0x224466, emissiveIntensity: 0.5 })
      );
      spire.position.set(Math.cos(a) * d, hgt / 2, Math.sin(a) * d);
      group.add(spire);
      const beacon = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture('rgba(255,80,80,1)', 'rgba(255,0,0,0)'), blending: THREE.AdditiveBlending, depthWrite: false, color: 0xff5040, transparent: true,
      }));
      beacon.position.set(Math.cos(a) * d, hgt + 8, Math.sin(a) * d); beacon.scale.setScalar(26);
      beacon.userData.blink = R() * TAU;
      group.add(beacon);
    }

    // ambient ground glow
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(WORLD.cityRadius * 2.6, WORLD.cityRadius * 2.6),
      new THREE.MeshBasicMaterial({ map: cityGlowTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true })
    );
    glow.rotation.x = -Math.PI / 2; glow.position.y = 4;
    group.add(glow);
    world.cityGlow = glow;

    // faint street grid
    {
      const S = 512, { c, x } = makeCanvas(S, S);
      x.fillStyle = 'rgba(0,0,0,0)'; x.fillRect(0, 0, S, S);
      x.strokeStyle = 'rgba(255,190,120,0.5)'; x.lineWidth = 2;
      for (let i = 0; i <= 13; i++) {
        const t = (i / 13) * S;
        x.beginPath(); x.moveTo(t, 0); x.lineTo(t, S); x.stroke();
        x.beginPath(); x.moveTo(0, t); x.lineTo(S, t); x.stroke();
      }
      const tex = canvasTexture(c);
      const gridM = new THREE.Mesh(
        new THREE.PlaneGeometry(WORLD.cityRadius * 2, WORLD.cityRadius * 2),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      gridM.rotation.x = -Math.PI / 2; gridM.position.y = 3;
      group.add(gridM);
    }

    scene.add(group);
    return group;
  })();
  world.city = city;

  // ---------- cloud layers (volumetric approximation) ----------
  const clouds = (() => {
    const layers = [];
    const defs = [
      { y: WORLD.cloudAlt, size: 15000, op: 0.18, seed: 7, speed: 5, rep: 3 },
      { y: WORLD.cloudAlt + 340, size: 17000, op: 0.12, seed: 19, speed: -3.5, rep: 2.4 },
      { y: 640, size: 12000, op: 0.12, seed: 31, speed: 7, rep: 3.6 },   // low haze near mountains
      { y: WORLD.cloudAlt + 700, size: 19000, op: 0.08, seed: 44, speed: 2, rep: 1.8 },
    ];
    for (const d of defs) {
      const tex = cloudTexture(d.seed, 512);
      tex.repeat.set(d.rep, d.rep);
      const mat = new THREE.MeshBasicMaterial({
        map: tex, color: 0x54768e, transparent: true, opacity: d.op, depthWrite: false,
        side: THREE.DoubleSide, fog: true,
        blending: THREE.NormalBlending,
      });
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uFlash = world._flashU;
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec3 uFlash;')
          .replace('#include <dithering_fragment>', `
            #include <dithering_fragment>
            // billow illumination: brighten toward flash color, keep alpha
            float lum = dot(gl_FragColor.rgb, vec3(0.333));
            gl_FragColor.rgb += uFlash * (0.25 + lum * 2.4) * gl_FragColor.a;
          `);
        mat.userData.shader = sh;
      };
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(d.size, d.size, 1, 1), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = d.y;
      mesh.renderOrder = 5;
      mesh.frustumCulled = false;
      scene.add(mesh);
      layers.push({ mesh, mat, speed: d.speed, baseOp: d.op, tex });
    }
    return layers;
  })();
  world.clouds = clouds;
  world._flashU = { value: new THREE.Vector3(0, 0, 0) };

  // wait: _flashU must exist before onBeforeCompile runs — it does at first render.
  // but we assigned after creation; fix ordering by referencing world object property directly:
  // (world._flashU was created above at clouds creation time — verify)
  // NOTE: world._flashU is created here:
  // — reassign safe: materials captured the object reference at compile time.

  // ---------- observatory on the peak ----------
  const observatory = (() => {
    const g = new THREE.Group();
    g.position.copy(WORLD.obsPeak);
    g.position.y -= 40; // sit into the snow
    const stone = new THREE.MeshStandardMaterial({ color: 0x3c4150, roughness: 0.9 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x8b93a6, roughness: 0.35, metalness: 0.65 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(20, 24, 26, 20), stone);
    base.position.y = 13; g.add(base);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(18, 24, 16, 0, TAU, 0, Math.PI / 2), metal);
    dome.position.y = 26; g.add(dome);
    // slit
    const slit = new THREE.Mesh(new THREE.BoxGeometry(5.5, 16, 20), new THREE.MeshStandardMaterial({ color: 0x0a0c12, roughness: 1 }));
    slit.position.set(0, 34, 5); slit.rotation.x = -0.5; g.add(slit);
    // telescope peeking
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 3, 16, 12), new THREE.MeshStandardMaterial({ color: 0x23262f, roughness: 0.5, metalness: 0.4 }));
    tube.position.set(0, 36, 4); tube.rotation.x = -0.9; g.add(tube);
    // warm window light
    const win = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshBasicMaterial({ color: 0xffc880 }));
    win.position.set(14, 12, 14); win.rotation.y = Math.PI / 4; g.add(win);
    const lamp = new THREE.PointLight(0xffb060, 60, 260, 2);
    lamp.position.set(10, 20, 16); g.add(lamp);
    // viewing deck rail
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(30, 30, 2, 24, 1, true), stone);
    deck.position.y = 4; g.add(deck);
    scene.add(g);
    return g;
  })();
  world.observatory = observatory;

  // dark foreground spires for cinematic framing near the camera
  {
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x0c0e15, roughness: 1 });
    const R = mulberry32(3);
    for (let i = 0; i < 4; i++) {
      const h = 60 + R() * 120;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(14 + R() * 20, h, 7), rockMat);
      const a = -0.9 + i * 0.65;
      spike.position.set(WORLD.obsPeak.x + Math.cos(a) * (140 + R() * 260), WORLD.obsPeak.y - 120 + h * 0.2, WORLD.obsPeak.z + Math.sin(a) * (140 + R() * 260) + 60);
      spike.rotation.z = (R() - 0.5) * 0.3;
      scene.add(spike);
    }
  }

  // Continuous, layered ridgelines: no isolated primitive mountain props.
  {
    const R = mulberry32(8);
    for (let layer=0;layer<3;layer++) {
      const n=192, vertices=[], indices=[];
      const radius=6500+layer*1600;
      for(let i=0;i<=n;i++) {
        const a=i/n*TAU;
        const h=350+Math.pow(0.5+0.5*Math.sin(a*7+layer),2)*360
          +Math.sin(a*19+layer)*75+R()*95;
        vertices.push(Math.cos(a)*radius,-260,Math.sin(a)*radius,
          Math.cos(a)*radius,h,Math.sin(a)*radius);
        if(i<n){const k=i*2;indices.push(k,k+1,k+2,k+1,k+3,k+2);}
      }
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.setIndex(indices);geo.computeVertexNormals();
      const ridge=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:[0x142735,0x1c3343,0x233e50][layer],side:THREE.DoubleSide}));
      scene.add(ridge);
    }
  }

  // ---------- API ----------
  // approximate terrain height (matches terrain generation) for impacts
  world.heightAt = function (x, z) {
    let h = fbm2(x * 0.00028 + 7, z * 0.00028 + 3, 5) * 520 - 140;
    h += fbm2(x * 0.0011, z * 0.0011, 3) * 90;
    const dObs = Math.hypot(x - WORLD.obsPeak.x, z - WORLD.obsPeak.z);
    h += Math.exp(-(dObs * dObs) / (2 * 620 * 620)) * 780;
    const dCity = Math.hypot(x - WORLD.cityCenter.x, z - WORLD.cityCenter.z);
    const cityMask = smoothstep(WORLD.cityRadius + 500, WORLD.cityRadius - 100, dCity);
    h = lerp(h, -8, cityMask);
    return h;
  };

  world.analyticHeightAt=world.heightAt;
  const groundPositions=terrain.geometry.attributes.position;
  const groundHeights=new Float32Array(groundPositions.count);
  for(let i=0;i<groundHeights.length;i++)groundHeights[i]=groundPositions.getY(i);
  world.heightAt=createTerrainSampler(groundHeights,220,16000);

  world.flash = function (strength, colorHex) {
    world.flashStrength = Math.max(world.flashStrength, strength);
    if (colorHex !== undefined) world.flashColor.set(colorHex);
  };

  let beaconT = 0;
  world.update = function (dt, t) {
    world.time = t;
    world.stars.material.uniforms.uTime.value = t;
    world.planetGroup.rotation.y = t * 0.004;
    world.gasGiant.children[0].rotation.y = t * 0.01;

    // flash decay → cloud shader + light
    world.flashStrength = Math.max(0, world.flashStrength - dt * 1.6);
    const f = world.flashStrength;
    world._flashU.value.set(world.flashColor.r * f * 0.55, world.flashColor.g * f * 0.55, world.flashColor.b * f * 0.55);
    flashLight.intensity = f * 2.6;
    flashLight.color.copy(world.flashColor);

    // cloud drift
    for (const L of clouds) {
      L.tex.offset.x = (L.tex.offset.x + dt * L.speed * 0.00001) % 1;
      L.tex.offset.y = (L.tex.offset.y + dt * L.speed * 0.000004) % 1;
    }

    // city beacons blink
    beaconT += dt;
    city.traverse(o => {
      if (o.userData && o.userData.blink !== undefined) {
        const s = 0.4 + 0.6 * Math.pow(Math.max(0, Math.sin(beaconT * 2 + o.userData.blink)), 6);
        o.material.opacity = s;
        o.scale.setScalar(20 + 14 * s);
      }
    });
  };

  // Anchor the actual station to the generated ridge, rather than its old approximate altitude.
  world.observatory.position.y=world.heightAt(world.observatory.position.x,world.observatory.position.z)+2;
  WORLD.obsPeak.y=world.observatory.position.y+40;
  return world;
}
