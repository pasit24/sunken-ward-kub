export const FORGE_UPGRADE = {
  vest:0, cleaver:1, vanguard:2, movement:3, plating:4, medicine:5,
  steel:6, hilt:7, reach:8, charm:9, focus:10,
} as const;

export const UPGRADE_CATALOG = [
  { id:FORGE_UPGRADE.vest,name:'Reinforced Vest',price:200,effect:'+20 starting health',kind:'Survival' },
  { id:FORGE_UPGRADE.plating,name:'Warden Plating',price:180,effect:'Take 2 less damage per enemy hit',kind:'Survival' },
  { id:FORGE_UPGRADE.medicine,name:'Field Medicine',price:120,effect:'Healing drops restore 8 more HP',kind:'Survival' },
  { id:FORGE_UPGRADE.cleaver,name:'Cleaver Temper',price:175,effect:'+5 damage while holding Gate Cleaver',kind:'Weapons' },
  { id:FORGE_UPGRADE.steel,name:'Honed Steel',price:150,effect:'+4 damage with any weapon',kind:'Weapons' },
  { id:FORGE_UPGRADE.hilt,name:'Balanced Hilt',price:175,effect:'10% shorter time between swings',kind:'Weapons' },
  { id:FORGE_UPGRADE.reach,name:'Reach Training',price:140,effect:'+0.30 reach with any weapon',kind:'Weapons' },
  { id:FORGE_UPGRADE.charm,name:'Pulse Charm',price:180,effect:'Ward Pulse recharges 2 s faster',kind:'Ward & Travel' },
  { id:FORGE_UPGRADE.focus,name:'Pulse Focus',price:165,effect:'+8 Ward Pulse damage',kind:'Ward & Travel' },
  { id:FORGE_UPGRADE.movement,name:'Wayfarer Conditioning',price:100,effect:'+0.30 movement speed',kind:'Ward & Travel' },
  { id:FORGE_UPGRADE.vanguard,name:'Vanguard Drill',price:150,effect:'+6 Guard Counter damage',kind:'Ward & Travel' },
] as const;
export const FORGE_UPGRADE_MASK = (1 << UPGRADE_CATALOG.length) - 1;

export const CLAIM_TYPES = { Claim:[
  {name:'player',type:'address'}, {name:'runId',type:'bytes32'}, {name:'mode',type:'uint8'},
  {name:'rules',type:'uint8'}, {name:'rooms',type:'uint8'}, {name:'kills',type:'uint16'},
  {name:'questDay',type:'uint32'}, {name:'deadline',type:'uint64'}, {name:'victory',type:'bool'},
] } as const;
export const ECONOMY_SIGNATURES = [
  'function balanceOf(address account) view returns (uint256)',
  'function claimed(bytes32 runId) view returns (bool)',
  'function rewardSigner() view returns (address)',
  'function upgrades(address account) view returns (uint16)',
  'function upgradePrice(uint8 item) pure returns (uint256)',
  'function equipped(address account) view returns (uint256)',
  'function items(uint256 id) view returns (address holder, uint128 price)',
  'function itemCount() view returns (uint256)',
  'function saleCount() view returns (uint256)',
  'function sales(uint256 index) view returns (uint256 itemId, address seller, address buyer, uint128 price)',
  'function claimRun((address player, bytes32 runId, uint8 mode, uint8 rules, uint8 rooms, uint16 kills, uint32 questDay, uint64 deadline, bool victory) c, bytes signature)',
  'function buyUpgrade(uint8 item)',
  'function equipSigil(uint256 id)',
  'function listItem(uint256 id, uint128 price)',
  'function cancelListing(uint256 id)',
  'function buyItem(uint256 id, address expectedSeller, uint128 expectedPrice)',
] as const;
