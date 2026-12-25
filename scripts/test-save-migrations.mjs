import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const fullSource=fs.readFileSync(new URL('../js/save.js',import.meta.url),'utf8');
const source=fullSource.slice(0,fullSource.indexOf('/* Ver7.8:'));
const storage=new Map();
const localStorage={
  getItem:key=>storage.has(key)?storage.get(key):null,
  setItem:(key,value)=>storage.set(key,String(value)),
  removeItem:key=>storage.delete(key)
};
const context=vm.createContext({
  console,localStorage,Date,JSON,Math,
  MAX_LEVEL:100,clampLevel:value=>Math.min(100,Math.max(1,Math.floor(Number(value)||1))),isMaxLevel:value=>Number(value)>=100,
  M:[{id:'elna_beginner'},{id:'freigal'},{id:'aquaron'}],
  MAPS:[{id:'grassland'}],
  confirm:()=>false,alert:()=>{}
});
vm.runInContext(source,context);

function prepare(value){
  context.fixtureRaw=typeof value==='string'?value:JSON.stringify(value);
  return vm.runInContext('parseAndPrepareSave(fixtureRaw,[])',context);
}

const fixtures=[
  {},
  {caught:['freigal'],levels:{freigal:4},exp:{freigal:12},items:{potion:1},coins:'25',mapDex:['grassland','missing','grassland']},
  {instances:[{uid:'same',id:'freigal',level:2,exp:3},{uid:'same',id:'aquaron',level:-2,exp:-9},{uid:'lost',id:'future_monster'}],party:['same','lost'],items:{}},
  {instances:[{uid:'u1',id:'freigal',level:1,exp:0}],expeditions:{completedCount:-3,active:[{id:'bad',mapId:'missing',distanceId:'short',memberUids:['u1']}]}},
  {schemaVersion:0,instances:[{id:'elna_beginner'}],items:{golden_land_map:1},goldenLandMapReady:true,history:{wins:2,logs:['ok']}}
];

fixtures.forEach((fixture,index)=>{
  const migrated=prepare(fixture);
  assert.equal(migrated.schemaVersion,4,`fixture ${index+1} must migrate to v4`);
  assert.ok(migrated.saveMeta.migrations.includes('v0_to_v1'));
  assert.ok(migrated.saveMeta.migrations.includes('v1_to_v2_map_dex'));
  assert.ok(migrated.saveMeta.migrations.includes('v2_to_v3_contractor_rank'));
  assert.ok(migrated.saveMeta.migrations.includes('v3_to_v4_tutorial_state'));
  assert.ok(Array.isArray(migrated.instances));
  assert.ok(migrated.progress?.tutorial&&migrated.progress?.missions);
  assert.equal(migrated.progress.tutorial.status,'completed','legacy fixtures must not auto-start the tutorial');
  assert.equal(migrated.contractor?.exp,0);
  assert.ok(Array.isArray(migrated.contractor?.unlockedTitleIds));
});

const repaired=prepare(fixtures[2]);
assert.equal(repaired.instances.length,2,'unknown monster instances must be quarantined');
assert.equal(new Set(repaired.instances.map(entry=>entry.uid)).size,2,'duplicate UIDs must be repaired');
assert.equal(repaired.instances[1].level,1,'invalid level must be repaired');
assert.equal(repaired.instances[1].exp,0,'invalid EXP must be repaired');
assert.equal(repaired.quarantine.unknownInstances.length,1);
assert.deepEqual([...repaired.party],['same'],'party must only keep valid unique UIDs');
assert.deepEqual([...prepare(fixtures[1]).mapDex],['grassland'],'map dex must keep valid unique map IDs');
assert.deepEqual([...prepare({schemaVersion:1,saveMeta:{migrations:['v0_to_v1']}}).mapDex],['grassland'],'v1 saves must inherit maps that were historically available');
const capped=prepare({instances:[{uid:'over',id:'freigal',level:135,exp:9999}],levels:{freigal:140},exp:{freigal:9999}});
assert.equal(capped.instances[0].level,100,'legacy instances above the cap must be clamped to level 100');
assert.equal(capped.instances[0].exp,0,'max-level instances must not retain overflow EXP');
assert.equal(capped.levels.freigal,100,'legacy species levels above the cap must be clamped');

