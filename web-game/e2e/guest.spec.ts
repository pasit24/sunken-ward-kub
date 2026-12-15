import { expect, test } from '@playwright/test'

test('Guest starts at the site root, walks through the gate and returns to the guild', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading',{name:'Guild Hall',exact:true})).toBeVisible()
  await expect(page.locator('#stage canvas')).toBeVisible()
  await expect(page.locator('iframe')).toHaveCount(0)
  // Loading the standalone demo script by mistake must never start combat in the Hall.
  await page.addScriptTag({url:'/hardcore-dungeon-layer.js'})
  await expect(page.locator('#sw-action-dock, #sw-danger-telegraph')).toHaveCount(0)
  await expect(page.locator('#timer')).toBeHidden()
  await page.keyboard.down('KeyW')
  try {
    await expect(page.getByText('The Breach',{exact:true})).toBeVisible({timeout:20_000})
  } finally { await page.keyboard.up('KeyW') }
  await expect(page.getByLabel('Automatic skill: Ward Pulse')).toBeVisible()
  await expect(page.locator('#objective')).toHaveText(/\d+ enem(?:y remains|ies remain)/)
  await page.keyboard.press('Escape')
  await page.getByRole('button',{name:'Return to Guild Hall',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Guild Hall',exact:true})).toBeVisible()
})

test('Guest walks to the Forge and clicks to see all 11 upgrades', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#stage canvas')).toBeVisible()
  const interact=page.getByRole('button',{name:/Use Guild Forge/})
  await page.keyboard.down('KeyW')
  await page.keyboard.down('KeyD')
  try { await expect(interact).toBeVisible({timeout:16_000}) }
  finally {
    await page.keyboard.up('KeyW')
    await page.keyboard.up('KeyD')
  }
  await interact.click()
  await expect(page.getByRole('heading',{name:'Guild Forge',exact:true})).toBeVisible()
  await expect(page.locator('#forge-items button')).toHaveCount(11)
})

test('old share URL redirects to the main playable route with its seed', async ({ page }) => {
  await page.goto('/play/?seed=00000051&v=1')
  await expect(page).toHaveURL(/\/?\?seed=00000051&v=1$/)
  await expect(page.getByText('Challenge 00000051',{exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Share game',exact:true}).click()
  await expect(page.getByLabel('Playable link')).toHaveValue('http://127.0.0.1:4191/?v=1&seed=00000051')
})

test('guest can open the Ward with a touch joystick in portrait', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport:{width:390,height:844},hasTouch:true,isMobile:true,baseURL })
  try {
    const page=await context.newPage()
    await page.goto('/')
    const joystick=page.locator('#move')
    await expect(joystick).toBeVisible()
    const box=(await joystick.boundingBox())!
    const x=Math.round(box.x+box.width/2), y=Math.round(box.y+box.height/2)
    const devtools=await context.newCDPSession(page)
    await devtools.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:0}]})
    await devtools.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-70,id:0}]})
    try { await expect(page.getByText('The Breach',{exact:true})).toBeVisible({timeout:22_000}) }
    finally { await devtools.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}) }
    await page.setViewportSize({width:844,height:390})
    await expect(page.getByText('The Breach',{exact:true})).toBeVisible()
    await expect(page.getByRole('button',{name:'Pause',exact:true})).toBeVisible()
  } finally { await context.close() }
})

