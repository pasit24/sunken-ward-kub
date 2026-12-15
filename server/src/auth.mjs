import { createHash, randomBytes } from 'node:crypto';
import { getAddress,isAddress,isHex } from 'viem';
import { createSiweMessage } from 'viem/siwe';
import { HttpError } from './runs.mjs';
const hex = size => randomBytes(size).toString('hex');
const digest = value => createHash('sha256').update(value).digest('hex');
const getCookie = (req,key)=>req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(key+'='))?.slice(key.length+1);
export function makeAuth(db,{origin,chain,now=()=>Date.now()}) {
  const secure = origin.startsWith('https:') ? '; Secure' : '';
  const cookie = (key,value,age)=>key+'='+value+'; Path=/api; HttpOnly; SameSite=Strict; Max-Age='+age+secure;
  return {
    async wallet(req) {
      const token = getCookie(req,'ward_session');
      if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
      return (await db.query('SELECT wallet FROM sessions WHERE token=$1 AND until>$2',[digest(token),now()])).rows[0]?.wallet ?? null;
    },
    async challenge(body,req,res) {
      if (typeof body?.wallet !== 'string' || !isAddress(body.wallet) || body.chainId !== chain.config.chainId)
        throw new HttpError(400,'Select the guild network before signing in');
      const wallet=getAddress(body.wallet), nonce=hex(16);
      const stored=getCookie(req,'ward_challenge');
      const browser = stored && /^[a-f0-9]{40}$/.test(stored) ? stored : hex(20);
      const issuedAt=new Date(now()), expirationTime=new Date(now()+5*60*1000);
      const message=createSiweMessage({address:wallet,chainId:chain.config.chainId,domain:new URL(origin).host,
        uri:origin,nonce,version:'1',issuedAt,expirationTime,statement:'Sign in to the Sunken Ward Guild.'});
      await db.query('DELETE FROM auth_challenges WHERE until<$1 OR browser=$2',[now(),digest(browser)]);
      await db.query('INSERT INTO auth_challenges VALUES($1,$2,$3,$4,$5)',[nonce,wallet,digest(browser),message,expirationTime.getTime()]);
      res.setHeader('Set-Cookie',cookie('ward_challenge',browser,300));
      return {nonce,message};
    },
    async confirm(body,req,res) {
      const browser = getCookie(req,'ward_challenge');
      if (!browser || typeof body?.nonce !== 'string' || !/^[a-f0-9]{32}$/.test(body.nonce)
          || typeof body.signature !== 'string' || !isHex(body.signature) || body.signature.length > 8194)
        throw new HttpError(400,'Invalid sign-in response');
      const nonce=body.nonce, key=digest(browser);
      const record=(await db.query('SELECT * FROM auth_challenges WHERE nonce=$1 AND browser=$2 AND until>$3',[nonce,key,now()])).rows[0];
      if (!record) throw new HttpError(401,'Sign-in challenge expired');
      let valid=false;
      try { valid=await chain.verify(record.wallet,record.message,body.signature); } catch {}
      if (!valid) throw new HttpError(401,'Wallet signature did not match');
      const token=hex(32);
      const previous=getCookie(req,'ward_session');
      await db.transaction(async tx=>{
        const consumed=(await tx.query('DELETE FROM auth_challenges WHERE nonce=$1 AND browser=$2 AND until>$3 RETURNING nonce',[nonce,key,now()])).rows[0];
        if (!consumed) throw new HttpError(401,'Sign-in challenge already used');
        if (previous) await tx.query('DELETE FROM sessions WHERE token=$1',[digest(previous)]);
        await tx.query('DELETE FROM sessions WHERE until<$1',[now()]);
        await tx.query('INSERT INTO sessions VALUES($1,$2,$3)',[digest(token),record.wallet,now()+8*3600*1000]);
      });
      res.setHeader('Set-Cookie',[cookie('ward_session',token,28800),cookie('ward_challenge','',0)]);
      return {wallet:record.wallet};
    },
    async logout(req,res) {
      const token=getCookie(req,'ward_session');
      if (token) await db.query('DELETE FROM sessions WHERE token=$1',[digest(token)]);
      res.setHeader('Set-Cookie',cookie('ward_session','',0));
      return {};
    },
  };
}
