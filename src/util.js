// util.js — math, noise, procedural textures, geometry merge helpers
import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// frame-rate independent exponential approach
export const damp = (cur, tgt, lambda, dt) => lerp(cur, tgt, 1 - Math.exp(-lambda * dt));
export const dampV = (cur, tgt, lambda, dt) => { const k = 1 - Math.exp(-lambda * dt); cur.x += (tgt.x - cur.x) * k; cur.y += (tgt.y - cur.y) * k; cur.z += (tgt.z - cur.z) * k; return cur; };

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let _rng = mulberry32(1337);
export const setSeed = (s) => { _rng = mulberry32(s); };
export const rand = () => _rng();
export const randRange = (a, b) => a + _rng() * (b - a);
export const randInt = (a, b) => Math.floor(randRange(a, b + 1));
export const pick = (arr) => arr[Math.floor(_rng() * arr.length) % arr.length];

// ---- value noise / fbm ----
function hash2(x, y) {
  let h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}
export function valueNoise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
export function fbm2(x, y, oct = 4, lac = 2.02, gain = 0.5) {
  let v = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { v += amp * valueNoise2(x * f, y * f); f *= lac; amp *= gain; }
  return v;
}

// ---- canvas / textures ----
export function makeCanvas(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return { c, x: c.getContext('2d') };
}
export function canvasTexture(c, { srgb = true, wrap = THREE.ClampToEdgeWrapping } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = wrap;
  t.anisotropy = 4;
  return t;
}

// soft radial glow sprite
export function glowTexture(inner = '#ffffff', outer = 'rgba(255,255,255,0)', size = 128) {
  const { c, x } = makeCanvas(size, size);
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner); g.addColorStop(0.35, inner); g.addColorStop(1, outer);
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  return canvasTexture(c);
}

// fBm cloud alpha texture (white with alpha)
export function cloudTexture(seed = 7, size = 512) {
  const { c, x } = makeCanvas(size, size);
  const img = x.createImageData(size, size);
  const d = img.data;
  const R = mulberry32(seed);
  const off = R() * 100;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size, v = j / size;
      let n = fbm2(u * 6 + off, v * 6 + off, 5);
      // fade to transparent at edges (tileable-ish via smooth border)
      const border = Math.min(u, v, 1 - u, 1 - v);
      const edge = smoothstep(0.0, 0.22, border);
      let a = smoothstep(0.42, 0.75, n) * edge;
      a *= 0.55 + 0.45 * fbm2(u * 14 + 31, v * 14 + 7, 3);
      const k = (j * size + i) * 4;
      const bright = 200 + 55 * fbm2(u * 20, v * 20, 2);
      d[k] = bright; d[k + 1] = bright; d[k + 2] = bright; d[k + 3] = Math.floor(clamp(a, 0, 1) * 255);
    }
  }
  x.putImageData(img, 0, 0);
  return canvasTexture(c, { wrap: THREE.RepeatWrapping });
}

// nebula sprite
export function nebulaTexture(seed, hueA, hueB) {
  const S = 256; const { c, x } = makeCanvas(S, S);
  const R = mulberry32(seed);
  x.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 26; i++) {
    const px = S * (0.25 + R() * 0.5), py = S * (0.25 + R() * 0.5);
    const r = S * (0.08 + R() * 0.3);
    const mix = R();
    const col = `hsla(${lerp(hueA, hueB, mix)}, 85%, ${45 + R() * 35}%, ${0.05 + R() * 0.1})`;
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, TAU); x.fill();
  }
  // stars speckle
  for (let i = 0; i < 140; i++) {
    x.fillStyle = `rgba(255,255,255,${0.15 + R() * 0.5})`;
    x.fillRect(R() * S, R() * S, 1, 1);
  }
  return canvasTexture(c);
}

// gas-giant banded texture
export function planetTexture(kind = 'gas') {
  const W = 1024, H = 512; const { c, x } = makeCanvas(W, H);
  const R = mulberry32(kind === 'gas' ? 42 : 91);
  if (kind === 'gas') {
    const bands = [
      ['#e8d3a4', '#b98b5e'], ['#f2e6c8', '#a86f4a'], ['#d9b98c', '#8a5c44'],
      ['#efe0bd', '#c99a68'], ['#caa277', '#7c4f3d'], ['#f4ecd2', '#b7835c'],
    ];
    let y = 0;
    while (y < H) {
      const bh = 14 + R() * 46;
      const [ca, cb] = bands[Math.floor(R() * bands.length)];
      const g = x.createLinearGradient(0, y, 0, y + bh);
      g.addColorStop(0, ca); g.addColorStop(1, cb);
      x.fillStyle = g; x.fillRect(0, y, W, bh + 1);
      // turbulence streaks
      for (let i = 0; i < 8; i++) {
        x.globalAlpha = 0.08 + R() * 0.12;
        x.fillStyle = R() > 0.5 ? '#ffffff' : '#5a3220';
        const sy = y + R() * bh;
        x.beginPath();
        x.ellipse(R() * W, sy, 40 + R() * 160, 3 + R() * 7, 0, 0, TAU);
        x.fill();
      }
      x.globalAlpha = 1;
      y += bh;
    }
    // polar hoods
    const gp = x.createLinearGradient(0, 0, 0, 70); gp.addColorStop(0, '#6f8fb8'); gp.addColorStop(1, 'rgba(111,143,184,0)');
    x.fillStyle = gp; x.fillRect(0, 0, W, 70);
    const gp2 = x.createLinearGradient(0, H, 0, H - 70); gp2.addColorStop(0, '#8fa8c8'); gp2.addColorStop(1, 'rgba(143,168,200,0)');
    x.fillStyle = gp2; x.fillRect(0, H - 70, W, 70);
    // great spot
    x.globalAlpha = 0.55; x.fillStyle = '#9e4a34';
    x.beginPath(); x.ellipse(W * 0.62, H * 0.6, 70, 30, 0, 0, TAU); x.fill();
    x.globalAlpha = 1;
  } else {
    x.fillStyle = '#bcd4e8'; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 240; i++) {
      x.globalAlpha = 0.06 + R() * 0.1;
      x.fillStyle = R() > 0.4 ? '#ffffff' : '#7fa2c4';
      x.beginPath(); x.ellipse(R() * W, R() * H, 20 + R() * 90, 8 + R() * 30, R() * TAU, 0, TAU); x.fill();
    }
    x.globalAlpha = 1;
  }
  return canvasTexture(c);
}

