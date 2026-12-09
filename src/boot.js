// Import/renderer errors must never leave an unresponsive title screen.
const recovery=document.getElementById('runtimeRecovery');
const text=document.getElementById('recoveryMessage');
window.addEventListener('heavens:context-lost',()=>{
  recovery.hidden=false;text.textContent='The graphics context was interrupted. Combat is paused. Reloading starts a new engagement; your station preferences are preserved.';
});
document.getElementById('reloadRenderer').addEventListener('click',()=>location.reload());
try{await import('./main.js');}
catch(error){
  console.error('Observatory initialization failed:',error);
  document.getElementById('titleScreen')?.classList.add('hidden');
  recovery.hidden=false;
  text.textContent='The observatory could not initialize its local renderer. Enable WebGL/hardware acceleration and reload. If loading a downloaded copy, serve the extracted folder over HTTP; file:// is not supported.';
}
