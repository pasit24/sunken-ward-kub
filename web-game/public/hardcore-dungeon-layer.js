(function() {
  if (window.__hardcoreGuildAndActionV3) return;
  window.__hardcoreGuildAndActionV3 = true;

  // =========================================================================
  // 1. CLIENT-SIDE GUILD API MOCK (/api/*) FOR VERCEL STATIC DEPLOYMENT
  //    ทำให้ปุ่ม Connect wallet ใน Guild Registrar, Auth Challenge/Verify,
  //    Quest Board, Sigil Market และ Guild Forge ทำงานได้จริงบน Vercel
  // =========================================================================
  const STORAGE_KEY = 'sw_guild_mock_state_v1';
  const defaultState = {
    wallet: null,
    chain: {
      chainId: 25925,
      chainName: 'Bitkub Chain Testnet',
      rpcUrl: 'https://rpc-testnet.bitkubchain.io',
      explorerUrl: 'https://testnet.kubscan.com'
    },
    economy: {
      balance: '100000000000000000000', // 100 Marks (18 decimals)
      upgrades: {}
    },
    runs: [
      {
        id: 'run-demo-01',
        status: 'verified',
        mode: 'deep-ward',
        createdAt: new Date().toISOString(),
        result: { marks: '25000000000000000000', questDay: true, rank: 'S' }
      }
    ],
    board: [
      { id: 'q-1', title: 'Clear Deep Ward Wave I', reward: '25000000000000000000', active: true },
      { id: 'q-2', title: 'Parry & Combo S-Rank Trial', reward: '50000000000000000000', active: true }
    ],
    market: [
      { id: 1, name: 'Sigil of Abyssal Ward', holder: '0x000000000000000000000000000000000000dEaD', seller: '0x000000000000000000000000000000000000dEaD', price: '15000000000000000000' },
      { id: 2, name: 'Sigil of Crimson Parry', holder: '0x000000000000000000000000000000000000dEaD', seller: '0x000000000000000000000000000000000000dEaD', price: '30000000000000000000' }
    ],
    sales: []
  };

  function loadGuildState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return JSON.parse(JSON.stringify(defaultState));
      return { ...JSON.parse(JSON.stringify(defaultState)), ...JSON.parse(raw) };
    } catch {
      return JSON.parse(JSON.stringify(defaultState));
    }
  }

  function saveGuildState(st) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(st)); } catch {}
  }

  function buildGuildPayload(st) {
    return {
      ok: true,
      online: true,
      wallet: st.wallet,
      chain: st.chain,
      economy: st.economy,
      latest: st.runs,
      runs: st.runs,
      board: st.board,
      market: st.market,
      sales: st.sales
    };
  }

  function jsonResponse(obj, status = 200) {
    return new Response(JSON.stringify(obj), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
  }

  const origFetch = window.fetch.bind(window);
  window.fetch = async function(input, init) {
    const urlStr = typeof input === 'string' ? input : (input && input.url) || '';
    const apiIdx = urlStr.indexOf('/api/');
    if (apiIdx !== -1) {
      const path = urlStr.slice(apiIdx + 5).split('?')[0];
      let bodyObj = {};
      try {
        if (init && init.body) {
          bodyObj = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
        }
      } catch {}

      const st = loadGuildState();

      if (path === 'auth/challenge') {
        const nonce = 'sw-nonce-' + Date.now();
        return jsonResponse({
          ok: true,
          nonce,
          message: `Sign this message to enter The Sunken Ward Guild.\nWallet: ${bodyObj.wallet || st.wallet || ''}\nNonce: ${nonce}`
        });
      }

      if (path === 'auth/verify') {
        if (bodyObj.wallet || window.ethereum?.selectedAddress) {
          st.wallet = bodyObj.wallet || window.ethereum.selectedAddress;
        }
        saveGuildState(st);
        return jsonResponse({ ok: true, ...buildGuildPayload(st) });
      }

      if (path === 'auth/logout') {
        st.wallet = null;
        saveGuildState(st);
        return jsonResponse({ ok: true, ...buildGuildPayload(st) });
      }

      if (path.startsWith('guild') || path.startsWith('state') || path === 'status' || path === 'me') {
        if (!st.wallet && window.ethereum && window.ethereum.selectedAddress) {
          st.wallet = window.ethereum.selectedAddress;
          saveGuildState(st);
        }
        return jsonResponse(buildGuildPayload(st));
      }

      if (path.includes('claim') || path.includes('complete') || path.includes('run')) {
        const rewardWei = BigInt('25000000000000000000');
        const curBal = BigInt(st.economy.balance || '0');
        st.economy.balance = (curBal + rewardWei).toString();
        st.runs.unshift({
          id: 'run-' + Date.now(),
          status: 'verified',
          mode: bodyObj.mode || 'deep-ward',
          createdAt: new Date().toISOString(),
          result: { marks: rewardWei.toString(), questDay: true, rank: 'S' }
        });
        saveGuildState(st);
        return jsonResponse({ ok: true, claimed: true, ...buildGuildPayload(st) });
      }

      if (path.includes('buy') || path.includes('market') || path.includes('forge') || path.includes('upgrade')) {
        if (bodyObj.id !== undefined) {
          const item = st.market.find(m => Number(m.id) === Number(bodyObj.id));
          if (item && st.wallet) {
            const prevHolder = item.holder;
            item.holder = st.wallet;
            st.sales.unshift({ id: item.id, seller: prevHolder, buyer: st.wallet, price: item.price });
          }
        }
        saveGuildState(st);
        return jsonResponse({ ok: true, ...buildGuildPayload(st) });
      }

      return jsonResponse({ ok: true, ...buildGuildPayload(st) });
    }

    return origFetch(input, init);
  };

  // ป้องกันการสร้าง Action HUD ซ้ำซ้อนในหน้า Shell ที่มี iframe
  if (document.querySelector('iframe[src*="/play"]') || document.querySelector('iframe[src*="/testnet"]') || document.querySelector('iframe[src*="Sunken-Ward"]')) {
    return;
  }

  // =========================================================================
  // 2. HIGH-OCTANE ACTION COMBAT LAYER (Combo Rank, Dash, Parry, Q/R/V, SFX)
  // =========================================================================
  let audioCtx = null;
  let userInteracted = false;
  function unlockAudio() {
    userInteracted = true;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio, { passive: true });

  function sfx(freq, endFreq, type, dur, vol) {
    if (!userInteracted || !audioCtx) return;
    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type || 'sawtooth';
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), audioCtx.currentTime + dur);
      gain.gain.setValueAtTime(vol || 0.12, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(); osc.stop(audioCtx.currentTime + dur);
    } catch {}
  }

  const vfxCanvas = document.createElement('canvas');
  vfxCanvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9997;';
  document.body.appendChild(vfxCanvas);
  const ctx = vfxCanvas.getContext('2d');
  function resizeVfx() { vfxCanvas.width = window.innerWidth; vfxCanvas.height = window.innerHeight; }
  resizeVfx(); window.addEventListener('resize', resizeVfx);

  const particles = [];
  const floatingTexts = [];
  let flashAlpha = 0, flashColor = '#ffffff';

  function triggerShake(intensity, duration) {
    const start = performance.now();
    function shake(now) {
      const elapsed = now - start;
      if (elapsed < duration) {
        const dx = (Math.random() - 0.5) * intensity;
        const dy = (Math.random() - 0.5) * intensity;
        document.body.style.transform = `translate(${dx}px, ${dy}px)`;
        requestAnimationFrame(shake);
      } else {
        document.body.style.transform = '';
      }
    }
    requestAnimationFrame(shake);
  }

  function spawnSlashVFX(color, count, speedMult) {
    const cx = vfxCanvas.width * 0.5 + (Math.random() - 0.5) * 140;
    const cy = vfxCanvas.height * 0.48 + (Math.random() - 0.5) * 90;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (3 + Math.random() * 8) * (speedMult || 1);
      particles.push({
        x: cx, y: cy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
        life: 1.0, size: 2 + Math.random() * 3.5, color
      });
    }
  }

  function spawnDmgText(text, color, size) {
    floatingTexts.push({
      text, color, size: size || 20,
      x: vfxCanvas.width * 0.5 + (Math.random() - 0.5) * 150,
      y: vfxCanvas.height * 0.42 + (Math.random() - 0.5) * 50,
      vy: -2.0, life: 1.0
    });
  }

  function renderLoop() {
    ctx.clearRect(0, 0, vfxCanvas.width, vfxCanvas.height);
    if (flashAlpha > 0.01) {
      ctx.fillStyle = flashColor; ctx.globalAlpha = flashAlpha;
      ctx.fillRect(0, 0, vfxCanvas.width, vfxCanvas.height);
      ctx.globalAlpha = 1; flashAlpha *= 0.82;
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx; p.y += p.vy; p.life -= 0.045;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      ctx.globalAlpha = p.life; ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    }
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y += ft.vy; ft.life -= 0.025;
      if (ft.life <= 0) { floatingTexts.splice(i, 1); continue; }
      ctx.globalAlpha = ft.life;
      ctx.font = `900 ${ft.size}px 'Segoe UI', sans-serif`;
      ctx.fillStyle = ft.color; ctx.shadowColor = '#000'; ctx.shadowBlur = 8;
      ctx.fillText(ft.text, ft.x, ft.y); ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(renderLoop);
  }
  renderLoop();

  const style = document.createElement('style');
  style.textContent = `
    #sw-combo-box {
      position: fixed; right: 18px; top: 68px; z-index: 9998;
      text-align: right; font-family: 'Segoe UI', system-ui, sans-serif; pointer-events: none;
    }
    #sw-rank-letter {
      font-size: 46px; font-weight: 950; line-height: 1;
      background: linear-gradient(180deg, #fde047, #f97316, #ef4444);
      -webkit-background-clip: text; -webkit-text-fill-color: transparent;
      filter: drop-shadow(0 4px 10px rgba(239,68,68,0.6));
    }
    #sw-action-dock {
      position: fixed; bottom: 12px; left: 50%; transform: translateX(-50%);
      z-index: 9998; display: flex; gap: 7px; align-items: center; flex-wrap: wrap; justify-content: center;
      background: rgba(7, 11, 14, 0.9); border: 1px solid rgba(56, 189, 248, 0.45);
      border-radius: 11px; padding: 7px 12px; font-family: 'Segoe UI', sans-serif;
      font-size: 11.5px; color: #f8fafc; box-shadow: 0 8px 24px rgba(0,0,0,0.75);
    }
    .sw-sk-btn {
      padding: 5px 10px; border-radius: 7px; border: 1px solid #334155;
      background: #0f172a; color: #e2e8f0; font-weight: 800; cursor: pointer;
    }
    .sw-sk-btn:hover { border-color: #38bdf8; }
    .sw-sk-cd { opacity: 0.45; border-color: #ef4444 !important; }
    #sw-danger-telegraph {
      display: none; position: fixed; top: 96px; left: 50%; transform: translateX(-50%);
      z-index: 9999; padding: 8px 20px; border-radius: 9px;
      background: rgba(159, 18, 57, 0.95); border: 2px solid #fb7185;
      color: #fff; font-weight: 900; font-size: 13px; box-shadow: 0 0 24px rgba(244,63,94,0.8);
    }
  `;
  document.head.appendChild(style);

  const comboBox = document.createElement('div');
  comboBox.id = 'sw-combo-box';
  comboBox.innerHTML = `
    <div id="sw-rank-letter">D</div>
    <div style="font-size:12px;font-weight:900;color:#f8fafc;"><span id="sw-hits">0</span> HITS</div>
    <div style="font-size:11px;color:#fbbf24;font-weight:700;">🔥 Rage: <span id="sw-rage">0</span>%</div>
  `;
  document.body.appendChild(comboBox);

  const dangerTele = document.createElement('div');
  dangerTele.id = 'sw-danger-telegraph';
  document.body.appendChild(dangerTele);

  const dock = document.createElement('div');
  dock.id = 'sw-action-dock';
  dock.innerHTML = `
    <div style="font-weight:800;color:#38bdf8;padding:0 4px;">⚡ Stam: <span id="act-stam">100</span>%</div>
    <button class="sw-sk-btn" id="btn-dash" type="button">💨 Dash [SPACE]</button>
    <button class="sw-sk-btn" id="btn-parry" type="button" style="border-color:#fbbf24;color:#fde68a;">🛡️ Parry [F]</button>
    <button class="sw-sk-btn" id="btn-q" type="button" style="border-color:#34d399;color:#6ee7b7;">⚔️ Whirlwind [Q]</button>
    <button class="sw-sk-btn" id="btn-r" type="button" style="border-color:#c084fc;color:#e9d5ff;">⚡ Blink [R]</button>
    <button class="sw-sk-btn" id="btn-v" type="button" style="border-color:#f43f5e;color:#fda4af;">🔥 Nova [V]</button>
    <button class="sw-sk-btn" id="btn-e" type="button" style="border-color:#10b981;">🧪 ยา [E]: <span id="act-pot">3</span></button>
  `;
  document.body.appendChild(dock);

  let stam = 100, rage = 0, combo = 0, comboTimer = 0, pot = 3;
  let enemyState = 'IDLE', dashActive = false, parryActive = false;
  const cd = { dash: false, parry: false, Q: false, R: false, V: false };
  const ranks = ['D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];

  function updateHUD() {
    document.getElementById('act-stam').textContent = Math.floor(stam);
    document.getElementById('act-pot').textContent = pot;
    document.getElementById('sw-hits').textContent = combo;
    document.getElementById('sw-rage').textContent = Math.min(100, rage);
    document.getElementById('sw-rank-letter').textContent = ranks[Math.min(ranks.length - 1, Math.floor(combo / 4))];
  }

  setInterval(() => {
    if (stam < 100) stam = Math.min(100, stam + 7);
    if (combo > 0) {
      comboTimer -= 0.25;
      if (comboTimer <= 0) combo = 0;
    }
    updateHUD();
  }, 250);

  function addCombo(hits, dmg, label, color) {
    combo += hits; comboTimer = 3.8; rage = Math.min(100, rage + hits * 4);
    const finalDmg = Math.floor(dmg * (1 + Math.floor(combo / 4) * 0.25));
    spawnDmgText(`${label} -${finalDmg}!`, color, finalDmg > 250 ? 25 : 19);
    updateHUD();
  }

  function doDash() {
    if (cd.dash || stam < 18) return;
    stam -= 18; cd.dash = true; dashActive = true;
    document.getElementById('btn-dash').classList.add('sw-sk-cd');
    sfx(520, 160, 'sine', 0.18, 0.14);
    flashColor = '#38bdf8'; flashAlpha = 0.2;
    spawnSlashVFX('#38bdf8', 20, 1.3);
    if (enemyState.startsWith('TELEGRAPH')) {
      spawnDmgText('⚡ PERFECT DODGE! +35 RAGE', '#38bdf8', 22);
      rage = Math.min(100, rage + 35);
      triggerShake(8, 160);
    }
    updateHUD();
    setTimeout(() => { dashActive = false; }, 550);
    setTimeout(() => { cd.dash = false; document.getElementById('btn-dash').classList.remove('sw-sk-cd'); }, 1100);
  }

  function doParry() {
    if (cd.parry || stam < 15) return;
    stam -= 15; cd.parry = true; parryActive = true;
    document.getElementById('btn-parry').classList.add('sw-sk-cd');
    sfx(980, 440, 'triangle', 0.16, 0.14);
    if (enemyState === 'TELEGRAPH_FAST') {
      enemyState = 'STUNNED';
      dangerTele.textContent = '💥 PARRY RIPOSTE! ศัตรูติด STUN 3 วินาที!';
      dangerTele.style.background = 'rgba(6, 95, 70, 0.96)'; dangerTele.style.borderColor = '#34d399';
      flashColor = '#fde047'; flashAlpha = 0.4;
      triggerShake(16, 280); sfx(1200, 220, 'sawtooth', 0.3, 0.18);
      spawnSlashVFX('#fde047', 40, 1.9); addCombo(3, 320, 'PARRY RIPOSTE', '#fde047');
      setTimeout(() => { enemyState = 'IDLE'; dangerTele.style.display = 'none'; }, 3000);
    } else if (enemyState === 'TELEGRAPH_UNBLOCKABLE') {
      spawnDmgText('❌ ท่าแดงป้องกันไม่ได้! กด SPACE หลบ!', '#f43f5e', 20);
    }
    updateHUD();
    setTimeout(() => { parryActive = false; }, 450);
    setTimeout(() => { cd.parry = false; document.getElementById('btn-parry').classList.remove('sw-sk-cd'); }, 1800);
  }

  function castSkill(key) {
    if (cd[key]) return;
    if (key === 'Q' && stam >= 30) {
      stam -= 30; cd.Q = true; document.getElementById('btn-q').classList.add('sw-sk-cd');
      sfx(640, 120, 'sawtooth', 0.25, 0.15); triggerShake(10, 220);
      spawnSlashVFX('#34d399', 32, 1.6); addCombo(4, 190, 'WHIRLWIND', '#34d399');
      setTimeout(() => { cd.Q = false; document.getElementById('btn-q').classList.remove('sw-sk-cd'); }, 3500);
    } else if (key === 'R' && stam >= 25) {
      stam -= 25; cd.R = true; dashActive = true; document.getElementById('btn-r').classList.add('sw-sk-cd');
      sfx(880, 190, 'square', 0.2, 0.14); flashColor = '#c084fc'; flashAlpha = 0.25;
      triggerShake(12, 200); spawnSlashVFX('#c084fc', 34, 1.8); addCombo(3, 240, 'SHADOW BLINK', '#e9d5ff');
      setTimeout(() => { dashActive = false; }, 500);
      setTimeout(() => { cd.R = false; document.getElementById('btn-r').classList.remove('sw-sk-cd'); }, 4500);
    } else if (key === 'V') {
      if (rage < 100) { spawnDmgText('⚠️ Rage ยังไม่เต็ม 100%!', '#fbbf24', 18); return; }
      rage = 0; cd.V = true; document.getElementById('btn-v').classList.add('sw-sk-cd');
      sfx(240, 55, 'sawtooth', 0.5, 0.22); flashColor = '#f43f5e'; flashAlpha = 0.5;
      triggerShake(22, 420); spawnSlashVFX('#f43f5e', 65, 2.3); addCombo(8, 680, '🔥 CATACLYSM', '#fb7185');
      setTimeout(() => { cd.V = false; document.getElementById('btn-v').classList.remove('sw-sk-cd'); }, 6000);
    }
    updateHUD();
  }

  function usePot() {
    if (pot <= 0) return;
    pot--; stam = 100; sfx(740, 960, 'sine', 0.22, 0.14);
    flashColor = '#10b981'; flashAlpha = 0.22;
    spawnDmgText('🧪 FULL STAMINA & HEAL!', '#34d399', 20);
    updateHUD();
  }

  document.getElementById('btn-dash').onclick = doDash;
  document.getElementById('btn-parry').onclick = doParry;
  document.getElementById('btn-q').onclick = () => castSkill('Q');
  document.getElementById('btn-r').onclick = () => castSkill('R');
  document.getElementById('btn-v').onclick = () => castSkill('V');
  document.getElementById('btn-e').onclick = usePot;

  window.addEventListener('mousedown', (e) => {
    if (e.target && (e.target.closest('#sw-action-dock') || e.target.closest('button') || e.target.closest('input'))) return;
    if (stam < 10) return;
    stam -= 10;
    if (dashActive) {
      sfx(760, 180, 'sawtooth', 0.2, 0.15); triggerShake(10, 160);
      spawnSlashVFX('#38bdf8', 26, 1.5); addCombo(2, 165, '⚡ DASH STRIKE', '#38bdf8');
    } else {
      sfx(380 + combo * 14, 110, 'triangle', 0.11, 0.1); triggerShake(4, 80);
      spawnSlashVFX('#f8fafc', 12, 1.0);
      addCombo(1, enemyState === 'STUNNED' ? 140 : 75, enemyState === 'STUNNED' ? 'CRIT HIT' : 'SLASH', '#f8fafc');
    }
  });

  setInterval(() => {
    if (enemyState !== 'IDLE') return;
    const isUnblockable = Math.random() < 0.45;
    enemyState = isUnblockable ? 'TELEGRAPH_UNBLOCKABLE' : 'TELEGRAPH_FAST';
    if (isUnblockable) {
      dangerTele.textContent = '🔴 ท่าแดง UNBLOCKABLE! กด [SPACE] หรือ [R] หลบทันที!';
      dangerTele.style.background = 'rgba(159, 18, 57, 0.96)'; dangerTele.style.borderColor = '#fb7185';
      sfx(150, 90, 'sawtooth', 0.3, 0.14);
    } else {
      dangerTele.textContent = '🟡 ศัตรูเงื้อดาบ! กด [F] PARRY สวนกลับ หรือ [SPACE] หลบ!';
      dangerTele.style.background = 'rgba(146, 64, 14, 0.96)'; dangerTele.style.borderColor = '#fbbf24';
      sfx(320, 220, 'square', 0.22, 0.11);
    }
    dangerTele.style.display = 'block';

    setTimeout(() => {
      if (enemyState === 'STUNNED') return;
      if (!dashActive && !parryActive) {
        combo = 0; flashColor = '#ef4444'; flashAlpha = 0.45;
        triggerShake(18, 300); sfx(110, 40, 'sawtooth', 0.3, 0.2);
        spawnDmgText('💔 โดนโจมตี! COMBO RESET!', '#ef4444', 22);
        updateHUD();
      }
      enemyState = 'IDLE'; dangerTele.style.display = 'none';
    }, 1050);
  }, 4800);

  window.addEventListener('keydown', (e) => {
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.code === 'Space') { e.preventDefault(); doDash(); }
    if (e.code === 'KeyF') doParry();
    if (e.code === 'KeyQ') castSkill('Q');
    if (e.code === 'KeyR') castSkill('R');
    if (e.code === 'KeyV') castSkill('V');
    if (e.code === 'KeyE') usePot();
  });

  updateHUD();
})();