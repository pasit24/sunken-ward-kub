export const UPGRADE_CATALOG = [
  { id:0,name:'Reinforced Vest',price:200,effect:'+20 starting health',kind:'Armor' },
  { id:1,name:'Cleaver Temper',price:175,effect:'+5 damage while holding Gate Cleaver',kind:'Weapon' },
  { id:2,name:'Vanguard Drill',price:150,effect:'+6 Guard Counter damage',kind:'Class' },
  { id:3,name:'Wayfarer Conditioning',price:100,effect:'+0.30 movement speed',kind:'Base stat' },
] as const;
export const CLAIM_TYPES = { Claim:[
  {name:'player',type:'address'}, {name:'runId',type:'bytes32'}, {name:'mode',type:'uint8'},
  {name:'rules',type:'uint8'}, {name:'rooms',type:'uint8'}, {name:'kills',type:'uint16'},
  {name:'questDay',type:'uint32'}, {name:'deadline',type:'uint64'}, {name:'victory',type:'bool'},
] } as const;
export const ECONOMY_SIGNATURES = [
  'function balanceOf(address account) view returns (uint256)',
  'function claimed(bytes32 runId) view returns (bool)',
  'function rewardSigner() view returns (address)',
  'function upgrades(address account) view returns (uint8)',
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
