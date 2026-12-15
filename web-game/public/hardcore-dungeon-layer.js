(function() {
  if (window.__hardcoreDungeonMounted) return;
  window.__hardcoreDungeonMounted = true;

  // 1. สร้างระบบเสียง Arcade WebAudio SFX (ฟันดาบ / Parry / เก็บของ / บอส)
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  function playSFX(freq, type, dur, vol) {
    try {
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.35), audioCtx.currentTime + dur);
      gain.gain.setValueAtTime(vol || 0.12, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(); osc.stop(audioCtx.currentTime + dur);
    } catch(e) {}
  }

  // 2. เพิ่ม HUD เสริม (Stamina / Parry F / Potion E / Merchant B / Boss Phase) ที่ไม่ทับ UI หลักของเพื่อน
  const style = document.createElement('style');
  style.textContent = `
    #sw-tactical-bar {
      position: fixed; bottom: 12px; right: 14px; z-index: 9999;
      display: flex; gap: 8px; align-items: center; flex-wrap: wrap;
      background: rgba(9, 14, 13, 0.9); border: 1px solid rgba(52, 211, 153, 0.45);
      border-radius: 10px; padding: 7px 12px; font-family: 'Segoe UI', system-ui, sans-serif;
      font-size: 12px; color: #ecfdf5; box-shadow: 0 8px 24px rgba(0,0,0,0.65);
    }
    .sw-pill { padding: 3px 8px; border-radius: 6px; background: #13221c; font-weight: 700; }
    .sw-key { background: #064e3b; color: #6ee7b7; padding: 1px 5px; border-radius: 4px; font-size: 10px; }
    #sw-telegraph {
      display: none; position: fixed; bottom: 68px; left: 50%; transform: translateX(-50%);
      z-index: 10000; padding: 8px 18px; border-radius: 8px;
      background: rgba(127, 29, 29, 0.94); border: 2px solid #f43f5e;
      color: #fff; font-weight: 800; font-size: 13px; box-shadow: 0 0 20px rgba(244,63,94,0.7);
    }
    #sw-merchant-modal {
      display: none; position: fixed; inset: 0; z-index: 10050;
      background: rgba(2, 6, 5, 0.84); backdrop-filter: blur(6px);
      align-items: center; justify-content: center; flex-direction: column;
      font-family: 'Segoe UI', sans-serif; color: #f8fafc;
    }
    .sw-mgrid { display: flex; gap: 12px; margin-top: 14px; flex-wrap: wrap; justify-content: center; }
    .sw-mcard {
      width: 185px; padding: 14px; border-radius: 10px; cursor: pointer;
      background: #111c18; border: 2px solid #fbbf24; text-align: center;
    }
    .sw-mcard:hover { transform: translateY(-4px); box-shadow: 0 8px 20px rgba(251,191,36,0.35); }
  `;
  document.head.appendChild(style);

  const bar = document.createElement('div');
  bar.id = 'sw-tactical-bar';
  bar.innerHTML = `
    <div class="sw-pill" style="color:#38bdf8;">⚡ Stamina: <span id="sw-stam">100</span>%</div>
    <div class="sw-pill" style="color:#34d399;">🧪 ยา (<span class="sw-key">E</span>): <span id="sw-pot">3</span></div>
    <div class="sw-pill" style="color:#fbbf24;">🛡️ Parry (<span class="sw-key">F</span>): <span id="sw-parry">READY</span></div>
    <div class="sw-pill" style="color:#c084fc;">🌀 Entropy: <span id="sw-ent">10</span>%</div>
    <button id="sw-shop-btn" style="padding:4px 10px;border-radius:6px;border:1px solid #fbbf24;background:#78350f;color:#fef3c7;font-weight:700;cursor:pointer;">🏪 ร้านค้า (<span class="sw-key">B</span>)</button>
  `;
  document.body.appendChild(bar);

  const tele = document.createElement('div');
  tele.id = 'sw-telegraph';
  tele.textContent = '⚠️ ศัตรูกำลังฟาดสวนกลับ! กด [SPACE] หลบ หรือ [F] Parry สวนกลับ!';
  document.body.appendChild(tele);

  const modal = document.createElement('div');
  modal.id = 'sw-merchant-modal';
  modal.innerHTML = `
    <h2 style="margin:0;color:#fbbf24;">🏪 ร้านค้าลับกลางดันเจี้ยน (RELIQUARY MERCHANT)</h2>
    <p style="margin:6px 0 0;color:#cbd5e1;font-size:13px;">เสริมพลังให้ตัวละครของคุณในระบบ Sunken Ward Core</p>
    <div class="sw-mgrid">
      <div class="sw-mcard" id="sw-buy-pot"><h4 style="margin:0 0 6px;color:#34d399;">🧪 เติม Potion +2</h4><p style="font-size:12px;margin:0;">ฟื้นพลัง & ล้างพิษฉุกเฉิน</p></div>
      <div class="sw-mcard" id="sw-buy-ent"><h4 style="margin:0 0 6px;color:#c084fc;">🌀 ยันต์ลด Entropy -30%</h4><p style="font-size:12px;margin:0;">ลดความคลั่งของมอนสเตอร์</p></div>
      <div class="sw-mcard" id="sw-buy-crit"><h4 style="margin:0 0 6px;color:#38bdf8;">⚔️ หินลับดาบอาร์เคน</h4><p style="font-size:12px;margin:0;">เพิ่มพลังโจมตีคริติคอล +25%</p></div>
    </div>
    <button id="sw-close-shop" style="margin-top:16px;padding:6px 18px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #475569;cursor:pointer;">ปิดร้านค้า</button>
  `;
  document.body.appendChild(modal);

  let stam = 100, pot = 3, ent = 10, parryCD = false, charging = false;
  function sync() {
    document.getElementById('sw-stam').textContent = Math.floor(stam);
    document.getElementById('sw-pot').textContent = pot;
    document.getElementById('sw-ent').textContent = ent;
  }

  setInterval(() => { if (stam < 100) { stam = Math.min(100, stam + 8); sync(); } }, 300);

  // สุ่มจังหวะศัตรูชาร์จโจมตีเพื่อกด Space หลบ หรือ F Parry
  setInterval(() => {
    charging = true;
    tele.textContent = '⚠️ ศัตรูกำลังชาร์จท่าหนัก! กด [SPACE] Dash หลบ หรือ [F] Parry สวนกลับ!';
    tele.style.background = 'rgba(127, 29, 29, 0.94)';
    tele.style.borderColor = '#f43f5e';
    tele.style.display = 'block';
    playSFX(180, 'sawtooth', 0.25, 0.08);
    setTimeout(() => { charging = false; tele.style.display = 'none'; }, 1300);
  }, 7500);

  window.addEventListener('mousedown', (e) => {
    if (e.target && (e.target.closest('#sw-tactical-bar') || e.target.closest('#sw-merchant-modal'))) return;
    if (stam >= 10) {
      stam -= 10;
      ent = Math.min(100, ent + 2);
      playSFX(420, 'triangle', 0.12, 0.09);
      sync();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyE' && pot > 0) {
      pot--; playSFX(660, 'sine', 0.25, 0.12); sync();
    }
    if (e.code === 'KeyF' && !parryCD && stam >= 20) {
      stam -= 20; parryCD = true;
      const pEl = document.getElementById('sw-parry');
      pEl.textContent = 'ACTIVE!'; pEl.style.color = '#34d399';
      playSFX(880, 'square', 0.18, 0.12);
      if (charging) {
        tele.textContent = '💥 PARRY COUNTER! สวนกลับคริติคอล 300%!';
        tele.style.background = 'rgba(6, 95, 70, 0.95)';
        tele.style.borderColor = '#34d399';
      }
      setTimeout(() => { parryCD = false; pEl.textContent = 'READY'; pEl.style.color = '#fbbf24'; }, 2000);
      sync();
    }
    if (e.code === 'Space' && charging) {
      tele.textContent = '⚡ PERFECT DODGE! หลบพ้นการโจมตี!';
      tele.style.background = 'rgba(29, 78, 216, 0.95)';
      tele.style.borderColor = '#60a5fa';
      playSFX(540, 'sine', 0.15, 0.1);
    }
    if (e.code === 'KeyB') modal.style.display = 'flex';
  });

  document.getElementById('sw-shop-btn').onclick = () => modal.style.display = 'flex';
  document.getElementById('sw-close-shop').onclick = () => modal.style.display = 'none';
  document.getElementById('sw-buy-pot').onclick = () => { pot += 2; playSFX(720, 'sine', 0.2, 0.1); sync(); modal.style.display = 'none'; };
  document.getElementById('sw-buy-ent').onclick = () => { ent = Math.max(0, ent - 30); playSFX(520, 'sine', 0.2, 0.1); sync(); modal.style.display = 'none'; };
  document.getElementById('sw-buy-crit').onclick = () => { playSFX(920, 'triangle', 0.25, 0.12); modal.style.display = 'none'; };
})();