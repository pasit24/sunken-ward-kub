const WEAPONS = ['blade','cleaver','rapier'] as const;
export type WeaponId = typeof WEAPONS[number] | 'moonbrand';
export type Weapon = { id:WeaponId; tier:number };
const TABLES = [[65,25,9,1],[57,28,13,2],[48,30,18,4]];
export const RARITY_COLORS = [0xb2bbad,0x89ce91,0x73d2ff,0xffc36e];
export const RULESET = '1';

export function normalizeSeed(value:unknown) {
  return typeof value === 'string' && /^[0-9a-f]{8}$/i.test(value) ? value.toUpperCase() : null;
}

export function newSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8,'0').toUpperCase();
}

export function streamRoll(seed:string,stream:string) {
  let hash = (0x811c9dc5 ^ Number.parseInt(seed,16)) >>> 0;
  for (let index=0;index<stream.length;index++) {
    hash = Math.imul(hash ^ stream.charCodeAt(index),0x01000193) >>> 0;
  }
  hash = Math.imul(hash ^ hash >>> 16,0x7feb352d);
  hash = Math.imul(hash ^ hash >>> 15,0x846ca68b);
  return ((hash ^ hash >>> 16) >>> 0) / 0x100000000;
}

export function rollCache(seed:string,floor:number,cacheId:string):Weapon {
  const stream = RULESET + '/equipment/' + floor + '/' + cacheId;
  const odds = TABLES[floor] ?? TABLES[0];
  const rarity = streamRoll(seed,stream + '/tier') * 100;
  let sum=0;
  const tier = odds.findIndex(chance => rarity < (sum += chance));
  const index = Math.floor(streamRoll(seed,stream + '/weapon') * WEAPONS.length);
  return { id:tier === 3 ? 'moonbrand' : WEAPONS[index],tier };
}

export function readChallenge(url:string): { seed:string|null; find:Weapon|null; oldVersion:boolean } {
  const params = new URL(url).searchParams;
  if (params.get('v') && params.get('v') !== RULESET) return { seed:null,find:null,oldVersion:true };
  const seed = normalizeSeed(params.get('seed'));
  const find = /^(blade|cleaver|rapier|moonbrand)\.([23])$/.exec(params.get('find') ?? '');
  return { seed,find:seed && find ? { id:find[1] as WeaponId,tier:Number(find[2]) } : null,oldVersion:false };
}

export function challengeLink(base:string,seed?:string|null,find?:Weapon|null) {
  const uri = new URL('./',base);
  if (seed) {
    uri.searchParams.set('v',RULESET);
    uri.searchParams.set('seed',seed);
    if (find && find.tier >= 2) uri.searchParams.set('find',find.id + '.' + find.tier);
  }
  return uri.href;
}
