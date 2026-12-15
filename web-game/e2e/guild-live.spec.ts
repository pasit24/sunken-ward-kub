import { expect,test } from '@playwright/test'
import { hexToString } from 'viem'
import { generatePrivateKey,privateKeyToAccount } from 'viem/accounts'

const live=process.env.GUILD_LIVE_URL

test('two browsers share the Hall and Registrar sign-in survives reload',async ({browser})=>{
  test.skip(!live,'Start the combined game and API to run this check')
  test.setTimeout(65000)
  const guest=await browser.newContext()
  const member=await browser.newContext()
  try {
    const [first,second]=await Promise.all([member.newPage(),guest.newPage()])
    const errors:string[]=[]
    first.on('pageerror',error=>errors.push(error.message))
    second.on('pageerror',error=>errors.push(error.message))
    const wallet=privateKeyToAccount(generatePrivateKey())
    await first.exposeFunction('testGuildWallet',async ({method,params}:{method:string,params?:[`0x${string}`,string]})=>{
      if(method==='eth_requestAccounts'||method==='eth_accounts') return [wallet.address]
      if(method==='eth_chainId') return '0x6545'
      if(method==='personal_sign'&&params?.[1]===wallet.address) return wallet.signMessage({message:hexToString(params[0])})
      throw new Error('Unexpected wallet request '+method)
    })
    await first.addInitScript(()=>{
      const adapter=window as typeof window & {ethereum:unknown,testGuildWallet:(args:unknown)=>unknown}
      adapter.ethereum={request:(args:unknown)=>adapter.testGuildWallet(args)}
    })
    await Promise.all([first.goto(live!),second.goto(live!)])
    await expect(first.locator('#guild-presence')).toContainText('2 in the Hall')
    await expect(second.locator('#guild-presence')).toContainText('2 in the Hall')

    await first.bringToFront()
    await first.keyboard.down('KeyW')
    await first.waitForTimeout(520)
    await first.keyboard.up('KeyW')
    await first.keyboard.down('KeyA')
    try {
      await expect(first.getByRole('button',{name:/Use Guild Registrar/})).toBeVisible({timeout:8000})
    } finally { await first.keyboard.up('KeyA') }
    await first.keyboard.press('KeyE')
    await first.getByRole('button',{name:'Connect wallet'}).click()
    await expect(first.getByRole('button',{name:'Sign out'})).toBeVisible()
    await first.reload()
    await expect(first.locator('#hall-member')).toContainText('Member')
    expect(errors).toEqual([])
  } finally { await member.close();await guest.close() }
})