const contractorRepair=prepare({schemaVersion:3,contractor:{exp:-20,claimedRankRewards:[1,2,2,51],expEventIds:['boss:a','boss:a',null],unlockedTitleIds:['rank_05_full_contractor','rank_05_full_contractor'],equippedTitleId:'missing',recentExp:[{amount:10,source:'battle',awardedAt:'now'},{amount:-4}],pendingRankUps:[{fromRank:1,toRank:5,unlockedTitleIds:['rank_05_full_contractor'],createdAt:'now'},{fromRank:5,toRank:5}],legacyMigrationVersion:-1}});
assert.equal(contractorRepair.contractor.exp,0,'invalid contractor EXP must be repaired');
assert.deepEqual([...contractorRepair.contractor.claimedRankRewards],[2],'rank reward claims must remain unique and in range');
assert.equal(contractorRepair.contractor.pendingRankUps.length,1,'valid pending Rank-up notifications must survive repair');
assert.deepEqual([...contractorRepair.contractor.expEventIds],['boss:a'],'contractor EXP event IDs must remain unique strings');
assert.equal(contractorRepair.contractor.equippedTitleId,null,'an unavailable equipped title must be cleared');
assert.equal(contractorRepair.contractor.recentExp.length,1,'invalid recent contractor EXP entries must be removed');

const equippedTitleSave=prepare({schemaVersion:3,contractor:{exp:700,unlockedTitleIds:['rank_05_full_contractor'],equippedTitleId:'rank_05_full_contractor'}});
assert.equal(equippedTitleSave.contractor.equippedTitleId,'rank_05_full_contractor','an unlocked equipped title must survive save repair and reload');
assert.equal(contractorRepair.contractor.legacyMigrationSummary,null,'invalid legacy migration summaries must be cleared');
assert.equal(prepare({schemaVersion:3,contractor:{exp:999999}}).contractor.exp,63700,'contractor EXP must not exceed the Rank 50 cap');

const expeditionRepair=prepare(fixtures[3]);
assert.equal(expeditionRepair.expeditions.completedCount,0);
assert.equal(expeditionRepair.expeditions.active.length,0);
assert.equal(expeditionRepair.quarantine.invalidExpeditions.length,1);

for(const corrupt of ['{broken',JSON.stringify([]),JSON.stringify({schemaVersion:99})]){
  context.corruptRaw=corrupt;
  assert.throws(()=>vm.runInContext('parseAndPrepareSave(corruptRaw,[])',context));
}

const hashed=prepare(fixtures[1]);
context.hashTarget=hashed;
const hash=vm.runInContext('saveHash(hashTarget)',context);
hashed.saveMeta.integrityHash=hash;
context.hashTarget=hashed;
assert.equal(vm.runInContext('saveHash(hashTarget)',context),hash,'integrity hash must ignore its own field');

const writeStorage=new Map();
let failPrimaryWrite=false;
const writeContext=vm.createContext({
  console,Date,JSON,Math,setTimeout,
  MAX_LEVEL:100,clampLevel:value=>Math.min(100,Math.max(1,Math.floor(Number(value)||1))),isMaxLevel:value=>Number(value)>=100,
  M:[{id:'elna_beginner'}],MAPS:[],ALCHEMY_MONSTER_CONFIGS:{},ITEM_DEX_BY_ID:{},ITEM_DEX_ITEMS:[],SHOP_ITEMS:[],
  localStorage:{
    getItem:key=>writeStorage.has(key)?writeStorage.get(key):null,
    setItem:(key,value)=>{if(failPrimaryWrite&&key==='mb_v95c')throw new Error('QuotaExceededError');writeStorage.set(key,String(value));},
    removeItem:key=>writeStorage.delete(key)
  },
  alert:()=>{},confirm:()=>false,showUiNotice:()=>{},document:{},location:{reload:()=>{}},navigator:{clipboard:{writeText:async()=>{}}},Blob:class{},URL:{createObjectURL:()=>'',revokeObjectURL:()=>{}}
});
vm.runInContext(fullSource,writeContext);
assert.equal(vm.runInContext('save.coins=10;saveGame()',writeContext),true);
assert.equal(vm.runInContext('save.coins=20;saveGame()',writeContext),true);
assert.equal(JSON.parse(writeStorage.get('mb_v95c_lastKnownGood')).coins,10,'backup must keep the previous successful save');
failPrimaryWrite=true;
assert.equal(vm.runInContext('save.coins=30;saveGame()',writeContext),false,'quota/storage failure must be reported without throwing');
assert.equal(JSON.parse(writeStorage.get('mb_v95c')).coins,20,'failed writes must not replace the current save');

