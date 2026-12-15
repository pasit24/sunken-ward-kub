import { createHash } from 'node:crypto';
import { makeAuth } from './auth.mjs';
import { createRuns,HttpError } from './runs.mjs';

const json = (res,status,body) => {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(body));
};
const readBody = async req => {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new HttpError(415,'Expected JSON');
  const chunks=[]; let size=0;
  for await (const chunk of req) {
    size+=chunk.length;
    if (size>65536) throw new HttpError(413,'Request too large');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new HttpError(400,'Invalid JSON'); }
};

export function makeApi({db,chain,origins,now=()=>Date.now(),seed}) {
  const runs=createRuns(db,{readUpgrades:chain.readUpgrades,now,seed});
  const peers=new Map(), limits=new Map();
  const readPresence=async (body,wallet)=>{
    if (!body || typeof body.key!=='string' || !/^[a-f0-9]{32}$/.test(body.key)) throw new HttpError(400,'Invalid player identifier');
    const time=now(), id=createHash('sha256').update(body.key).digest('hex').slice(0,12);
    for(const [key,peer] of peers) if(time-peer.seen>13000) peers.delete(key);
    if(body.leave===true) { peers.delete(id); return {}; }
    if (!['hall','ward','deep'].includes(body.zone)) throw new HttpError(400,'Invalid zone');
    if (!peers.has(id) && peers.size>=150) throw new HttpError(503,'Guild is full');
    const pos=body.position;
    const position=body.zone==='hall' && pos && [pos.x,pos.z,pos.yaw].every(Number.isFinite) ? {
      x:Math.max(-9,Math.min(9,pos.x)),z:Math.max(-10,Math.min(9,pos.z)),yaw:pos.yaw%(2*Math.PI),
    } : null;
    const existing=peers.get(id);
    let sigil=existing?.wallet===wallet ? existing?.sigil ?? false : false;
    let checked=existing?.wallet===wallet ? existing?.checked ?? 0 : 0;
    if(wallet && time-checked>=8000) {
      checked=time;
      sigil=(await chain.summary(wallet).catch(()=>({equipped:'0'}))).equipped!=='0';
    }
    peers.set(id,{id,wallet,name:wallet?'Guild '+wallet.slice(2,6).toUpperCase():'Guest '+id.slice(0,4).toUpperCase(),
      zone:body.zone,position,seen:time,sigil,checked});
    const players=Array.from(peers.values(),({id,name,zone,position,sigil})=>({id,name,zone,position,sigil}));
    return {id,players:players.slice(0,35),online:peers.size,inHall:players.filter(player=>player.zone==='hall').length};
  };
  function rateGate(address) {
    const time=now(),prior=limits.get(address);
    if(prior && time-prior.time<60000) {
      if (++prior.count>24) throw new HttpError(429,'Too many sign-in attempts');
    } else {
      for(const [key,value] of limits) if(time-value.time>=60000) limits.delete(key);
      if(limits.size>=5000) throw new HttpError(503,'Sign-in temporarily unavailable');
      limits.set(address,{count:1,time});
    }
  }
  function originFor(req) {
    return origins.find(value=>new URL(value).host===req.headers.host) ?? origins[0];
  }
  return async (req,res,url) => {
    try {
      const {pathname,searchParams}=url;
      const origin=originFor(req);
      if(req.method==='POST' && (req.headers.origin!==origin || !origins.includes(req.headers.origin)))
        throw new HttpError(403,'Request origin did not match the guild');
      const auth=makeAuth(db,{origin,chain,now});
      const wallet=await auth.wallet(req);
      if (req.method==='GET') {
        if (pathname==='/api/profile') {
          const notes=await runs.quest(wallet);
          const latest=wallet ? (await db.query(`SELECT id,mode,status,result FROM runs WHERE wallet=$1
            AND (status<>'active' OR expires>$2) ORDER BY created DESC LIMIT 8`,[wallet,now()])).rows : [];
          return json(res,200,{ wallet, chain:chain.config,quest:notes,latest,
            economy:wallet?await chain.summary(wallet,searchParams.has('fresh')).catch(()=>null):null });
        }
        if(pathname==='/api/leaderboard') return json(res,200,{entries:await runs.board(searchParams.get('mode'))});
        if(pathname==='/api/market') return json(res,200,await chain.market(searchParams.get('before')));
      }
      if (req.method==='POST') {
        if (pathname==='/api/auth/challenge' || pathname==='/api/auth/verify') {
          rateGate(req.socket.remoteAddress);
          const body=await readBody(req);
          const result=pathname.endsWith('challenge')?await auth.challenge(body,req,res):await auth.confirm(body,req,res);
          return json(res,200,result);
        }
        if(pathname==='/api/auth/logout') return json(res,200,await auth.logout(req,res));
        if(pathname==='/api/hub') return json(res,200,await readPresence(await readBody(req),wallet));
      }
      if (!wallet) throw new HttpError(401,'Sign in with your wallet first');
      if(req.method==='POST' && pathname==='/api/quests/accept') return json(res,200,await runs.acceptQuest(wallet));
      if(req.method==='POST' && pathname==='/api/runs') return json(res,201,await runs.start(wallet,(await readBody(req))?.mode));
      const match=/^\/api\/runs\/(0x[a-f0-9]{64})(?:\/(inputs|finish|claim|replay))?$/.exec(pathname);
      if(match) {
        const [,id,action]=match;
        if(req.method==='POST' && action==='inputs') return json(res,200,await runs.batch(wallet,id,await readBody(req)));
        if(req.method==='POST' && action==='finish') return json(res,200,await runs.finish(wallet,id));
        if(req.method==='GET' && action==='replay') return json(res,200,await runs.recover(wallet,id));
        if(req.method==='GET' && !action) return json(res,200,await runs.get(wallet,id));
        if(req.method==='GET' && action==='claim') {
          const run=await runs.get(wallet,id);
          if(run.status!=='verified' || run.result.marks<=0) throw new HttpError(409,'No verified reward for this run');
          const claim=await chain.claim(wallet,run);
          if(!claim) throw new HttpError(503,'The reward contract is not enabled');
          return json(res,200,claim);
        }
      }
      throw new HttpError(404,'API route not found');
    } catch(error) {
      if(!(error instanceof HttpError)) console.error('Guild API request failed:',error.name);
      return json(res,error.code && error instanceof HttpError ? error.code : 500,{error:error instanceof HttpError?error.message:'Guild service temporarily unavailable'});
    }
  };
}
