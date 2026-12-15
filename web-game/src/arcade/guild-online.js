import { encodeFunctionData, formatEther, parseAbi, parseEther, stringToHex } from 'viem';
import { ECONOMY_SIGNATURES, UPGRADE_CATALOG } from '../../../packages/game-core/src/economy.ts';

const abi = parseAbi(ECONOMY_SIGNATURES);
const el = id => document.getElementById(id);
const same = (a,b) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());
const short = wallet => wallet.slice(0,6) + '…' + wallet.slice(-4);
const marks = value => formatEther(BigInt(value)) + ' Marks';
let provider;
window.addEventListener('eip6963:announceProvider',event => { provider ??= event.detail.provider; });
window.dispatchEvent(new Event('eip6963:requestProvider'));

export async function guildFetch(path,body,options={}) {
  const response = await fetch('/api/' + path,{
    ...options,
    ...(body === undefined ? {} : {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),
    signal:AbortSignal.timeout(8500),
  });
  if (!(response.headers.get('content-type') ?? '').includes('application/json')) throw new Error('Guild service is offline');
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error ?? 'Guild request failed');
    error.status = response.status;
    throw error;
  }
  return data;
}

function line(host,text) {
  const row = document.createElement('p');
  row.textContent = text;
  host.append(row);
  return row;
}

function button(host,title,action,disabled=false) {
  const node = document.createElement('button');
  node.className = 'secondary';
  node.type = 'button';
  node.textContent = title;
  node.onclick = action;
  node.disabled = disabled;
  host.append(node);
  return node;
}