console.log('Save migration validation passed (5 legacy fixtures, 3 corrupt fixtures, repair, quarantine, backup, integrity hash, and failed writes).');

assert.equal(prepare({}).homeFavoriteId,null,'old saves default to no explicit favorite');
assert.equal(prepare({homeFavoriteId:'missing'}).homeFavoriteId,null,'unknown favorites are repaired');
assert.equal(prepare({homeFavoriteId:'aquaron'}).homeFavoriteId,'aquaron','known favorite survives save preparation');
vm.runInContext("save.homeFavoriteId='elna_beginner'",writeContext);
failPrimaryWrite=false;
assert.equal(vm.runInContext('saveGame()',writeContext),true);
assert.equal(JSON.parse(writeStorage.get('mb_v95c')).homeFavoriteId,'elna_beginner','favorite is included in saved data');

const homeContext=vm.createContext({
  save:{instances:[{uid:'a',id:'freigal'},{uid:'b',id:'aquaron'},{uid:'c',id:'aquaron'}],party:['a'],homeFavoriteId:'aquaron'},
  by:id=>['freigal','aquaron'].includes(id)?{id,name:id}:null,
  saveGame:()=>true,show:()=>{}
});
const uiSource=fs.readFileSync(new URL('../js/ui.js',import.meta.url),'utf8');
vm.runInContext(uiSource.slice(uiSource.indexOf('function homeFavoriteChoices'),uiSource.indexOf('function renderHome(){')),homeContext);
assert.equal(vm.runInContext('homeFavoriteChoices().length',homeContext),2,'duplicate instances do not duplicate favorite choices');
assert.equal(vm.runInContext("save.party=['b'];homeFavoriteMonster().id",homeContext),'aquaron','party changes do not replace favorite');
assert.equal(vm.runInContext("selectHomeFavorite('freigal')",homeContext),true);
assert.equal(vm.runInContext("save.party[0]",homeContext),'b','favorite selection leaves party unchanged');
assert.equal(vm.runInContext("selectHomeFavorite('missing')",homeContext),false,'unowned selection is refused');
homeContext.saveGame=()=>false;
assert.equal(vm.runInContext("selectHomeFavorite('aquaron')",homeContext),false);
assert.equal(vm.runInContext('save.homeFavoriteId',homeContext),'freigal','failed save rolls back favorite');
assert.equal(vm.runInContext("save.instances=[];homeFavoriteMonster()",homeContext),null,'empty inventory is supported');
console.log('Favorite home validation passed (migration, persistence, independent selection, ownership, and failed writes).');

