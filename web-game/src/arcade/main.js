import { TIERS, stats, formatTime } from '../../../packages/game-core/src/dungeon.ts';
import { DungeonView } from './view.js';
import { applyRunInput,createReplayDungeon,replayRun,REPLAY_VERSION,TICK_SECONDS } from '../../../packages/game-core/src/replay.ts';
import { CHEST_NAMES,CURSE_COST,SPELLS } from '../../../packages/game-core/src/rewards.ts';
import { challengeLink,readChallenge } from '../../../packages/game-core/src/loot.ts';
import { describeChestCard,renderRewardChoices,renderWeaponComparison } from './reward-ui.js';
import { GuildHall } from './hall.js';
import { HallView } from './hall-view.js';
import { CLASSES, LEVEL_XP } from '../../../packages/game-core/src/progression.ts';

import { createGuild,guildFetch } from './guild-online.js';

const el = id => document.getElementById(id);
const keys = new Set();
const touchMode = matchMedia('(pointer: coarse)').matches;
const touchVector = { side: 0, forward: 0 };
const scoreKey = 'sunken-ward-arcade-best-v1';
const runKey = 'sunken-ward-guest-replay-v1';
const replayLimit = 24_000;
function read(key,fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function store(key,value) {
  try { localStorage.setItem(key,JSON.stringify(value)); } catch { /* Some browsers isolate file storage. */ }
}
let best = read(scoreKey,0);
const hall = new GuildHall((Math.random()-.5)*.74);
let game, tape, view, hallView, audio;
let memberRun, starting = false, portalContact = null;
const presenceKey = Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
let guild;
let nearby;
const challenge = readChallenge(location.href);
let shareFrom,shareUrl,shareText;
let phase = 'hall', lastFrame = 0, accumulator = 0, toastUntil = 0;
let offerShown = null, weaponShown = null, compareBonus;
let wasLocked = false;
let failure = false;
const step = TICK_SECONDS;
const hits = [
  { frequency: 110, end: 53, duration: .09, wave: 'triangle', volume: .1 },
  { frequency: 155, end: 48, duration: .18, wave: 'sawtooth', volume: .07 },
  { frequency: 175, end: 580, duration: .29, wave: 'sine', volume: .1 },
  { frequency: 390, end: 840, duration: .24, wave: 'triangle', volume: .1 },
  { frequency: 400, end: 730, duration: .09, wave: 'sine', volume: .07 },
  { frequency: 180, end: 420, duration: .24, wave: 'triangle', volume: .075 },
];

function enableSound() {
  try {
    const Audio = window.AudioContext ?? window.webkitAudioContext;
    if (!audio && Audio) audio = new Audio();
    if (audio?.state === 'suspended') audio.resume().catch(() => {});
  } catch { /* Audio is optional. */ }
}

function sound(index,weapon) {
  if (audio?.state !== 'running') return;
  const base = hits[index], now = audio.currentTime;
  const note = weapon === 'cleaver' ? { ...base,frequency:78,duration:.14,wave:'sawtooth' }
    : weapon === 'rapier' ? { ...base,frequency:232,duration:.065 } : base;
  const osc = audio.createOscillator(), gain = audio.createGain();
  osc.type = note.wave;
  osc.frequency.setValueAtTime(note.frequency,now);
  osc.frequency.exponentialRampToValueAtTime(note.end,now + note.duration);
  gain.gain.setValueAtTime(note.volume,now);
  gain.gain.exponentialRampToValueAtTime(.001,now + note.duration);
  osc.connect(gain).connect(audio.destination);
  osc.start(now);
  osc.stop(now + note.duration);
}

function refreshHub() {
  el('best').textContent = best;
}

async function pulse() {
  const inHall = phase === 'hall' || phase === 'station' || (phase === 'share' && shareFrom === 'hall');
  if (guild.online) {
    try {
      const zone = inHall ? 'hall' : game?.deep ? 'deep' : 'ward';
      const data = await guildFetch('hub',{key:presenceKey,zone,position:inHall?hall.player:null});
      el('guild-presence').textContent = data.inHall + ' in the Hall · ' + data.online + ' online';
      hallView?.setPeers(data.players.filter(player => player.id !== data.id && player.zone === 'hall' && player.position));
    } catch {
      el('guild-presence').textContent = 'Presence reconnecting';
    }
  }
  setTimeout(pulse,inHall ? 650 : 3000);
}

function init() {
  try {
    view = new DungeonView(el('stage'));
    hallView = new HallView(view.renderer);
    view.renderer.domElement.addEventListener('click',() => {
      if (phase === 'hall') { enableSound(); lockPointer(); }
    });
  } catch (error) {
    console.error(error);
    failure = true;
    el('hall-online').textContent = 'WebGL 2 is needed to walk the guild.';
  }
  el('touch').hidden = !touchMode;
  const notice = el('challenge-state');
  notice.hidden = !challenge.seed && !challenge.oldVersion;
  if (challenge.oldVersion) notice.textContent = 'This challenge uses an older loot table. Walk into the Ward to start a fresh run.';
  if (challenge.seed) {
    notice.textContent = 'Challenge ' + challenge.seed + (challenge.find ? ' · Featured: ' + TIERS[challenge.find.tier] + ' ' + stats(challenge.find).name : '');
  }
  refreshHub();
}

function lockPointer() {
  if (touchMode || !view || document.pointerLockElement) return;
  try { view.renderer.domElement.requestPointerLock?.()?.catch(() => {}); } catch { /* Drag or arrow keys work as a fallback. */ }
}

function showToast(message, seconds = 1.85) {
  el('toast').textContent = message;
  toastUntil = performance.now() + seconds * 1000;
}

function saveRun() {
  try {
    if (!game || !tape || (game.outcome && (!memberRun || memberRun.status !== 'active'))) sessionStorage.removeItem(runKey);
    else {
      const member = memberRun ? {id:memberRun.id,owner:memberRun.owner} : null;
      sessionStorage.setItem(runKey,JSON.stringify({ replay:tape,linkedSeed:challenge.seed,member }));
    }
  } catch { /* Gameplay can continue without browser storage. */ }
}

async function flushRun(run,record,finalize=false) {
  while (run.upload) await run.upload;
  if (run.status !== 'active') return run;
  run.upload = (async () => {
    while (run.inputCount < record.inputs.length) {
      const inputs = record.inputs.slice(run.inputCount,run.inputCount+180);
      const saved = await guildFetch('runs/' + run.id + '/inputs',{seq:run.nextSeq,offset:run.inputCount,inputs});
      Object.assign(run,saved);
    }
    if (finalize) Object.assign(run,await guildFetch('runs/' + run.id + '/finish',{}));
    return run;
  })();
  try { return await run.upload; }
  finally {
    delete run.upload;
    if (run === memberRun) saveRun();
  }
}

function recordInput(input) {
  applyRunInput(game,input);
  if (tape && tape.inputs.length < replayLimit) tape.inputs.push(input);
  else tape = undefined;
  if (input.kind !== 'tick' || tape?.inputs.length % 150 === 0) saveRun();
  if (memberRun && tape && tape.inputs.length % 150 === 0 && !memberRun.upload) {
    void flushRun(memberRun,tape).catch(() => {});
  }
}

async function recoverMember(id) {
  if (starting || phase !== 'station' || !guild.wallet) return;
  starting = true;
  try {
    const owner = guild.wallet;
    const remote = await guildFetch('runs/' + id + '/replay');
    if (remote.status !== 'active' || guild.wallet !== owner) throw new Error('This run is no longer available');
    let inputs = remote.inputs;
    try {
      const local = JSON.parse(sessionStorage.getItem(runKey) ?? 'null');
      if (local?.member?.id === id && local.member.owner === owner
          && matchesUpload(local.replay.inputs,inputs)) inputs = local.replay.inputs;
    } catch {}
    tape = {version:remote.version,options:remote.options,inputs};
    game = replayRun(tape);
    const {inputs:_uploaded,...metadata} = remote;
    memberRun = {...metadata,owner};
    saveRun();
    if (game.outcome) finish();
    else {
      showRun(false);
      if (game.activeChest) showChest();
      else if (game.levelChoice) showLevelChoice();
    }
    return 'Run recovered';
  } finally { starting = false; }
}

function matchesUpload(local,uploaded) {
  return JSON.stringify(local.slice(0,uploaded.length)) === JSON.stringify(uploaded);
}

async function restoreRun(booted) {
  if (failure) return;
  try {
    const saved = JSON.parse(sessionStorage.getItem(runKey) ?? 'null');
    if (!saved || saved.linkedSeed !== challenge.seed) return;
    if (saved.member) {
      await booted;
      if (phase !== 'hall' || starting) return;
      if (saved.member.owner !== guild.wallet) {
        showToast('Sign in to the original wallet to recover your saved run.',4);
        return;
      }
      starting = true;
      try {
        const remote = await guildFetch('runs/' + saved.member.id + '/replay');
        const {inputs,...metadata} = remote;
        if (!matchesUpload(saved.replay.inputs,inputs)) saved.replay.inputs = inputs;
        memberRun = {...metadata,owner:guild.wallet};
      } finally { starting = false; }
    }
    const restored = replayRun(saved.replay);
    if (restored.outcome && !memberRun) return;
    game = restored;
    tape = saved.replay;
    if (game.outcome && game.outcome !== 'abandoned') { finish(); return; }
    if (game.outcome) { void flushRun(memberRun,tape,true).catch(() => {}); return; }
    showRun(false);
    if (game.activeChest) showChest();
    else if (game.levelChoice) showLevelChoice();
  } catch (error) {
    memberRun = undefined;
    tape = undefined;
    if (phase === 'hall') game = undefined;
    showToast(error.message,4);
  }
}

async function enter(mode = 'ward') {
  if (failure || starting || phase !== 'hall') return;
  const deep = mode === 'deep';
  if (deep && !guild.wallet) { showToast('Join at the Guild Registrar to enter Deep Ward.',3); return; }
  const owner = guild.wallet;
  starting = true;
  enableSound();
  try {
    // Shared seeds remain reproducible and do not qualify for Marks.
    if (owner && (deep || !challenge.seed)) {
      try {
        const remote = await guildFetch('runs',{mode});
        if (guild.wallet !== owner) throw new Error('The wallet changed. Enter the dungeon again.');
        memberRun = {...remote,owner};
      } catch (error) {
        if (deep || guild.wallet !== owner) throw error;
        memberRun = undefined;
        showToast('Guild service unavailable. Starting a Guest run.',4);
      }
    } else memberRun = undefined;
    const options = memberRun?.options ?? {seed:challenge.seed ?? undefined};
    const version = memberRun?.version ?? REPLAY_VERSION;
    game = createReplayDungeon(options,version);
    tape = {version,options:{...options,seed:game.seed},inputs:[]};
    saveRun();
    showRun();
  } catch (error) {
    showToast(error.message,4);
  } finally { starting = false; }
}

function showRun(capturePointer = true) {
  view.resetImpacts();
  phase = 'run';
  offerShown = null;
  weaponShown = null;
  el('station-panel').hidden = true;
  el('overlay').hidden = true;
  el('hud').classList.remove('in-hall');
  el('hud').hidden = false;
  el('touch').hidden = !touchMode;
  el('compare').hidden = true;
  keys.clear();
  resetMove();
  resetLook();
  if (capturePointer) lockPointer();
}

function updateOverlay(kicker,title,body,primary,secondary) {
  el('overlay-kicker').textContent = kicker;
  el('overlay-title').textContent = title;
  el('overlay-body').innerHTML = body;
  el('claim-status').textContent = '';
  el('overlay-primary').textContent = primary;
  el('overlay-secondary').hidden = !secondary;
  el('overlay-secondary').textContent = secondary ?? '';
  el('share-run').hidden = phase !== 'results';
  el('overlay').hidden = false;
  el('overlay-primary').focus();
}

function releaseInput() {
  keys.clear();
  resetMove();
  resetLook();
  if (document.pointerLockElement) document.exitPointerLock();
}

function showLevelChoice() {
  phase = 'level';
  accumulator = 0;
  releaseInput();
  el('hud').hidden = true;
  const choosingClass = game.classChoice;
  const level = game.level - game.levelChoices + 1;
  el('level-title').textContent = choosingClass ? 'Choose a class' : 'Level ' + level;
  const items = choosingClass ? CLASSES : game.offeredCards;
  el('level-screen').hidden = false;
  renderRewardChoices(el('perk-choices'),items.map(item=>({ title:item.name,detail:item.detail })),
    index=>commitLevelReward(items[index],choosingClass));
}

function commitLevelReward(item, choosingClass) {
  if (phase !== 'level') return;
  enableSound();
  if (choosingClass) {
    recordInput({ kind:'class',id:item.id });
    sound(3);
    showLevelChoice();
    return;
  }
  const remaining = game.levelChoices;
  if (!game.revealedCards.includes(item.id)) recordInput({ kind:'revealCard',id:item.id });
  recordInput({ kind:'perk',id:item.id });
  if (game.levelChoices === remaining) return;
  sound(3);
  if (game.levelChoice) { showLevelChoice(); return; }
  el('level-screen').hidden = true;
  phase = 'run';
  updateHud();
  el('hud').hidden = false;
  lockPointer();
}

function showChest(opening = false) {
  const chest = game.activeChest;
  if (!chest) return;
  phase = 'chest';
  accumulator = 0;
  releaseInput();
  el('hud').hidden = true;
  const offer = chest.offer;
  const choices = el('chest-choices');
  const pay = el('chest-pay');
  el('chest-title').textContent = CHEST_NAMES[chest.kind];
  pay.hidden = Boolean(offer);
  pay.disabled = game.player.hp <= CURSE_COST;
  pay.textContent = pay.disabled ? 'Need more than ' + CURSE_COST + ' HP' : 'Spend ' + CURSE_COST + ' HP';
  el('chest-screen').hidden = false;
  if (!offer) {
    choices.replaceChildren();
    (pay.disabled ? el('chest-close') : pay).focus();
    return;
  }
  renderRewardChoices(choices,offer.cards.map(card=>describeChestCard(card,game)),
    index=>commitChestReward(offer,index),{ reveal:opening });
}

function interactChest() {
  if (phase !== 'run') return;
  const unopened = !game.nearbyChest?.offer;
  recordInput({kind:'openChest'});
  if (!game.activeChest) return;
  const opening = unopened && Boolean(game.activeChest.offer);
  if (opening) { enableSound(); sound(5); }
  showChest(opening);
}

function closeChestPanel() {
  if (phase !== 'chest') return;
  if (game.activeChest) recordInput({kind:'closeChest'});
  el('chest-screen').hidden = true;
  if (game.levelChoice) { showLevelChoice(); return; }
  phase = 'run';
  updateHud();
  el('hud').hidden = false;
  lockPointer();
}

function commitChestReward(offer,index) {
  if (phase !== 'chest' || game.activeChest?.offer !== offer) return;
  if (!offer.revealed.includes(index)) recordInput({kind:'revealChest',index});
  recordInput({kind:'claimChest',index});
  if (!offer.claimed) return;
  enableSound();
  sound(3);
  closeChestPanel();
  showToast(offer.cards[index].title + ' received');
}

function showLoadout() {
  if (!game.canPrepareSkills) return;
  phase = 'loadout';
  releaseInput();
  el('hud').hidden = true;
  el('loadout-count').textContent = game.equippedSpells.length + ' / ' + game.spellSlots + ' equipped';
  const list = el('loadout-list');
  list.replaceChildren();
  for (const id of Object.keys(game.spells)) {
    const equipped = game.equippedSpells.includes(id);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary';
    button.textContent = SPELLS[id].title + ' · ' + (equipped ? 'Equipped' : 'Ready to equip');
    button.disabled = !equipped && game.equippedSpells.length >= game.spellSlots;
    button.onclick = () => {
      recordInput({kind:'toggleSpell',id});
      showLoadout();
    };
    list.append(button);
  }
  el('loadout-screen').hidden = false;
  el('loadout-close').focus();
}

function closeLoadout() {
  el('loadout-screen').hidden = true;
  phase = 'run';
  el('hud').hidden = false;
  lockPointer();
}

function pause() {
  if (phase !== 'run') return;
  phase = 'pause';
  releaseInput();
  el('hud').hidden = true;
  updateOverlay('THE SUNKEN WARD','Paused','<p>Face an enemy to swing automatically. Ward Pulse triggers when an enemy is nearby and the skill is ready.</p>','Resume run','Return to Guild Hall');
}

function resume() {
  phase = 'run';
  el('overlay').hidden = true;
  el('hud').hidden = false;
  lockPointer();
}

function hub() {
  phase = 'hall';
  releaseInput();
  hall.reset();
  nearby = undefined;
  el('interact').hidden = true;
  el('overlay').hidden = true;
  el('station-panel').hidden = true;
  el('hud').classList.add('in-hall');
  el('hud').hidden = false;
  el('hud').style.boxShadow = '';
  el('crosshair').classList.remove('hit');
  el('compare').hidden = true;
  offerShown = null;
  refreshHub();
  updateHallPrompt();
  lockPointer();
}

function updateHallPrompt() {
  const target = hall.target;
  if (nearby === target) return;
  nearby = target;
  const button = el('interact');
  button.hidden = !target;
  if (!target) return;
  const verb = target.id === 'ward' || target.id === 'deep' ? 'Enter ' : 'Use ';
  button.textContent = (touchMode ? '' : 'E · ') + verb + target.title;
  if (target.id === 'deep' && !guild.wallet) button.textContent = 'Deep Ward · Guild members only';
}

function openStation() {
  if (phase !== 'hall' || !nearby) return;
  if (nearby.id === 'ward' || nearby.id === 'deep') {
    void enter(nearby.id);
    return;
  }
  phase = 'station';
  releaseInput();
  for (const name of ['registrar','forge','board','market']) el('station-' + name).hidden = name !== nearby.id;
  el('station-name').textContent = nearby.title;
  el('hud').hidden = true;
  refreshHub();
  el('station-panel').hidden = false;
  el('station-close').focus();
  void guild.open(nearby.id);
}

function closeStation() {
  phase = 'hall';
  el('station-panel').hidden = true;
  el('hud').hidden = false;
  updateHallPrompt();
  lockPointer();
}

function finish() {
  phase = 'results';
  saveRun();
  releaseInput();
  el('hud').hidden = true;
  best = Math.max(best,game.score);
  store(scoreKey,best);
  const victory = game.outcome === 'victory';
  const summary = '<dl><dt>Floors cleared</dt><dd>' + game.cleared + ' / 3</dd><dt>Enemies defeated</dt><dd>' + game.kills + '</dd><dt>Level reached</dt><dd>' + game.level + '</dd><dt>Time</dt><dd>' + formatTime(game.time) + '</dd><dt>Run score</dt><dd>' + game.score + '</dd></dl>';
  const reward = memberRun ? '<p id="member-result">Verifying round…</p>' : '<p>Guest run · Personal score only.</p>';
  const item = game.rareFind;
  const loot = item ? '<p class="rare-result">Cache find: ' + TIERS[item.tier] + ' ' + stats(item).name + '</p>' : '';
  const title = victory ? 'The gate is yours.' : 'The Ward holds.';
  updateOverlay(victory ? 'WARD CLEARED' : 'RUN ENDED',title,summary + loot + reward,'Return to Guild Hall');
  if (memberRun) void verifyResult(memberRun,tape);
}

async function verifyResult(run,record) {
  const target = el('overlay-body');
  const note = el('member-result');
  if (!note) return;
  note.textContent = 'Verifying round…';
  try {
    const verified = await flushRun(run,record,true);
    if (note.isConnected) guild.completed(verified,target);
  } catch (error) {
    if (!note.isConnected) return;
    note.textContent = error.message + ' ';
    const retry = document.createElement('button');
    retry.className = 'secondary';
    retry.textContent = 'Retry verification';
    retry.onclick = () => void verifyResult(run,record);
    note.append(retry);
  }
}

function consumeEvents(now) {

  let pulsePart = 0;
  for (const event of game.events.splice(0)) {
    if (event.type === 'room') showToast(event.index === 0 ? 'A duplicate blade lies straight ahead' : ROOMS[event.index].name);
    if (event.type === 'clear') { sound(3); showToast('Chamber cleared',2.1); }
    if (event.type === 'hit' || event.type === 'kill') {
      view.showImpact(event,now,event.source === 'pulse' ? (pulsePart++)*18 : 0);
      if (event.source !== 'pulse') sound(0,event.source);
    }
    if (event.type === 'hurt') sound(1);
    if (event.type === 'pulse') sound(2);
    if (event.type === 'classSkill') { sound(2); showToast(event.name); }
    if (event.type === 'xpPickup') sound(4);
    if (event.type === 'heal') { sound(3); showToast('+' + event.amount + ' Vitality'); }
    if (event.type === 'reveal') {
      sound(3);
      showToast('CACHE · ' + TIERS[event.weapon.tier] + ' ' + stats(event.weapon).name,2.4);
    }
    if (event.type === 'equip') showToast(stats(event.item).name + ' equipped');
    if (event.type === 'fusion') { view.showFusion(game.player,now,game.kills+game.level); sound(3); showToast('FUSION · ' + stats(event.item).name + ' → ' + TIERS[event.item.tier],2.6); }
  }
}

function updateHud() {
  const { player, offer, weapon } = game;
  el('floor').textContent = String(game.floor + 1).padStart(2,'0');
  el('room').textContent = game.roomName;
  el('timer').textContent = formatTime(game.time);
  el('objective').textContent = game.remaining
    ? game.remaining + (game.remaining === 1 ? ' enemy remains' : ' enemies remain')
    : game.gateOpen(game.floor) ? 'Gate open · Descend' : game.floor < 2 ? 'Collect the Gate Key' : 'Chamber cleared';
  const merchant = el('merchant');
  merchant.hidden = !game.nearMerchant;
  merchant.disabled = game.gold < 5 || player.hp >= player.maxHp;
  merchant.textContent = (touchMode ? '' : 'E · ') + 'Heal · 5 Gold (' + game.gold + ' held)';
  const xpFrom = LEVEL_XP[game.level - 2] ?? 0;
  const xpTo = LEVEL_XP[game.level - 1];
  el('level-label').textContent = 'LV. ' + game.level;
  el('class-label').textContent = CLASSES.find(choice=>choice.id===game.classId)?.name ?? 'Wanderer';
  el('mana-state').textContent = game.classId === 'arcanist' || Object.keys(game.spells).length ? Math.floor(game.mana) + ' / ' + game.maxMana + ' Mana' : '';
  el('spell-list').textContent = game.equippedSpells.map(id=>SPELLS[id].title).join(' · ');
  el('loadout-open').hidden = !game.canPrepareSkills;
  el('chest-near').hidden = !game.nearbyChest;
  el('chest-near').textContent = touchMode ? 'Inspect chest' : 'E · Inspect chest';
  el('xp').max = xpTo ? xpTo - xpFrom : 1;
  el('xp').value = xpTo ? game.xp - xpFrom : 1;
  el('xp-text').textContent = xpTo ? (game.xp - xpFrom) + ' / ' + (xpTo - xpFrom) + ' XP' : 'MAX';
  el('crosshair').classList.toggle('hit',game.hitFlash > 0);
  el('hud').style.boxShadow = game.hurtFlash > 0 ? 'inset 0 0 80px #e932274f' : '';
  el('health').max = player.maxHp;
  el('health').value = player.hp;
  el('health-text').textContent = player.hp + ' / ' + player.maxHp;
  el('skill').classList.toggle('cooling',game.pulse > 0);
  el('skill-state').textContent = game.pulse > 0 ? 'AUTO · ' + Math.ceil(game.pulse) + ' s' : 'AUTO · Ready';
  const weaponChanged = weaponShown !== weapon;
  if (weaponChanged) {
    weaponShown = weapon;
    el('weapon-name').textContent = stats(weapon).name + ' · ' + TIERS[weapon.tier];
  }
  const bonus = game.attackBonus + game.perks.edge * 6;
  if (offerShown === offer && !weaponChanged && compareBonus === bonus) return;
  offerShown = offer;
  compareBonus = bonus;
  el('compare').hidden = !offer;
  if (!offer) return;
  renderWeaponComparison(el('compare-stats'),game);
  el('equip').textContent = touchMode ? 'Equip' : 'Equip · E';
  el('leave').textContent = touchMode ? 'Keep current' : 'Keep current · F';
}

function look(dx,dy) {
  const player = phase === 'hall' ? hall.player : phase === 'run' ? game.player : null;
  if (!player) return;
  player.yaw += dx * .00225;
  player.pitch = Math.max(-1.35,Math.min(1.35,player.pitch - dy * .00225));
}

function pressed(...values) { return values.some(value => keys.has(value)); }

document.addEventListener('keydown',event => {
  if (phase === 'level' || phase === 'chest') {
    if (event.repeat) {
      if (event.code === 'Enter' || event.code === 'Space') event.preventDefault();
      return;
    }
    const choices = el(phase === 'level' ? 'perk-choices' : 'chest-choices');
    const index = ['Digit1','Digit2','Digit3'].indexOf(event.code);
    if (index >= 0) choices.children[index]?.click();
    if (event.code === 'Escape' && phase === 'chest') closeChestPanel();
    return;
  }
  if (phase === 'loadout' && event.code === 'Escape') { closeLoadout(); return; }
  if (phase === 'share' && event.code === 'Escape') { closeShare(); return; }
  if (phase === 'station' && event.code === 'Escape') { closeStation(); return; }
  if (phase !== 'run' && phase !== 'hall') return;
  if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.code)) event.preventDefault();
  keys.add(event.code);
  if (event.repeat) return;
  if (phase === 'hall') { if (event.code === 'KeyE') openStation(); return; }
  if (event.code === 'KeyE') {
    if (game.offer) recordInput({ kind:'equipment',equip:true });
    else if (game.nearbyChest) interactChest();
    else if (game.nearMerchant) recordInput({kind:'buySupply'});
  }
  if (event.code === 'KeyF') recordInput({ kind:'equipment',equip:false });
  if (event.code === 'KeyL') showLoadout();
  if (event.code === 'Escape') pause();
});
document.addEventListener('keyup',event => keys.delete(event.code));
document.addEventListener('pointerlockchange',() => {
  const locked = Boolean(document.pointerLockElement);
  if (locked && phase !== 'run' && phase !== 'hall') {
    document.exitPointerLock();
    wasLocked = false;
    return;
  }
  if (!locked && wasLocked && phase === 'run') pause();
  wasLocked = locked;
});
document.addEventListener('mousemove',event => {
  if (document.pointerLockElement || (!touchMode && event.buttons === 1 && event.target === view?.renderer.domElement)) look(event.movementX,event.movementY);
});
window.addEventListener('blur',() => {
  if (phase === 'run') pause();
  else if (phase === 'hall') { keys.clear(); resetMove(); resetLook(); }
});

