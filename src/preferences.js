// Small versioned preferences, validated at the trust boundary. No battle-state persistence.
export const DEFAULTS=Object.freeze({volume:.25,motion:'system',quality:'auto',quiet:false});
export const SETTINGS_KEY='heavens.observatory.settings.v1';
export function validateSettings(value){
  const v=value&&typeof value==='object'?value:{};
  return {volume:typeof v.volume==='number'&&Number.isFinite(v.volume)?Math.max(0,Math.min(1,v.volume)):DEFAULTS.volume,
    motion:['system','reduced','full'].includes(v.motion)?v.motion:DEFAULTS.motion,
    quality:['auto','balanced','low'].includes(v.quality)?v.quality:DEFAULTS.quality,
    quiet:typeof v.quiet==='boolean'?v.quiet:DEFAULTS.quiet};
}
export function createPreferences(storage){
  let current={...DEFAULTS},available=true;
  let raw;
  try{raw=storage?.getItem(SETTINGS_KEY);}catch{available=false;}
  if(raw){try{const saved=JSON.parse(raw);current=validateSettings(saved?.version===1?saved.values:null);}catch{/* Malformed settings reset safely; storage itself may still work. */}}
  return {get value(){return {...current};},get available(){return available;},
    update(patch){current=validateSettings({...current,...patch});try{storage?.setItem(SETTINGS_KEY,JSON.stringify({version:1,values:current}));}catch{available=false;}return {...current};}};
}
export function browserPreferences(){let storage;try{storage=window.localStorage;}catch{storage={getItem(){throw Error('Storage denied');}};}return createPreferences(storage);}
