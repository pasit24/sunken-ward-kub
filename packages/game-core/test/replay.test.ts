import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Dungeon } from '../src/dungeon.ts';
import { applyRunInput, REPLAY_VERSION, replayRun, runSnapshot, TICK_SECONDS } from '../src/replay.ts';
import type { RunInput } from '../src/replay.ts';

const options = { seed:'00000051' };

test('walking to the cache in separate runs equips the same weapon and replays the result', () => {
  const run = new Dungeon(options);
  const inputs:RunInput[] = [];
  const send = (input:RunInput) => { inputs.push(input); applyRunInput(run,input); };
  for (let tick=0;tick<120 && !run.offer;tick++) {
    if (run.levelChoice) { send({kind:'revealCard',id:'vitality'}); send({kind:'perk',id:'vitality'}); }
    else send({kind:'tick',side:.72,forward:.69,yaw:0,pitch:0});
  }
  assert.equal(run.offer?.id,'moonbrand');
  assert.equal(run.offer?.tier,3);
  assert.equal(run.events.filter(event => event.type === 'reveal').length,1);
  send({kind:'equipment',equip:true});
  assert.equal(run.weapon.id,'moonbrand');
  assert.deepEqual(runSnapshot(replayRun({version:REPLAY_VERSION,options,inputs})),runSnapshot(run));
});

test('Guest run input uses orientation and automatically casts when a visible target reaches the player', () => {
  const run = new Dungeon(options);
  const input:RunInput = {kind:'tick',side:0,forward:0,yaw:0,pitch:0};
  applyRunInput(run,input);
  assert.equal(run.pulse,0);
  for(let tick=0;tick<300 && !run.pulse;tick++) applyRunInput(run,input);
  assert.ok(run.pulse > 0);
  assert.ok(run.kills >= 1);
  assert.equal(run.xp,0,'kills drop experience without awarding it immediately');
  assert.ok(run.experienceOrbs.length > 0);
  const orb = run.experienceOrbs[0];
  for (let tick=0;tick<180 && !run.levelChoice;tick++) {
    const dx=orb.x-run.player.x, dz=orb.z-run.player.z;
    applyRunInput(run,{kind:'tick',side:0,forward:1,yaw:Math.atan2(dx,-dz),pitch:0});
  }
  assert.equal(run.xp,20);
  assert.equal(run.level,2);
  assert.ok(!run.experienceOrbs.includes(orb));
  const before = runSnapshot(run);
  applyRunInput(run,input);
  assert.deepEqual(runSnapshot(run),before,'level choice pauses simulation ticks');
  applyRunInput(run,{kind:'revealCard',id:'edge'});
  applyRunInput(run,{kind:'perk',id:'edge'});
  applyRunInput(run,{kind:'abandon'});
  assert.equal(run.outcome,'abandoned');
});

test('the basic run reaches Warden with each class and replays to the same victory', () => {
  for (const id of ['vanguard','duelist','arcanist'] as const) {
    const run = new Dungeon(options);
    const inputs:RunInput[] = [];
    const input = (action:RunInput) => { inputs.push(action); applyRunInput(run,action); };
    let pickedFloor = -1;
    for (let i=0;i<6000 && !run.outcome;i++) {
      if (run.classChoice) { input({kind:'class',id}); pickedFloor=run.floor; continue; }
      if (run.levelChoice) {
        const card = run.offeredCards.find(entry=>entry.id==='vitality') ?? run.offeredCards[0];
        input({kind:'revealCard',id:card.id});
        input({kind:'perk',id:card.id});
        continue;
      }
      if (run.offer) { input({kind:'equipment',equip:run.offer.id==='moonbrand'}); continue; }
      const {x,z} = run.player;
      let yaw=0,side=0,forward=0;
      if (run.floor===0 && run.weapon.id!=='moonbrand' && run.loot.some(item=>item.id==='cache'||item.id==='moonbrand')) {
        side=Math.sign(2.75-x)*.72;
        forward=Math.sign(z-3.6)*.69;
      } else if (run.cleared>run.floor) {
        const orb = run.experienceOrbs.find(item=>run.lineClear(x,z,item.x-x,item.z-z));
        if (orb) {
          yaw=Math.atan2(orb.x-x,z-orb.z);
          forward=1;
        } else {
          side=Math.max(-1,Math.min(1,-x*2));
          forward=Math.abs(x)<1.35 ? 1 : 0;
        }
      } else {
        const enemy = run.enemies.filter(entry=>entry.hp>0).sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z))[0];
        assert.ok(enemy);
        const dx=enemy.x-x,dz=enemy.z-z,distance=Math.hypot(dx,dz);
        yaw=Math.atan2(dx,-dz);
        if (!run.lineClear(x,z,dx,dz)) { side=x>0 ? -1 : 1; yaw=0; }
        else if (distance>2.4 && run.weapon.id==='moonbrand') forward=1;
        else if (enemy.wind>0 && distance<2) forward=-.95;
        else if (distance>2.3) forward=.75;
      }
      input({kind:'tick',side,forward,yaw,pitch:0});
    }
    assert.equal(pickedFloor,1);
    assert.equal(run.classId,id);
    assert.equal(run.outcome,'victory');
    assert.equal(run.score,350);
    assert.deepEqual(runSnapshot(replayRun({version:REPLAY_VERSION,options,inputs})),runSnapshot(run));
  }
});

