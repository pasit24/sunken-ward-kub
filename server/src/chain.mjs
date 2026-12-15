import { createPublicClient,defineChain,getAddress,http,isAddress,parseAbi,parseEther,verifyMessage } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { CLAIM_TYPES,ECONOMY_SIGNATURES,FORGE_UPGRADE,UPGRADE_CATALOG } from '../../packages/game-core/src/economy.ts';
const abi = parseAbi(ECONOMY_SIGNATURES);

export async function configureChain({chainId=25925,rpc, contract, signingKey} = {}) {
  if (![25925,31337].includes(chainId)) throw new Error('Only KUB Testnet or a local Hardhat chain is enabled');
  if (contract && (!isAddress(contract) || !rpc)) throw new Error('Configure a valid economy address and an RPC together');
  if (signingKey && !contract) throw new Error('A reward signer requires an economy contract');
  const definition = defineChain({
    id:chainId,name:chainId===25925?'KUB Testnet':'Ward Local Test',
    nativeCurrency:{ name:chainId===25925?'Test KUB':'Test Ether',symbol:chainId===25925?'tKUB':'ETH',decimals:18 },
    rpcUrls:{default:{http:rpc?[rpc]:[]}},
  });
  const client=rpc ? createPublicClient({chain:definition,transport:http(rpc,{timeout:4500,retryCount:0})}) : null;
  if (client && await client.getChainId() !== chainId) throw new Error('Economy RPC is on a different chain');
  const signer=signingKey ? privateKeyToAccount(signingKey) : null;
  const read=(functionName,args=[])=>client.readContract({address:contract,abi,functionName,args});
  if (contract) {
    const newest = UPGRADE_CATALOG.find(item=>item.id===FORGE_UPGRADE.focus);
    const price = await read('upgradePrice',[newest.id]).catch(()=>null);
    if (price !== parseEther(String(newest.price))) throw new Error('Deploy the WardEconomy contract with the expanded Forge catalog');
  }
  if (signer && getAddress(await read('rewardSigner')) !== signer.address) throw new Error('Configured reward signer does not match the contract');
  const cache = new Map();
  const summary = async (wallet,force=false)=>{
    if (!contract) return {ranks:0,balance:null,equipped:'0'};
    if (!force && cache.get(wallet)?.until > Date.now()) return cache.get(wallet).value;
    const [ranks,balance,equipped]=await Promise.all([read('upgrades',[wallet]),read('balanceOf',[wallet]),read('equipped',[wallet])]);
    const value={ranks,balance:balance.toString(),equipped:equipped.toString()};
    if (cache.size >= 200) cache.delete(cache.keys().next().value);
    cache.set(wallet,{until:Date.now()+6000,value});
    return value;
  };
  async function market(before) {
    if (!contract) return {items:[],sales:[],next:null};
    const [count,salesCount]=await Promise.all([read('itemCount'),read('saleCount')]);
    const supplied=before && /^\d{1,24}$/.test(before) ? BigInt(before) : count;
    const start=supplied<count?supplied:count;
    const ids=[]; for(let i=start;i>0n&&ids.length<12;i--) ids.push(i);
    const sales=[]; for(let i=salesCount-1n;i>=0n&&sales.length<4;i--) sales.push(i);
    const itemRows=await Promise.all(ids.map(async id=>{
      const [holder,price]=await read('items',[id]); return {id:id.toString(),holder,price:price.toString()};
    }));
    const history=await Promise.all(sales.map(async index=>{
      const [itemId,seller,buyer,price]=await read('sales',[index]);
      return {id:itemId.toString(),seller,buyer,price:price.toString()};
    }));
    return {items:itemRows,sales:history,next:start>12n?(start-12n).toString():null};
  }
  return {
    config:{chainId,contract:contract??null,signer:Boolean(signer),walletChain:definition.name},
    async verify(wallet,message,signature) {
      if (client) return client.verifyMessage({address:wallet,message,signature});
      return verifyMessage({address:wallet,message,signature});
    },
    async readUpgrades(wallet) { return (await summary(wallet,true)).ranks; },
    summary, market,
    async claim(wallet,run) {
      if (!signer || !contract) return null;
      if (await read('claimed',[run.id])) return {claimed:true};
      const deadline=Math.floor(Date.now()/1000)+600;
      const message={player:wallet,runId:run.id,mode:run.mode==='deep'?1:0,rules:1,
        rooms:run.result.rooms,kills:run.result.kills,questDay:run.result.questDay,deadline,victory:run.result.victory};
      const signature=await signer.signTypedData({
        domain:{ name:'Sunken Ward',version:'1',chainId,verifyingContract:contract },types:CLAIM_TYPES,
        primaryType:'Claim',message:{...message,deadline:BigInt(deadline)},
      });
      return {message,signature};
    },
  };
}
