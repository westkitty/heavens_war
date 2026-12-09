// The instrument exposes live simulation evidence; it never predicts a hit or fabricates lore.
import * as THREE from 'three';
import {sectorAt} from './record.js';

const clockLabel=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
export function createObservatory({scene,world,battle,cam,preferences,onSettings,onModal}){
  const record=battle.record, hud=document.getElementById('hud');
  const instrument=document.createElement('section');instrument.id='observatoryInstrument';instrument.setAttribute('aria-label','Observatory live instrument');
  instrument.innerHTML=`<button id="instrumentDisclosure" class="instrumentHeader" aria-expanded="true"><span class="signalDot" aria-hidden="true"></span><span>OBSERVATORY / LIVE</span><span class="instrumentCode" id="cityReadout">100%</span></button>
    <div class="instrumentSummary"><strong id="gridHeadline">The lights below are still on.</strong><span id="gridCaption">Six infrastructure sectors · measured signal</span></div>
    <div id="sectorStrip" aria-label="City sectors"></div>
    <div class="instrumentActions"><button id="observeCity">City below <kbd>5</kbd></button><button id="returnFleet">Fleet above <kbd>ESC</kbd></button></div>
    <button id="recordToggle" aria-expanded="false" aria-controls="watchRecord">Watch record <span id="recordCount">0</span><span aria-hidden="true">+</span></button>
    <div id="watchRecord" hidden><p class="recordDisclaimer">Live observations, not a replay. Select a located record to inspect its recorded position. Combat continues.</p><ol id="recordEntries"></ol></div>`;
  hud.appendChild(instrument);
  const compact=window.matchMedia('(max-width:760px)'),disclosure=instrument.querySelector('#instrumentDisclosure');
  function expandInstrument(expanded){instrument.classList.toggle('expanded',expanded);disclosure.setAttribute('aria-expanded',String(expanded));}
  expandInstrument(!compact.matches);compact.addEventListener('change',e=>expandInstrument(!e.matches));
  disclosure.addEventListener('click',()=>{if(compact.matches)expandInstrument(!instrument.classList.contains('expanded'));});
  const strip=instrument.querySelector('#sectorStrip'),sectorButtons=[];
  record.sectors.forEach((sector,i)=>{const b=document.createElement('button');b.className='sectorSignal';b.dataset.sector=i;b.innerHTML=`<i aria-hidden="true"></i><span>${String(i+1).padStart(2,'0')}</span>`;b.addEventListener('click',()=>inspectSector(i));strip.appendChild(b);sectorButtons.push(b);});
  const cityButton=instrument.querySelector('#observeCity');
  cityButton.addEventListener('click',()=>inspectCity());instrument.querySelector('#returnFleet').addEventListener('click',()=>cam.setMode('command'));
  const toggle=instrument.querySelector('#recordToggle'),journal=instrument.querySelector('#watchRecord');
  function toggleRecord(){expandInstrument(true);journal.hidden=!journal.hidden;toggle.setAttribute('aria-expanded',String(!journal.hidden));}
  toggle.addEventListener('click',toggleRecord);

  // A single contextual manual/settings dialog replaces reliance on remembered title-screen controls.
  const dialog=document.createElement('dialog');dialog.id='fieldManual';dialog.setAttribute('aria-labelledby','manualTitle');
  dialog.innerHTML=`<form method="dialog"><header><div><span class="eyebrow">OBSERVATORY / OPERATING BRIEF</span><h2 id="manualTitle">Hold the sky. Keep the lights on.</h2></div><button class="closeManual" aria-label="Close field manual">×</button></header></form>
    <p class="manualLead">Break <b>THE ADVERSARY</b> while ISS ASHERAH and the city survive. A destroyed capital can still fall on what you are protecting.</p>
    <div class="briefGrid"><article><span>01 / COMMAND</span><h3>Drag to look. Click to order.</h3><p>Select a wing with 1–3, or A for all. F changes formation. Frigates focus on the hostile flagship with T.</p></article><article><span>02 / ENGAGE</span><h3>Fight, then watch where it falls.</h3><p>R fires the orbital lance. V orders a broadside when frigates have targets. Abilities use their existing cooldowns.</p></article><article><span>03 / OBSERVE</span><h3>The city is not a percentage.</h3><p>5 inspects the city. Select a sector to follow its signal. Measured wreckage damage dims that part of the skyline. G returns to ground/fleet; C directs the camera; 4 follows your flagship.</p></article><article><span>04 / RECOVER</span><h3>Return to command at any time.</h3><p>Escape leaves a cinematic or city view. P pauses, M mutes, +/− changes battle speed. H hides instruments; O opens the watch record. This brief pauses combat while open.</p></article></div>
    <fieldset><legend>Station preferences</legend><label>Graphics<select id="graphicsQuality"><option value="auto">Automatic · adaptive resolution</option><option value="balanced">Balanced · fixed 1× resolution</option><option value="low">Low · reduced resolution, no bloom</option></select></label><label>Motion<select id="motionPreference"><option value="system">Follow system preference</option><option value="reduced">Reduced shake and camera drift</option><option value="full">Full camera motion</option></select></label><p id="settingsStatus"></p></fieldset>
    <p class="manualFoot">No puzzles. No required archive reading. Observation never substitutes for direct fleet command.</p>`;
  document.getElementById('app').appendChild(dialog);
  let previousFocus=null;
  function openManual(){if(dialog.open)return;previousFocus=document.activeElement;onModal(true);dialog.showModal();dialog.querySelector('.closeManual').focus();}
  dialog.addEventListener('close',()=>{onModal(false);previousFocus?.focus?.();});
  dialog.querySelector('#graphicsQuality').value=preferences.value.quality;
  dialog.querySelector('#motionPreference').value=preferences.value.motion;
  for(const [id,key] of [['graphicsQuality','quality'],['motionPreference','motion']])dialog.querySelector('#'+id).addEventListener('change',e=>onSettings({[key]:e.target.value}));
  function updateStorageStatus(){dialog.querySelector('#settingsStatus').textContent=preferences.available?'Preferences are remembered on this browser. Battle progress is not saved.':'Browser storage unavailable. Preferences apply for this visit only.';}
  updateStorageStatus();
  const stationTools=document.createElement('div');stationTools.id='stationTools';stationTools.innerHTML='<button id="openManual">Field manual <kbd>?</kbd></button><button id="quietView">Hide instruments <kbd>H</kbd></button>';
  hud.appendChild(stationTools);stationTools.querySelector('#openManual').addEventListener('click',openManual);
  stationTools.querySelector('#quietView').addEventListener('click',()=>onSettings({quiet:!preferences.value.quiet}));
  const restore=document.createElement('button');restore.id='restoreInstruments';restore.textContent='Show instruments / H';hud.appendChild(restore);restore.addEventListener('click',()=>onSettings({quiet:false}));

  function inspectCity(){cam.survey({x:1050,y:650,z:-450},{x:0,y:120,z:-1500},52);}
  function inspectSector(index){const s=record.sectors[index];cam.survey({x:s.x+680,y:460,z:s.z+760},{x:s.x,y:65,z:s.z},50);}

  // Sector circuits: one mesh per sector, static geometry, colour is live infrastructure state.
  const circuits=[];
  for(let i=0;i<6;i++){
    const a=Math.PI/2-i*Math.PI/3-Math.PI/6;
    const ring=new THREE.Mesh(new THREE.RingGeometry(622,625,20,1,a,Math.PI/3-.035),new THREE.MeshBasicMaterial({color:0x7499a2,transparent:true,opacity:.35,side:THREE.DoubleSide,depthWrite:false}));
    ring.rotation.x=-Math.PI/2;ring.position.copy(world.WORLD.cityCenter);ring.position.y=1.5;scene.add(ring);circuits.push(ring);
  }
  // Six reusable scorch/ember patches, rooted in measured impact locations. No accumulating decals.
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;const ctx=canvas.getContext('2d');
  const gradient=ctx.createRadialGradient(64,64,0,64,64,64);gradient.addColorStop(0,'rgba(255,150,45,.8)');gradient.addColorStop(.15,'rgba(150,49,12,.45)');gradient.addColorStop(.4,'rgba(10,6,6,.6)');gradient.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  const patches=record.sectors.map(()=>{const mesh=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,opacity:0,side:THREE.DoubleSide}));mesh.rotation.x=-Math.PI/2;mesh.visible=false;scene.add(mesh);return mesh;});
  // Observatory's own physical instrument: brass azimuth marks and sighting arms give intimate scale.
  const brass=new THREE.MeshStandardMaterial({color:0xa18a63,metalness:.6,roughness:.45});
  const ticks=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),brass,72),dummy=new THREE.Object3D();
  for(let i=0;i<72;i++){const a=i/72*Math.PI*2;dummy.position.set(Math.sin(a)*57,28,Math.cos(a)*57);dummy.rotation.set(0,a,0);dummy.scale.set(.4,.5,i%6===0?5:2);dummy.updateMatrix();ticks.setMatrixAt(i,dummy.matrix);}world.observatory.add(ticks);
  for(const sign of [-1,1]){const arm=new THREE.Mesh(new THREE.BoxGeometry(1.6,34,1.6),brass);arm.position.set(sign*36,29,25);world.observatory.add(arm);}

  const inst=world.cityBuildings,matrix=new THREE.Matrix4(),pos=new THREE.Vector3(),color=new THREE.Color();
  const sectorIndices=Array.from({length:6},()=>[]);
  for(let i=0;i<inst.count;i++){inst.getMatrixAt(i,matrix);pos.setFromMatrixPosition(matrix).add(world.WORLD.cityCenter);sectorIndices[sectorAt(pos.x,pos.z)].push(i);}
  let lastVersion=-1,lastDomVersion=-1,lastPhase='',lastUpdate=0,lastEventID=-1;
  function updateVisuals(time){
    if(lastVersion!==record.version){lastVersion=record.version;
      record.sectors.forEach((s,index)=>{const integrity=Math.max(0,s.hp/s.max),level=.055+integrity*.945;
        for(const i of sectorIndices[index]){const tint=world.cityBaseCols[i]||1;color.setRGB(level*tint,level*tint,level*tint*(integrity>.5?1.05:.8));inst.setColorAt(i,color);}
        circuits[index].material.color.setHex(integrity>.75?0x7ca8b4:integrity>.25?0xcca363:0xd56a45);
        circuits[index].material.opacity=.12+integrity*.20;
        const patch=patches[index],location=s.lastImpact;patch.visible=!!location&&integrity<.98;
        if(location){patch.position.set(location.x,world.heightAt(location.x,location.z)+2,location.z);patch.scale.setScalar(45+(1-integrity)*120);patch.material.opacity=.8;}
      });inst.instanceColor.needsUpdate=true;
    }
    // The beacon energy is tied to actual remaining city infrastructure, not ambient decoration.
    const fraction=record.total()/battle.cityMax;world.cityGlow.material.opacity=.12+fraction*.88;
    world.city.traverse(o=>{if(o.userData.blink!==undefined){const i=sectorAt(o.position.x+world.WORLD.cityCenter.x,o.position.z+world.WORLD.cityCenter.z),f=record.sectors[i].hp/record.sectors[i].max;o.material.opacity*=f;}});
  }
  function updateUI(dt){
    if(!battle.mode)return;lastUpdate-=dt;if(lastUpdate>0)return;lastUpdate=.2;
    if(lastDomVersion===record.version&&lastPhase===battle.phase)return;lastDomVersion=record.version;lastPhase=battle.phase;
    const fraction=battle.cityHp/battle.cityMax;
    instrument.querySelector('#cityReadout').textContent=Math.round(fraction*100)+'%';
    instrument.querySelector('#gridHeadline').textContent=fraction>.99?'The lights below are still on.':fraction>.5?'Some of the lights are going out.':fraction>0?'The city is losing its signal.':'No infrastructure signal remains.';
    instrument.querySelector('#gridCaption').textContent=record.impactCount?`${record.impactCount} ground impacts measured · ${record.impactDamage.toFixed(0)} integrity lost to wreckage`:'Six infrastructure sectors · no wreckage impacts measured';
    record.sectors.forEach((s,i)=>{const integrity=Math.max(0,s.hp/s.max);sectorButtons[i].style.setProperty('--signal',integrity);sectorButtons[i].dataset.state=integrity>.75?'stable':integrity>.25?'damaged':'critical';sectorButtons[i].title=`${s.name}: ${Math.round(integrity*100)}% integrity. Inspect sector.`;sectorButtons[i].setAttribute('aria-label',sectorButtons[i].title);});
    if(lastEventID!==(record.events[0]?.id||0)){
    lastEventID=record.events[0]?.id||0;
    const list=instrument.querySelector('#recordEntries'),focusID=document.activeElement?.dataset?.event;
    list.replaceChildren();for(const event of record.events.slice(0,12)){
      const li=document.createElement('li'),entry=document.createElement(event.position?'button':'article');entry.className='recordEntry';entry.dataset.event=event.id;
      const time=document.createElement('time');time.textContent=clockLabel(event.time);const title=document.createElement('strong');title.textContent=event.title;const detail=document.createElement('span');detail.textContent=event.detail;entry.append(time,title,detail);
      if(event.position)entry.addEventListener('click',()=>{const p=event.position;cam.survey({x:p.x+850,y:Math.max(440,p.y+420),z:p.z+1000},{x:p.x,y:Math.max(40,p.y),z:p.z},50);});
      li.appendChild(entry);list.appendChild(li);
    }if(focusID)list.querySelector(`[data-event="${focusID}"]`)?.focus({preventScroll:true});
    }
    instrument.querySelector('#recordCount').textContent=record.events.length;updateStorageStatus();
  }
  return {updateVisuals,updateUI,inspectCity,inspectSector,toggleRecord,openManual,get modalOpen(){return dialog.open;},settingsChanged:updateStorageStatus};
}