function touchDrag(element, update, release) {
  let point;
  element.addEventListener('pointerdown',event => {
    if (point) return;
    point = { id:event.pointerId, x:event.clientX, y:event.clientY };
    element.setPointerCapture(event.pointerId);
  });
  element.addEventListener('pointermove',event => {
    if (point?.id !== event.pointerId) return;
    point = update(event,point);
  });
  function reset(pointerId = point?.id) {
    if (!point || point.id !== pointerId) return;
    point = null;
    if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
    release?.();
  }
  for (const name of ['pointerup','pointercancel','lostpointercapture']) {
    element.addEventListener(name,event => reset(event.pointerId));
  }
  return reset;
}

const resetMove = touchDrag(el('move'),(event,point) => {
  const dx = event.clientX - point.x, dy = event.clientY - point.y;
  const length = Math.max(38,Math.hypot(dx,dy));
  touchVector.side = dx / length;
  touchVector.forward = -dy / length;
  el('stick').style.transform = 'translate(' + touchVector.side * 30 + 'px,' + -touchVector.forward * 30 + 'px)';
  return point;
},() => {
  touchVector.side = touchVector.forward = 0;
  el('stick').style.transform = '';
});
const resetLook = touchDrag(el('look'),(event,point) => {
  look((event.clientX - point.x) * 1.65,(event.clientY - point.y) * 1.55);
  return { id:point.id,x:event.clientX,y:event.clientY };
});
matchMedia('(orientation: portrait)').addEventListener('change',() => {
  resetMove();
  resetLook();
});

