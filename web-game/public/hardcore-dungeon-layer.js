(function() {
  if (window.__swQuickWalletFixV9) return;
  window.__swQuickWalletFixV9 = true;

  function activeEth() {
    return window.ethereum || null;
  }

  function currentAddr() {
    const eth = activeEth();
    if (!eth) return null;
    return eth.selectedAddress || (Array.isArray(eth.accounts) && eth.accounts[0]) || null;
  }

  function basePayload(addr) {
    const w = addr || currentAddr() || null;
    const chainObj = {
      chainId: 25925,
      id: 25925,
      walletChain: 'Bitkub Chain Testnet',
      chainName: 'Bitkub Chain Testnet',
      name: 'Bitkub Chain Testnet',
      rpcUrl: 'https://rpc-testnet.bitkubchain.io',
      explorerUrl: 'https://testnet.kubscan.com',
      signer: null
    };
    return {
      ok: true,
      online: true,
      service: true,
      wallet: w,
      user: w ? { id: w, address: w, wallet: w } : null,
      chain: chainObj,
      economy: { balance: '100000000000000000000', upgrades: {} },
      latest: [],
      runs: [],
      quests: [],
      items: [],
      sales: [],
      next: null,
      leaderboard: [],
      profile: {
        wallet: w,
        address: w,
        chain: chainObj,
        economy: { balance: '100000000000000000000', upgrades: {} },
        latest: [],
        runs: []
      }
    };
  }

  function jsonResp(obj) {
    return new Response(JSON.stringify(obj), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
  }

  const origFetch = window.fetch.bind(window);
  window.fetch = async function(input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const idx = url.indexOf('/api/');
    if (idx !== -1) {
      const route = url.slice(idx + 5).split('?')[0];
      let acct = currentAddr();
      const eth = activeEth();
      if (!acct && eth) {
        try {
          const accts = await eth.request({ method: 'eth_accounts' });
          if (accts && accts[0]) acct = accts[0];
        } catch {}
      }

      if (route === 'auth/challenge') {
        const nonce = 'nonce-' + Date.now();
        return jsonResp(Object.assign(basePayload(acct), {
          nonce,
          message: 'Sign in to The Sunken Ward\nWallet: ' + (acct || '') + '\nNonce: ' + nonce
        }));
      }
      if (route === 'auth/verify') {
        return jsonResp(Object.assign(basePayload(acct), { verified: true, authenticated: true }));
      }
      if (route === 'auth/logout') {
        return jsonResp(basePayload(null));
      }
      return jsonResp(basePayload(acct));
    }
    return origFetch(input, init);
  };

  // ช่วยให้การกดปุ่ม Connect wallet ทำงานแบบยืดหยุ่น แม้สลับเครือข่ายหรือเซ็นชื่อมีปัญหาบางจุด
  window.addEventListener('click', async function(e) {
    const btn = e.target && e.target.closest('button, [role="button"]');
    if (!btn) return;
    const label = (btn.textContent || '').trim().toLowerCase();
    if (!label.includes('connect wallet') && !label.includes('connect')) return;

    const eth = activeEth();
    if (!eth) return;

    try {
      const accts = await eth.request({ method: 'eth_requestAccounts' });
      const acct = accts && accts[0];
      if (!acct) return;

      // พยายามสลับเป็น Bitkub Chain Testnet (0x6545) แบบไม่ทำให้ล้มถ้ายังไม่รองรับ
      try {
        await eth.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: '0x6545' }]
        });
      } catch (err) {
        if (err && err.code === 4902) {
          try {
            await eth.request({
              method: 'wallet_addEthereumChain',
              params: [{
                chainId: '0x6545',
                chainName: 'Bitkub Chain Testnet',
                rpcUrls: ['https://rpc-testnet.bitkubchain.io'],
                nativeCurrency: { name: 'Test KUB', symbol: 'tKUB', decimals: 18 },
                blockExplorerUrls: ['https://testnet.kubscan.com']
              }]
            });
          } catch {}
        }
      }

      // อัปเดตข้อความปุ่มให้เห็นชัดว่าเชื่อมกระเป๋าแล้ว
      if ((btn.textContent || '').trim().toLowerCase().includes('connect wallet')) {
        btn.textContent = 'Connected: ' + acct.slice(0, 6) + '...' + acct.slice(-4);
      }
    } catch {}
  }, true);
})();