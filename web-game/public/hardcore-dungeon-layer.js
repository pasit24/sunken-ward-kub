(function() {
  if (window.__hardcoreActionV2) return;
  window.__hardcoreActionV2 = true;

  // 1. WebAudio Combat Synth (เสียงฟันหนัก / คลื่นพลัง / Parry กระจกแตก / Dash ลมแหวก)
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  function sfx(freq, endFreq, type, dur, vol) {
    try {
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type || 'sawtooth';
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), audioCtx.currentTime + dur);
      gain.gain.setValueAtTime(vol || 0.14, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(); osc.stop(audioCtx.currentTime + dur);
    } catch(e) {}
  }

  // 2. Canvas VFX Overlay (วาดคลื่นดาบ, วงแหวน Dash, แสง Parry, ตัวเลข DMG เด้งกลางจอ)
  const vfxCanvas = document.createElement('canvas');
  vfxCanvas.id = 'sw-vfx-canvas';
  vfxCanvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9997;';
  document.body.appendChild(vfxCanvas);
  const ctx = vfxCanvas.getContext('2d');
  function resizeVfx() { vfxCanvas.width = window.innerWidth; vfxCanvas.height = window.innerHeight; }
  resizeVfx(); window.addEventListener('resize', resizeVfx);

  const particles = [];
  const floatingTexts = [];
  let flashAlpha = 0;
  let flashColor = '#ffffff';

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
      const spd = (3 + Math.random() * 9) * (speedMult || 1);
      particles.push({
        x: cx, y: cy,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
        life: 1.0, size: 2 + Math.random() * 4, color
      });
    }
  }

  function spawnDmgText(text, color, size) {
    floatingTexts.push({
      text, color, size: size || 22,
      x: vfxCanvas.width * 0.5 + (Math.random() - 0.5) * 160,
      y: vfxCanvas.height * 0.42 + (Math.random() - 0.5) * 60,
      vy: -2.2, life: 1.0
    });
  }

  function renderLoop() {
    ctx.clearRect(0, 0, vfxCanvas.width, vfxCanvas.height);
    if (flashAlpha > 0.01) {
      ctx.fillStyle = flashColor;
      ctx.globalAlpha = flashAlpha;
      ctx.fillRect(0, 0, vfxCanvas.width, vfxCanvas.height);
      ctx.globalAlpha = 1;
      flashAlpha *= 0.82;
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx; p.y += p.vy; p.life -= 0.045;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y += ft.vy; ft.life -= 0.025;
      if (ft.life <= 0) { floatingTexts.splice(i, 1); continue; }
      ctx.globalAlpha = ft.life;
      ctx.font = `900 ${ft.size}px 'Segoe UI', sans-serif`;
      ctx.fillStyle = ft.color;
      ctx.shadowColor = '#000'; ctx.shadowBlur = 8;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(renderLoop);
  }
  renderLoop();

  // 3. UI แถบแอ็กชัน & Combo Style Rank (D -> SSS) + สกิล Q / R / V
  const oldBar = document.getElementById('sw-tactical-bar');
  if (oldBar) oldBar.remove();
  const oldTele = document.getElementById('sw-telegraph');
  if (oldTele) oldTele.remove();

  const style = document.createElement('style');
  style.textContent = `
    #sw-combo-box {
      position: fixed; right: 20px; top: 84px; z-index: 9999;
      text-align: right; font-family: 'Segoe UI', system-ui, sans-serif;
      pointer-events: none;
    }
    #sw-rank-letter {
      font-size: 54px; font-weight: 950; line-height: 1;
      background: linear-gradient(180deg, #fde047, #f97316, #ef4444);
      -webkit-background-clip: text; -webkit-text-fill-color: transparent;
      filter: drop-shadow(0 4px 12px rgba(239,68,68,0.65));
    }
    #sw-action-dock {
      position: fixed; bottom: 14px; left: 50%; transform: translateX(-50%);
      z-index: 9999; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; justify-content: center;
      background: rgba(7, 11, 14, 0.92); border: 1px solid rgba(56, 189, 248, 0.45);
      border-radius: 12px; padding: 8px 14px; font-family: 'Segoe UI', sans-serif;
      font-size: 12px; color: #f8fafc; box-shadow: 0 10px 30px rgba(0,0,0,0.8);
    }
    .sw-sk-btn {
      padding: 6px 11px; border-radius: 8px; border: 1px solid #334155;
      background: #0f172a; color: #e2e8f0; font-weight: 800; cursor: pointer;
      transition: transform 0.1s, border-color 0.2s;
    }
    .sw-sk-btn:hover { transform: translateY(-2px); border-color: #38bdf8; }
    .sw-sk-cd { opacity: 0.45; border-color: #ef4444 !important; }
    #sw-danger-telegraph {
      display: none; position: fixed; top: 110px; left: 50%; transform: translateX(-50%);
      z-index: 10001; padding: 10px 24px; border-radius: 10px;
      background: rgba(159, 18, 57, 0.95); border: 2px solid #fb7185;
      color: #fff; font-weight: 900; font-size: 14px; letter-spacing: 0.4px;
      box-shadow: 0 0 30px rgba(244,63,94,0.85);
    }
  `;
  document.head.appendChild(style);

  const comboBox = document.createElement('div');
  comboBox.id = 'sw-combo-box';
  comboBox.innerHTML = `
    <div id="sw-rank-letter">D</div>
    <div style="font-size:13px;font-weight:900;color:#f8fafc;"><span id="sw-hits">0</span> HITS COMBO</div>
    <div style="font-size:11px;color:#fbbf24;font-weight:700;">🔥 Rage Gauge: <span id="sw-rage">0</span>%</div>
  `;
  document.body.appendChild(comboBox);

  const dangerTele = document.createElement('div');
  dangerTele.id = 'sw-danger-telegraph';
  document.body.appendChild(dangerTele);

  const dock = document.createElement('div');
  dock.id = 'sw-action-dock';
  dock.innerHTML = `
    <div style="font-weight:800;color:#38bdf8;padding:0 6px;">⚡ Stam: <span id="act-stam">100</span>%</div>
    <button class="sw-sk-btn" id="btn-dash" onclick="window.__doDash()">💨 Dash [SPACE]</button>
    <button class="sw-sk-btn" id="btn-parry" onclick="window.__doParry()" style="border-color:#fbbf24;color:#fde68a;">🛡️ Parry [F]</button>
    <button class="sw-sk-btn" id="btn-q" onclick="window.__castSkill('Q')" style="border-color:#34d399;color:#6ee7b7;">⚔️ Whirlwind [Q]</button>
    <button class="sw-sk-btn" id="btn-r" onclick="window.__castSkill('R')" style="border-color:#c084fc;color:#e9d5ff;">⚡ Shadow Blink [R]</button>
    <button class="sw-sk-btn" id="btn-v" onclick="window.__castSkill('V')" style="border-color:#f43f5e;color:#fda4af;">🔥 Cataclysm [V]</button>
    <button class="sw-sk-btn" id="btn-e" onclick="window.__usePot()" style="border-color:#10b981;">🧪 ยา [E]: <span id="act-pot">3</span></button>
  `;
  document.body.appendChild(dock);

  // 4. ระบบสถานะการต่อสู้แบบ Hardcore Action
  let stam = 100, rage = 0, combo = 0, comboTimer = 0, pot = 3;
  let enemyState = 'IDLE'; // IDLE | TELEGRAPH_FAST | TELEGRAPH_UNBLOCKABLE | STUNNED
  let dashActive = false, parryActive = false;
  const cd = { dash: false, parry: false, Q: false, R: false, V: false };
  const ranks = ['D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];

  function updateHUD() {
    document.getElementById('act-stam').textContent = Math.floor(stam);
    document.getElementById('act-pot').textContent = pot;
    document.getElementById('sw-hits').textContent = combo;
    document.getElementById('sw-rage').textContent = Math.min(100, rage);
    const rankIdx = Math.min(ranks.length - 1, Math.floor(combo / 4));
    document.getElementById('sw-rank-letter').textContent = ranks[rankIdx];
  }

  // ฟื้นฟู Stamina และลด Combo หากหยุดโจมตีเกิน 3.5 วินาที (บังคับให้บุกต่อเนื่อง)
  setInterval(() => {
    if (stam < 100) stam = Math.min(100, stam + 7);
    if (combo > 0) {
      comboTimer -= 0.25;
      if (comboTimer <= 0) { combo = 0; }
    }
    updateHUD();
  }, 250);

  function addCombo(hits, dmg, label, color) {
    combo += hits;
    comboTimer = 3.8;
    rage = Math.min(100, rage + hits * 4);
    const mult = 1 + (Math.floor(combo / 4) * 0.25);
    const finalDmg = Math.floor(dmg * mult);
    spawnDmgText(`${label} -${finalDmg}!`, color, finalDmg > 250 ? 28 : 21);
    updateHUD();
  }

  // ท่าที่ 1: Dash พุ่งตัว + กดโจมตีกลางอากาศเป็น Dash Slash!
  window.__doDash = function() {
    if (cd.dash || stam < 18) return;
    stam -= 18; cd.dash = true; dashActive = true;
    document.getElementById('btn-dash').classList.add('sw-sk-cd');
    sfx(520, 160, 'sine', 0.18, 0.14);
    flashColor = '#38bdf8'; flashAlpha = 0.22;
    spawnSlashVFX('#38bdf8', 22, 1.4);

    if (enemyState.startsWith('TELEGRAPH')) {
      spawnDmgText('⚡ PERFECT DODGE! +35 RAGE', '#38bdf8', 24);
      rage = Math.min(100, rage + 35);
      // หน่วงเวลา Slow-Mo แอ็กชัน 0.25 วินาที
      triggerShake(8, 180);
    }
    updateHUD();
    setTimeout(() => { dashActive = false; }, 550);
    setTimeout(() => { cd.dash = false; document.getElementById('btn-dash').classList.remove('sw-sk-cd'); }, 1100);
  };

  // ท่าที่ 2: Parry ปัดป้องจังหวะศัตรูฟาด (ถ้ากดถูกจังหวะจะ Stun บอส + สวนกลับ 400%)
  window.__doParry = function() {
    if (cd.parry || stam < 15) return;
    stam -= 15; cd.parry = true; parryActive = true;
    document.getElementById('btn-parry').classList.add('sw-sk-cd');
    sfx(980, 440, 'triangle', 0.16, 0.15);

    if (enemyState === 'TELEGRAPH_FAST') {
      enemyState = 'STUNNED';
      dangerTele.textContent = '💥 PARRY RIPOSTE! ศัตรูติด STUN 3 วินาที สวนกลับสุดแรง!';
      dangerTele.style.background = 'rgba(6, 95, 70, 0.96)';
      dangerTele.style.borderColor = '#34d399';
      flashColor = '#fde047'; flashAlpha = 0.45;
      triggerShake(18, 320);
      sfx(1200, 220, 'sawtooth', 0.32, 0.2);
      spawnSlashVFX('#fde047', 45, 2.0);
      addCombo(3, 320, 'PARRY RIPOSTE', '#fde047');
      setTimeout(() => { enemyState = 'IDLE'; dangerTele.style.display = 'none'; }, 3000);
    } else if (enemyState === 'TELEGRAPH_UNBLOCKABLE') {
      spawnDmgText('❌ ท่าแดงป้องกันไม่ได้! ต้องกด SPACE หลบ!', '#f43f5e', 22);
    }

    updateHUD();
    setTimeout(() => { parryActive = false; }, 450);
    setTimeout(() => { cd.parry = false; document.getElementById('btn-parry').classList.remove('sw-sk-cd'); }, 1800);
  };

  // ท่าสกิลแอ็กชัน 3 ท่า: [Q] พายุใบมีด, [R] วาร์ปแทงหลัง, [V] ท่าไม้ตาย Rage
  window.__castSkill = function(key) {
    if (cd[key]) return;
    if (key === 'Q') {
      if (stam < 30) return;
      stam -= 30; cd.Q = true;
      document.getElementById('btn-q').classList.add('sw-sk-cd');
      sfx(640, 120, 'sawtooth', 0.28, 0.16);
      triggerShake(12, 240);
      spawnSlashVFX('#34d399', 36, 1.7);
      addCombo(4, 190, 'WHIRLWIND SLASH', '#34d399');
      setTimeout(() => { cd.Q = false; document.getElementById('btn-q').classList.remove('sw-sk-cd'); }, 3500);
    } else if (key === 'R') {
      if (stam < 25) return;
      stam -= 25; cd.R = true; dashActive = true;
      document.getElementById('btn-r').classList.add('sw-sk-cd');
      sfx(880, 190, 'square', 0.22, 0.15);
      flashColor = '#c084fc'; flashAlpha = 0.3;
      triggerShake(14, 220);
      spawnSlashVFX('#c084fc', 38, 1.9);
      addCombo(3, 240, 'SHADOW BLINK', '#e9d5ff');
      setTimeout(() => { dashActive = false; }, 500);
      setTimeout(() => { cd.R = false; document.getElementById('btn-r').classList.remove('sw-sk-cd'); }, 4500);
    } else if (key === 'V') {
      if (rage < 100) {
        spawnDmgText('⚠️ Rage ยังไม่เต็ม 100%!', '#fbbf24', 19);
        return;
      }
      rage = 0; cd.V = true;
      document.getElementById('btn-v').classList.add('sw-sk-cd');
      sfx(240, 55, 'sawtooth', 0.55, 0.24);
      flashColor = '#f43f5e'; flashAlpha = 0.55;
      triggerShake(26, 480);
      spawnSlashVFX('#f43f5e', 75, 2.5);
      addCombo(8, 680, '🔥 CATACLYSM NOVA', '#fb7185');
      setTimeout(() => { cd.V = false; document.getElementById('btn-v').classList.remove('sw-sk-cd'); }, 6000);
    }
    updateHUD();
  };

  window.__usePot = function() {
    if (pot <= 0) return;
    pot--; stam = 100;
    sfx(740, 960, 'sine', 0.25, 0.15);
    flashColor = '#10b981'; flashAlpha = 0.25;
    spawnDmgText('🧪 FULL STAMINA & HEAL!', '#34d399', 22);
    updateHUD();
  };

  // คลิกซ้ายฟันปกติ (ถ้ากดหลัง Dash จะกลายเป็น Dash-Strike คริติคอล!)
  window.addEventListener('mousedown', (e) => {
    if (e.target && (e.target.closest('#sw-action-dock') || e.target.tagName === 'BUTTON')) return;
    if (stam < 10) {
      spawnDmgText('⚠️ STAMINA หมด! รอฟื้นฟูหรือกด [E]', '#94a3b8', 18);
      return;
    }
    stam -= 10;
    if (dashActive) {
      sfx(760, 180, 'sawtooth', 0.22, 0.16);
      triggerShake(11, 180);
      spawnSlashVFX('#38bdf8', 30, 1.6);
      addCombo(2, 165, '⚡ DASH STRIKE', '#38bdf8');
    } else {
      sfx(380 + combo * 15, 110, 'triangle', 0.12, 0.11);
      triggerShake(4, 90);
      spawnSlashVFX('#f8fafc', 14, 1.1);
      addCombo(1, enemyState === 'STUNNED' ? 140 : 75, enemyState === 'STUNNED' ? 'CRIT HIT' : 'SLASH', '#f8fafc');
    }
  });

  // 5. AI ศัตรูสายโหด: สลับท่าโจมตี 2 แบบ (ท่าเหลือง Parry ได้ vs ท่าแดง Unblockable ต้อง Dash หลบ!)
  setInterval(() => {
    if (enemyState !== 'IDLE') return;
    const isUnblockable = Math.random() < 0.45;
    enemyState = isUnblockable ? 'TELEGRAPH_UNBLOCKABLE' : 'TELEGRAPH_FAST';

    if (isUnblockable) {
      dangerTele.textContent = '🔴 ท่าแดง UNBLOCKABLE! ห้ามกด Parry — กด [SPACE] หรือ [R] หลบทันที!';
      dangerTele.style.background = 'rgba(159, 18, 57, 0.96)';
      dangerTele.style.borderColor = '#fb7185';
      sfx(150, 90, 'sawtooth', 0.35, 0.15);
    } else {
      dangerTele.textContent = '🟡 ศัตรูเงื้อดาบ! กด [F] PARRY สวนกลับ หรือ [SPACE] หลบ!';
      dangerTele.style.background = 'rgba(146, 64, 14, 0.96)';
      dangerTele.style.borderColor = '#fbbf24';
      sfx(320, 220, 'square', 0.25, 0.12);
    }
    dangerTele.style.display = 'block';

    setTimeout(() => {
      if (enemyState === 'STUNNED') return;
      if (!dashActive && !parryActive) {
        // โดนฟาดเต็มๆ: คอมโบรีเซ็ตเป็น 0 + จอสั่นแรง!
        combo = 0;
        flashColor = '#ef4444'; flashAlpha = 0.5;
        triggerShake(22, 350);
        sfx(110, 40, 'sawtooth', 0.35, 0.22);
        spawnDmgText('💔 โดนโจมตี! COMBO RESET!', '#ef4444', 25);
        updateHUD();
      }
      enemyState = 'IDLE';
      dangerTele.style.display = 'none';
    }, 1050);
  }, 4600);

  // คีย์ลัดคีย์บอร์ดครบทุกปุ่ม
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') { e.preventDefault(); window.__doDash(); }
    if (e.code === 'KeyF') window.__doParry();
    if (e.code === 'KeyQ') window.__castSkill('Q');
    if (e.code === 'KeyR') window.__castSkill('R');
    if (e.code === 'KeyV') window.__castSkill('V');
    if (e.code === 'KeyE') window.__usePot();
  });

  updateHUD();
})();