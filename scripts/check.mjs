import fs from 'node:fs';import path from 'node:path';import {spawnSync} from 'node:child_process';
const root=new URL('../',import.meta.url).pathname,files=[];
function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())walk(p);else if(/\.(js|mjs)$/.test(p))files.push(p);}}
for(const dir of ['src','scripts','tests'])walk(path.join(root,dir));
let failures=0;
for(const file of files){const r=spawnSync(process.execPath,['--check',file],{encoding:'utf8'});if(r.status){console.error(r.stderr);failures++;}}
for(const file of files.filter(f=>f.includes('/src/'))){const text=fs.readFileSync(file,'utf8');for(const match of text.matchAll(/(?:from\s*|import\s*\()(['"])([^'"]+)\1/g)){
 const spec=match[2];const target=spec==='three'?'lib/three.module.js':spec.startsWith('three/addons/')?'lib/'+spec.slice(13):spec.startsWith('.')?path.relative(root,path.resolve(path.dirname(file),spec)):null;
 if(!target||!fs.existsSync(path.join(root,target))){console.error('Unresolved runtime import:',file,spec,target);failures++;}
}}
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');for(const [,link]of html.matchAll(/(?:href|src)="(\.\/[^"?#]+)"/g))if(!fs.existsSync(path.join(root,link))){console.error('Missing HTML asset',link);failures++;}
console.log(`Static check: ${files.length} JavaScript modules; ${failures} failures.`);process.exitCode=failures?1:0;
