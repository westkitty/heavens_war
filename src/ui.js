// ui.js — HUD wiring: objectives, command cards, log, radar, announcements, screens
import { clamp, lerp } from './util.js';

export function createUI(callbacks) {
  const $ = (id) => document.getElementById(id);
  const el = {
    hud: $('hud'), title: $('titleScreen'), result: $('resultScreen'),
    announce: $('announce'), log: $('log'), status: $('statusLine'),
    formation: $('formationTag'), ctInt: $('ctInt'), ctFrig: $('ctFrig'), ctCap: $('ctCap'),
    barEnemy: $('barEnemy'), barAlly: $('barAlly'), barCity: $('barCity'),
    valEnemy: $('valEnemy'), valAlly: $('valAlly'), valCity: $('valCity'),
    cdLance: $('cdLance'), cdVolley: $('cdVolley'), abLance: $('abLance'), abVolley: $('abVolley'),
    sandbox: $('sandboxPanel'), paused: $('paused'),
    resultTitle: $('resultTitle'), resultReason: $('resultReason'), resultStats: $('resultStats'),
    radar: $('radar'), loadTag: $('loadTag'),
    cards: [...document.querySelectorAll('#commandBar .card[data-sel]')],
  };
  const rctx = el.radar.getContext('2d');
  let announceTimer = 0;
  const ui = {};

  ui.ready = function () {
    if (el.loadTag) el.loadTag.textContent = 'Theater online';
  };

  ui.showTitle = function () {
    el.title.classList.remove('hidden');
    el.result.classList.add('hidden');
    el.hud.classList.remove('on');
    document.body.classList.remove('cine');
  };

  ui.showHUD = function (mode) {
    el.title.classList.add('hidden');
    el.result.classList.add('hidden');
    el.hud.classList.add('on');
    el.sandbox.classList.toggle('on', mode === 'sandbox');
    el.log.innerHTML = '';
  };

  ui.showResult = function (kind, battle, reason) {
    const win = kind === 'victory';
    el.resultTitle.textContent = win ? 'Victory' : 'Defeat';
    el.resultTitle.className = win ? 'win' : 'lose';
    el.resultReason.textContent = win
      ? 'The Adversary is broken — the civilization endures'
      : (reason || 'The war is lost');
    const mins = Math.floor(battle.time / 60), secs = Math.floor(battle.time % 60);
    el.resultStats.innerHTML =
      `<span>Engagement time<b>${mins}:${String(secs).padStart(2, '0')}</b></span>` +
      `<span>City integrity<b>${Math.max(0, Math.round(battle.cityHp))}</b></span>` +
      `<span>Enemy ships destroyed<b>${battle.enemyKills || 0}</b></span>`;
    el.result.classList.remove('hidden');
  };

  ui.log = function (msg, kind = '') {
    const d = document.createElement('div');
    d.className = 'logLine ' + kind;
    d.textContent = msg;
    el.log.prepend(d);
    while (el.log.children.length > 6) el.log.lastChild.remove();
    setTimeout(() => { if (d.parentNode) { d.style.transition = 'opacity 1s'; d.style.opacity = '0'; setTimeout(() => d.remove(), 1000); } }, 9000);
  };
  ui.clearLog = () => { el.log.innerHTML = ''; };

  ui.announce = function (msg) {
    el.announce.textContent = msg;
    el.announce.classList.add('on');
    announceTimer = 3.6;
  };

  ui.setFormation = function (name) {
    el.formation.textContent = 'FORMATION — ' + name;
  };

  ui.bind = function () {
    $('btnBattle').addEventListener('click', () => callbacks.begin('battle'));
    $('btnSandbox').addEventListener('click', () => callbacks.begin('sandbox'));
    $('btnRestart').addEventListener('click', () => callbacks.begin('battle'));
    $('btnSandbox2').addEventListener('click', () => callbacks.begin('sandbox'));
    for (const c of el.cards) {
      c.addEventListener('click', () => callbacks.select(parseInt(c.dataset.sel, 10)));
    }
    $('abLance').addEventListener('click', () => callbacks.ability('lance'));
    $('abVolley').addEventListener('click', () => callbacks.ability('volley'));
    $('abFocus').addEventListener('click', () => callbacks.ability('focus'));
    document.querySelectorAll('#sandboxPanel [data-summon]').forEach(b => {
      b.addEventListener('click', () => {
        const [s, w] = b.dataset.summon.split(',');
        callbacks.summon(parseInt(s, 10), w);
      });
    });
    document.querySelectorAll('#sandboxPanel [data-break]').forEach(b => {
      b.addEventListener('click', () => callbacks.breakShip(parseInt(b.dataset.break, 10)));
    });
  };

  // ---------- per-frame HUD ----------
  let hudT = 0;
  ui.update = function (dt, status, refs) {
    if (announceTimer > 0) {
      announceTimer -= dt;
      if (announceTimer <= 0) el.announce.classList.remove('on');
    }

    hudT -= dt;
    if (hudT > 0) return;
    hudT = 0.12;

    if (!status) return;
    // bars
    const eF = status.enemyFlagMax ? status.enemyFlagHp / status.enemyFlagMax : 0;
    const aF = status.playerFlagMax ? status.playerFlagHp / status.playerFlagMax : 0;
    const cF = status.cityHp / status.cityMax;
    el.barEnemy.style.transform = `scaleX(${eF})`;
    el.barAlly.style.transform = `scaleX(${aF})`;
    el.barCity.style.transform = `scaleX(${cF})`;
    el.valEnemy.textContent = Math.round(eF * 100) + '%';
    el.valAlly.textContent = Math.round(aF * 100) + '%';
    el.valCity.textContent = Math.round(cF * 100) + '%';

    // counts
    el.ctInt.textContent = status.playerInt;
    el.ctFrig.textContent = status.playerFrig;
    const capN = refs.caps ? refs.caps.ships.filter(s => s.side === 0 && s.state === 'alive').length : 0;
    el.ctCap.textContent = capN;

    // selection highlight
    for (const c of el.cards) {
      const i = parseInt(c.dataset.sel, 10);
      const selected = i === 3 ? status.selected.length === 3 : status.selected.includes(i);
      c.classList.toggle('sel', selected);c.setAttribute('aria-pressed',String(selected));
    }

    // cooldowns
    const lF = status.lanceCd > 0 ? status.lanceCd / 30 : 0;
    const vF = status.volleyCd > 0 ? status.volleyCd / 26 : 0;
    el.cdLance.style.height = (lF * 100) + '%';
    el.cdVolley.style.height = (vF * 100) + '%';
    el.abLance.classList.toggle('ready', status.lanceCd <= 0);
    el.abVolley.classList.toggle('ready', status.volleyCd <= 0);
    el.abLance.setAttribute('aria-disabled',String(status.lanceCd>0));
    el.abVolley.setAttribute('aria-disabled',String(status.volleyCd>0));
    $('timerLance').textContent=status.lanceCd>0?Math.ceil(status.lanceCd)+'s':'READY';
    $('timerVolley').textContent=status.volleyCd>0?Math.ceil(status.volleyCd)+'s':'READY';

    // status line
    const t = Math.floor(status.time);
    const mode = status.mode === 'sandbox' ? 'SANDBOX' : 'BATTLE';
    const speed = (status.speed || 1);
    el.status.innerHTML = `<b>${mode}</b> · ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} · ×${speed.toFixed(1)} speed · enemy strength <b>${status.enemyInt + status.enemyFrig}</b>`;

    // radar
    drawRadar(status, refs);
  };

  function drawRadar(status, refs) {
    const W = 168, H = 168, cx = W / 2, cy = H / 2, R = W / 2 - 4;
    rctx.clearRect(0, 0, W, H);
    rctx.fillStyle = 'rgba(6,12,24,0.85)';
    rctx.beginPath(); rctx.arc(cx, cy, R, 0, Math.PI * 2); rctx.fill();
    rctx.strokeStyle = 'rgba(127,228,255,0.35)'; rctx.lineWidth = 1;
    rctx.stroke();
    // range rings
    rctx.strokeStyle = 'rgba(127,228,255,0.14)';
    for (const f of [0.33, 0.66]) { rctx.beginPath(); rctx.arc(cx, cy, R * f, 0, Math.PI * 2); rctx.stroke(); }
    rctx.beginPath(); rctx.moveTo(cx, cy - R); rctx.lineTo(cx, cy + R); rctx.moveTo(cx - R, cy); rctx.lineTo(cx + R, cy); rctx.stroke();
    // sweep
    const sw = (performance.now() * 0.0011) % (Math.PI * 2);
    const grad = rctx.createConicGradient ? null : null;
    rctx.strokeStyle = 'rgba(127,228,255,0.5)';
    rctx.beginPath(); rctx.moveTo(cx, cy); rctx.lineTo(cx + Math.sin(sw) * R, cy - Math.cos(sw) * R); rctx.stroke();

    const range = 5200;
    const project = (p, out) => {
      // north (−z) is up
      out.x = cx + (p.x - 0) / range * R;
      out.y = cy + (p.z - (-1200)) / range * R;
      return out;
    };
    const pt = { x: 0, y: 0 };

    // city
    const world = refs.world;
    if (world) {
      project(world.WORLD.cityCenter, pt);
      if (pt.x > 4 && pt.x < W - 4 && pt.y > 4 && pt.y < H - 4) {
        rctx.fillStyle = '#ffd98a';
        rctx.fillRect(pt.x - 3, pt.y - 3, 6, 6);
      }
    }
    // units
    const fleets = refs.fleets;
    if (fleets) {
      for (const side of [0, 1]) {
        for (const u of fleets.unitsBySide[side]) {
          if (!u.alive) continue;
          project(u.p, pt);
          if (pt.x < 2 || pt.x > W - 2 || pt.y < 2 || pt.y > H - 2) continue;
          rctx.fillStyle = side === 0 ? 'rgba(120,230,255,0.9)' : 'rgba(255,110,90,0.9)';
          rctx.fillRect(pt.x - 1, pt.y - 1, u.cls === 0 ? 2 : 3, u.cls === 0 ? 2 : 3);
        }
      }
    }
    // capitals
    const caps = refs.caps;
    if (caps) {
      for (const s of caps.ships) {
        if (s.state === 'dead') continue;
        project(s.p, pt);
        if (pt.x < 4 || pt.x > W - 4 || pt.y < 4 || pt.y > H - 4) continue;
        rctx.fillStyle = s.state === 'dying' ? '#ffffff' : (s.side === 0 ? '#4ec6ff' : '#ff5a44');
        rctx.beginPath();
        rctx.arc(pt.x, pt.y, s.flagship ? 5 : 3.5, 0, Math.PI * 2);
        rctx.fill();
        if (s.flagship) { rctx.strokeStyle = 'rgba(255,255,255,0.7)'; rctx.stroke(); }
      }
    }
    // player anchor
    if (fleets) {
      project(fleets.sides[0].anchor, pt);
      rctx.strokeStyle = '#7fe4ff';
      rctx.beginPath(); rctx.arc(pt.x, pt.y, 7, 0, Math.PI * 2); rctx.stroke();
      rctx.beginPath(); rctx.moveTo(pt.x - 10, pt.y); rctx.lineTo(pt.x + 10, pt.y); rctx.moveTo(pt.x, pt.y - 10); rctx.lineTo(pt.x, pt.y + 10); rctx.stroke();
    }
  }

  ui.setPaused = (p) => el.paused.classList.toggle('on', p);

  return ui;
}
