// audio.js — procedural WebAudio: spatial battle SFX, ambience, adaptive score
import * as THREE from 'three';
import { clamp, rand, randRange } from './util.js';

export function createAudio() {
  const a = { ready: false, intensity: 0.4, muted: false, volume: 0.25 };
  let ctx = null, master = null, sfxBus = null, ambBus = null, musBus = null, output = null;
  let windGain = null, rumbleGain = null, droneGain = null, tensionGain = null;
  let padOscs = [], padFilter = null;
  const lastPlay = {};
  let activeVoices=0;
  a.stats=()=>({activeVoices});
  const forward=new THREE.Vector3();
  let noiseBuf = null;

  function rate(key, minMs) {
    const now = performance.now();
    if (lastPlay[key] && now - lastPlay[key] < minMs) return false;
    lastPlay[key] = now;
    return true;
  }

  a.init = function () {
    if (a.ready) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if(!AC)throw new Error('Web Audio is not supported by this browser.');
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.85;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 6; comp.knee.value = 12;
    // Quarter-level output trim AFTER compression preserves the original mix dynamics.
    output = ctx.createGain(); output.gain.value = a.volume;
    master.connect(comp); comp.connect(output); output.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 1; sfxBus.connect(master);
    ambBus = ctx.createGain(); ambBus.gain.value = 1; ambBus.connect(master);
    musBus = ctx.createGain(); musBus.gain.value = 0.6; musBus.connect(master);

    // noise buffer
    const len = ctx.sampleRate * 2;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      // brown-ish noise
      b0 = 0.99765 * b0 + w * 0.0990460;
      b1 = 0.96300 * b1 + w * 0.2965164;
      b2 = 0.57000 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16;
    }

    // ---- ambience: wind ----
    const wind = ctx.createBufferSource(); wind.buffer = noiseBuf; wind.loop = true;
    const windF = ctx.createBiquadFilter(); windF.type = 'bandpass'; windF.frequency.value = 380; windF.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0.10;
    wind.connect(windF); windF.connect(windGain); windGain.connect(ambBus);
    wind.start();
    // slow wind LFO
    const windLfo = ctx.createOscillator(); windLfo.frequency.value = 0.07;
    const windLfoG = ctx.createGain(); windLfoG.gain.value = 0.05;
    windLfo.connect(windLfoG); windLfoG.connect(windGain.gain); windLfo.start();

    // ---- ambience: deep drone ----
    droneGain = ctx.createGain(); droneGain.gain.value = 0.05;
    const droneF = ctx.createBiquadFilter(); droneF.type = 'lowpass'; droneF.frequency.value = 160;
    droneF.connect(droneGain); droneGain.connect(ambBus);
    for (const f of [41.2, 61.7, 82.4]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      const og = ctx.createGain(); og.gain.value = 0.3;
      o.connect(og); og.connect(droneF); o.start();
    }

    // ---- battle rumble layer (intensity-driven) ----
    const rum = ctx.createBufferSource(); rum.buffer = noiseBuf; rum.loop = true; rum.playbackRate.value = 0.5;
    const rumF = ctx.createBiquadFilter(); rumF.type = 'lowpass'; rumF.frequency.value = 110;
    rumbleGain = ctx.createGain(); rumbleGain.gain.value = 0;
    rum.connect(rumF); rumF.connect(rumbleGain); rumbleGain.connect(ambBus);
    rum.start();

    // ---- adaptive score: slow pads ----
    padFilter = ctx.createBiquadFilter(); padFilter.type = 'lowpass'; padFilter.frequency.value = 900; padFilter.Q.value = 0.4;
    const padOut = ctx.createGain(); padOut.gain.value = 0.16;
    padFilter.connect(padOut); padOut.connect(musBus);
    for (let i = 0; i < 4; i++) {
      const o = ctx.createOscillator(); o.type = i % 2 ? 'triangle' : 'sine';
      const g = ctx.createGain(); g.gain.value = 0;
      o.connect(g); g.connect(padFilter); o.start();
      padOscs.push({ o, g });
    }
    // tension pulse
    const ten = ctx.createOscillator(); ten.type = 'sine'; ten.frequency.value = 55;
    tensionGain = ctx.createGain(); tensionGain.gain.value = 0;
    const tenLfo = ctx.createOscillator(); tenLfo.frequency.value = 2.4;
    const tenLfoG = ctx.createGain(); tenLfoG.gain.value = 0.02;
    tenLfo.connect(tenLfoG); tenLfoG.connect(tensionGain.gain);
    ten.connect(tensionGain); tensionGain.connect(musBus);
    ten.start(); tenLfo.start();

    // chord progression (A minor-ish, slow)
    const chords = [
      [110.0, 164.8, 220.0, 329.6],
      [87.3, 130.8, 174.6, 261.6],
      [98.0, 146.8, 196.0, 293.7],
      [110.0, 146.8, 220.0, 329.6],
    ];
    let chordIdx = 0;
    function nextChord() {
      if (!a.ready) return;
      const ch = chords[chordIdx % chords.length]; chordIdx++;
      const t = ctx.currentTime;
      padOscs.forEach((p, i) => {
        p.o.frequency.cancelScheduledValues(t);
        p.o.frequency.setValueAtTime(p.o.frequency.value, t);
        p.o.frequency.linearRampToValueAtTime(ch[i], t + 3.5);
        p.g.gain.cancelScheduledValues(t);
        p.g.gain.setTargetAtTime(0.22 + 0.06 * Math.sin(i), t, 2.0);
      });
      padFilter.frequency.setTargetAtTime(700 + a.intensity * 900, t, 3);
    }
    nextChord();
    setInterval(nextChord, 11000);

    a.ready = true;
  };

  // ---------- spatial helpers ----------
  function listener() { return ctx.listener; }
  a.update = function (camera) {
    if (!a.ready) return;
    const L = listener();
    const p = camera.position;
    if (L.positionX) {
      L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z;
      const fwd = forward; camera.getWorldDirection(fwd);
      L.forwardX.value = fwd.x; L.forwardY.value = fwd.y; L.forwardZ.value = fwd.z;
      L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else if (L.setPosition) {
      L.setPosition(p.x, p.y, p.z);
      const fwd = forward; camera.getWorldDirection(fwd);
      L.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0);
    }
    // intensity layers
    const t = ctx.currentTime;
    rumbleGain.gain.setTargetAtTime(a.intensity * 0.16, t, 0.8);
    if (tensionGain) tensionGain.gain.setTargetAtTime(0.015 + a.intensity * 0.05, t, 1.2);
  };

  a.setIntensity = function (v) { a.intensity = clamp(v, 0, 1); };

  function panner(pos) {
    const P = ctx.createPanner();
    P.panningModel = 'HRTF';
    P.distanceModel = 'inverse';
    P.refDistance = 220; P.rolloffFactor = 0.9; P.maxDistance = 30000;
    if (P.positionX) { P.positionX.value = pos.x; P.positionY.value = pos.y; P.positionZ.value = pos.z; }
    else P.setPosition(pos.x, pos.y, pos.z);
    P.connect(sfxBus);
    return P;
  }

  function tone({ f0 = 440, f1 = null, type = 'sine', dur = 0.2, gain = 0.2, pos = null, filter = null, q = 1, when = 0 }) {
    if (!a.ready || a.muted) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== null) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (filter) {
      const F = ctx.createBiquadFilter(); F.type = filter; F.frequency.value = f0; F.Q.value = q;
      if (f1 !== null) F.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * 1.4), t + dur);
      o.connect(F); node = F;
    }
    node.connect(g);
    const spatial=pos?panner(pos):null;
    g.connect(spatial||sfxBus);activeVoices++;
    o.onended=()=>{o.disconnect();if(node!==o)node.disconnect();g.disconnect();spatial?.disconnect();activeVoices--;};
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noise({ dur = 0.4, gain = 0.3, f0 = 2000, f1 = 200, type = 'lowpass', pos = null, q = 0.8, rate: prate = 1, when = 0 }) {
    if (!a.ready || a.muted) return;
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true; src.playbackRate.value = prate;
    const F = ctx.createBiquadFilter(); F.type = type; F.Q.value = q;
    F.frequency.setValueAtTime(f0, t);
    F.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.03, dur * 0.15));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(F); F.connect(g);
    const spatial=pos?panner(pos):null;
    g.connect(spatial||sfxBus);activeVoices++;
    src.onended=()=>{src.disconnect();F.disconnect();g.disconnect();spatial?.disconnect();activeVoices--;};
    src.start(t); src.stop(t + dur + 0.1);
  }

  // ---------- battle SFX ----------
  a.blaster = function (pos, side, dist) {
    if (!a.ready || dist > 4200) return;
    if (!rate('blast', 55)) return;
    const g = clamp(1 - dist / 4500, 0.05, 1) * 0.10;
    tone({ f0: side ? 760 : 980, f1: side ? 300 : 420, type: 'square', dur: 0.09, gain: g, pos });
    noise({ dur: 0.06, gain: g * 0.5, f0: 3000, f1: 900, type: 'highpass', pos });
  };

  a.beam = function (pos, side, dist, heavy) {
    if (!a.ready || dist > 6000) return;
    if (!rate('beam', heavy ? 70 : 90)) return;
    const g = clamp(1 - dist / 6000, 0.05, 1) * (heavy ? 0.34 : 0.16);
    tone({ f0: heavy ? 170 : 320, f1: heavy ? 55 : 130, type: 'sawtooth', dur: heavy ? 0.5 : 0.28, gain: g, pos, filter: 'lowpass', q: 3 });
    if (heavy) tone({ f0: 70, f1: 40, type: 'sine', dur: 0.6, gain: g * 0.8, pos });
  };

  a.explosion = function (pos, size = 1) {
    if (!a.ready) return;
    if (!rate('expl', 80)) return;
    noise({ dur: 0.35 + size * 0.4, gain: clamp(0.16 * size, 0.05, 0.5), f0: 1800, f1: 90, type: 'lowpass', pos, rate: 0.8 });
    tone({ f0: 90, f1: 38, type: 'sine', dur: 0.3 + size * 0.25, gain: clamp(0.2 * size, 0.05, 0.4), pos });
  };

  a.bigExplosion = function (pos) {
    if (!a.ready) return;
    if (!rate('big', 220)) return;
    noise({ dur: 1.6, gain: 0.5, f0: 2600, f1: 60, type: 'lowpass', pos, rate: 0.6 });
    tone({ f0: 120, f1: 28, type: 'sine', dur: 1.5, gain: 0.5, pos });
    tone({ f0: 55, f1: 22, type: 'triangle', dur: 1.9, gain: 0.4, pos, when: 0.1 });
    noise({ dur: 0.5, gain: 0.3, f0: 5000, f1: 800, type: 'highpass', pos, when: 0.02 });
  };

  a.capitalDeathStart = function (pos) {
    if (!a.ready) return;
    // alarm: descending wail + rising rumble
    tone({ f0: 880, f1: 220, type: 'sawtooth', dur: 1.6, gain: 0.10, pos, filter: 'bandpass', q: 6 });
    tone({ f0: 660, f1: 165, type: 'sawtooth', dur: 1.9, gain: 0.08, pos, filter: 'bandpass', q: 6, when: 0.15 });
    noise({ dur: 2.4, gain: 0.2, f0: 400, f1: 60, type: 'lowpass', pos, rate: 0.5 });
  };

  a.lance = function (pos) {
    if (!a.ready) return;
    tone({ f0: 2400, f1: 90, type: 'sawtooth', dur: 1.0, gain: 0.4, pos, filter: 'lowpass', q: 8 });
    tone({ f0: 60, f1: 24, type: 'sine', dur: 1.6, gain: 0.55, pos, when: 0.25 });
    noise({ dur: 1.2, gain: 0.4, f0: 8000, f1: 300, type: 'lowpass', pos });
  };

  a.volley = function () {
    if (!a.ready) return;
    for (let i = 0; i < 7; i++) {
      tone({ f0: 300 + i * 40, f1: 120, type: 'sawtooth', dur: 0.3, gain: 0.08, when: i * 0.05, filter: 'lowpass', q: 3 });
    }
    tone({ f0: 80, f1: 45, type: 'sine', dur: 0.7, gain: 0.25, when: 0.1 });
  };

  a.order = function () {
    if (!a.ready) return;
    tone({ f0: 620, f1: 880, type: 'sine', dur: 0.1, gain: 0.14 });
  };
  a.ui = function () {
    if (!a.ready) return;
    if (!rate('ui', 40)) return;
    tone({ f0: 1150, f1: 900, type: 'square', dur: 0.05, gain: 0.05 });
  };

  a.result = function (win) {
    if (!a.ready) return;
    const seq = win ? [220, 277, 330, 440, 554, 660] : [330, 311, 261, 207, 164];
    seq.forEach((f, i) => {
      tone({ f0: f, f1: f, type: win ? 'triangle' : 'sine', dur: win ? 0.5 : 0.8, gain: 0.2, when: i * (win ? 0.22 : 0.4), filter: 'lowpass', q: 1 });
    });
    if (win) tone({ f0: 110, f1: 110, type: 'sine', dur: 2.4, gain: 0.2, when: 0.2 });
    else tone({ f0: 55, f1: 40, type: 'sine', dur: 3.2, gain: 0.3, when: 0.4 });
  };

  a.impact = function (pos, big) {
    if (!a.ready) return;
    if (!rate('imp', 120)) return;
    noise({ dur: big ? 1.1 : 0.5, gain: big ? 0.4 : 0.16, f0: 1400, f1: 70, type: 'lowpass', pos, rate: 0.7 });
    if (big) tone({ f0: 70, f1: 30, type: 'sine', dur: 1.0, gain: 0.35, pos });
  };

  a.setVolume = function(value) {
    a.volume = clamp(Number(value) || 0, 0, 1);
    if (output) output.gain.setTargetAtTime(a.volume, ctx.currentTime, 0.035);
  };
  a.outputLevel = () => output ? output.gain.value : a.volume;
  a.mute = function (m) {
    a.muted = m;
    if (master) master.gain.value = m ? 0 : 0.85;
  };

  return a;
}
