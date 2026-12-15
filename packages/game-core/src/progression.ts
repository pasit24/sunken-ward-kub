export const PERKS = [
  { id:'edge', name:'Honed Edge', detail:'+6 damage to every weapon swing', icon:'◆' },
  { id:'pulse', name:'Charged Pulse', detail:'+10 damage to Ward Pulse', icon:'✷' },
  { id:'vitality', name:'Iron Heart', detail:'+15 max vitality and restore 15 HP', icon:'♥' },
] as const;
export type PerkId = typeof PERKS[number]['id'];
export const CLASSES = [
  { id:'vanguard', name:'Vanguard', detail:'Block part of a nearby hit and automatically counter.', icon:'▣' },
  { id:'duelist', name:'Duelist', detail:'Sidestep to prime an automatic riposte and move faster.', icon:'➶' },
  { id:'arcanist', name:'Arcanist', detail:'Automatically cast Arcane Spark at a visible target.', icon:'✦' },
] as const;
export type ClassId = typeof CLASSES[number]['id'];

export const MASTERIES = {
  vanguard: [
    { id:'bulwark',name:'Bulwark',detail:'Guard absorbs 3 more damage per rank.',icon:'▣' },
    { id:'riposte',name:'Riposte',detail:'The Guard counter deals 4 more damage per rank.',icon:'◆' },
  ],
  duelist: [
    { id:'knifeplay',name:'Knifeplay',detail:'Sidestep recharges 0.3 s sooner per rank.',icon:'➶' },
    { id:'spearwork',name:'Spearwork',detail:'A sidestep riposte deals 4 more damage per rank.',icon:'◆' },
  ],
  arcanist: [
    { id:'overcharge',name:'Overcharge',detail:'Arcane Spark and Fire Bolt gain 4 damage per rank.',icon:'✦' },
    { id:'channeling',name:'Channeling',detail:'Automatic spells cost 1 less Mana per rank.',icon:'✷' },
  ],
} as const;
export type MasteryId = typeof MASTERIES[ClassId][number]['id'];
export type CardId = PerkId | MasteryId;
export const CLASS_LEVEL = 5;
export const FORGE = [
  { id:'vest', name:'Reinforced Vest', price:200, effect:'+20 starting vitality' },
  { id:'boots', name:'Wayfarer Boots', price:150, effect:'+10% movement speed' },
  { id:'charm', name:'Pulse Charm', price:180, effect:'Ward Pulse recharges 2 s faster' },
];
export const LEVEL_XP = [20,60,100,140,180,220];