export function createGuild(resume) {
  let current, service, watching, station, pending = false, revision = 0;
  const claimable = (run,target) => button(target,'Claim ' + run.result.marks + ' Marks', () => perform(async () => {
    const claim = await guildFetch('runs/' + run.id + '/claim');
    if (claim.claimed) return 'Already claimed';
    await send('claimRun',[{...claim.message,deadline:BigInt(claim.message.deadline)},claim.signature]);
    return 'Marks confirmed on-chain';
  }), !current?.chain?.signer);

  async function refresh(fresh=false) {
    const request = ++revision;
    try {
      const profile = await guildFetch(fresh ? 'profile?fresh' : 'profile');
      if (request !== revision) return;
      current = profile;
      service = true;
    } catch (error) {
      if (request !== revision) return;
      service = false;
      if (!current) render();
      throw error;
    }
    render();
  }

  function activeProvider() {
    const wallet = provider ?? window.ethereum;
    if (!wallet) throw new Error('Open the game inside an injected wallet browser, such as MetaMask, to join the guild.');
    return wallet;
  }

  function network(wallet) {
    const { chainId, walletChain } = current.chain;
    const id = '0x' + chainId.toString(16);
    return wallet.request({method:'eth_chainId'}).then(async actual => {
      if (Number(actual) === chainId) return;
      try { await wallet.request({method:'wallet_switchEthereumChain',params:[{chainId:id}]}); }
      catch (error) {
        if (Number(error.code) !== 4902 || chainId !== 25925) throw error;
        await wallet.request({method:'wallet_addEthereumChain',params:[{chainId:id,chainName:walletChain,
          rpcUrls:['https://rpc-testnet.bitkubchain.io'],nativeCurrency:{name:'Test KUB',symbol:'tKUB',decimals:18}}]});
        if (Number(await wallet.request({method:'eth_chainId'})) !== chainId)
          await wallet.request({method:'wallet_switchEthereumChain',params:[{chainId:id}]});
      }
    });
  }

  function watch(wallet) {
    if (watching === wallet) return;
    watching = wallet;
    wallet.on?.('accountsChanged',accounts => {
      if (current?.wallet && !same(accounts[0],current.wallet)) void signOut().catch(() => {});
    });
  }

  async function signOut() {
    current = {...current,wallet:null,latest:[],economy:null};
    render();
    await guildFetch('auth/logout',{});
    await refresh();
  }

  async function signIn() {
    if (!service) await refresh();
    const wallet = activeProvider();
    const [account] = await wallet.request({method:'eth_requestAccounts'});
    if (!account) throw new Error('Select a wallet account');
    await network(wallet);
    const challenge = await guildFetch('auth/challenge',{wallet:account,chainId:current.chain.chainId});
    const signature = await wallet.request({method:'personal_sign',params:[stringToHex(challenge.message),account]});
    await guildFetch('auth/verify',{nonce:challenge.nonce,signature});
    watch(wallet);
    return 'Signed in to the guild';
  }

  async function send(functionName,args) {
    const profile = current;
    if (!profile?.wallet || !profile.chain.contract) throw new Error('No economy contract is configured');
    const wallet = activeProvider();
    await network(wallet);
    const [account] = await wallet.request({method:'eth_accounts'});
    if (!same(account,profile.wallet)) throw new Error('Choose the same wallet account used to join the guild');
    const gasPrice = await wallet.request({method:'eth_gasPrice'});
    const hash = await wallet.request({method:'eth_sendTransaction',params:[{
      from:account,to:profile.chain.contract,data:encodeFunctionData({abi,functionName,args}),gasPrice,type:'0x0',
    }]});
    status('Waiting for confirmation · ' + hash.slice(0,12) + '…');
    for (let attempt=0; attempt<45; attempt++) {
      if (Number(await wallet.request({method:'eth_chainId'})) !== profile.chain.chainId)
        throw new Error('Return to the transaction network to check confirmation');
      const receipt = await wallet.request({method:'eth_getTransactionReceipt',params:[hash]});
      if (receipt) {
        if (receipt.status !== '0x1' || !same(receipt.to,profile.chain.contract) || !same(receipt.from,account))
          throw new Error('The transaction failed · ' + hash);
        return receipt;
      }
      await new Promise(resolve => setTimeout(resolve,2000));
    }
    throw new Error('Transaction is pending · ' + hash);
  }

  function status(message) {
    el('guild-status').textContent = message;
    const result = el('claim-status');
    if (result && !el('overlay').hidden) result.textContent = message;
  }

  async function perform(action) {
    if (pending) return;
    pending = true;
    status('Working…');
    try {
      status(await action() ?? 'Saved');
      await refresh(true);
      if (station === 'market') await market();
      if (station === 'board') await board();
    } catch (error) { status(error.shortMessage ?? error.message); }
    finally { pending = false; }
  }

  function render() {
    const user = current?.wallet;
    const balance = current?.economy?.balance;
    const ranks = current?.economy?.ranks ?? 0;
    const sigil = current?.economy?.equipped;
    el('hall-member').textContent = user
      ? ['Member ' + short(user),balance == null ? '' : marks(balance),sigil && sigil !== '0' ? '✦ Ward Sigil' : ''].filter(Boolean).join(' · ')
      : 'Guest';
    el('guild-account').textContent = user ? short(user) + ' · ' + current.chain.walletChain : 'Sign in to enter Deep Ward and earn verified rewards.';
    const auth = el('guild-auth');
    auth.textContent = user ? 'Sign out' : 'Connect wallet';
    auth.onclick = () => perform(user ? signOut : signIn);
    const history = el('guild-history');
    history.replaceChildren();
    for (const run of current?.latest ?? []) {
      if (run.status === 'active') {
        button(history,'Recover ' + (run.mode === 'deep' ? 'Deep Ward' : 'The Ward'),() => perform(() => resume(run.id)));
        continue;
      }
      if (run.status !== 'verified' || !run.result?.marks) continue;
      const row = line(history,(run.mode === 'deep' ? 'Deep Ward' : 'The Ward') + ' · ' + run.result.score + ' points ');
      claimable(run,row);
    }
    const list = el('forge-items');
    list.replaceChildren();
    const groups = new Map();
    for (const item of UPGRADE_CATALOG) {
      if (!groups.has(item.kind)) {
        const section = document.createElement('section');
        const title = document.createElement('h3');
        const items = document.createElement('ul');
        title.textContent = item.kind;
        section.append(title,items);
        list.append(section);
        groups.set(item.kind,items);
      }
      const row = document.createElement('li');
      const owned = Boolean(ranks & (1 << item.id));
      groups.get(item.kind).append(row);
      const control = button(row,'',() => perform(async () => {
        await send('buyUpgrade',[item.id]);
        return item.name + ' confirmed';
      }),owned || !current?.chain?.contract || balance == null || BigInt(balance) < parseEther(String(item.price)));
      const label = document.createElement('span'), detail = document.createElement('small'), price = document.createElement('strong');
      label.textContent = item.name;
      detail.textContent = item.effect;
      label.append(detail);
      price.textContent = owned ? 'Owned' : item.price + ' Marks';
      control.append(label,price);
    }
    el('quest-status').textContent = current?.quest?.earned ? 'Daily reward earned' : current?.quest?.accepted ? 'Quest accepted' : 'Clear two floors of Deep Ward for 40 Marks.';
    el('quest-accept').disabled = !user || current?.quest?.accepted;
    el('quest-accept').onclick = () => perform(() => guildFetch('quests/accept',{}).then(() => 'Quest accepted'));
  }

  async function board() {
    const mode = el('board-mode').value;
    const body = el('guild-board');
    const response = await guildFetch('leaderboard?mode=' + mode);
    if (mode !== el('board-mode').value) return;
    body.replaceChildren();
    if (!response.entries.length) line(body,'No verified runs yet.');
    for (const entry of response.entries) {
      const row = document.createElement('li');
      row.textContent = short(entry.wallet) + ' · ' + entry.score + ' points';
      body.append(row);
    }
  }

  async function market(before) {
    const body = el('market-items');
    body.replaceChildren();
    if (!current?.chain?.contract) { line(body,'The market needs a configured test contract.'); return; }
    const {items,sales,next} = await guildFetch('market' + (before ? '?before=' + before : ''));
    body.replaceChildren();
    const user = current.wallet, equipped = current.economy?.equipped;
    if (!items.length) line(body,'Win a verified run to earn the first Ward Sigil.');
    for (const item of items) {
      const own = same(item.holder,user), listed = item.price !== '0', id = BigInt(item.id);
      if (!own && !listed) continue;
      const row = line(body,'Ward Sigil #' + item.id + (listed ? ' · ' + marks(item.price) : ' · Owned'));
      if (own) {
        button(row,equipped === item.id ? 'Equipped' : 'Equip',() => perform(() => send('equipSigil',[id]).then(() => 'Sigil equipped')),equipped === item.id);
        if (listed) button(row,'Cancel listing',() => perform(() => send('cancelListing',[id]).then(() => 'Listing cancelled')));
        else {
          const input = document.createElement('input');
          input.type = 'text';
          input.inputMode = 'decimal';
          input.placeholder = 'Price in Marks';
          input.setAttribute('aria-label','Price for Ward Sigil ' + item.id);
          row.append(input);
          button(row,'List',() => perform(async () => {
            const value = input.value.trim();
            if (!/^\d{1,39}(\.\d{1,18})?$/.test(value)) throw new Error('Enter a valid price in Marks');
            const price = parseEther(value);
            if (price <= 0n || price >= 1n << 128n) throw new Error('Price is out of range');
            await send('listItem',[id,price]);
            return 'Sigil listed';
          }));
        }
      } else button(row,'Buy',() => perform(() => send('buyItem',[id,item.holder,BigInt(item.price)]).then(() => 'Sale confirmed')),
        !user || current.economy?.balance == null || BigInt(current.economy.balance) < BigInt(item.price));
    }
    if (before) button(body,'Newest items',() => void market().catch(error => status(error.message)));
    if (next) button(body,'Older items',() => void market(next).catch(error => status(error.message)));
    const activity = el('market-sales');
    activity.replaceChildren();
    for (const sale of sales) line(activity,'Sigil #' + sale.id + ' · ' + short(sale.seller) + ' → ' + short(sale.buyer) + ' · ' + marks(sale.price));
    if (!sales.length) line(activity,'No sales yet.');
  }

  render();
  el('board-mode').onchange = () => void board().catch(error => status(error.message));
  return {
    get wallet() { return current?.wallet; },
    get online() { return service; },
    boot:async () => {
      try {
        await refresh();
        const wallet = provider ?? window.ethereum;
        if (wallet) watch(wallet);
      } catch {}
    },
    async open(name) {
      station = name;
      status('');
      try {
        await refresh();
        if (name === 'board') await board();
        if (name === 'market') await market();
      } catch (error) { status(error.message); }
    },
    completed(run,target) {
      const note = target.querySelector('#member-result');
      note.textContent = run.status === 'verified'
        ? 'Verified · ' + run.result.marks + ' Marks' + (run.result.questDay ? ' including daily bonus' : '')
        : 'Run ' + run.status;
      if (run.status === 'verified' && run.result.marks > 0) claimable(run,note);
    },
  };
}