test('equipment chest keeps the same options after reload and claims in one tap', async ({ page }) => {
  const { Dungeon } = await import('../../packages/game-core/src/dungeon.ts')
  const { applyRunInput,REPLAY_VERSION } = await import('../../packages/game-core/src/replay.ts')
  const options={seed:'00000144'}
  const run=new Dungeon(options)
  const inputs: Parameters<typeof applyRunInput>[1][]=[]
  const send=(input:Parameters<typeof applyRunInput>[1])=>{ inputs.push(input); applyRunInput(run,input) }
  for(let i=0;i<460 && !run.nearbyChest;i++) {
    if(run.levelChoice) {
      send({kind:'revealCard',id:'vitality'})
      send({kind:'perk',id:'vitality'})
    } else {
      send({kind:'tick',side:run.player.x>-5.15 ? -1 : 0,forward:run.player.x<=-5.15 ? 1 : 0,yaw:0,pitch:0})
    }
  }
  expect(run.nearbyChest?.id).toBe('breach-equip')
  send({kind:'openChest'})
  expect(run.activeChest?.kind).toBe('equipment')
  await page.addInitScript(value=>{
    if (!sessionStorage.getItem('arcadeFixtureLoaded')) {
      sessionStorage.setItem('arcadeFixtureLoaded','yes')
      sessionStorage.setItem('sunken-ward-guest-replay-v1',JSON.stringify(value))
    }
  },{ replay:{ version:REPLAY_VERSION,options,inputs },linkedSeed:null })
  await page.goto('/')
  await expect(page.getByRole('heading',{name:'Equipment Chest',exact:true})).toBeVisible()
  const deck = page.locator('#chest-choices')
  const original = await deck.getByRole('button').allTextContents()
  expect(original).toHaveLength(3)
  expect(original[0]).toContain(run.activeChest!.offer!.cards[0].title)

  await page.reload()
  await expect(deck.getByRole('button')).toHaveCount(3)
  expect(await deck.getByRole('button').allTextContents()).toEqual(original)
  await page.setViewportSize({width:390,height:844})
  expect(await page.locator('#chest-screen').evaluate(screen=>screen.scrollWidth)).toBeLessThanOrEqual(390)
  await page.setViewportSize({width:844,height:390})
  expect(await page.locator('#chest-screen').evaluate(screen=>screen.scrollHeight)).toBeLessThanOrEqual(390)
  await deck.getByRole('button').first().click()
  await expect(page.getByRole('heading',{name:'Equipment Chest',exact:true})).toBeHidden()
  await expect.poll(()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('sunken-ward-guest-replay-v1')!).replay.inputs
    .filter((input: {kind:string}) => input.kind === 'claimChest').length)).toBe(1)
})

test('a monster drops an XP orb and walking over it opens a one-step level-up', async ({ page }) => {
  const { Dungeon } = await import('../../packages/game-core/src/dungeon.ts')
  const { applyRunInput,REPLAY_VERSION } = await import('../../packages/game-core/src/replay.ts')
  const options = {seed:'00000051'}
  const run = new Dungeon(options)
  const inputs: Parameters<typeof applyRunInput>[1][] = []
  for (let i=0;i<180 && !run.kills;i++) {
    const input = { kind:'tick',side:0,forward:1,yaw:0,pitch:0 } as const
    inputs.push(input)
    applyRunInput(run,input)
  }
  expect(run.levelChoice).toBe(false)
  expect(run.xp).toBe(0)
  expect(run.experienceOrbs).toHaveLength(1)
  await page.addInitScript(value=>{
    sessionStorage.setItem('sunken-ward-guest-replay-v1',JSON.stringify(value))
  },{ replay:{version:REPLAY_VERSION,options,inputs},linkedSeed:null })
  await page.goto('/')
  const grid = page.locator('#perk-choices')
  await expect(page.locator('#hud')).not.toHaveClass(/in-hall/)
  await expect(page.locator('#xp')).toHaveAttribute('value','0')
  await expect(page.locator('#level-screen')).toBeHidden()
  await page.keyboard.down('KeyW')
  try { await expect(grid.getByRole('button')).toHaveCount(3,{timeout:12_000}) }
  finally { await page.keyboard.up('KeyW') }
  await expect(grid.getByRole('button').nth(2)).toContainText('Iron Heart')
  await page.keyboard.press('Digit3')
  await expect(page.locator('#level-screen')).toBeHidden()
  await expect(page.locator('#health')).toHaveAttribute('max','115')
  await expect(page.locator('#level-label')).toHaveText('LV. 2')
  await expect(page.locator('#xp-text')).toHaveText('0 / 40 XP')
})
