import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp,readFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname,join,resolve } from 'node:path';
import { test } from 'node:test';
import { createPublicClient,createWalletClient,defineChain,http,parseAbi,parseEther } from 'viem';
import { generatePrivateKey,mnemonicToAccount,privateKeyToAccount } from 'viem/accounts';
import { Dungeon } from '../../packages/game-core/src/dungeon.ts';
import { applyRunInput } from '../../packages/game-core/src/replay.ts';
import { ECONOMY_SIGNATURES,FORGE_UPGRADE,UPGRADE_CATALOG } from '../../packages/game-core/src/economy.ts';
import { makeApi } from '../src/app.mjs';
import { configureChain } from '../src/chain.mjs';
import { openDatabase } from '../src/db.mjs';

const legalKey=generatePrivateKey();
const rpc=process.env.TEST_ECONOMY_RPC;
const abi=parseAbi(ECONOMY_SIGNATURES);
const word='test test test test test test test test test test test junk';
const players=rpc ? [0,1].map(addressIndex=>mnemonicToAccount(word,{addressIndex})) :
  [legalKey,generatePrivateKey()].map(key=>privateKeyToAccount(key));

function dungeonInputs(options) {
  const game=new Dungeon(options),inputs=[];
  const push=input=>{inputs.push(input);applyRunInput(game,input);game.events.length=0;};
  for(let i=0;i<6000&&!game.outcome;i++) {
    if(game.classChoice) { push({kind:'class',id:'vanguard'}); continue; }
    if(game.levelChoice) {
      const card=game.offeredCards.find(entry=>entry.id==='vitality') ?? game.offeredCards[0];
      push({kind:'revealCard',id:card.id});
      push({kind:'perk',id:card.id});
      continue;
    }
    if(game.offer) { push({kind:'equipment',equip:game.offer.id==='moonbrand'});continue; }
    const {x,z}=game.player;
    let yaw=0,side=0,forward=0;
    if(game.floor===0&&game.weapon.id!=='moonbrand'&&game.loot.some(item=>item.id==='cache'||item.id==='moonbrand')) {
      side=Math.sign(2.75-x)*.72;
      forward=Math.sign(z-3.6)*.69;
    } else if (game.cleared>game.floor) {
      const key=game.loot.find(item=>item.id==='key');
      side=Math.max(-1,Math.min(1,((key?.x??0)-x)*2));
      forward=Math.abs(x)<1.35?(key?Math.sign(z-key.z):1):0;
    } else {
      const enemy=game.enemies.filter(entry=>entry.hp>0).sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z))[0];
      const dx=enemy.x-x,dz=enemy.z-z,distance=Math.hypot(dx,dz);
      yaw=Math.atan2(dx,-dz);
      if(!game.lineClear(x,z,dx,dz)) { side=x>0?-1:1;yaw=0; }
      else if(distance>2.4&&game.weapon.id==='moonbrand') forward=1;
      else if(enemy.wind>0&&distance<2) forward=-.95;
      else if(distance>2.3) forward=.75;
    }
    push({kind:'tick',side,forward,yaw,pitch:0});
  }
  return {inputs,game};
}

async function localChain() {
  if(!rpc) return {chain:await configureChain()};
  const chain=defineChain({id:31337,name:'Hardhat',nativeCurrency:{name:'Ether',symbol:'ETH',decimals:18},
    rpcUrls:{default:{http:[rpc]}}});
  const publicClient=createPublicClient({chain,transport:http()});
  const wallets=players.map(account=>createWalletClient({chain,transport:http(),account}));
  const rewardSigner=privateKeyToAccount(legalKey);
  const artifact=JSON.parse(await readFile(new URL('../../contracts-kub/artifacts/contracts/WardEconomy.sol/WardEconomy.json',import.meta.url),'utf8'));
  const deploy=await wallets[0].deployContract({abi:artifact.abi,bytecode:artifact.bytecode,args:[rewardSigner.address],gasPrice:await publicClient.getGasPrice()});
  const {contractAddress:contract}=await publicClient.waitForTransactionReceipt({hash:deploy});
  return {
    chain:await configureChain({chainId:31337,rpc,contract,signingKey:legalKey}),
    async transaction(player,functionName,args) {
      const hash=await wallets[player].writeContract({abi,address:contract,functionName,args,gasPrice:await publicClient.getGasPrice()});
      assert.equal((await publicClient.waitForTransactionReceipt({hash})).status,'success');
    },
  };
}

