import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const c=vm.createContext({console,structuredClone,localStorage:{getItem:()=>null,setItem(){}},confirm:()=>true,alert(){}});
for(const file of ['data','core','state','world-events','save','world-map-flow'])
  vm.runInContext(fs.readFileSync(new URL(`../js/${file}.js`,import.meta.url),'utf8'),c);
const run=code=>vm.runInContext(code,c);
run("save.progress.tutorial.status='completed';");
assert.equal(run('worldMapOverviewIntroIsUnread()'),true,'completed and skipped saves get a one-time map introduction');
assert.equal(run('worldMapDismissOverviewIntro()'),true);
assert.equal(run('worldMapOverviewIntroIsUnread()'),false,'the introduction receipt is additive and persistent');
assert.equal(run('MAPS.length'),19);
assert.equal(run("worldMapCandidates(MAPS.find(m=>m.id==='light_plain'),'d4').some(m=>m.id==='hikari')"),false);
assert.equal(run("worldMapAvailableDifficulties(MAPS.find(m=>m.id==='world_between')).length"),0);
run("save.worldMap=rollWorldEventsAfterVictory(null,{receiptId:'world-victory:1',difficultyId:'d4',mapId:'light_plain'},()=>0)");
assert.equal(run('worldMapActiveEvents().length'),5);
assert.equal(run("worldMapCandidates(MAPS.find(m=>m.id==='water_secret'),'d4','water_secret').some(m=>m.id==='tienhairon')"),true,'secret water entrance offers Tienhairon');
for(const difficulty of ['d1','d2','d3','d4','d5','extreme']){
  c.habitatDifficulty=difficulty;
  assert.equal(run("worldMapCandidates(MAPS.find(m=>m.id==='deep_sea_end'),habitatDifficulty).some(m=>m.id==='tienhairon')"),false,'deep sea must no longer offer Tienhairon');
}
assert.equal(run("normalizeWorldMapState(JSON.parse(JSON.stringify({active:{water_secret:{monsterId:'tienhairon'}}}))).active.water_secret.monsterId"),'tienhairon','event target survives reload normalization');

