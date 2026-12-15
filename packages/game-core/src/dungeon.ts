import { CLASSES, CLASS_LEVEL, LEVEL_XP, MASTERIES, PERKS } from './progression.ts';
import type { CardId, ClassId, MasteryId, PerkId } from './progression.ts';
import { newSeed, normalizeSeed, rollCache,streamRoll } from './loot.ts';
import type { Weapon, WeaponId } from './loot.ts';
import { chestCards,CURSE_COST,floorChests,SPELLS } from './rewards.ts';
import type { Card,Chest,SpellId,StatusId } from './rewards.ts';
import { FORGE_UPGRADE,FORGE_UPGRADE_MASK } from './economy.ts';

export const TIERS = ['Common', 'Uncommon', 'Rare', 'Legendary'];
export const ARMS = {
  blade: { name: 'Rustblade', power:18,delay:.72,reach:2.8,metal:0xb6c5bd,arc:56,targets:1,motion:.25,pattern:'Balanced arc · 1 target' },
  cleaver: { name: 'Gate Cleaver', power:32,delay:1.12,reach:2.45,metal:0xe1b37a,arc:75,targets:2,motion:.35,pattern:'Wide cleave · up to 2 targets' },
  rapier: { name: 'Crypt Needle', power:12,delay:.45,reach:3.25,metal:0x96cfdb,arc:23,targets:1,motion:.18,pattern:'Narrow thrust · 1 target' },
  moonbrand: { name: 'Moonbrand', power:25,delay:.72,reach:3.3,metal:0xffc680,arc:44,targets:1,motion:.25,pattern:'Long cut · 1 target' },
};
type EnemyStart = [EnemyKind,number,number];
type Room = { name:string; start:number; end:number; enemies:EnemyStart[] };
export const ROOMS:Room[] = [
  { name: 'The Breach', start: 9, end: -10, enemies: [['husk',0,0],['husk',-4,-1],['husk',4,-2],['runner',1,-5]] },
  { name: 'The Reliquary', start: -10, end: -30, enemies: [['husk',-4,-16],['runner',2,-18],['husk',3,-23],['runner',-4,-24],['husk',0,-26]] },
  { name: 'Warden’s Court', start: -30, end: -51, enemies: [['guard',-4,-40],['warden',0,-44],['guard',4,-41]] },
];
export const COLUMNS = [[-5,-7],[5,-7],[-4,-22],[4,-22],[-5,-38],[5,-38]];
const MONSTERS = {
  husk: { hp: 31, speed: 1.85, damage: 8, reach: 1.3, wind: .46, rest: .9 },
  runner: { hp: 22, speed: 2.85, damage: 7, reach: 1.2, wind: .29, rest: .75 },
  guard: { hp: 48, speed: 1.65, damage: 12, reach: 1.5, wind: .55, rest: .9 },
  warden: { hp:142,speed:1.95,damage:25,reach:2.4,wind:.83,rest:1.15 },
  dragon: { hp:116,speed:1.5,damage:18,reach:4.5,wind:1.12,rest:1.65 },
  treant: { hp:156,speed:1.45,damage:23,reach:2.95,wind:.92,rest:1.12 },
  elite: { hp:63,speed:2.0,damage:13,reach:1.55,wind:.69,rest:.94 },
};

export function stats(item: Weapon) {
  const base = ARMS[item.id];
  return { ...base, power: Math.round(base.power * (1 + item.tier * .35)), delay: base.delay * (1 - item.tier * .06) };
}