test('verified input replay, wallet ownership, recovery, quest and market flow',async t=>{
  const {chain,transaction}=await localChain();
  const parent=resolve(tmpdir());
  const directory=await mkdtemp(join(parent,'ward-api-'));
  let db=await openDatabase({directory});
  let clock=Date.now(),api;
  const server=createServer((req,res)=>api(req,res,new URL(req.url,'http://'+req.headers.host)));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const openApi=()=>makeApi({db,chain,origins:[origin],now:()=>clock,seed:()=> '00000051'});
  api=openApi();
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));await db.close();
    if(dirname(directory)===parent) await rm(directory,{recursive:true,force:true});
  });

  function session() {
    const jar=new Map();
    return async (path,body,status=200,requestOrigin=origin)=>{
      const headers={cookie:[...jar].map(([name,value])=>name+'='+value).join('; ')};
      if(body!==undefined) Object.assign(headers,{origin:requestOrigin,'Content-Type':'application/json'});
      const response=await fetch(origin+'/api/'+path,{headers,method:body===undefined?'GET':'POST',body:JSON.stringify(body)});
      for(const row of response.headers.getSetCookie()) {
        const [name,value]=row.split(';')[0].split('=');
        if(value) jar.set(name,value);else jar.delete(name);
      }
      const data=await response.json();
      assert.equal(response.status,status,JSON.stringify(data));
      return data;
    };
  }
  const [seller,buyer,guest]=Array.from({length:3},session);
  async function signIn(player,call) {
    const data={wallet:player.address,chainId:chain.config.chainId};
    await call('auth/challenge',data,403,'https://invalid.example');
    const {nonce,message}=await call('auth/challenge',data);
    const signature=await player.signMessage({message});
    await guest('auth/verify',{nonce,signature},400);
    await call('auth/verify',{nonce,signature});
    assert.equal((await call('profile')).wallet,player.address);
  }
  assert.equal((await guest('profile')).wallet,null);
  await guest('runs',{mode:'ward'},401);
  await signIn(players[0],seller);
  await signIn(players[1],buyer);
  const venue=await seller('hub',{key:'ab'.repeat(16),zone:'hall',position:{x:-4,z:4,yaw:0}});
  assert.equal(venue.online,1);
  assert.equal((await buyer('hub',{key:'cd'.repeat(16),zone:'hall',position:{x:2,z:1,yaw:0}})).inHall,2);

  async function complete(call,mode,other) {
    const run=await call('runs',{mode,score:9999},201);
    await other('runs/'+run.id,undefined,404);
    await call('runs/'+run.id+'/finish',{},409);
    const {inputs,game}=dungeonInputs(run.options);
    assert.equal(game.outcome,'victory',JSON.stringify({mode,cleared:game.cleared,weapon:game.weapon,hp:game.player.hp,kills:game.kills}));
    let seq=0,offset=0;
    while(offset<inputs.length){
      const batch={seq,offset,inputs:inputs.slice(offset,offset+180)};
      clock+=3100;
      const state=await call('runs/'+run.id+'/inputs',batch);
      if(seq===0){
        assert.equal((await call('runs/'+run.id+'/inputs',batch)).inputCount,state.inputCount);
        await call('runs/'+run.id+'/inputs',{...batch,inputs:[{kind:'abandon'}]},409);
        await db.close();
        db=await openDatabase({directory});
        api=openApi();
        assert.deepEqual((await call('runs/'+run.id+'/replay')).inputs,batch.inputs);
      }
      ({nextSeq:seq,inputCount:offset}=state);
    }
    const finished=await call('runs/'+run.id+'/finish',{score:9999});
    assert.equal(finished.result.score,game.score);
    assert.equal(finished.status,'verified');
    assert.equal((await call('runs/'+run.id+'/finish',{})).result.marks,finished.result.marks);
    return finished;
  }

  const ward=await complete(seller,'ward',buyer);
  assert.equal(ward.result.marks,350);
  await buyer('quests/accept',{});
  const deep=await complete(buyer,'deep',seller);
  assert.equal(deep.result.marks,390);
  assert.equal((await buyer('profile')).quest.earned,true);
  assert.equal((await guest('leaderboard?mode=deep')).entries[0].score,350);
  await guest('runs/'+ward.id+'/claim',undefined,401);

  if (!rpc) {
    await seller('runs/'+ward.id+'/claim',undefined,503);
    return;
  }
  for(const [i,call,run] of [[0,seller,ward],[1,buyer,deep]]){
    const data=await call('runs/'+run.id+'/claim');
    await transaction(i,'claimRun',[{...data.message,deadline:BigInt(data.message.deadline)},data.signature]);
    assert.equal((await call('runs/'+run.id+'/claim')).claimed,true);
  }
  await transaction(0,'buyUpgrade',[0]);
  const upgraded=await seller('runs',{mode:'ward'},201);
  assert.equal(upgraded.options.upgrades,1);
  await transaction(0,'listItem',[1n,parseEther('40')]);
  await transaction(0,'cancelListing',[1n]);
  await transaction(0,'listItem',[1n,parseEther('45')]);
  const listing=(await guest('market')).items.find(item=>item.id==='1');
  await transaction(1,'buyItem',[1n,listing.holder,BigInt(listing.price)]);
  await transaction(1,'equipSigil',[1n]);
  await transaction(1,'buyUpgrade',[FORGE_UPGRADE.focus]);
  const expanded=await buyer('runs',{mode:'ward'},201);
  assert.equal(expanded.options.upgrades,1<<FORGE_UPGRADE.focus);
  assert.equal(new Dungeon(expanded.options).upgrades,1<<FORGE_UPGRADE.focus);
  const focus=UPGRADE_CATALOG.find(item=>item.id===FORGE_UPGRADE.focus);
  assert.equal((await buyer('profile?fresh')).economy.balance,
    parseEther(String(deep.result.marks-45-focus.price)).toString());
  const market=await guest('market');
  assert.equal(market.items.find(item=>item.id==='1').holder,players[1].address);
  assert.equal(market.sales[0].price,parseEther('45').toString());
  assert.equal((await buyer('profile?fresh')).economy.equipped,'1');
  assert.equal((await seller('profile?fresh')).economy.balance,parseEther('195').toString());
});
