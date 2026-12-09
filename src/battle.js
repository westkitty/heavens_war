// battle.js — the playable battle: scenario, wave director, objectives, victory/defeat/sandbox
import * as THREE from 'three';
import { createRecord } from './record.js';
import { clamp, lerp, rand, randRange, tmpV1, tmpV2 } from './util.js';

export function createBattle(deps) {
  const { world, fleets, caps, fx, audio, ui } = deps;
  const battle = {
    mode: null,           // 'battle' | 'sandbox'
    phase: 'idle',        // 'idle' | 'running' | 'ending' | 'victory' | 'defeat'
    time: 0,
    cityMax: 1000,
    cityHp: 1000,
    cityPseudo: null,
    events: [],
    announce: '',
    announceT: 0,
    enemyFlagship: null,
    playerFlagship: null,
    victoryAt: -1,
    defeatAt: -1,
    defeatReason: '',
    waves: [],
    uiDirty: 0,
    killedCityStep: -1,
    enemyKills: 0,
  };

  battle.record = createRecord({cityMax:battle.cityMax,cx:world.WORLD.cityCenter.x,cz:world.WORLD.cityCenter.z});
  // Simulation-owned, resettable effects. Pausing/restarting cannot leak wall-clock blasts.
  const pendingEffects=[];
  battle.pendingEffectCount=()=>pendingEffects.length;
  battle.damageCity=(amount,position=null,cause='bombardment')=>{
    if(!Number.isFinite(amount)||amount<=0)return 0;
    const applied=Math.min(battle.cityHp,amount);
    battle.cityHp=Math.max(0,battle.cityHp-applied);
    battle.record.damage(applied,position,cause,battle.time);
    battle.checkCityStep();return applied;
  };

  // pseudo-unit so enemy fleets attack the civilization
  battle.cityPseudo = {
    id: 'city', side: 0, cls: 1, isCity: true, alive: true,
    p: world.WORLD.cityCenter.clone().setY(40), v: null, hp: 1, maxHp: 1,
  };
  fleets.unitsBySide[0].push(battle.cityPseudo);

  // ---------- cross-system wiring ----------
  fleets.audio = audio;
  caps.audio = audio;

  caps.onEvent = function (type, ship) {
    const N = ship.name;
    if(['deathStart','fracture','breakup','hullGone'].includes(type)) {
      const titles={deathStart:'Core failure',fracture:'Hull fracture',breakup:'Breakup confirmed',hullGone:'Hull signal lost'};
      const details={deathStart:'Capital remains in motion. Falling wreckage is still a threat.',fracture:'Hull sections separating. Keep the city below in view.',breakup:'Fragments released. Ground impact is not yet confirmed.',hullGone:'The hull is gone. Fragments may remain in the atmosphere.'};
      battle.record.add('capital',N+' / '+titles[type],details[type],battle.time,ship.p);
    }
    switch (type) {
      case 'deathStart':
        if(ship.side===1)battle.enemyKills++;
        log(`‼ ${N} — CORE FAILURE`, 'warn');
        announce(`${N} IS GOING DOWN`, 3.5);
        break;
      case 'shieldFail':
        log(`⚠ ${N} shields collapsing`, 'warn');
        break;
      case 'fracture':
        log(`‼ ${N} — STRUCTURAL FRACTURE`, 'bad');
        break;
      case 'breakup':
        log('☄ CAPITAL SHIP SHATTERING', 'bad');
        log('Luminous debris cascade — entering atmosphere', 'warn');
        announce(`${N} BREAKS APART ABOVE THE CITY`, 6);
        world.flash(1.3, 0xffc070);
        break;
      case 'hullGone':
        if (ship.side === 1) log(`✔ ${N} destroyed`, 'good');
        else log(`✘ ${N} lost`, 'bad');
        break;
      default: break;
    }
  };

  fx.onImpact = function (p, flaggedOverCity, size) {
    const sz = size || 1;
    // judge by where the wreckage actually lands, not where the ship died
    const dc = Math.hypot(p.x - world.WORLD.cityCenter.x, p.z - world.WORLD.cityCenter.z);
    const overCity = dc < world.WORLD.cityRadius + 120;
    if (overCity && battle.phase === 'running' && battle.victoryAt < 0 && battle.cityPseudo.alive) {
      // wreckage damage scales with chunk size: fighter debris stings,
      // capital-ship wreckage is catastrophic
      const applied = Math.min(2, sz * sz * 0.15) * (1.0 + Math.random());
      battle.damageCity(applied,p,'wreckage');
      battle._cd = battle._cd || { units: 0, caps: 0, debris: 0 };
      battle._cd.debris += applied;
      battle.checkCityStep();
      audio.impact(p, sz > 2.5);
      if (sz > 2.5) { world.flash(0.4, 0xffa060); fx.addShake(0.25); }
    } else {
      audio.impact(p, Math.random() < 0.3);
    }
  };

  function log(msg, kind = '') {
    if(/WAVE|RESERVE|REINFORCEMENT/i.test(msg))battle.record.add('signal',msg,'Fleet command channel · live transmission',battle.time);
    battle.events.unshift({ msg, kind, t: battle.time });
    if (battle.events.length > 7) battle.events.pop();
    if (ui) ui.log(msg, kind);
  }
  function announce(msg, dur = 4) {
    battle.announce = msg; battle.announceT = dur;
    if (ui) ui.announce(msg);
  }

  // ---------- damage routing ----------
  battle.applyDamage = function (target, dmg, src) {
    if (!target) return;
    if (battle.phase !== 'running' && battle.phase !== 'ending') {
      // sandbox still allows damage
      if (battle.mode !== 'sandbox') return;
    }
    if (target.isCity) {
      const applied = dmg * 0.035;
      battle.damageCity(applied,null,'bombardment');
      const by = target && src && src.isCapital ? 'caps' : (src && src.isCity ? 'x' : 'units');
      battle._cd = battle._cd || { units: 0, caps: 0, debris: 0 };
      battle._cd[by] = (battle._cd[by] || 0) + applied;
      if (rand() < 0.35) {
        fx.explosion(target.p.clone().add(new THREE.Vector3(randRange(-260, 260), randRange(0, 60), randRange(-260, 260))), { scale: 0.8, sparks: 18 });
        audio.explosion(target.p, 0.6);
      }
      world.flash(0.25, 0xffb060);
      battle.checkCityStep();
      return;
    }
    if (target.isCapital) {
      caps.applyDamage(target, dmg, src);
      return;
    }
    const wasAlive = target.alive;
    fleets.applyDamage(target, dmg);
    if(wasAlive && !target.alive && target.side===1)battle.enemyKills++;
  };
  fleets.damageFn = battle.applyDamage;
  caps.damageFn = battle.applyDamage;

  battle.checkCityStep = function () {
    const f = battle.cityHp / battle.cityMax;
    const step = Math.floor((1 - f) * 10);
    if (step > battle.killedCityStep) {
      battle.killedCityStep = step;
      // Sector illumination now follows measured damage in battle.record, not instance order.
      if (step >= 3 && step < 9 && battle.mode === 'battle') log(`⚠ CITY DISTRICT ${step}/10 TAKING HITS`, 'warn');
      if (step >= 9 && battle.mode === 'battle') log('‼ CIVILIZATION CRITICAL', 'warn');
    }
  };

  // ---------- scenario ----------
  function resetAll() {
    pendingEffects.length=0;
    battle.record.reset();
    battle.enemyKills=0;
    // units
    for (const side of fleets.unitsBySide) for (const u of side) { u.alive = false; u.target = null; u.hp = u.maxHp; }
    for (const m of fleets.meshes) { m.mesh.count = m.max; }
    // capitals
    for (const s of caps.ships) {
      if (s.group.parent) s.group.parent.remove(s.group);
      const geometries=new Set(), materials=new Set();
      s.group.traverse(o=>{if(o.userData.ownedTexture)o.userData.ownedTexture.dispose();if(o.geometry)geometries.add(o.geometry);if(o.material){for(const m of (Array.isArray(o.material)?o.material:[o.material]))materials.add(m);}});
      geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
    }
    caps.ships.length = 0;
    // debris / markers
    fx.reset();
    // anchors
    fleets.sides[0].anchor.set(0, 1650, 950); fleets.sides[0].anchorGoal.copy(fleets.sides[0].anchor);
    fleets.sides[1].anchor.set(0, 2650, -3700); fleets.sides[1].anchorGoal.copy(fleets.sides[1].anchor);
    fleets.selected = new Set([0, 1, 2]);
    fleets.formation = 0;
    fleets.focus = null;
    // city
    battle.cityHp = battle.cityMax;
    battle.killedCityStep = -1;
    battle.cityPseudo.alive = true;
    if (world.cityBuildings && world.cityBuildings.instanceColor) {
      const inst = world.cityBuildings;
      const c = new THREE.Color();
      for (let i = 0; i < inst.count; i++) { c.setRGB(1, 1, 1.05); inst.setColorAt(i, c); }
      inst.instanceColor.needsUpdate = true;
    }
    battle.events.length = 0;
    if (ui) ui.clearLog();
  }

  battle.start = function (mode) {
    battle.mode = mode;
    battle.phase = 'running';
    battle.time = 0;
    battle.victoryAt = -1; battle.defeatAt = -1; battle.defeatReason = '';
    battle.announceT = 0;
    resetAll();

    if (mode === 'battle') {
      // player forces
      fleets.spawn(0, 0, 84);
      fleets.spawn(0, 1, 26);
      battle.playerFlagship = caps.spawn({
        side: 0, flagship: true, name: 'ISS ASHERAH',
        pos: new THREE.Vector3(0, 1650, 700),
      });
      caps.spawn({ side: 0, flagship: false, name: 'ISS WARDEN', pos: new THREE.Vector3(-460, 1560, 900) });
      // enemy assault force
      fleets.spawn(1, 0, 104);
      fleets.spawn(1, 1, 30);
      caps.spawn({ side: 1, flagship: true, name: 'THE ADVERSARY', pos: new THREE.Vector3(0, 2700, -3900) });
      caps.spawn({ side: 1, flagship: false, name: 'HOST ESCORT', pos: new THREE.Vector3(-420, 2550, -3700) });
      caps.spawn({ side: 1, flagship: false, name: 'HOST ESCORT', pos: new THREE.Vector3(430, 2620, -3600) });
      battle.enemyFlagship = caps.flagship(1);

      // wave director
      battle.waves = [
        { t: 28, fn: () => { fleets.spawn(1, 0, 44); fleets.spawn(1, 1, 12); log('⚠ ENEMY REINFORCEMENTS INBOUND', 'warn'); announce('ENEMY WAVE INBOUND', 3.5); } },
        { t: 58, fn: () => { fleets.spawn(0, 0, 42); fleets.spawn(0, 1, 12); caps.spawn({ side: 0, flagship: false, name: 'ISS SPEAR', pos: new THREE.Vector3(500, 1580, 1100) }); log('✔ RESERVE WING + ESCORT ARRIVED', 'good'); } },
        { t: 95, fn: () => { fleets.spawn(1, 0, 44); fleets.spawn(1, 1, 12); log('⚠ ENEMY ASSAULT WAVE III', 'warn'); announce('MASSIVE ENEMY WAVE', 3.5); } },
        { t: 135, fn: () => { fleets.spawn(0, 0, 44); fleets.spawn(0, 1, 14); log('✔ SECOND RESERVE WING', 'good'); } },
        { t: 170, fn: () => { fleets.spawn(1, 0, 32); fleets.spawn(1, 1, 8); log('⚠ FINAL ENEMY PUSH', 'warn'); } },
        { t: 205, fn: () => { fleets.spawn(0, 0, 40); fleets.spawn(0, 1, 12); log('✔ LAST RESERVE FLEET', 'good'); } },
      ];
      log('⚔ THE HEAVENS ARE AT WAR', 'title');
      log('Defend the civilization. Break their flagship.', '');
      announce('BATTLE BEGINS', 3);
      audio.setIntensity(0.5);
    } else {
      // sandbox: balanced forces, no objectives
      fleets.spawn(0, 0, 70); fleets.spawn(0, 1, 22);
      fleets.spawn(1, 0, 70); fleets.spawn(1, 1, 22);
      battle.playerFlagship = caps.spawn({ side: 0, flagship: true, name: 'ISS ASHERAH', pos: new THREE.Vector3(0, 1650, 700) });
      caps.spawn({ side: 1, flagship: true, name: 'THE ADVERSARY', pos: new THREE.Vector3(0, 2650, -3600) });
      caps.spawn({ side: 1, flagship: false, name: 'HOST ESCORT', pos: new THREE.Vector3(-400, 2550, -3500) });
      battle.enemyFlagship = caps.flagship(1);
      battle.waves = [];
      log('SANDBOX — no objectives. Stage the spectacle.', 'title');
      announce('SANDBOX', 2.5);
      audio.setIntensity(0.35);
    }
    battle.cityPseudo.alive = true;
    battle.record.add('watch','Observatory watch opened',mode==='battle'?'Protect the city and ISS ASHERAH. Break THE ADVERSARY.':'Sandbox. Fleet and impact observations remain live.',0);
  };

  // ---------- orders & abilities ----------
  battle.order = function (point) {
    if (battle.phase !== 'running') return false;
    fleets.orderMove(point);
    fx.markerAt(point, 0x7ff0ff);
    return true;
  };

  battle.selectClass = function (i) {
    if (i === 3) fleets.selected = new Set([0, 1, 2]);
    else if (fleets.selected.size === 1 && fleets.selected.has(i)) fleets.selected = new Set([0, 1, 2]);
    else fleets.selected = new Set([i]);
    if (audio) audio.ui();
    return [...fleets.selected];
  };

  battle.cycleFormation = function () {
    const n = fleets.cycleFormation();
    if (ui) ui.setFormation(n);
    return n;
  };

  const cooldowns = { lance: 0, volley: 0 };
  battle.cooldowns = cooldowns;

  battle.ability = function (name) {
    if (battle.phase !== 'running') return false;
    if (name === 'lance') {
      if (cooldowns.lance > 0) { log('ORBITAL LANCE recharging', ''); return false; }
      // target: enemy capital nearest to player flagship
      let tgt = null, best = Infinity;
      for (const s of caps.ships) {
        if (s.side === 1 && s.state === 'alive') {
          const d = s.p.distanceTo(fleets.sides[0].anchor);
          if (d < best) { best = d; tgt = s; }
        }
      }
      if (!tgt) { log('No capital target for lance', 'warn'); return false; }
      cooldowns.lance = 30;
      const from = tgt.p.clone().add(new THREE.Vector3(randRange(-200, 200), 5200, randRange(-200, 200)));
      fx.beam(from, tgt.p, { radius: 7, color: 0xeafcff, duration: 1.1, core: 1.2, lightInt: 3.5 });
      fx.explosion(tgt.p, { scale: 3, sparks: 70 });
      world.flash(1.5, 0xdff4ff);
      fx.addShake(1.0);
      audio.lance(tgt.p);
      battle.applyDamage(tgt, 2200, null);
      announce('ORBITAL LANCE STRIKE', 2.5);
      log('☄ ORBITAL LANCE — direct hit', 'good');
      return true;
    }
    if (name === 'volley') {
      if (cooldowns.volley > 0) return false;
      let n = 0;
      for (const u of fleets.unitsBySide[0]) {
        if (!u.alive || u.cls !== 1 || !u.target || u.target.alive === false) continue;
        u.cd = 0;
        n++;
      }
      if (n === 0) { log('No frigates in contact', 'warn'); return false; }
      cooldowns.volley = 26;
      announce('BROADSIDE VOLLEY', 2);
      audio.volley();
      world.flash(0.7, 0x9fe8ff);
      return true;
    }
    if (name === 'focus') {
      const ef = battle.enemyFlagship && battle.enemyFlagship.state === 'alive' ? battle.enemyFlagship : null;
      if (!ef) { fleets.focus = null; log('Focus cleared', ''); return true; }
      fleets.focus = { target: ef, until: battle.time + 26 };
      announce('FOCUS FIRE: THE ADVERSARY', 2.5);
      audio.ui();
      return true;
    }
    return false;
  };

  // sandbox controls
  battle.summon = function (side, what) {
    if (battle.mode !== 'sandbox') return;
    if (what === 'int') fleets.spawn(side, 0, 30);
    else if (what === 'frig') fleets.spawn(side, 1, 10);
    else if (what === 'cap') {
      const alive = caps.ships.filter(s => s.side === side && s.state !== 'dead').length;
      if (alive >= 5) return;
      const A = fleets.sides[side].anchor;
      caps.spawn({
        side, flagship: false, name: (side === 0 ? 'ISS ' : 'HOST ') + 'ESCORT ' + (alive + 1),
        pos: new THREE.Vector3(A.x + randRange(-500, 500), A.y + randRange(-200, 200), A.z + randRange(-500, 500)),
      });
    }
    audio.ui();
  };

  battle.breakShip = function (sideFilter = null) {
    for (const s of caps.ships) {
      if (s.state !== 'alive') continue;
      if (sideFilter !== null && s.side !== sideFilter) continue;
      caps.beginDeath(s);
      return s;
    }
    return null;
  };

  // ---------- enemy director ----------
  function updateEnemyAI(dt) {
    if (battle.mode !== 'battle') {
      // sandbox: gentle idle drift only
      return;
    }
    const S = fleets.sides[1];
    const t = battle.time;
    // approach schedule — the Host closes to capital-ship engagement range
    let goalY = 2650, goalZ = -3700;
    if (t > 30) {
      const u = clamp((t - 30) / 120, 0, 1);
      goalZ = lerp(-3700, -560, u);
      goalY = lerp(2650, 1980, u);
    }
    S.anchorGoal.set(Math.sin(t * 0.05) * 300, goalY, goalZ);

    // enemy frigates & fighters drift toward city when unengaged (anchor pull):
    // simulate by biasing enemy anchor toward the city once close
    // flagship push over the city in the late phase
    const ef = battle.enemyFlagship;
    if (ef && ef.state === 'alive') {
      const hpF = ef.hp / ef.maxHp;
      if (hpF < 0.55 || t > 150) {
        ef.overrideGoal = new THREE.Vector3(
          world.WORLD.cityCenter.x + Math.sin(t * 0.1) * 220,
          1180,
          world.WORLD.cityCenter.z - 160
        );
        if (!ef._pushed) {
          ef._pushed = true;
          log('‼ THE ADVERSARY IS MOVING OVER THE CITY', 'warn');
          announce('THE ADVERSARY ADVANCES ON THE CITY', 4);
        }
      }
    }
  }

  // ---------- phase checks ----------
  function updatePhases() {
    if (battle.mode !== 'battle') return;
    if (battle.phase === 'running') {
      // victory: enemy flagship destroyed
      const ef = battle.enemyFlagship;
      if (ef && ef.state === 'dead' && battle.victoryAt < 0) {
        battle.victoryAt = battle.time + 11; // let the cascade play
        log('✔ ENEMY FLAGSHIP SHATTERED', 'good');
        announce('ENEMY FLAGSHIP DESTROYED', 5);
      }
      // defeat conditions
      const pf = battle.playerFlagship;
      if (pf && pf.state === 'dead' && battle.defeatAt < 0) {
        battle.defeatAt = battle.time + 9;
        battle.defeatReason = 'YOUR FLAGSHIP WAS LOST';
        log('✘ ISS ASHERAH LOST', 'bad');
      }
      if (battle.cityHp <= 0 && battle.defeatAt < 0) {
        battle.defeatAt = battle.time + 5;
        battle.defeatReason = 'THE CIVILIZATION FELL';
        battle.cityPseudo.alive = false;
        log('✘ THE CITY HAS FALLEN', 'bad');
        // chain destruction across the city
        for (let i = 0; i < 14; i++) {
          const a = rand() * Math.PI * 2, r = rand() * world.WORLD.cityRadius;
          const p = world.WORLD.cityCenter.clone().add(new THREE.Vector3(Math.cos(a) * r, 20, Math.sin(a) * r));
          pendingEffects.push({at:battle.time+i*.26,p});
        }
        world.flash(1.6, 0xff9040);
      }
      if (battle.victoryAt > 0 && battle.time >= battle.victoryAt) {
        battle.phase = 'victory';
        battle.record.add('result','Host flagship destroyed','City infrastructure remaining: '+Math.round(battle.cityHp/battle.cityMax*100)+'%.',battle.time);
        ui.showResult('victory', battle);
        audio.result(true);
        audio.setIntensity(0.15);
      }
      if (battle.defeatAt > 0 && battle.time >= battle.defeatAt) {
        battle.phase = 'defeat';
        battle.record.add('result','Watch ended',battle.defeatReason,battle.time);
        ui.showResult('defeat', battle, battle.defeatReason);
        audio.result(false);
        audio.setIntensity(0.15);
      }
    }
  }

  // ---------- main update ----------
  battle.update = function (dt) {
    if (battle.phase !== 'running' && battle.phase !== 'ending') {
      if (battle.mode === 'sandbox' && battle.phase === 'running') { /* unreachable */ }
    }
    if (battle.mode !== 'sandbox' && battle.phase !== 'running') {
      // still tick fx-driven announcements after end? keep ticking time
    }
    battle.time += dt;
    for(let i=pendingEffects.length-1;i>=0;i--){const effect=pendingEffects[i];if(battle.time>=effect.at){fx.explosion(effect.p,{scale:2.2,sparks:40});audio.explosion(effect.p,1.2);pendingEffects.splice(i,1);}}

    // cooldowns
    cooldowns.lance = Math.max(0, cooldowns.lance - dt);
    cooldowns.volley = Math.max(0, cooldowns.volley - dt);
    if (battle.announceT > 0) battle.announceT -= dt;

    if (battle.phase === 'running') {
      // waves
      for (const w of battle.waves) {
        if (!w.done && battle.time >= w.t) { w.done = true; try { w.fn(); } catch (e) { console.error(e); } }
      }
      updateEnemyAI(dt);
      updatePhases();

      // battle intensity for audio
      const ef = battle.enemyFlagship;
      const intensity = ef && ef.state === 'alive'
        ? clamp(0.4 + (1 - ef.hp / ef.maxHp) * 0.6, 0, 1)
        : 0.5;
      audio.setIntensity(battle.phase === 'running' ? intensity : 0.2);
    }

    // focus target expiry
    if (fleets.focus && battle.time > fleets.focus.until) fleets.focus = null;
  };

  battle.status = function () {
    const ef = battle.enemyFlagship, pf = battle.playerFlagship;
    return {
      mode: battle.mode, phase: battle.phase, time: battle.time,
      cityHp: battle.cityHp, cityMax: battle.cityMax,
      enemyFlagHp: ef ? Math.max(0, ef.hp) : 0, enemyFlagMax: ef ? ef.maxHp : 0,
      playerFlagHp: pf ? Math.max(0, pf.hp) : 0, playerFlagMax: pf ? pf.maxHp : 0,
      playerInt: fleets.aliveCount(0, 0), playerFrig: fleets.aliveCount(0, 1),
      enemyInt: fleets.aliveCount(1, 0), enemyFrig: fleets.aliveCount(1, 1),
      formation: fleets.formationNames[fleets.formation],
      selected: [...fleets.selected],
      lanceCd: cooldowns.lance, volleyCd: cooldowns.volley,
      announce: battle.announceT > 0 ? battle.announce : '',
      events: battle.events,
      speed: battle._speed || 1,
    };
  };

  return battle;
}
