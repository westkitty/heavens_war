import {spawn} from 'node:child_process';import fs from 'node:fs/promises';import {serve} from './serve.mjs';
const root=new URL('../',import.meta.url).pathname,site=await serve(root),dir=root+'quality/final/';await fs.mkdir(dir,{recursive:true});
try{for(const script of ['playtest.mjs','tests/observatory.test.mjs']){
 const output=await new Promise((resolve,reject)=>{let data='';const child=spawn(process.execPath,[script],{cwd:root,env:{...process.env,BASE_URL:site.url,SHOTS_DIR:dir}});child.stdout.on('data',d=>{data+=d;process.stdout.write(d);});child.stderr.on('data',d=>{data+=d;process.stderr.write(d);});child.on('error',reject);child.on('exit',code=>resolve({code,data}));});
 await fs.writeFile(dir+script.split('/').pop()+'.log',output.data);if(output.code)throw Error(script+' failed with '+output.code);
}}finally{await site.close();}
