import {build,root,identity} from './build.mjs';import {serve} from './serve.mjs';import {chromium} from 'playwright';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import assert from 'node:assert/strict';import crypto from 'node:crypto';
const temporary=await fs.mkdtemp(path.join(os.tmpdir(),'heavens-release-'));let site,browser;
try{
 const built=await build(temporary),fresh=await identity();assert.equal(built.revision,fresh.revision);
 for(const [file,hash]of Object.entries(built.hashes))assert.equal(crypto.createHash('sha256').update(await fs.readFile(path.join(temporary,file))).digest('hex'),hash);
 site=await serve(temporary);browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});const page=await browser.newPage({viewport:{width:1000,height:700}}),errors=[],requests=[];
 page.setDefaultTimeout(120000);page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.route('**/*',route=>{requests.push(route.request().url());if(!route.request().url().startsWith(site.url))return route.abort();return route.continue();});
 await page.goto(site.url);await page.waitForFunction('window.__gameReady');await page.click('#btnBattle');
 assert.equal(await page.evaluate(()=>__game.phase),'running');assert.ok(await page.evaluate(()=>__game.status().playerInt>=80));assert.equal(await page.evaluate(()=>__game.refs.audio.volume),.25);
 assert.deepEqual(errors,[]);assert.ok(requests.every(url=>url.startsWith(site.url)));
 const report={revision:'sha256:'+built.revision,files:Object.keys(built.hashes).length,network:'local origin only',smoke:'PASS',browserErrors:errors};
 await fs.mkdir(path.join(root,'quality/final'),{recursive:true});await fs.writeFile(path.join(root,'quality/final/release-check.json'),JSON.stringify(report,null,2));console.log(report);
}finally{await browser?.close();await site?.close();await fs.rm(temporary,{recursive:true,force:true});}