el('interact').onclick = openStation;
el('station-close').onclick = closeStation;
el('pause').onclick = pause;
el('loadout-open').onclick = showLoadout;
el('loadout-close').onclick = closeLoadout;
el('chest-near').onclick = interactChest;
el('chest-close').onclick = closeChestPanel;
el('chest-pay').onclick = () => {
  if (phase !== 'chest' || !game.activeChest || game.activeChest.offer) return;
  recordInput({kind:'payChest'});
  const opening = Boolean(game.activeChest.offer);
  if (opening) { enableSound(); sound(5); }
  showChest(opening);
};


el('equip').onclick = () => recordInput({ kind:'equipment',equip:true });
el('leave').onclick = () => recordInput({ kind:'equipment',equip:false });
el('overlay-primary').onclick = () => phase === 'pause' ? resume() : hub();
el('merchant').onclick = () => { if (phase === 'run') recordInput({kind:'buySupply'}); };
el('overlay-secondary').onclick = () => {
  recordInput({ kind:'abandon' });
  if (memberRun && tape) void flushRun(memberRun,tape,true).catch(() => {});
  hub();
};

function frame(now) {
  const dt = lastFrame ? Math.min(.1,(now - lastFrame) / 1000) : 0;
  lastFrame = now;
  if (toastUntil && now > toastUntil) {
    el('toast').textContent = '';
    toastUntil = 0;
  }
  const side = Number(pressed('KeyD')) - Number(pressed('KeyA')) + touchVector.side;
  const forward = Number(pressed('KeyW','ArrowUp')) - Number(pressed('KeyS','ArrowDown')) + touchVector.forward;
  const moving = Math.abs(side) + Math.abs(forward) > .1;
  look((Number(pressed('ArrowRight')) - Number(pressed('ArrowLeft'))) * dt * 550,0);
  if (phase === 'hall' && !failure) {
    hall.update(dt,{side,forward});
    updateHallPrompt();
    const portal = hall.portal;
    if (portal && portal !== portalContact) void enter(portal);
    portalContact = portal;
  } else if (phase === 'run') {
    accumulator += dt;
    while (accumulator >= step && !game.outcome && !game.levelChoice) {
      recordInput({ kind:'tick',side,forward,yaw:game.player.yaw,pitch:game.player.pitch });
      accumulator -= step;
    }
    consumeEvents(now);
    updateHud();
    if (game.outcome) finish();
    else if (game.levelChoice) showLevelChoice();
  } else accumulator = 0;
  if (phase === 'hall' || phase === 'station' || (phase === 'share' && shareFrom === 'hall')) hallView?.render(hall.player,now/1000,phase === 'hall' && moving);
  else view?.render(game,game?.time ?? now/1000,moving,false);
  requestAnimationFrame(frame);
}

