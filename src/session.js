// Session settings and controls have one owner. Combat/input dispatch remains in main.
export function createSession({audio,cam,renderer,composer,bloom,preferences,ui}){
  const media=window.matchMedia('(prefers-reduced-motion: reduce)');
  let targetDPR=1,adaptiveDPR=1,frames=0,ema=1/60;
  const controls=document.createElement('label');controls.id='soundControls';
  controls.innerHTML='<span>MASTER <output id="volumeReadout"></output></span><input id="masterVolume" type="range" min="0" max="100" aria-label="Master volume">';
  document.getElementById('app').appendChild(controls);
  const range=controls.querySelector('input'),readout=controls.querySelector('output');
  function apply(patch={}){
    const s=preferences.update(patch);audio.setVolume(s.volume);
    cam.reducedMotion=s.motion==='reduced'||(s.motion==='system'&&media.matches);
    document.body.classList.toggle('quiet-instruments',s.quiet);document.body.classList.toggle('reduced-motion',cam.reducedMotion);
    const dpr=s.quality==='low'?.75:s.quality==='balanced'?1:Math.min(devicePixelRatio||1,1.75);
    if(dpr!==targetDPR||patch.quality){targetDPR=dpr;adaptiveDPR=dpr;renderer.setPixelRatio(dpr);composer.setPixelRatio(dpr);frames=0;ema=1/60;}
    bloom.enabled=s.quality!=='low';
    range.value=String(Math.round(s.volume*100));readout.textContent=range.value+'%';return s;
  }
  // Initial load is already validated. Writing also repairs malformed/outdated saved settings.
  apply();range.addEventListener('input',e=>apply({volume:Number(e.target.value)/100}));
  media.addEventListener('change',()=>{if(preferences.value.motion==='system')apply();});
  for(const card of document.querySelectorAll('.card')){
    card.tabIndex=0;card.setAttribute('role','button');
    card.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();card.click();}});
  }
  const tools=document.createElement('div');tools.id='viewTools';
  for(const [label,key] of [['Ground / Fleet','g'],['Director','c'],['Flagship','4'],['Formation','f'],['Pause','p']]){
    const button=document.createElement('button');button.textContent=label;button.title=label+' ['+key.toUpperCase()+']';
    button.addEventListener('click',()=>{window.dispatchEvent(new KeyboardEvent('keydown',{key}));window.dispatchEvent(new KeyboardEvent('keyup',{key}));});tools.appendChild(button);
  }document.getElementById('hud').appendChild(tools);
  const toggle=document.createElement('button');toggle.id='stagingToggle';toggle.textContent='SANDBOX STAGING +';toggle.setAttribute('aria-expanded','false');
  toggle.addEventListener('click',()=>{const expanded=document.getElementById('sandboxPanel').classList.toggle('expanded');toggle.setAttribute('aria-expanded',String(expanded));toggle.textContent='SANDBOX STAGING '+(expanded?'−':'+');});document.getElementById('sandboxPanel').prepend(toggle);
  return {apply,updateQuality(elapsed){
    if(preferences.value.quality!=='auto'||document.hidden||elapsed<=0||elapsed>1)return;
    ema+=(elapsed-ema)*.025;frames++;
    if(frames>180&&ema>.028&&adaptiveDPR>.85){adaptiveDPR=Math.max(.85,adaptiveDPR-.2);renderer.setPixelRatio(adaptiveDPR);composer.setPixelRatio(adaptiveDPR);frames=0;}
  },get quality(){return {setting:preferences.value.quality,pixelRatio:renderer.getPixelRatio(),bloom:bloom.enabled};}};
}
