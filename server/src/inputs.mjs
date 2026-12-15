import { CLASSES, MASTERIES, PERKS } from '../../packages/game-core/src/progression.ts';
import { SPELLS } from '../../packages/game-core/src/rewards.ts';

const cards = new Set([...PERKS,...Object.values(MASTERIES).flat()].map(x=>x.id));
const classes = new Set(CLASSES.map(x=>x.id));
const simple = new Set(['openChest','payChest','closeChest','abandon','buySupply']);
const bound = (x,limit)=> Number.isFinite(x) && Math.abs(x) <= limit;

export function parseBatch(value) {
  if (!value || !Number.isSafeInteger(value.seq) || value.seq < 0
      || !Number.isSafeInteger(value.offset) || value.offset < 0 || !Array.isArray(value.inputs)
      || value.inputs.length < 1 || value.inputs.length > 360) return null;
  const inputs = [];
  for (const entry of value.inputs) {
    if (!entry || typeof entry !== 'object') return null;
    const { kind,id,index,equip,side,forward,yaw,pitch } = entry;
    if (kind === 'tick' && bound(side,2) && bound(forward,2) && bound(yaw,1e6) && bound(pitch,1.36))
      inputs.push({kind,side,forward,yaw,pitch});
    else if (kind === 'equipment' && typeof equip === 'boolean') inputs.push({kind,equip});
    else if ((kind === 'revealCard' || kind === 'perk') && cards.has(id)) inputs.push({kind,id});
    else if (kind === 'class' && classes.has(id)) inputs.push({kind,id});
    else if (kind === 'toggleSpell' && Object.hasOwn(SPELLS,id)) inputs.push({kind,id});
    else if ((kind === 'revealChest' || kind === 'claimChest') && Number.isInteger(index) && index >= 0 && index <= 2)
      inputs.push({kind,index});
    else if (simple.has(kind)) inputs.push({kind});
    else return null;
  }
  return {seq:value.seq,offset:value.offset,inputs};
}
