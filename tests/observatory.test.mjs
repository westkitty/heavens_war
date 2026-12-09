import {chromium} from 'playwright';import assert from 'node:assert/strict';import fs from 'node:fs';
const base=process.env.BASE_URL||'http://localhost:8765/',shots=process.env.SHOTS_DIR||new URL('../quality/final/',import.meta.url).pathname;fs.mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const context=await browser.newContext({viewport:{width:1280,height:800}}),page=await context.newPage();page.setDefaultTimeout(120000);
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
const log=(label,value)=>console.log('[observatory]',label,value??'');
const snap=async name=>{await page.screenshot({path:shots+'/'+name+'.png',timeout:120000});};
try{
 await page.goto(base);await page.waitForFunction('window.__gameReady');await page.click('#btnBattle');
 await page.evaluate(()=>__game.setPaused(true));
 assert.equal(await page.evaluate(()=>__game.refs.audio.volume),.25);
 const station=await page.evaluate(()=>{const g=__game.refs;g.cam.setMode('observatory');for(let i=0;i<120;i++)g.cam.update(.05,g.fx,g.battle);return {base:g.world.observatory.position.y,ground:g.world.heightAt(0,620),camera:g.camera.position.y,cameraGround:g.world.heightAt(g.camera.position.x,g.camera.position.z)};});
 assert.ok(station.base>=station.ground);assert.ok(station.camera>station.cameraGround+50);log('physical station and ground camera clear the generated terrain',station);
 await snap('uplift-ground-station');
 await page.locator('#masterVolume').fill('37');await page.locator('#masterVolume').focus();await page.keyboard.press('p');
 assert.equal(await page.locator('#paused').evaluate(el=>el.classList.contains('on')),true,'range must own hotkeys');
 await page.reload();await page.waitForFunction('window.__gameReady');assert.equal(await page.locator('#masterVolume').inputValue(),'37');
 await page.click('#btnBattle');await page.evaluate(()=>{__game.setPaused(true);document.getElementById('paused').style.opacity='0';});
 await page.locator('#openManual').click();assert.equal(await page.locator('#fieldManual').evaluate(e=>e.open),true);
 await page.locator('#graphicsQuality').selectOption('low');await page.locator('#motionPreference').selectOption('reduced');
 const settings=await page.evaluate(()=>({quality:__game.refs.session.quality,motion:__game.refs.cam.reducedMotion}));
 assert.equal(settings.quality.pixelRatio,.75);assert.equal(settings.quality.bloom,false);assert.equal(settings.motion,true);
 await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.getElementById('fieldManual').open&&document.getElementById('paused').classList.contains('on'));
 log('preferences persisted; range ownership and modal/pause restoration verified',settings);
 // An actual falling chunk must reach the production onImpact handler, then the sector record.
 await page.evaluate(()=>__game.refs.session.apply({quality:'balanced'}));
 const impact=await page.evaluate(()=>{
   const g=__game,world=g.refs.world,p=world.WORLD.cityCenter.clone().set(0,100,-1850),v=p.clone().set(0,-40,0);
   g.refs.fx.debrisBurst(p,v,1,{jitter:0,spread:0,size:5,grav:20,life:20});g.stepSim(6);
   return {count:g.refs.battle.record.impactCount,hp:g.refs.battle.cityHp,sum:g.refs.battle.record.total(),sectors:g.refs.battle.record.sectors.map(s=>s.hp/s.max)};
 });
 assert.ok(impact.count>0,'actual chunk reached ground');assert.ok(impact.hp<1000);assert.ok(Math.abs(impact.hp-impact.sum)<1e-7);assert.ok(impact.sectors[0]<1);assert.equal(impact.sectors[3],1);
 log('physics -> ground collision -> localized evidence',impact);
 // Render a before/after at the same camera; extra measured impacts exercise the same production path.
 await page.locator('#observeCity').click();
 await page.evaluate(()=>{const g=__game.refs;for(let i=0;i<100;i++)g.cam.update(.05,g.fx,g.battle);});await snap('uplift-city-before');
 const result=await page.evaluate(()=>{
   const g=__game,b=g.refs.battle,fx=g.refs.fx,p=g.refs.world.WORLD.cityCenter.clone().set(0,0,-1850);
   const before=b.cityHp;fx.onImpact(p.clone().setX(7000),false,8);const outside=b.cityHp;
   for(let i=0;i<85;i++)fx.onImpact(p,false,5);
   g.stepSim(.05);const indices=g.refs.observatory;const c=g.refs.world.cityBuildings.instanceColor.array;
   return {before,outside,hp:b.cityHp,sum:b.record.total(),sectors:b.record.sectors.map(s=>s.hp/s.max),colorMin:Math.min(...c),colorMax:Math.max(...c),events:b.record.events.map(e=>e.type)};
 });
 assert.equal(result.before,result.outside);assert.ok(Math.abs(result.hp-result.sum)<1e-7);assert.equal(result.sectors[0],0);assert.equal(result.sectors[3],1);assert.ok(result.colorMin<.1);assert.ok(result.colorMax>.8);assert.ok(result.events.includes('grid'));
 await page.waitForFunction(()=>document.getElementById('gridHeadline').textContent.includes('going out'));await page.evaluate(()=>new Promise(requestAnimationFrame));await snap('uplift-city-after');
 await page.locator('#recordToggle').click();await page.waitForTimeout(700);assert.ok(await page.locator('#recordEntries .recordEntry').count()>1);
 await snap('uplift-watch-record');await page.locator('#recordEntries button').first().click();assert.equal(await page.evaluate(()=>__game.refs.cam.mode),'survey');
 await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>__game.refs.cam.mode),'command');
 await page.evaluate(()=>{__game.refs.audio.mute(true);__game.refs.audio.mute(false);});assert.ok(Math.abs(await page.evaluate(()=>__game.refs.audio.outputLevel())-.37)<.01);
 await page.locator('#quietView').click();assert.equal(await page.locator('#restoreInstruments').isVisible(),true);await snap('uplift-quiet');await page.locator('#restoreInstruments').click();
 log('localized loss, visible blackout, live record, inspection/return and quiet mode verified',result);
 // Timed city destruction belongs to the current simulation, not to a discarded engagement.
 const restart=await page.evaluate(()=>{const g=__game;g.start('battle');g.refs.battle.damageCity(1000);g.stepSim(.05);const queued=g.refs.battle.pendingEffectCount();g.start('battle');g.setPaused(true);return {queued,remaining:g.refs.battle.pendingEffectCount(),hp:g.refs.battle.cityHp};});
 assert.ok(restart.queued>0);assert.equal(restart.remaining,0);assert.equal(restart.hp,1000);await page.waitForTimeout(1100);assert.equal(await page.evaluate(()=>__game.refs.battle.pendingEffectCount()),0);
 log('restart clears scheduled effects',restart);
 // Verify real resource release after the audio source ends.
 await page.evaluate(()=>{__game.refs.audio.explosion(__game.refs.world.WORLD.cityCenter,1);});await page.waitForTimeout(3500);
 assert.equal(await page.evaluate(()=>__game.refs.audio.stats().activeVoices),0);
 // Terrain collision sampling is O(1) and should match actual mesh vertices.
 const terrain=await page.evaluate(()=>{const w=__game.refs.world,p=w.terrain.geometry.attributes.position;let maxError=0;for(let i=0;i<p.count;i+=127)maxError=Math.max(maxError,Math.abs(w.heightAt(p.getX(i),p.getZ(i))-p.getY(i)));const time=(fn)=>{const start=performance.now();let sink=0;for(let i=0;i<10000;i++)sink+=fn((i%100)*27-1300,-2500+Math.floor(i/100)*19);return {ms:performance.now()-start,sink};};return {maxError,sampled:time(w.heightAt),analytic:time(w.analyticHeightAt)};});
 assert.ok(terrain.maxError<.01);log('terrain actual-vertex agreement and measured CPU timings (software runtime, not FPS)',terrain);
 // Pixel-level proof: the production building material must darken emissive windows, not just diffuse walls.
 const emission=await page.evaluate(async()=>{
   const THREE=await import('three'),g=__game.refs,renderer=g.renderer,scene=new THREE.Scene();
   const mesh=new THREE.InstancedMesh(g.world.cityBuildings.geometry,g.world.cityBuildings.material,1);mesh.setMatrixAt(0,new THREE.Matrix4());mesh.frustumCulled=false;scene.add(mesh);scene.add(new THREE.AmbientLight(0xffffff,.1));
   const camera=new THREE.PerspectiveCamera(45,1,.1,10);camera.position.set(1.7,1.1,2);camera.lookAt(0,.5,0);camera.updateMatrixWorld();
   const target=new THREE.WebGLRenderTarget(48,48),pixels=new Uint8Array(48*48*4);
   const sample=level=>{mesh.setColorAt(0,new THREE.Color(level,level,level));mesh.instanceColor.needsUpdate=true;renderer.setRenderTarget(target);renderer.render(scene,camera);renderer.readRenderTargetPixels(target,0,0,48,48,pixels);let sum=0;for(let i=0;i<pixels.length;i+=4)sum+=pixels[i]+pixels[i+1]+pixels[i+2];return sum;};
   const lit=sample(1),dark=sample(.05);renderer.setRenderTarget(null);target.dispose();mesh.dispose();return {lit,dark,ratio:dark/lit};
 });assert.ok(emission.lit>0);assert.ok(emission.ratio<.15,'sector blackout must reduce actual emitted pixels');log('production emissive material pixel test',emission);
 // Responsive layout and native-dialog keyboard focus at the supported widths.
 for(const width of [768,390]){
   await page.setViewportSize({width,height:844});await page.waitForTimeout(800);await snap('uplift-'+width);
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);assert.equal(overflow,false);
   const overlap=await page.evaluate(()=>{const a=document.querySelector('#commandBar .card').getBoundingClientRect(),b=document.getElementById('radarWrap').getBoundingClientRect();return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;});assert.equal(overlap,false,'command cards must not hide beneath radar');
   await page.locator('#openManual').click();assert.equal(await page.locator('#fieldManual').evaluate(e=>e.contains(document.activeElement)),true);await snap('uplift-manual-'+width);await page.keyboard.press('Escape');
 }
 // A real WebGL context interruption must produce an actionable recovery state, not a hung canvas.
 await page.evaluate(()=>__game.refs.session.apply({quality:'low'}));
 const extension=await page.evaluate(()=>{const ext=__game.refs.renderer.getContext().getExtension('WEBGL_lose_context');if(!ext)return false;ext.loseContext();return true;});
 if(extension){await page.waitForFunction(()=>!document.getElementById('runtimeRecovery').hidden);assert.ok((await page.locator('#recoveryMessage').textContent()).includes('paused'));await snap('uplift-recovery');}else throw Error('Context-loss proof unavailable');
 await page.reload();await page.waitForFunction('window.__gameReady');assert.equal(await page.locator('#masterVolume').inputValue(),'37');assert.equal(await page.evaluate(()=>__game.refs.session.quality.bloom),false);
 log('WebGL context recovery UI and retained settings verified');
 // Boot failure is tested in a separate real browser page with WebGL deliberately unavailable.
 const unavailable=await context.newPage();unavailable.setDefaultTimeout(120000);await unavailable.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return String(type).includes('webgl')?null:original.call(this,type,...args);};});await unavailable.goto(base);await unavailable.waitForSelector('#runtimeRecovery:not([hidden])');assert.ok((await unavailable.locator('#recoveryMessage').textContent()).includes('WebGL'));await unavailable.close();
 assert.deepEqual(errors,[]);log('PASS', 'No browser errors. All new production paths verified.');
}finally{await browser.close();}
