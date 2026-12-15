import { createServer } from 'node:http';
import { readFile,stat } from 'node:fs/promises';
import { extname,resolve,sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeApi } from './app.mjs';
import { configureChain } from './chain.mjs';
import { openDatabase } from './db.mjs';

const env=process.env;
const host=env.GUILD_HOST ?? '127.0.0.1',port=Number(env.GUILD_PORT ?? 4181);
const origins=(env.GUILD_ORIGINS ?? 'http://'+host+':'+port).split(',').map(value=>new URL(value.trim()).origin);
const db=await openDatabase({url:env.DATABASE_URL,directory:env.GUILD_DATA ?? fileURLToPath(new URL('../.data',import.meta.url))});
const chain=await configureChain({chainId:Number(env.GUILD_CHAIN_ID ?? 25925),rpc:env.GUILD_RPC,
  contract:env.GUILD_CONTRACT,signingKey:env.GUILD_REWARD_SIGNER});
const api=makeApi({db,chain,origins});
const root=fileURLToPath(new URL('../../web-game/dist',import.meta.url));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.ttf':'font/ttf','.wav':'audio/wav','.json':'application/json'};
const server=createServer(async (req,res)=>{
  try {
    const url=new URL(req.url,origins[0]);
    if(url.pathname.startsWith('/api/')) return await api(req,res,url);
    if(req.method!=='GET'&&req.method!=='HEAD') { res.writeHead(405).end(); return; }
    const path=decodeURIComponent(url.pathname);
    let file=resolve(root,'.'+path);
    if(file!==root&&!file.startsWith(root+sep)) {res.writeHead(403).end();return;}
    if((await stat(file)).isDirectory()) file=resolve(file,'index.html');
    const data=await readFile(file);
    res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream',
      'Cache-Control':extname(file)==='.html'?'no-cache':'public,max-age=300','X-Content-Type-Options':'nosniff'});
    res.end(req.method==='HEAD'?undefined:data);
  } catch {
    if(!res.headersSent) res.writeHead(404,{'Content-Type':'text/plain'}).end('Not found. Build web-game first.');
  }
});
server.listen(port,host,()=>console.log('Guild web + API ready at '+origins.join(', ')));
for (const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>server.close(()=>db.close().finally(()=>process.exit(0))));
