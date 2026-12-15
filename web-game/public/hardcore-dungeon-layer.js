(function() {
  if (window.__swSignInFixV7) return;
  window.__swSignInFixV7 = true;

  function getWalletAddress() {
    const eth = window.ethereum;
    if (!eth) return null;
    return eth.selectedAddress || (Array.isArray(eth.accounts) && eth.accounts[0]) || null;
  }

  function makeGuildState(addr) {
    const wallet = addr || getWalletAddress() || null;
    return {
      ok: true,
      online: true,
      service: true,
      wallet: wallet,
      user: wallet ? { address: wallet, wallet: wallet, name: wallet.slice(0, 6) + '...' + wallet.slice(-4) } : null,
      chain: {
        chainId: 25925,
        id: 25925,
        chainName: 'Bitkub Chain Testnet',
        name: 'Bitkub Chain Testnet',
        rpcUrl: 'https://rpc-testnet.bitkubchain.io',
        explorerUrl: 'https://testnet.kubscan.com'
      },
      economy: {
        balance: '100000000000000000000',
        upgrades: {}
      },
      latest: [],
      runs: [],
      quests: [],
      items: [],
      sales: [],
      next: null,
      leaderboard: [],
      profile: wallet ? { wallet: wallet, address: wallet } : null
    };
  }

  function sendJson(obj, status) {
    return new Response(JSON.stringify(obj), {
      status: status || 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
  }

  const origFetch = window.fetch.bind(window);
  window.fetch = async function(input, init) {
    const urlStr = typeof input === 'string' ? input : (input && input.url) || '';
    const apiIdx = urlStr.indexOf('/api/');
    if (apiIdx !== -1) {
      const cleanPath = urlStr.slice(apiIdx + 5).split('?')[0];
      let bodyData = {};
      try {
        if (init && init.body) {
          bodyData = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
        }
      } catch {}

      let acct = bodyData.wallet || getWalletAddress();
      if (!acct && window.ethereum) {
        try {
          const accts = await window.ethereum.request({ method: 'eth_accounts' });
          if (accts && accts[0]) acct = accts[0];
        } catch {}
      }

      if (cleanPath === 'auth/challenge') {
        const nonce = 'nonce-' + Date.now();
        const msg = 'Sign in to The Sunken Ward\nWallet: ' + (acct || '') + '\nNonce: ' + nonce;
        return sendJson(Object.assign(makeGuildState(acct), { nonce: nonce, message: msg }));
      }

      if (cleanPath === 'auth/verify') {
        return sendJson(Object.assign(makeGuildState(acct), { verified: true }));
      }

      if (cleanPath === 'auth/logout') {
        return sendJson(makeGuildState(null));
      }

      return sendJson(makeGuildState(acct));
    }

    return origFetch(input, init);
  };
})();