export function ringTexture() {
  const W = 512; const { c, x } = makeCanvas(W, 32);
  const R = mulberry32(5);
  for (let i = 0; i < W; i++) {
    const t = i / W;
    let a = 0.55 + 0.45 * Math.sin(t * 40 + Math.sin(t * 9) * 3);
    if (t < 0.08 || t > 0.97) a *= t < 0.08 ? t / 0.08 : (0.97 - t) / 0.03;
    if (t > 0.42 && t < 0.47) a *= 0.12; // cassini gap
    a *= 0.5 + R() * 0.5;
    x.fillStyle = `rgba(226,208,176,${clamp(a, 0, 1)})`;
    x.fillRect(i, 0, 1, 32);
  }
  const tex = canvasTexture(c); tex.wrapS = THREE.ClampToEdgeWrapping; return tex;
}

// building window texture (emissive map)
export function windowTexture(seed = 3) {
  const S = 128; const { c, x } = makeCanvas(S, S);
  const R = mulberry32(seed);
  x.fillStyle = '#05060a'; x.fillRect(0, 0, S, S);
  const cols = 8, rows = 16;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    if (R() < 0.42) continue;
    const warm = R();
    x.fillStyle = warm < 0.7 ? `rgba(255,214,140,${0.6 + R() * 0.4})` : `rgba(160,214,255,${0.5 + R() * 0.4})`;
    x.fillRect(i * (S / cols) + 3, j * (S / rows) + 3, S / cols - 6, S / rows - 6);
  }
  const t = canvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export function smokeTexture(seed = 9) {
  const S = 128; const { c, x } = makeCanvas(S, S);
  const R = mulberry32(seed);
  for (let i = 0; i < 30; i++) {
    const px = S / 2 + (R() - 0.5) * S * 0.5, py = S / 2 + (R() - 0.5) * S * 0.5;
    const r = S * (0.1 + R() * 0.28);
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, `rgba(160,160,170,${0.10 + R() * 0.12})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, TAU); x.fill();
  }
  // mask to circle
  x.globalCompositeOperation = 'destination-in';
  const g2 = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g2.addColorStop(0, 'rgba(0,0,0,1)'); g2.addColorStop(0.75, 'rgba(0,0,0,0.85)'); g2.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g2; x.fillRect(0, 0, S, S);
  return canvasTexture(c);
}

// street/ground glow for the city
export function cityGlowTexture() {
  const S = 512; const { c, x } = makeCanvas(S, S);
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,206,130,0.95)');
  g.addColorStop(0.4, 'rgba(255,175,95,0.5)');
  g.addColorStop(0.75, 'rgba(130,150,255,0.16)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  return canvasTexture(c);
}

// ---- geometry merge (non-indexed concat of position/normal/uv) ----
export function mergeGeoms(list) {
  const nonIndexed = list.map(g => g.index ? g.toNonIndexed() : g);
  let total = 0;
  for (const g of nonIndexed) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  let o = 0;
  for (const g of nonIndexed) {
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

// scale a geometry's uv into an atlas cell
export function uvTransform(geo, sx, sy, ox = 0, oy = 0) {
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * sx + ox, uv.getY(i) * sy + oy);
  }
  return geo;
}

// unit vectors
export const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const tmpV1 = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpV3 = new THREE.Vector3();
export const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpS = new THREE.Vector3();
export const colTmp = new THREE.Color();

// orient a matrix looking along dir with up, plus roll
export function composeMatrix(out, pos, dir, scale, roll = 0) {
  tmpV1.copy(dir);
  if (tmpV1.lengthSq() < 1e-8) tmpV1.set(0, 0, 1);
  tmpV1.normalize();
  tmpQ.setFromUnitVectors(FORWARD, tmpV1);
  if (roll !== 0) {
    tmpE.set(0, 0, roll); tmpM.makeRotationFromEuler(tmpE);
    tmpQ.multiply(tmpM);
  }
  tmpS.setScalar(scale);
  if (Array.isArray(scale)) tmpS.set(scale[0], scale[1], scale[2]);
  out.compose(pos, tmpQ, tmpS);
  return out;
}
export const FORWARD = new THREE.Vector3(0, 0, 1);
