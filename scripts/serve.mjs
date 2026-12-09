import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const project=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.md':'text/plain; charset=utf-8','.svg':'image/svg+xml'};
export async function serve(root=project,port=0,host='127.0.0.1'){
  const server=http.createServer(async(req,res)=>{
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
    try{
      let url=decodeURIComponent(new URL(req.url,'http://local').pathname);if(url==='/')url='/index.html';
      const file=path.resolve(root,'.'+url);if(!file.startsWith(path.resolve(root)+path.sep)){res.writeHead(403);res.end();return;}
      const data=await fs.readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:data);
    }catch{res.writeHead(404);res.end('Not found');}
  });
  await new Promise((resolve,reject)=>{server.on('error',reject);server.listen(port,host,resolve);});
  return {server,url:`http://${host==='0.0.0.0'?'127.0.0.1':host}:${server.address().port}/`,close:()=>new Promise(resolve=>server.close(resolve))};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const site=await serve(process.env.SITE_ROOT||project,Number(process.env.PORT)||8766,'0.0.0.0');console.log('Observatory ready: '+site.url);
}
