import fs from 'node:fs/promises';import path from 'node:path';import crypto from 'node:crypto';import {fileURLToPath} from 'node:url';
export const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const runtimeRoots=['index.html','finish-ui.css','observatory.css','src','lib'];
export async function runtimeFiles(){const list=[];async function walk(rel){const stat=await fs.stat(path.join(root,rel));if(stat.isDirectory())for(const f of (await fs.readdir(path.join(root,rel))).sort())await walk(rel+'/'+f);else list.push(rel);}for(const name of runtimeRoots)await walk(name);return list.sort();}
export async function identity(){const hashes={};for(const rel of await runtimeFiles())hashes[rel]=crypto.createHash('sha256').update(await fs.readFile(path.join(root,rel))).digest('hex');const revision=crypto.createHash('sha256').update(JSON.stringify(hashes)).digest('hex');return {revision,hashes};}
export async function build(destination=path.join(root,'release')){
  // A fixed, project-owned build directory; never a supplied arbitrary deletion target.
  await fs.mkdir(destination,{recursive:true});
  const manifest=await identity();
  for(const rel of Object.keys(manifest.hashes)){const out=path.join(destination,rel);await fs.mkdir(path.dirname(out),{recursive:true});await fs.copyFile(path.join(root,rel),out);}
  for(const rel of ['README.md','ASSETS.md','THIRD-PARTY-NOTICES.md'])await fs.copyFile(path.join(root,rel),path.join(destination,rel));
  await fs.writeFile(path.join(destination,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  console.log(`Release: ${Object.keys(manifest.hashes).length} runtime files; sha256:${manifest.revision}`);return manifest;
}
if(process.argv[1]===fileURLToPath(import.meta.url))await build();
