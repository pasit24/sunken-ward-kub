import { TIERS } from '../../../packages/game-core/src/dungeon.ts';

const spellEffects = {
  fireBolt:'Fires at an enemy ahead.',
  lifeDrain:'Heals you when it hits.',
  shockwave:'Hits nearby enemies.',
  pinningShot:'Pins an enemy in place.',
};

function node(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
}

function shortPattern(weapon) {
  if (weapon.targets > 1) return 'Sweeps ' + weapon.targets + ' targets';
  return weapon.pattern.split(' · ')[0];
}

export function describeChestCard(card, game) {
  if (card.kind === 'weapon') {
    const weapon = game.weaponStats(card.weapon);
    const fuses = card.weapon.id === game.weapon.id && card.tier === game.weapon.tier && card.tier < TIERS.length - 1;
    return {
      title:weapon.name, tier:card.tier,
      detail:fuses ? 'Fuses to ' + TIERS[card.tier + 1] : shortPattern(weapon) + ' · ' + (weapon.power + game.attackBonus + game.perks.edge * 6) + ' damage',
    };
  }
  if (card.kind === 'spell') {
    const rank = game.spells[card.spell]?.rank ?? 0;
    return { title:card.title, tier:card.tier, detail:rank ? 'Upgrades to rank ' + (rank + 1) : spellEffects[card.spell] };
  }
  return { title:card.title, tier:card.tier, detail:card.detail.replace(' for this run.','') };
}

export function renderWeaponComparison(container, game) {
  const held = game.weaponStats(game.weapon);
  const found = game.weaponStats(game.offer);
  const bonus = game.attackBonus + game.perks.edge * 6;
  container.dataset.tier = game.offer.tier;
  const heading = node('div','compare-title');
  heading.append(node('strong','',found.name));
  if (game.offer.tier > 0) heading.append(node('small','reward-rarity',TIERS[game.offer.tier]));

  const changes = node('dl','compare-deltas');
  const rows = [
    ['Damage',held.power + bonus,found.power + bonus],
    ['Hits/s',(1 / held.delay).toFixed(2),(1 / found.delay).toFixed(2)],
    ['Reach',held.reach,found.reach],
  ];
  for (const [label,before,after] of rows) {
    if (before === after) continue;
    const value = node('dd',Number(after) > Number(before) ? 'stat-gain' : 'stat-loss',before + ' → ' + after);
    changes.append(node('dt','',label),value);
  }
  container.replaceChildren(heading,node('small','compare-pattern',shortPattern(found)),changes);
}

export function renderRewardChoices(grid, choices, select, { reveal = false } = {}) {
  grid.replaceChildren(...choices.map(({ title, detail, tier },index)=>{
    const card = node('button','reward-card');
    card.type = 'button';
    if (tier > 0) card.dataset.tier = tier;
    const name = node('span','reward-name');
    const key = node('span','reward-key desktop',String(index + 1));
    key.setAttribute('aria-hidden','true');
    name.append(key,node('strong','',title));
    if (tier > 0) name.append(node('small','reward-rarity',TIERS[tier]));
    card.append(name,node('span','reward-detail',detail));
    card.onclick = ()=>select(index);
    if (reveal) {
      card.classList.add('reward-enter');
      card.style.animationDelay = index * 45 + 'ms';
    }
    return card;
  }));
  grid.firstElementChild?.focus({ preventScroll:true });
}