// Exercise the dependencies between repairs with the actual monster and skill catalogs.
{
  const now=Date.parse('2026-12-25T03:00:00Z');
  class FixedDate extends Date {
    constructor(...args){super(...(args.length?args:[now]));}
    static now(){return now;}
  }
  const game=vm.createContext({console,Date:FixedDate,localStorage:{getItem:()=>null}});
  for(const name of ['data','core','save']){
    vm.runInContext(fs.readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8'),game);
  }
  const plain=value=>JSON.parse(JSON.stringify(value));
  const expedition={id:'trip',status:'active',mapId:'grassland',distanceId:'short',progress:0,
    memberUids:['a','missing','a'],reward:{coins:999}};
  const invalid={...expedition,id:'invalid',memberUids:['missing']};
  const original={
    schemaVersion:4,coins:70,items:{golden_land_map:1},goldenLandMapReady:true,
    instances:[{uid:'a',id:'false_dragon_beta'},{uid:'a',id:'elna_beginner'},
      {uid:'missing',id:'unknown_monster'},{uid:'b',id:'elna_beginner'}],
    party:['b','a','missing','a'],partyPresets:[{uids:['a','b','missing']}],
    skillCards:{s110_001:1},equippedSkills:{a:['s110_001'],missing:['s110_001']},
    expeditions:{active:[expedition,invalid]},progress:{tutorial:{version:2,status:'in_progress'}},
    contractor:{recentExp:[{amount:1,source:'alchemy_success'},...Array(20).fill({amount:1,source:'hunt'})]},
    prologuePart2:{completed:true},authority:{unlocked:false},extension:{keep:true}
  };
  const report=[];
  const data=game.parseAndPrepareSave(JSON.stringify(original),report);
  assert.deepEqual(plain(data.skill110MigrationBackup),original,'archive must precede ID changes and quarantine');
  assert.deepEqual(plain(data.instances.map(i=>i.id)),['ashleia','elna_beginner','elna_beginner']);
  assert.deepEqual(plain(data.instances.slice(1).map(i=>i.locked)),[true,false]);
  const reissued=data.instances[1].uid;
  assert.ok(reissued && !['a','b','missing'].includes(reissued));
  assert.deepEqual(plain(data.party),['b','a']);
  assert.deepEqual(plain(data.partyPresets[0].uids),['a','b']);
  assert.deepEqual(Object.keys(data.equippedSkills),['a',reissued,'b']);
  assert.equal(data.skillCards.s110_001,3,'basic attacks are compensated once per unequipped unit');
  assert.deepEqual(plain(data.expeditions.active),[{...expedition,memberUids:['a'],requiredWins:1,reward:null}]);
  assert.deepEqual(plain(data.quarantine.invalidExpeditions),[invalid]);
  assert.deepEqual(plain(data.quarantine.unknownInstances),[original.instances[2]]);
  assert.equal(data.coins,70);
  assert.equal(data.goldenLandMapReady,true);
  assert.equal(data.homeMissions.alchemyCount,1,'read the old alchemy record before truncating history');
  assert.equal(data.contractor.recentExp.length,20);
  assert.equal(data.progress.tutorial.elnaContractGranted,true);
  assert.equal(data.authority.unlocked,true);
  assert.deepEqual(plain(data.extension),original.extension);
  const saved=JSON.stringify(data),again=[];
  const reloaded=game.parseAndPrepareSave(saved,again);
  assert.deepEqual(plain(reloaded),plain(data),'reload must not repeat repairs or compensation');
  assert.deepEqual(again,[]);
  assert.equal(game.repairSave(reloaded,again),reloaded,'saveGame repairs its input in place');
  assert.deepEqual(plain(reloaded),plain(data));
  assert.deepEqual(again,[]);

  // Legacy receipt lists have a different retention policy from inbox-based saves.
  const ids=Array.from({length:501},(_,i)=>String(i));
  const gift=days=>({key:String(days),receivedAt:new Date(now-days*86400000).toISOString(),rewards:[]});
  for(const version of [0,1]){
    const receipts=game.parseAndPrepareSave(JSON.stringify({
      giftReceiptVersion:version,lifeQuestClaimedIds:[...ids,ids[0],null],
      giftClaimedIds:['','x','x',1],giftHistory:[gift(90),gift(91),gift(0)]
    }));
    assert.deepEqual(plain(receipts.lifeQuestClaimedIds),version===1?ids:ids.slice(-500));
    assert.deepEqual(plain(receipts.giftClaimedIds),['x']);
    assert.deepEqual(plain(receipts.giftHistory),[gift(0),gift(90)]);
  }
  console.log('Save repair order, UID references, reload, compensation and receipt boundaries passed.');
}
