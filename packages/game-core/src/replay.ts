import { Dungeon } from './dungeon.ts';
import type { DungeonOptions } from './dungeon.ts';
import type { CardId,ClassId } from './progression.ts';
import type { SpellId } from './rewards.ts';

export const TICK_SECONDS = 1 / 60;
export const REPLAY_VERSION = 2;
const MAX_ACTIONS = 24_000;
const TURN = Math.PI * 2;
export type RunInput =
  | { kind:'tick'; side:number; forward:number; yaw:number; pitch:number }
  | { kind:'equipment'; equip:boolean }
  | { kind:'revealCard'|'perk'; id:CardId }
  | { kind:'class'; id:ClassId }
  | { kind:'openChest'|'payChest'|'closeChest'|'buySupply' }
  | { kind:'revealChest'|'claimChest'; index:number }
  | { kind:'toggleSpell'; id:SpellId }
  | { kind:'abandon' };
export type Replay = { version:1 | typeof REPLAY_VERSION; options:DungeonOptions & { seed:string }; inputs:RunInput[] };

const quantize = (value:number,min:number,max:number) =>
  Math.round(1000 * Math.max(min,Math.min(max,Number.isFinite(value) ? value : 0))) / 1000;

export function applyRunInput(run:Dungeon,input:RunInput):void {
  if (run.outcome) return;
  switch (input.kind) {
    case 'abandon': run.abandon(); break;
    case 'equipment': if (!run.levelChoice) run.choose(input.equip); break;
    case 'revealCard': run.revealCard(input.id); break;
    case 'perk': run.choosePerk(input.id); break;
    case 'class': run.chooseClass(input.id); break;
    case 'openChest': run.openChest(); break;
    case 'payChest': run.payChest(); break;
    case 'closeChest': run.closeChest(); break;
    case 'buySupply': run.buySupply(); break;
    case 'revealChest': run.revealChest(input.index); break;
    case 'claimChest': run.claimChest(input.index); break;
    case 'toggleSpell': run.toggleSpell(input.id); break;
    case 'tick': {
      if (run.levelChoice) break;
      run.player.yaw = quantize(((input.yaw % TURN) + TURN) % TURN,0,TURN);
      run.player.pitch = quantize(input.pitch,-1.35,1.35);
      run.update(TICK_SECONDS,{ side:quantize(input.side,-1,1),forward:quantize(input.forward,-1,1) });
      break;
    }
  }
}

export function supportsReplayVersion(version:number): version is Replay['version'] {
  return version === 1 || version === REPLAY_VERSION;
}

export function createReplayDungeon(options:DungeonOptions,version:number):Dungeon {
  if (!supportsReplayVersion(version)) throw new Error('Unsupported replay');
  return new Dungeon(options,version === 1);
}

export function replayRun(replay:Replay):Dungeon {
  if (replay.inputs.length > MAX_ACTIONS) throw new Error('Unsupported replay');
  if (!/^[A-Fa-f0-9]{8}$/.test(replay.options.seed)) throw new Error('Invalid replay seed');
  const run = createReplayDungeon(replay.options,replay.version);
  for (const input of replay.inputs) {
    applyRunInput(run,input);
    run.events.length = 0;
  }
  return run;
}

export function runSnapshot(run:Dungeon) {
  return {
    seed:run.seed, floor:run.floor, floorsCleared:run.cleared, kills:run.kills,
    score:run.score, outcome:run.outcome, level:run.level, xp:run.xp,
    levelChoices:run.levelChoices, time:run.time, player:{ ...run.player },
    upgrades:run.upgrades,gold:run.gold,hasGateKey:run.hasGateKey,snared:run.snared,boughtSupply:run.boughtSupply,
    chests:structuredClone(run.chests), activeChest:run.activeChest?.id ?? null,
    spells:structuredClone(run.spells), spellSlots:run.spellSlots, equippedSpells:[...run.equippedSpells], maxMana:run.maxMana, attackBonus:run.attackBonus, defenseBonus:run.defenseBonus,
    classId:run.classId, mastery:{ ...run.mastery }, mana:run.mana,
    classCooldown:run.classCooldown, sidestepWindow:run.sidestepWindow, revealedCards:[...run.revealedCards],
    weapon:{ ...run.weapon }, perks:{ ...run.perks }, pulse:run.pulse,
    loot:run.loot.map(item=>({ ...item })),
    experienceOrbs:run.experienceOrbs.map(orb=>({ ...orb })),
    enemies:run.enemies.map(enemy=>({ ...enemy })),
  };
}
