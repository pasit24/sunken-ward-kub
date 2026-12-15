import { expect,test } from '@playwright/test'
import { ROOMS } from '../../packages/game-core/src/dungeon.ts'
import { applyRunInput,createReplayDungeon,REPLAY_VERSION } from '../../packages/game-core/src/replay.ts'
import type { Replay,RunInput } from '../../packages/game-core/src/replay.ts'

function clearedGateCheckpoints() {
  const options={seed:'00000051'}
  const run=createReplayDungeon(options,REPLAY_VERSION)
  const inputs:RunInput[]=[]
  const checkpoints:Replay[]=[]
  const send=(action:RunInput)=>{ inputs.push(action);applyRunInput(run,action) }

  for(let i=0;i<4500 && !run.outcome && checkpoints.length<2;i++){
    if(run.classChoice){ send({kind:'class',id:'vanguard'});continue }
    if(run.levelChoice){
      const perk=run.offeredCards.find(item=>item.id==='vitality') ?? run.offeredCards[0]
      send({kind:'revealCard',id:perk.id})
      send({kind:'perk',id:perk.id})
      continue
    }
    if(run.offer){ send({kind:'equipment',equip:true});continue }

    const {x,z}=run.player
    const enemy=run.enemies.filter(item=>item.hp>0)
      .sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z))[0]
    let yaw=0,side=0,forward=0
    if(enemy){
      const dx=enemy.x-x,dz=enemy.z-z,distance=Math.hypot(dx,dz)
      yaw=Math.atan2(dx,-dz)
      if(!run.lineClear(x,z,dx,dz)){ side=x>0?-1:1;yaw=0 }
      else if(enemy.wind>0&&distance<2) forward=-.95
      else if(distance>2.3) forward=.75
    } else {
      side=Math.max(-1,Math.min(1,-x*2))
      forward=Math.abs(x)<1?1:0
      if(run.floor===checkpoints.length && run.gateOpen(run.floor) && z<ROOMS[run.floor].end+1.3)
        checkpoints.push({version:REPLAY_VERSION,options,inputs:[...inputs]})
    }
    send({kind:'tick',side,forward,yaw,pitch:0})
  }
  return checkpoints
}

test('walking through each cleared gate loads the next floor and keeps the run moving',async ({page,baseURL})=>{
  const checkpoints=clearedGateCheckpoints()
  expect(checkpoints).toHaveLength(2)
  const errors:string[]=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.addInitScript(replays=>{
    const gate=Number(new URL(location.href).searchParams.get('gate-check'))
    sessionStorage.setItem('sunken-ward-guest-replay-v1',JSON.stringify({replay:replays[gate],linkedSeed:null}))
  },checkpoints)
  const target=process.env.GUILD_LIVE_URL ?? baseURL!
  for(const [floor,nextRoom] of ROOMS.slice(1).entries()){
    await page.goto(new URL('/?gate-check='+floor,target).href)
    await expect(page.locator('#room')).toHaveText(ROOMS[floor].name)
    await expect(page.locator('#objective')).toHaveText('Gate open · Descend')
    await page.keyboard.down('KeyW')
    try { await expect(page.locator('#room')).toHaveText(nextRoom.name,{timeout:6000}) }
    finally { await page.keyboard.up('KeyW') }
    await expect(page.locator('#toast')).toHaveText(nextRoom.name)
    const timer=page.locator('#timer')
    await expect(timer).not.toHaveText(await timer.innerText(),{timeout:3500})
  }
  expect(errors).toEqual([])
})