function openShare() {
  shareFrom = phase;
  phase = 'share';
  releaseInput();
  const summary = shareFrom === 'results' ? game : null;
  const seed = summary?.seed ?? challenge.seed;
  const find = summary ? summary.rareFind : challenge.find;
  shareUrl = challengeLink(location.href,seed,find);
  shareText = find
    ? 'I found ' + TIERS[find.tier] + ' ' + stats(find).name + ' in The Sunken Ward. Try the same caches!'
    : seed ? 'Try my Sunken Ward run with loot seed ' + seed + '.' : 'Explore The Sunken Ward. Walk through the Ward gate to play as a guest.';
  el('share-title').textContent = seed ? 'Share this challenge' : 'Share the game';
  el('share-detail').textContent = seed ? shareText + ' Each player starts their own run.' : shareText;
  el('share-link').value = shareUrl;
  el('share-status').textContent = '';
  el('native-share').hidden = typeof navigator.share !== 'function';
  el('share-panel').hidden = false;
  el('copy-link').focus();
}

function closeShare() {
  if (phase !== 'share') return;
  phase = shareFrom;
  el('share-panel').hidden = true;
  el(phase === 'results' ? 'share-run' : 'share-game').focus();
}

el('share-game').onclick = openShare;
el('share-run').onclick = openShare;
el('share-close').onclick = closeShare;
el('copy-link').onclick = async () => {
  const field = el('share-link');
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(shareUrl);
    else {
      field.focus();
      field.select();
      if (!document.execCommand('copy')) throw new Error('Clipboard unavailable');
    }
    el('share-status').textContent = 'Link copied';
  } catch {
    field.focus();
    field.select();
    el('share-status').textContent = 'Select and copy the link above.';
  }
};
el('native-share').onclick = async () => {
  try { await navigator.share({ title:'The Sunken Ward',text:shareText,url:shareUrl }); } catch (error) {
    if (error.name !== 'AbortError') el('share-status').textContent = 'Sharing is unavailable. Copy the link above.';
  }
};

guild = createGuild(recoverMember);
init();
const booted = guild.boot();
void restoreRun(booted);
void booted.then(pulse);
window.addEventListener('pagehide',() => {
  saveRun();
  if (guild.online) void guildFetch('hub',{key:presenceKey,leave:true},{keepalive:true}).catch(() => {});
});
requestAnimationFrame(frame);