test('chests hold the same three choices at first-open level; curse cost and reward apply once', () => {
  const run = new Dungeon(options);
  run.enterRoom(2);
  const chest=run.chests[0];
  Object.assign(run.player,{x:chest.x,z:chest.z});
  const hp=run.player.hp;
  assert.ok(run.openChest());
  assert.equal(run.player.hp,hp);
  assert.equal(chest.offer,undefined);
  run.closeChest();
  assert.ok(run.openChest());
  assert.ok(run.payChest());
  assert.equal(run.player.hp,hp-18);
  assert.equal(run.payChest(),false);
  assert.equal(chest.offer!.cards.length,3);
  const cards=structuredClone(chest.offer!.cards);
  assert.equal(run.claimChest(0),false);
  assert.ok(run.revealChest(0));
  run.closeChest();
  run.level=6;
  assert.ok(run.openChest());
  assert.deepEqual(chest.offer!.cards,cards);
  assert.equal(chest.offer!.level,1);
  assert.ok(run.claimChest(0));
  assert.equal(run.claimChest(0),false);
  assert.equal(run.openChest(),false);
});

test('a learned chest spell auto-casts and spends mana only for a valid target', () => {
  const run = new Dungeon(options);
  run.enterRoom(1);
  const chest=run.chests.find(entry=>entry.kind==='skill')!;
  Object.assign(run.player,{x:chest.x,z:chest.z});
  assert.ok(run.openChest());
  const index=chest.offer!.cards.findIndex(card=>card.kind==='spell' && card.spell==='fireBolt');
  assert.ok(index>=0);
  assert.ok(run.revealChest(index));
  assert.ok(run.claimChest(index));
  assert.equal(run.spells.fireBolt?.rank,1);
  run.player.x=2.0;
  run.player.z=-16;
  run.player.yaw=Math.PI;
  run.pulse=4;
  run.cooldown=4;
  run.update(1/60,{side:0,forward:0});
  assert.equal(run.spells.fireBolt?.cooldown,0);
  assert.equal(run.mana,24);
  run.player.yaw=0;
  run.update(1/60,{side:0,forward:0});
  assert.ok(run.events.some(event=>event.type==='classSkill' && event.name==='Fire Bolt'));
  assert.equal(run.mana,18);
});

test('Cleaver hits two targets in one swing while the narrow Needle hits only one and walls block both', () => {
  function swing(id:'cleaver'|'rapier') {
    const run = new Dungeon(options);
    run.weapon={id,tier:0};
    Object.assign(run.player,{x:-4.15,z:-5.8,yaw:0});
    run.enemies=run.enemies.slice(0,3);
    for (const [i,point] of [[-4.2,-7.8],[-3.3,-7.7],[-5.1,-7.9]].entries()) {
      Object.assign(run.enemies[i],{x:point[0],z:point[1],hp:50,maxHp:50});
    }
    assert.equal(run.lineClear(run.player.x,run.player.z,run.enemies[2].x-run.player.x,run.enemies[2].z-run.player.z),false);
    run.autoAttack();
    return run;
  }
  const cleaver=swing('cleaver'), needle=swing('rapier');
  assert.deepEqual(cleaver.enemies.map(enemy=>enemy.hp),[18,25,50]);
  assert.deepEqual(needle.enemies.map(enemy=>enemy.hp),[38,50,50]);
  assert.equal(cleaver.events.filter(event=>event.type==='hit').length,2);
  const victim=cleaver.enemies[0];
  cleaver.strike(victim,100,'cleaver');
  cleaver.strike(victim,100,'cleaver');
  const impacts=cleaver.events.filter(event=>event.type==='kill');
  assert.equal(impacts.length,1);
  assert.equal(impacts[0].target,victim.id);
});

