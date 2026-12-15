import { rollCache,streamRoll } from './loot.ts';
import type { Weapon } from './loot.ts';

export const SPELLS = {
  fireBolt:{ title:'Fire Bolt', damage:19, mana:6, cooldown:4.5, range:5.8 },
  lifeDrain:{ title:'Life Drain', damage:14, mana:7, cooldown:6, range:3.8 },
  shockwave:{ title:'Shockwave', damage:13, mana:8, cooldown:6.5, range:3.4 },
  pinningShot:{ title:'Pinning Shot', damage:12, mana:5, cooldown:5.5, range:5.8 },
} as const;
export type SpellId = keyof typeof SPELLS;
export type StatusId = 'maxHp'|'heal'|'maxMana'|'mana'|'attack'|'defense'|'exp'|'slot';
export type ChestKind = 'equipment'|'skill'|'status'|'cursed';
export const CHEST_NAMES:Record<ChestKind,string> = {
  equipment:'Equipment Chest',skill:'Skill Chest',status:'Status Chest',cursed:'Cursed Equipment Chest',
};
export type Card = { title:string; detail:string; tier:number } & (
  {kind:'weapon'; weapon:Weapon} |
  {kind:'spell'; spell:SpellId} |
  {kind:'status'; status:StatusId; amount:number}
);
export type ChestOffer = { id:string; level:number; cards:Card[]; revealed:number[]; claimed:boolean };
export type Chest = { id:string; kind:ChestKind; x:number; z:number; offer?:ChestOffer };
export const CURSE_COST = 18;

const STATUS: Record<StatusId, [string, readonly number[]]> = {
  maxHp:['Max Vitality',[4,6,8,12]],
  heal:['Restore Vitality',[6,10,15,20]],
  maxMana:['Max Mana',[2,3,4,6]],
  mana:['Restore Mana',[3,5,7,10]],
  attack:['Base Attack',[1,2,3,5]],
  defense:['Base Defense',[1,2,3,4]],
  exp:['Experience',[10,15,20,30]],
  slot:['Skill Slot',[1,1,1,1]],
};

export function floorChests(floor:number):Chest[] {
  if (floor === 0) return [{ id:'breach-equip',kind:'equipment',x:-5.25,z:-2.85 }];
  if (floor === 1) return [{ id:'relic-skill',kind:'skill',x:2.3,z:-14.1 },{ id:'relic-status',kind:'status',x:-2.25,z:-15.0 }];
  return [{ id:'warden-curse',kind:'cursed',x:-2.7,z:-34.7 }];
}

export function chestCards(seed:string,floor:number,chest:Chest,level:number,statusPool:StatusId[],weaponLabel:(weapon:Weapon)=>string):Card[] {
  const key = chest.id + '/' + level;
  const pickOrder = <T extends string>(pool:T[]) => pool
    .map((id)=>({id,roll:streamRoll(seed,key+'/order/'+id)})).sort((a,b)=>a.roll-b.roll).map(choice=>choice.id);
  const tierAt = (index:number) => {
    const table = level >= 4 ? [82,15,2.5,.5] : [90,9,.9,.1];
    const roll = streamRoll(seed,key+'/rarity/'+index)*100;
    let total = 0;
    return table.findIndex(weight=>roll < (total += weight));
  };
  if (chest.kind === 'equipment' || chest.kind === 'cursed') {
    return [0,1,2].map(index=>{
      const roll = rollCache(seed,floor,key+'/weapon/'+index);
      const weapon = { ...roll,tier:chest.kind === 'cursed' ? Math.max(1,roll.tier) : roll.tier };
      return { kind:'weapon',weapon,tier:weapon.tier,title:weaponLabel(weapon),detail:'Compare, equip, or fuse with your current weapon.' };
    });
  }
  if (chest.kind === 'skill') {
    return pickOrder(Object.keys(SPELLS) as SpellId[]).slice(0,3).map((spell,index)=>({
      kind:'spell',spell,tier:tierAt(index),title:SPELLS[spell].title,detail:'Equip an automatic skill or upgrade it if already learned.',
    }));
  }
  return pickOrder(statusPool).slice(0,3).map((status,index)=>{
    const tier = tierAt(index);
    const [title,values] = STATUS[status];
    return { kind:'status',status,tier,title,amount:values[tier],detail:'+' + values[tier] + ' ' + title + ' for this run.' };
  });
}