export function formatTime(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

export type EnemyKind = keyof typeof MONSTERS;
type Location = { x:number; z:number };
type Enemy = Location & { id:number; type:EnemyKind; hp:number; maxHp:number; wind:number; rest:number; hit:number; pinned:number };
type Player = Location & { yaw:number; pitch:number; hp:number; maxHp:number };
type Drop = Location & { id:WeaponId|'cache'|'heal'|'key'; tier:number; source:string; ignored:boolean };
type WeaponDrop = Drop & { id:WeaponId };
type ExperienceOrb = Location & { id:'xp'; readyAt:number };
const XP_PER_KILL = 20;
export type DungeonOutcome = 'fallen'|'extracted'|'victory'|'abandoned';
export type DungeonOptions = { deep?:boolean; vest?:boolean; boots?:boolean; charm?:boolean; upgrades?:number; seed?:string };
export type Impact = { type:'hit'|'kill'; target:number; sequence:number; x:number; z:number; yaw:number; source:WeaponId|'pulse'|'skill'|'counter'; monster:EnemyKind };
type DungeonEvent = Impact | { type:'room'; index:number }
  | { type:'heal'|'xpPickup'; amount:number } | { type:'reveal'; weapon:Weapon }
  | { type:'fusion'|'equip'; item:Weapon } | { type:'pulse'|'hurt'|'clear' }
  | { type:'classSkill'; name:string };

export class Dungeon {
  readonly seed:string;
  readonly deep:boolean;
  readonly moveSpeed:number;
  readonly pulseCooldown:number;
  readonly upgrades:number;
  private readonly experienceOnKill:boolean;
  gold = 0;
  hasGateKey = false;
  snared = 0;
  boughtSupply = false;
  readonly player:Player;
  readonly perks:Record<PerkId,number> = { edge:0,pulse:0,vitality:0 };
  classId:ClassId|null = null;
  mastery:Partial<Record<MasteryId,number>> = {};
  revealedCards:CardId[] = [];
  mana = 24;
  maxMana = 24;
  classCooldown = 0;
  sidestepWindow = 0;
  chests:Chest[] = [];
  activeChest:Chest|null = null;
  spells:Partial<Record<SpellId,{ rank:number; cooldown:number }>> = {};
  spellSlots = 2;
  equippedSpells:SpellId[] = [];
  attackBonus = 0;
  defenseBonus = 0;
  rareFind:Weapon|null = null;
  level = 1;
  xp = 0;
  levelChoices = 0;
  floor = 0;
  cleared = 0;
  kills = 0;
  time = 0;
  weapon:Weapon = { id:'blade',tier:0 };
  swing = 0;
  impactSequence = 0;
  cooldown = 0;
  pulse = 0;
  pulseEffect = 0;
  hitFlash = 0;
  hurtFlash = 0;
  enemies:Enemy[] = [];
  loot:Drop[] = [];
  experienceOrbs:ExperienceOrb[] = [];
  events:DungeonEvent[] = [];
  outcome:DungeonOutcome|null = null;
  offer:WeaponDrop|null = null;

  constructor({ deep = false, vest = false, boots = false, charm = false, upgrades = 0, seed }:DungeonOptions = {}, experienceOnKill = false) {
    this.experienceOnKill = experienceOnKill;
    this.seed = normalizeSeed(seed) ?? newSeed();
    this.deep = deep;
    this.upgrades = upgrades & FORGE_UPGRADE_MASK;
    this.moveSpeed = (boots ? 4.51 : 4.1) + (this.hasUpgrade(FORGE_UPGRADE.movement) ? .3 : 0);
    this.pulseCooldown = charm || this.hasUpgrade(FORGE_UPGRADE.charm) ? 8 : 10;
    const maxHp = vest || this.hasUpgrade(FORGE_UPGRADE.vest) ? 120 : 100;
    this.player = { x:0,z:6.25,yaw:0,pitch:0,hp:maxHp,maxHp };
    this.enterRoom(0);
  }

  enterRoom(index:number) {
    this.floor = index;
    const room = ROOMS[index];
    const entries = [...room.enemies];
    if (this.deep) {
      entries.push(['elite',5.5,room.end+4]);
      if (index === 1) entries[2]=['dragon',1,-23];
      if (index === 2) entries[1]=['treant',0,-44];
      for (let slot=0;slot<entries.length;slot++) {
        const [type,x,z]=entries[slot];
        const offset=(streamRoll(this.seed,'deep-spawn/'+index+'/'+slot)-.5)*1.20;
        entries[slot]=[type,x+offset,z];
      }
    }
    this.enemies = entries.map(([type, x, z],slot) => ({ id:index*16+slot,type,x,z,hp: MONSTERS[type].hp, maxHp: MONSTERS[type].hp, wind: 0, rest: 0, hit: 0, pinned:0 }));
    this.loot = [];
    this.experienceOrbs = [];
    this.chests = floorChests(index);
    this.activeChest = null;
    this.offer = null;
    this.boughtSupply = false;
    this.drop('cache',0,index === 0 ? 2.75 : 1.8,room.start - (index === 0 ? 5.4 : 5.6),'floor-cache');
    if (index === 0) {
      this.drop('blade', 0, 0, 4.15);
      this.drop('cleaver', 0, -2.8, 2.6);
    } else {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 24);
      this.drop(index === 1 ? 'rapier' : 'cleaver', 0, 2.5, room.start - 3.5);
      this.drop('heal', 0, -2.8, room.start - 4);
      if (index === 1) this.drop('blade', 1, 0, room.start - 5.8);
    }
    this.events.push({ type: 'room', index });
  }

  drop(id:Drop['id'],tier:number,x:number,z:number,source = 'floor') {
    this.loot.push({ id,tier,x,z,source,ignored:false });
  }

  rememberFind(weapon:Weapon,source:string) {
    if (source === 'cache' && weapon.tier >= 2 && (!this.rareFind || this.rareFind.tier < weapon.tier)) {
      this.rareFind = { ...weapon };
    }
  }

  get roomName() {
    return this.deep ? ['The Locked Breach','Dragon Reliquary','Rootbound Grove'][this.floor] : ROOMS[this.floor].name;
  }

  gateOpen(index:number) {
    return this.cleared > index && (!this.deep || index !== 0 || this.hasGateKey);
  }

  private hasUpgrade(id:number) {
    return (this.upgrades & (1 << id)) !== 0;
  }

  weaponStats(item:Weapon) {
    const result=stats(item);
    if (this.hasUpgrade(FORGE_UPGRADE.cleaver) && item.id==='cleaver') result.power+=5;
    if (this.hasUpgrade(FORGE_UPGRADE.steel)) result.power+=4;
    if (this.hasUpgrade(FORGE_UPGRADE.hilt)) result.delay*=.9;
    if (this.hasUpgrade(FORGE_UPGRADE.reach)) result.reach+=.30;
    return result;
  }

  get nearMerchant() {
    return this.deep && this.cleared > this.floor && this.floor < 2 && !this.boughtSupply
      && Math.hypot(this.player.x+2.4,this.player.z-(ROOMS[this.floor].end+3.5))<1.65;
  }

  buySupply() {
    if (!this.nearMerchant || this.gold<5 || this.player.hp>=this.player.maxHp) return false;
    this.boughtSupply=true;
    this.gold-=5;
    const before=this.player.hp;
    this.player.hp=Math.min(this.player.maxHp,before+28);
    this.events.push({type:'heal',amount:this.player.hp-before});
    return true;
  }

  get remaining() {
    return this.enemies.filter(enemy => enemy.hp > 0).length;
  }

  get levelChoice() {
    return this.levelChoices > 0;
  }

  get classChoice() {
    return this.classId === null && this.level >= CLASS_LEVEL;
  }

  get offeredCards() {
    const rewardLevel = this.level - this.levelChoices + 1;
    if (!this.classId || rewardLevel < 6) return PERKS;
    return [...MASTERIES[this.classId], PERKS[(rewardLevel - 6) % PERKS.length]];
  }

  chooseClass(id:ClassId) {
    if (this.outcome || !this.classChoice || !CLASSES.some(choice => choice.id === id)) return false;
    this.classId = id;
    return true;
  }

  revealCard(id:CardId) {
    if (this.outcome || !this.levelChoice || this.classChoice || !this.offeredCards.some(card => card.id === id)) return false;
    if (!this.revealedCards.includes(id)) this.revealedCards.push(id);
    return true;
  }

  choosePerk(id:CardId) {
    if (this.outcome || !this.levelChoice || this.classChoice || !this.revealedCards.includes(id)) return false;
    if (id === 'edge' || id === 'pulse' || id === 'vitality') {
      this.perks[id]++;
      if (id === 'vitality') {
        this.player.maxHp += 15;
        this.player.hp += 15;
      }
    } else this.mastery[id] = (this.mastery[id] ?? 0) + 1;
    this.levelChoices--;
    this.revealedCards = [];
    return true;
  }

  abandon() {
    if (!this.outcome) this.outcome = 'abandoned';
  }

  extract() {
    if (this.outcome || this.levelChoice || this.cleared <= this.floor) return false;
    this.outcome = 'extracted';
    return true;
  }

  get score() {
    return 100 * this.cleared + 5 * Math.min(10, this.kills);
  }

  blocked(x:number, z:number, radius = .28, forEnemy = false) {
    if (Math.abs(x) > 7.65 - radius || z > 8.7 - radius || z < -50.7 + radius) return true;
    for (const [columnX, columnZ] of COLUMNS) {
      if (Math.abs(x - columnX) < .47 + radius && Math.abs(z - columnZ) < .47 + radius) return true;
    }
    for (let index = 0; index < ROOMS.length - 1; index++) {
      if (Math.abs(z - ROOMS[index].end) >= .26 + radius) continue;
      if (Math.abs(x) > 2 - radius || !this.gateOpen(index) || forEnemy) return true;
    }
    return false;
  }

  lineClear(x:number, z:number, dx:number, dz:number) {
    const checks = Math.ceil(Math.hypot(dx, dz) / .22);
    for (let index = 1; index < checks; index++) {
      if (this.blocked(x + dx * index / checks, z + dz * index / checks, 0)) return false;
    }
    return true;
  }

  move(actor:Location, dx:number, dz:number, radius:number, forEnemy = false) {
    if (!this.blocked(actor.x + dx, actor.z, radius, forEnemy)) actor.x += dx;
    if (!this.blocked(actor.x, actor.z + dz, radius, forEnemy)) actor.z += dz;
  }

  strike(enemy:Enemy, damage:number,source:Impact['source'] = 'skill') {
    if (enemy.hp <= 0) return;
    enemy.hp = Math.max(0, enemy.hp - damage);
    enemy.hit = .18;
    this.hitFlash = .17;
    this.events.push({ type:enemy.hp === 0 ? 'kill' : 'hit',target:enemy.id,sequence:++this.impactSequence,x:enemy.x,z:enemy.z,
      yaw:Math.atan2(enemy.x-this.player.x,-(enemy.z-this.player.z)),source,monster:enemy.type });
    if (enemy.hp === 0) {
      this.kills++;
      if (this.deep) this.gold+=2;
      if (this.experienceOnKill) this.grantExperience(XP_PER_KILL);
      else this.experienceOrbs.push({ id:'xp',x:enemy.x,z:enemy.z,readyAt:this.time + .12 });
      if (enemy.type === 'guard' || this.kills === 3 || this.kills === 8) this.drop('heal', 0, enemy.x, enemy.z);
    }
  }

  private collectExperience() {
    if (!this.experienceOrbs.length) return;
    const { x,z } = this.player;
    let gained = 0;
    this.experienceOrbs = this.experienceOrbs.filter(orb=>{
      const dx = orb.x - x, dz = orb.z - z;
      if (orb.readyAt > this.time || Math.hypot(dx,dz) > 1.1 || !this.lineClear(x,z,dx,dz)) return true;
      gained += XP_PER_KILL;
      return false;
    });
    if (gained) {
      this.grantExperience(gained);
      this.events.push({ type:'xpPickup',amount:gained });
    }
  }

  private grantExperience(amount:number) {
    this.xp += amount;
    while (this.xp >= (LEVEL_XP[this.level-1] ?? Infinity)) {
      this.level++;
      this.levelChoices++;
    }
  }

  autoAttack() {
    const { x, z, yaw } = this.player;
    const weapon = this.weaponStats(this.weapon);
    const halfArc = Math.cos(weapon.arc * Math.PI / 180);
    const targets = this.enemies
      .filter(enemy => enemy.hp > 0)
      .map(enemy => ({ enemy, dx: enemy.x - x, dz: enemy.z - z, range: Math.hypot(enemy.x - x, enemy.z - z) }))
      .filter(({ dx,dz,range }) => range <= weapon.reach && (Math.sin(yaw)*dx - Math.cos(yaw)*dz) >= range*halfArc && this.lineClear(x,z,dx,dz))
      .sort((a,b)=>a.range-b.range || a.enemy.id-b.enemy.id).slice(0,weapon.targets);
    if (!targets.length) return;
    this.swing = weapon.motion;
    this.cooldown = weapon.delay;
    const riposte = this.classId === 'duelist' && this.sidestepWindow > 0;
    if (riposte) {
      this.sidestepWindow = 0;
      this.events.push({ type:'classSkill',name:'Sidestep Riposte' });
    }
    targets.forEach(({enemy},index)=>{
      const power = weapon.power + this.attackBonus + this.perks.edge * 6;
      const bonus = riposte && index === 0 ? 10 + 4*(this.mastery.spearwork ?? 0) : 0;
      this.strike(enemy,(index === 0 ? power : Math.floor(power*.8)) + bonus,this.weapon.id);
    });
  }

  autoCastPulse() {
    if (this.pulse > 0 || this.levelChoice) return;
    const { x,z } = this.player;
    const targets = this.enemies.filter(enemy => {
      const dx = enemy.x - x;
      const dz = enemy.z - z;
      return enemy.hp > 0 && Math.hypot(dx,dz) <= 4.1 && this.lineClear(x,z,dx,dz);
    });
    if (!targets.length) return;
    targets.sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z) || a.id-b.id);
    this.pulse = this.pulseCooldown;
    this.pulseEffect = .43;
    this.events.push({ type: 'pulse' });
    for (const enemy of targets) {
      enemy.wind = 0;
      enemy.rest = .5;
      this.strike(enemy,31 + this.perks.pulse * 10 + (this.hasUpgrade(FORGE_UPGRADE.focus) ? 8 : 0),'pulse');
    }
  }

  autoClassSpell() {
    if (this.classId !== 'arcanist' || this.classCooldown > 0 || this.levelChoice) return;
    const cost = Math.max(1,8 - (this.mastery.channeling ?? 0));
    if (this.mana < cost) return;
    const {x,z,yaw} = this.player;
    const target = this.enemies.filter(enemy => {
      const dx = enemy.x-x,dz = enemy.z-z;
      const range = Math.hypot(dx,dz);
      return enemy.hp > 0 && range <= 5.5 && Math.sin(yaw)*dx - Math.cos(yaw)*dz >= range*.50 && this.lineClear(x,z,dx,dz);
    }).sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z))[0];
    if (!target) return;
    this.mana -= cost;
    this.classCooldown = 3.2;
    this.events.push({type:'classSkill',name:'Arcane Spark'});
    this.strike(target,21+4*(this.mastery.overcharge ?? 0));
  }

  get nearbyChest() {
    return this.chests.find(chest=>!chest.offer?.claimed && Math.hypot(chest.x-this.player.x,chest.z-this.player.z) < 1.42) ?? null;
  }

  openChest() {
    if (this.outcome || this.levelChoice || this.activeChest) return false;
    const chest = this.nearbyChest;
    if (!chest) return false;
    this.activeChest = chest;
    if (chest.kind !== 'cursed' && !chest.offer) this.prepareChest(chest);
    return true;
  }

  private prepareChest(chest:Chest) {
    const pool:StatusId[] = ['maxHp','maxMana','attack','defense','exp'];
    if (this.player.hp < this.player.maxHp) pool.push('heal');
    if (this.mana < this.maxMana) pool.push('mana');
    if (this.spellSlots < 4) pool.push('slot');
    chest.offer = {
      id:this.seed + '/' + this.floor + '/' + chest.id + '/' + this.level,
      level:this.level,
      cards:chestCards(this.seed,this.floor,chest,this.level,pool,weapon=>stats(weapon).name),
      revealed:[],
      claimed:false,
    };
  }

  payChest() {
    const chest = this.activeChest;
    if (!chest || chest.kind !== 'cursed' || chest.offer || this.player.hp <= CURSE_COST) return false;
    this.player.hp -= CURSE_COST;
    this.prepareChest(chest);
    return true;
  }

  closeChest() {
    this.activeChest = null;
  }

  revealChest(index:number) {
    const offer = this.activeChest?.offer;
    if (!offer || offer.claimed || !offer.cards[index]) return false;
    if (!offer.revealed.includes(index)) offer.revealed.push(index);
    return true;
  }

  private grantCard(card:Card) {
    if (card.kind === 'weapon') {
      this.drop(card.weapon.id,card.weapon.tier,this.player.x,this.player.z,'cache');
      return;
    }
    if (card.kind === 'spell') {
      const state = this.spells[card.spell];
      if (state) state.rank++;
      else {
        this.spells[card.spell] = { rank:1,cooldown:0 };
        if (this.equippedSpells.length < this.spellSlots) this.equippedSpells.push(card.spell);
      }
      return;
    }
    if (card.status === 'maxHp') { this.player.maxHp += card.amount; this.player.hp += card.amount; }
    if (card.status === 'heal') this.player.hp = Math.min(this.player.maxHp,this.player.hp+card.amount);
    if (card.status === 'maxMana') { this.maxMana += card.amount; this.mana += card.amount; }
    if (card.status === 'mana') this.mana = Math.min(this.maxMana,this.mana+card.amount);
    if (card.status === 'exp') this.grantExperience(card.amount);
    if (card.status === 'attack') this.attackBonus += card.amount;
    if (card.status === 'defense') this.defenseBonus += card.amount;
    if (card.status === 'slot') this.spellSlots = Math.min(4,this.spellSlots+card.amount);
  }

  get canPrepareSkills() {
    return !this.outcome && !this.levelChoice && !this.activeChest && this.cleared > this.floor && Object.keys(this.spells).length > 0;
  }

  toggleSpell(id:SpellId) {
    if (!this.canPrepareSkills || !this.spells[id]) return false;
    if (this.equippedSpells.includes(id)) {
      this.equippedSpells = this.equippedSpells.filter(spell=>spell!==id);
    } else {
      if (this.equippedSpells.length >= this.spellSlots) return false;
      this.equippedSpells.push(id);
    }
    return true;
  }

  claimChest(index:number) {
    const offer = this.activeChest?.offer;
    if (!offer || offer.claimed || !offer.revealed.includes(index)) return false;
    offer.claimed = true;
    this.grantCard(offer.cards[index]);
    this.closeChest();
    return true;
  }

  private autoChestSpells(dt:number) {
    const {x,z,yaw} = this.player;
    for (const id of Object.keys(SPELLS) as SpellId[]) {
      const state = this.spells[id];
      if (!state) continue;
      const skill = SPELLS[id];
      state.cooldown = Math.max(0,state.cooldown-dt);
      const cost = Math.max(1,skill.mana-(this.mastery.channeling ?? 0));
      if (!this.equippedSpells.includes(id) || state.cooldown > 0 || cost > this.mana || this.levelChoice) continue;
      const targets = this.enemies.filter(enemy=>{
        const dx = enemy.x-x,dz = enemy.z-z;
        const range = Math.hypot(dx,dz);
        return enemy.hp > 0 && range <= skill.range && this.lineClear(x,z,dx,dz)
          && ((id !== 'fireBolt' && id !== 'pinningShot') || Math.sin(yaw)*dx - Math.cos(yaw)*dz >= range*.56);
      }).sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z));
      if (!targets.length) continue;
      state.cooldown = skill.cooldown;
      this.mana -= cost;
      this.events.push({type:'classSkill',name:skill.title});
      const damage = skill.damage + Math.floor(skill.damage*(state.rank-1)/2) + (id === 'fireBolt' ? 4*(this.mastery.overcharge ?? 0) : 0);
      for (const enemy of (id === 'shockwave' ? targets : targets.slice(0,1))) {
        const hp = enemy.hp;
        this.strike(enemy,damage);
        if (id === 'pinningShot' && enemy.hp > 0) enemy.pinned = 1.25;
        if (id === 'lifeDrain') this.player.hp = Math.min(this.player.maxHp,this.player.hp+Math.floor((hp-enemy.hp)/2));
      }
    }
  }

  collect() {
    const near = (item:Drop) => Math.hypot(item.x - this.player.x, item.z - this.player.z) <= .92;
    if (this.offer && !near(this.offer)) this.offer = null;
    for (const item of this.loot) {
      if (!near(item)) { item.ignored = false; continue; }
      if (item.ignored || item === this.offer) continue;
      if (item.id === 'cache') {
        const weapon = rollCache(this.seed,this.floor,item.source);
        this.loot = this.loot.filter(entry => entry !== item);
        this.drop(weapon.id,weapon.tier,item.x,item.z,'cache');
        this.events.push({ type:'reveal',weapon });
        continue;
      }
      if (item.id === 'key') {
        this.hasGateKey = true;
        this.loot = this.loot.filter(entry=>entry!==item);
        continue;
      }
      if (item.id === 'heal') {
        if (this.player.hp < this.player.maxHp) {
          const before = this.player.hp;
          const healing = this.hasUpgrade(FORGE_UPGRADE.medicine) ? 32 : 24;
          this.player.hp = Math.min(this.player.maxHp,before+healing);
          this.loot = this.loot.filter(entry => entry !== item);
          this.events.push({ type: 'heal', amount:this.player.hp - before });
        }
        continue;
      }
      if (item.id === this.weapon.id && item.tier === this.weapon.tier) {
        if (item.tier === TIERS.length - 1) continue;
        this.weapon = { id: item.id, tier: item.tier + 1 };
        this.rememberFind(this.weapon,item.source);
        this.loot = this.loot.filter(entry => entry !== item);
        this.offer = null;
        this.events.push({ type: 'fusion', item: this.weapon });
        continue;
      }
      if (!this.offer) this.offer = item as WeaponDrop;
    }
  }

  choose(equip:boolean) {
    if (!this.offer) return;
    const offered = this.offer;
    this.offer = null;
    if (!equip) { offered.ignored = true; return; }
    const index = this.loot.indexOf(offered);
    this.loot[index] = { ...offered,...this.weapon,source:'swap',ignored:true };
    this.weapon = { id:offered.id,tier:offered.tier };
    this.rememberFind(this.weapon,offered.source);
    this.events.push({ type: 'equip', item: this.weapon });
  }

  updateEnemy(enemy:Enemy, dt:number) {
    if (enemy.hp <= 0) return;
    const config = MONSTERS[enemy.type];
    const dx = this.player.x - enemy.x;
    const dz = this.player.z - enemy.z;
    const distance = Math.hypot(dx, dz);
    enemy.hit = Math.max(0, enemy.hit - dt);
    enemy.pinned = Math.max(0,enemy.pinned-dt);
    const canHit = () => this.lineClear(enemy.x, enemy.z, dx, dz);
    if (enemy.wind > 0) {
      enemy.wind = Math.max(0, enemy.wind - dt);
      if (enemy.wind === 0) {
        if (distance <= config.reach + .22 && canHit()) {
          const plating = this.hasUpgrade(FORGE_UPGRADE.plating) ? 2 : 0;
          let damage = Math.max(1,config.damage - this.defenseBonus - plating);
          if (this.classId === 'vanguard' && this.classCooldown === 0) {
            this.classCooldown = 4;
            damage = Math.max(1,Math.ceil(damage*.55) - 3*(this.mastery.bulwark ?? 0));
            this.events.push({type:'classSkill',name:'Guard Counter'});
            this.strike(enemy,17 + 4*(this.mastery.riposte ?? 0) + (this.hasUpgrade(FORGE_UPGRADE.vanguard) ? 6 : 0),'counter');
          }
          this.player.hp = Math.max(0,this.player.hp-damage);
          if (enemy.type === 'treant') this.snared=1.15;
          this.hurtFlash = .3;
          this.events.push({ type: 'hurt' });
        }
        enemy.rest = config.rest;
      }
    } else if ((enemy.rest = Math.max(0, enemy.rest - dt)) === 0 && distance <= config.reach && canHit()) {
      enemy.wind = config.wind;
    } else if (enemy.pinned <= 0 && distance > config.reach*.82 && distance < 15) {
      let vx = dx / distance;
      let vz = dz / distance;
      for (const other of this.enemies) {
        const spread = Math.hypot(enemy.x - other.x, enemy.z - other.z);
        if (spread > 0 && spread < .9 && other.hp > 0) {
          vx += (enemy.x - other.x) / spread * .55;
          vz += (enemy.z - other.z) / spread * .55;
        }
      }
      this.move(enemy, vx * config.speed * dt, vz * config.speed * dt, .29, true);
    }
  }

  update(dt:number, input:{ side:number; forward:number }) {
    if (this.outcome || this.levelChoice || this.activeChest) return;
    this.time += dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.swing = Math.max(0, this.swing - dt);
    this.pulse = Math.max(0, this.pulse - dt);
    this.pulseEffect = Math.max(0, this.pulseEffect - dt);
    this.classCooldown = Math.max(0,this.classCooldown-dt);
    this.sidestepWindow = Math.max(0,this.sidestepWindow-dt);
    this.snared = Math.max(0,this.snared-dt);
    if (this.classId === 'arcanist' || Object.keys(this.spells).length > 0) this.mana = Math.min(this.maxMana,this.mana+dt*2.2);
    if (this.classId === 'duelist' && this.classCooldown === 0 && Math.abs(input.side) > .68) {
      this.sidestepWindow = .75;
      this.classCooldown = Math.max(.7,2.1 - .3*(this.mastery.knifeplay ?? 0));
    }
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    const { yaw } = this.player;
    const len = Math.max(1, Math.hypot(input.side, input.forward));
    const speed = (this.moveSpeed + (this.classId === 'duelist' ? .45 : 0)) * dt / len * (this.snared>0?.62:1);
    this.move(this.player, (Math.cos(yaw) * input.side + Math.sin(yaw) * input.forward) * speed, (Math.sin(yaw) * input.side - Math.cos(yaw) * input.forward) * speed, .28);
    this.collect();
    if (this.cooldown === 0) this.autoAttack();
    this.autoCastPulse();
    this.autoClassSpell();
    this.autoChestSpells(dt);
    for (const enemy of this.enemies) this.updateEnemy(enemy,dt);
    if (this.player.hp <= 0) { this.outcome = 'fallen'; return; }
    this.collectExperience();
    if (this.remaining === 0 && this.cleared === this.floor) {
      this.cleared++;
      if (this.deep && this.floor===0) this.drop('key',0,0,-7.6);
      this.events.push({ type: 'clear' });
      if (this.cleared === ROOMS.length) this.outcome = 'victory';
    }
    if (!this.outcome && !this.levelChoice && this.player.z < ROOMS[this.floor].end - .36 && this.cleared > this.floor) {
      this.enterRoom(this.floor + 1);
    }
  }
}