test('a fatal strike prevents picking up an orb or choosing a reward', () => {
  const run = new Dungeon(options);
  run.player.x=0;
  run.player.z=1.2;
  run.player.hp=1;
  Object.assign(run.enemies[0],{x:0,z:.6,hp:1});
  Object.assign(run.enemies[1],{x:.35,z:1.15,wind:.001});
  run.pulse=4;
  run.update(1/60,{side:0,forward:0});
  assert.equal(run.kills,1);
  assert.equal(run.experienceOrbs.length,1);
  assert.equal(run.xp,0);
  assert.equal(run.outcome,'fallen');
  assert.equal(run.revealCard('vitality'),false);
});

test('experience only collects within reach and line of sight, once per orb', () => {
  const run = new Dungeon(options);
  const [near, far] = run.enemies;
  Object.assign(run.player,{x:-4.47,z:-7});
  Object.assign(near,{x:-5.53,z:-7});
  Object.assign(far,{x:3,z:-5});
  run.strike(near,100);
  run.strike(near,100);
  run.strike(far,100);
  assert.equal(run.experienceOrbs.length,2);
  run.enemies=[];
  for (let tick=0;tick<10;tick++) run.update(TICK_SECONDS,{side:0,forward:0});
  assert.equal(run.xp,0,'the nearer orb is behind the pillar');
  Object.assign(run.player,{x:-6.38,z:-7});
  run.update(TICK_SECONDS,{side:0,forward:0});
  assert.equal(run.xp,20);
  assert.equal(run.experienceOrbs.length,1);
  run.update(TICK_SECONDS,{side:0,forward:0});
  assert.equal(run.xp,20);
});

test('old saved replays keep awarding experience on a kill', () => {
  const input = {kind:'tick',side:0,forward:0,yaw:0,pitch:0} as const;
  const inputs = Array.from({length:180},()=>input);
  const old = replayRun({version:1,options,inputs});
  const current = replayRun({version:REPLAY_VERSION,options,inputs});
  assert.equal(old.level,2);
  assert.equal(old.experienceOrbs.length,0);
  assert.ok(current.kills > 0);
  assert.equal(current.xp,0);
  assert.ok(current.experienceOrbs.length > 0);
});

test('expanded Forge upgrades affect combat through the run snapshot', async () => {
  const { FORGE_UPGRADE } = await import('../src/economy.ts');
  const upgrades = [FORGE_UPGRADE.plating,FORGE_UPGRADE.medicine,FORGE_UPGRADE.steel,FORGE_UPGRADE.hilt,
    FORGE_UPGRADE.reach,FORGE_UPGRADE.charm,FORGE_UPGRADE.focus].reduce((bits,id)=>bits | (1<<id),0);
  const base = new Dungeon(options);
  const upgraded = replayRun({version:REPLAY_VERSION,options:{...options,upgrades},inputs:[]});
  assert.equal(upgraded.upgrades,upgrades);
  for (const id of ['blade','cleaver','rapier','moonbrand'] as const) {
    const baseline = base.weaponStats({id,tier:0});
    const forged = upgraded.weaponStats({id,tier:0});
    assert.equal(forged.power,baseline.power+4);
    assert.equal(forged.delay,baseline.delay*.9);
    assert.equal(forged.reach,baseline.reach+.30);
  }
  for (const game of [base,upgraded]) {
    const target = game.enemies[0];
    target.hp=80;
    Object.assign(target,{x:game.player.x,z:game.player.z-1,wind:.01});
    game.updateEnemy(target,.02);
    game.autoCastPulse();
    game.player.hp=50;
    game.drop('heal',0,game.player.x,game.player.z);
    game.collect();
  }
  assert.equal(base.enemies[0].hp,49);
  assert.equal(upgraded.enemies[0].hp,41);
  assert.equal(upgraded.pulse,8);
  assert.equal(upgraded.player.hp,82);
  assert.equal(base.player.hp,74);
  const guarded = upgraded.enemies[0];
  guarded.wind=.01;
  upgraded.updateEnemy(guarded,.02);
  const unguarded = base.enemies[0];
  unguarded.wind=.01;
  base.updateEnemy(unguarded,.02);
  assert.equal(82-upgraded.player.hp,74-base.player.hp-2);
});