assert.equal(run("worldMapCandidates(MAPS.find(m=>m.id==='light_plain'),'d4','elysia')[0].id"),'hikari');
assert.equal(run("worldMapCandidates(MAPS.find(m=>m.id==='light_plain'),'extreme','elysia').length"),0);
assert.equal(run("worldMapCandidates(MAPS.find(m=>m.id==='starsea'),'d4','starsea')[0].id"),'nemesion');
assert.equal(run("worldMapCandidates(MAPS.find(m=>m.id==='starsea'),'extreme','crisis')[0].id"),'doom_nemesion');
run("save.worldMap=resolveWorldEvent(save.worldMap,'crisis','skip')");
assert.equal(run("worldMapCandidates(MAPS.find(m=>m.id==='world_between'),'extreme','rift')[0].id"),'false_dragon_alfa');
run("save.items.golden_land_map=2;reserveGoldenLandMap();");
assert.equal(run("worldMapAvailableDifficulties(MAPS.find(m=>m.id==='golden_land')).map(d=>d.id).join(',')"),'d4');
assert.equal(run('save.items.golden_land_map'),2,'rendering or candidate lookup must not consume');
run("save.worldMap.futureField={preserved:true};globalThis.before=structuredClone(save);repairSave(save,[])");
assert.equal(run('save.worldMap.futureField.preserved'),true);
assert.equal(run('save.worldMap.active.rift.monsterIds.length'),1);
assert.equal(run('save.items.golden_land_map'),2);
run("save.worldMap=normalizeWorldMapState(null);save.history.wins=22;selectedMap=MAPS[0];activeHuntRequest={worldMapExploration:true,mapId:'grassland',difficultyId:'d4'};recordWorldMapVictory();recordWorldMapVictory();");
assert.equal(run('save.worldMap.normalVictories'),1);
run("save.progress.tutorial.status='in_progress';activeHuntRequest={worldMapExploration:true,mapId:'grassland',difficultyId:'d4'};recordWorldMapVictory();");
assert.equal(run('save.worldMap.normalVictories'),1,'tutorial must not roll');
for(const mapId of run('MAPS.map(m=>m.id)')){
  c.mapId=mapId;
  assert.equal(run("Object.values(HUNT_DIFFICULTIES).some(d=>worldMapCandidates(MAPS.find(m=>m.id===mapId),d.id).some(m=>m.id==='elixion'))"),false);
}
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
for(const file of ['world-events','world-map-flow','world-map'])assert.ok(html.includes(`js/${file}.js`));
assert.ok(html.indexOf('js/world-events.js')<html.indexOf('js/save.js'));
assert.equal((html.match(/src="js\/multi-battle\.js/g)||[]).length,1);
assert.ok(!fs.readFileSync(new URL('../js/battle-rules.js',import.meta.url),'utf8').includes('script.src = \'js/multi-battle.js'));
vm.runInContext(fs.readFileSync(new URL('../js/battle-flow.js',import.meta.url),'utf8'),c);
run("saveGame=()=>false;showBattleChoices=()=>{globalThis.returnedToMap=true};save.items.golden_land_map=2;save.goldenLandMapReady=true;beginChosenBattle('golden_land','slime_gold','d4',{goldenLandMapEntry:true});");
assert.equal(run('save.items.golden_land_map'),2,'failed save rolls back entry consumption');
assert.equal(run('save.goldenLandMapReady'),true);
assert.equal(c.returnedToMap,true,'failed save aborts battle start');
console.log('World map adapter passed: 19 maps, rarity gates, events, save defaults, item preservation, victory dedupe and tutorial exclusion.');

run("save.progress.tutorial.status='completed';save.worldMap=normalizeWorldMapState({active:{water_secret:{},elysia:{}}});activeHuntRequest={worldMapExploration:true,mapId:'grassland',difficultyId:'d1'};recordWorldMapBattleResult({saveNow:true});recordWorldMapBattleResult({saveNow:true});");
assert.equal(run('save.worldMap.active.water_secret.remainingBattles'),2,'failed writes leave event lifetime untouched');
assert.equal(run('activeHuntRequest.worldMapExpiryPending'),true);
assert(!run('activeHuntRequest.worldMapExpiryRecorded'));
run('saveGame=()=>true;recordWorldMapBattleResult({saveNow:true});recordWorldMapBattleResult({saveNow:true});');
assert.equal(run('save.worldMap.active.water_secret.remainingBattles'),1,'loss/retreat result only ages once');
run("save.worldMap=normalizeWorldMapState(JSON.parse(JSON.stringify(save.worldMap)));activeHuntRequest={worldMapExploration:true,worldMapEventKey:'water_secret'};recordWorldMapBattleResult();");
assert.equal(run('save.worldMap.active.water_secret.remainingBattles'),1,'failed challenge preserves its entrance');
assert.equal(run('save.worldMap.active.elysia.remainingBattles'),1,'other events still age during a challenge');
run("activeHuntRequest={worldMapExploration:true,mapId:'grassland',difficultyId:'d1'};recordWorldMapBattleResult();");
assert.equal(run('save.worldMap.active.water_secret'),null);
assert.equal(run('save.worldMap.active.elysia'),null);
assert.equal(run('save.items.golden_land_map'),2,'expiry does not consume held maps');
console.log('Adapter expiry passed: result deduplication, reload, challenge protection and held items.');

// The capital groups two facilities. It must not become a twentieth destination.
const names={
  grassland:'フィオラ草原',lake:'リュネール湖',forest:'シルヴァの森',volcano:'ヴォルガス火山',
  snow_mountain:'ニヴェル山',highland_ruins:'ヴァルダ高原',ruined_village:'ミルカ村跡',
  light_plain:'ルクシア平原',starry_plain:'アステラ平原',seikai_irie:'アズリアの入り江',
  arena:'グランヴァル闘技場',magic_academy:'王立魔導学園アルカナ',kaen_village:'華炎の里カグラ',
  water_secret:'流水の秘境ミナモ',kaiyu_kaiiki:'回遊海域',deep_sea_end:'深き海の果て',
  starsea:'遥かなる星の海',golden_land:'黄金郷',world_between:'世界の狭間'
};
assert.deepEqual(Object.fromEntries(run('MAPS.map(m=>[m.id,m.name])')),names);
assert(run('MAPS.every(m=>m.ecosystemDiagram.heading.startsWith(m.name+"の"))'));
assert(run("by('orcana').desc.startsWith('アズリアの入り江に現れる')"));
assert(run("by('tsubaki').desc.startsWith('華炎の里カグラやヴォルガス火山に現れる')"));
vm.runInContext(fs.readFileSync(new URL('../js/world-map.js',import.meta.url),'utf8'),c);
assert.match(run('worldMapOverviewHTML()'),/プロトピアの世界地図/);
assert.match(run('worldMapListHTML()'),/王都プリミア/);
assert.match(run('worldMapFacilityTabsHTML()'),/グランヴァル闘技場.*王立魔導学園アルカナ/);
