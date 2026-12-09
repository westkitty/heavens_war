import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const page=await browser.newPage({viewport:{width:1280,height:720}});page.setDefaultTimeout(120000);const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
await page.goto('http://localhost:8765');await page.waitForFunction('window.__gameReady');await page.click('#btnSandbox');
console.log(await page.evaluate(()=>{__game.setPaused(true);const s=__game.refs.caps.ships.find(s=>s.side===0);__game.debugView({x:s.p.x+440,y:s.p.y+280,z:s.p.z+530},{x:s.p.x,y:s.p.y,z:s.p.z},48);for(let i=0;i<120;i++)__game.refs.cam.update(.05,__game.refs.fx,__game.refs.battle);return {ship:s.p,visible:s.group.visible,cam:__game.refs.camera.position,look:__game.refs.cam.look,debug:__game.refs.cam.debug};}));
await page.waitForTimeout(1500);await page.screenshot({path:'shots/finish-flagship.png',timeout:120000});
await page.evaluate(()=>{__game.debugView(null);__game.cameraMode('command');});await page.setViewportSize({width:390,height:844});await page.waitForTimeout(2500);await page.screenshot({path:'shots/finish-mobile.png',timeout:120000});
// Touch-equivalent buttons: no synthetic mechanics, the same production input route.
await page.getByRole('button',{name:'Ground / Fleet',exact:true}).click();
const mode=await page.evaluate(()=>__game.refs.cam.mode);if(mode!=='observatory')errors.push('touch ground mode failed: '+mode);
console.log(JSON.stringify({errors,mobileCamera:mode,render:await page.evaluate(()=>({calls:__game.refs.renderer.info.render.calls,triangles:__game.refs.renderer.info.render.triangles,dpr:__game.refs.renderer.getPixelRatio()}))},null,2));await browser.close();if(errors.length)process.exit(1);
