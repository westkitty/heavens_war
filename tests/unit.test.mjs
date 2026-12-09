import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRecord,sectorAt} from '../src/record.js';
import {createTerrainSampler} from '../src/terrain-sampling.js';
import {createPreferences,validateSettings,SETTINGS_KEY} from '../src/preferences.js';

test('sector directions and boundary wrap are stable',()=>{
  assert.equal(sectorAt(0,-1900),0);assert.equal(sectorAt(350,-1700),1);assert.equal(sectorAt(350,-1300),2);
  assert.equal(sectorAt(0,-1100),3);assert.equal(sectorAt(-350,-1300),4);assert.equal(sectorAt(-350,-1700),5);
});
test('measured wreckage removes infrastructure only in its first sector, with conserved overflow',()=>{
  const r=createRecord(),max=1000/6;
  assert.equal(r.damage(20,{x:0,z:-1850},'wreckage',4),20);
  assert.ok(Math.abs(r.sectors[0].hp-(max-20))<1e-9);assert.equal(r.sectors[1].hp,max);
  assert.equal(r.sectors[0].lastImpact.z,-1850);assert.equal(r.impactCount,1);assert.equal(r.impactDamage,20);
  r.damage(200,{x:0,z:-1850},'wreckage',5);assert.equal(r.sectors[0].hp,0);
  assert.ok(r.sectors[1].hp<max);assert.ok(Math.abs(r.total()-780)<1e-8);
  assert.ok(Math.abs(r.damage(1e6,{x:0,z:-1850},'wreckage')-780)<1e-8);assert.equal(r.total(),0);assert.equal(r.damage(20,null,'bombardment'),0);
});
test('unlocated bombardment is distributed, malformed damage rejected and journal bounded/reset',()=>{
  const r=createRecord({limit:8});r.damage(60,null,'bombardment',1);
  r.sectors.forEach(s=>assert.ok(Math.abs(s.hp-(1000/6-10))<1e-9));
  const before=r.total();for(const n of [NaN,Infinity,-1,0])assert.equal(r.damage(n,null,'wreckage'),0);assert.equal(r.total(),before);
  for(let i=0;i<100;i++)r.add('signal','x','y',i);assert.equal(r.events.length,8);assert.equal(r.events[0].time,99);
  r.reset();assert.ok(Math.abs(r.total()-1000)<1e-8);assert.equal(r.events.length,0);assert.equal(r.impactCount,0);
});
test('triangle sampler matches known planes, triangle diagonal and clamps bounds',()=>{
  const sample=createTerrainSampler(new Float32Array([0,10,20,40]),1,2);
  assert.equal(sample(-1,-1),0);assert.ok(Math.abs(sample(1,1)-40)<1e-6);
  assert.equal(sample(-.5,-.5),7.5);assert.equal(sample(.5,.5),27.5);assert.equal(sample(0,0),15);
  assert.ok(Number.isFinite(sample(-1e9,1e9)));
});
test('preferences default to quarter mix, round-trip, clamp and reject unsupported schema',()=>{
  const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
  let p=createPreferences(storage);assert.equal(p.value.volume,.25);
  p.update({volume:.4,quality:'low',motion:'reduced',quiet:true});p=createPreferences(storage);
  assert.deepEqual(p.value,{volume:.4,quality:'low',motion:'reduced',quiet:true});
  assert.equal(validateSettings({volume:9}).volume,1);assert.equal(validateSettings({volume:NaN}).volume,.25);
  storage.setItem(SETTINGS_KEY,'corrupt');assert.equal(createPreferences(storage).value.volume,.25);
  storage.setItem(SETTINGS_KEY,JSON.stringify({version:99,values:{volume:1}}));assert.equal(createPreferences(storage).value.volume,.25);
});
test('denied/quota storage applies session settings without throwing',()=>{
  const p=createPreferences({getItem(){throw Error('denied');},setItem(){throw Error('quota');}});
  assert.equal(p.available,false);assert.equal(p.update({volume:.33}).volume,.33);
});
