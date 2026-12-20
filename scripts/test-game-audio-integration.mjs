import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
const manifest=JSON.parse(fs.readFileSync('sound-manifest.json','utf8'));
assert.equal(Object.keys(manifest.bgm).length,12);assert.equal(Object.keys(manifest.se).length,36);
const assets=JSON.parse(fs.readFileSync('scripts/sound-pack-01-assets.json','utf8'));
for(const item of assets){const entry=manifest.bgm[item.key]||manifest.se[item.key];assert.equal(entry.source.driveId,item.driveId);assert.equal(entry.file,item.file);const bytes=fs.readFileSync(item.file);assert.equal(bytes.length,item.bytes);assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),item.sha256);}
// BGM is an explicitly recorded AAC derivative, while all ten SE remain original bytes.
for (const item of assets) {
  if (manifest.bgm[item.key]) {
    assert.equal(item.source.codec, 'opus');
    assert.match(item.source.sha256, /^[a-f0-9]{64}$/);
    assert.notEqual(item.sha256, item.source.sha256);
    assert.equal(item.codec, 'aac'); assert.equal(item.profile, 'LC');
    assert.equal(item.sampleRate, 48000); assert.equal(item.channels, 2);
    assert.equal(item.startTime, 0); assert.equal(item.source.startTime, 0);
    assert.equal(item.conversion.targetBitrate, 192000);
    assert.deepEqual(item.conversion.arguments, ['-c:a','aac','-profile:a','aac_low','-b:a','192k','-ar','48000','-ac','2']);
    assert.deepEqual(item.alignment.windowStartsSeconds, [0,1,5,15,30,60]);
    assert.equal(item.alignment.lagSamples.length, 12);
    assert.ok(item.alignment.lagSamples.every(lag => lag === 0));
    assert.ok(item.alignment.minimumZeroLagCorrelation > .98);
    // Hash above pins the ffprobe-verified AAC-LC bytes; check the MP4 audio entry too.
    const bytes = fs.readFileSync(item.file);
    assert.ok(bytes.includes(Buffer.from('mp4a'))); assert.ok(!bytes.includes(Buffer.from('Opus')));
  } else {
    assert.equal(item.codec, 'mp3'); assert.equal(item.conversion, undefined);
  }
}

const added=JSON.parse(fs.readFileSync('scripts/sound-pack-02-assets.json','utf8'));
assert.equal(added.length,15);
const adoptedLoops={battle_volcano:[9.440,59.965],battle_lake:[31.550,119.980],battle_strong:[27.725,65.415],battle_nushi:[25.510,106.365]};
const pack3=JSON.parse(fs.readFileSync('scripts/sound-pack-03-assets.json','utf8'));
assert.equal(pack3.length,18);
assert.equal(new Set(pack3.map(asset=>asset.driveId)).size,18);
assert.equal(manifest.se.hit.file,'audio/se/se_battle_hit.mp3');
assert.ok(fs.existsSync('audio/se/hit_v1.wav'));
assert.ok(!Object.values(manifest.se).some(entry=>entry.file==='audio/se/hit_v1.wav'));
const newMaps={
  forest:['battle_forest',74.629,177.609,3626665],
  snow_mountain:['battle_snow',19.586,141.175,2947549],
  seikai_irie:['battle_cove',60.418,130.938,2735476],
  kaiyu_kaiiki:['battle_migration',103.911,162.949,3491359],
  deep_sea_end:['battle_abyss',64.761,187.863,3939641]
};
for(const [map,[key,start,end,size]] of Object.entries(newMaps)){
  assert.equal(manifest.screenBgm['battle:'+map],key);
  assert.equal(pack3.find(asset=>asset.key===key).source.bytes,size);
  adoptedLoops[key]=[start,end];
}
for (const asset of [...added,...pack3]) {
  const entry=manifest.bgm[asset.key]||manifest.se[asset.key],bytes=fs.readFileSync(asset.file);
  assert.equal(entry.source.driveId,asset.driveId); assert.equal(entry.file,asset.file);
  assert.equal(bytes.length,asset.bytes);assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),asset.sha256);
  if (Object.hasOwn(adoptedLoops,asset.key)) {
    assert.deepEqual([entry.loopStartSec,entry.loopEndSec],adoptedLoops[asset.key]);assert.equal(entry.loop,true);
    assert.deepEqual([asset.codec,asset.profile,asset.sampleRate,asset.channels,asset.startTime,asset.conversion.targetBitrate],['aac','LC',48000,2,0,192000]);
    assert.equal(asset.source.codec,'opus');assert.notEqual(asset.source.sha256,asset.sha256);
    assert.ok(bytes.includes(Buffer.from('mp4a')));assert.ok(!bytes.includes(Buffer.from('Opus')));
    assert.equal(Object.keys(asset.alignment).length,4);
    assert.ok(Object.values(asset.alignment).every(channels=>channels.length===2&&channels.every(([lag,corr])=>lag===0&&corr>.98)));
  } else {
    assert.equal(asset.codec,'mp3');assert.equal(asset.source.sha256,asset.sha256);assert.equal(asset.source.bytes,asset.bytes);
  }
}
assert.equal(manifest.bgm.home.loopStartSec, 85.075);
assert.equal(manifest.bgm.home.loopEndSec, 159.405);
assert.equal(manifest.bgm.battle_grassland.loopStartSec, 14.420);
assert.equal(manifest.bgm.battle_grassland.loopEndSec, 41.425);
const calls=[];const ctx=vm.createContext({GameAudio:{beginBattle:s=>calls.push(['battle',s]),setScene:s=>calls.push(['scene',s]),playSe:(k,d)=>calls.push([k,d]),playImpactGroup:(keys,weak=false)=>calls.push([Array.from(keys),weak])},activeHuntRequest:{source:'hunt'},selectedMap:{id:'grassland'},battleFeedback:{finished:false},tutorialBattleSession:{active:false},skillBattleMotionForMove:move=>({form:move[2],types:[move[3]]})});
vm.runInContext(fs.readFileSync('js/game-audio-ui.js','utf8'),ctx);
vm.runInContext("gameAudioScreenChanged('home');gameAudioScreenChanged('battleChoices');gameAudioScreenChanged('battle');gameAudioScreenChanged('battle');",ctx);
assert.deepEqual(calls,[['scene','home'],['scene','mapSelect'],['battle','battle:grassland'],['encounter',undefined]]);
vm.runInContext("gameAudioResetBattle();selectedMap.id='unscored';gameAudioScreenChanged('battle');",ctx);assert.deepEqual(calls.slice(-2),[['battle','otherBattle'],['encounter',undefined]]);
vm.runInContext("gameAudioResetBattle();selectedMap.id='grassland';activeHuntRequest.source='map_story';gameAudioScreenChanged('battle');",ctx);assert.deepEqual(calls.at(-1),['battle','otherBattle']);

for(const map of Object.keys(newMaps)){
  for(const [tier,scene] of [['','battle:'+map],['stronger','battle:strong'],['nushi','battle:nushi']]){
    Object.assign(ctx,{selectedMap:{id:map},activeHuntRequest:{source:'hunt',overtier:tier}});
    calls.length=0;
    vm.runInContext("gameAudioResetBattle();gameAudioScreenChanged('battle');gameAudioScreenChanged('battle');",ctx);
    assert.deepEqual(calls,[['battle',scene],[tier?'encounterStrong':'encounter',undefined]]);
  }
  for(const source of ['map_story','prologue_part2','tutorial']){
    ctx.activeHuntRequest={source,overtier:'stronger'};
    calls.length=0;
    vm.runInContext("gameAudioResetBattle();gameAudioScreenChanged('battle');",ctx);
    assert.deepEqual(calls,[['battle','otherBattle']]);
  }
}
for(const [map,tier,scene,effect] of [['volcano','','battle:volcano','encounter'],['lake','','battle:lake','encounter'],['forest','stronger','battle:strong','encounterStrong'],['lake','nushi','battle:nushi','encounterStrong']]){
  Object.assign(ctx,{selectedMap:{id:map},activeHuntRequest:{source:'hunt',overtier:tier}});
  calls.length=0;
  vm.runInContext("gameAudioResetBattle();gameAudioScreenChanged('battle');activeHuntRequest.overtier='nushi';gameAudioScreenChanged('battle');",ctx);
  assert.deepEqual(calls,[['battle',scene],[effect,undefined]]);
}
calls.length=0;vm.runInContext("gameAudioBattleInput(false,false);gameAudioBattleInput(false,false);gameAudioBattleInput(true,false);gameAudioBattleInput(false,false);gameAudioBattleInput(true,true);gameAudioBattleInput(false,true);",ctx);
assert.deepEqual(calls,[['turn',undefined],['turn',undefined]]);
calls.length=0;
for(const [name,form,type,loss,ratio] of [
  ['フレイムクロー','claw','fire',5,1],['しっぽ打ち','tail','normal',5,1],
  ['水流','magic','water',5,1],['渾身斬り','sword','normal',5,1],
  ['ストリームテイル','tail','water',5,2],['水流','magic','water',0,2]
]){
  Object.assign(ctx,{move:[name,30,form,type],loss,ratio});
  vm.runInContext('gameAudioMoveImpact(move,loss,ratio)',ctx);
}
assert.deepEqual(calls,[[['slashLight','fire'],false],[['swing'],false],[['hit'],false],[['slashHeavy'],false],[['weakHit'],true]]);
// Check actual motion tags across the current catalog and legacy cards.
const catalog=vm.createContext({GameAudio:ctx.GameAudio});
for(const path of ['js/data.js','js/core.js','js/game-audio-ui.js'])vm.runInContext(fs.readFileSync(path,'utf8'),catalog);
for(const [id,expected] of [
  ['s110_041',['slashDouble']],['s110_085',['slashLight']],['skill_elna_water_01',['slashWater']],
  ['skill_elna_kaen_01',['slashFlame','fire']],['s110_043',['slashLight','fire']],
  ['s110_046',['bite','fire']],['s110_047',['bite']],['s110_010',[]]
])assert.deepEqual(Array.from(catalog.gameAudioMoveKeys(catalog.skillToMove(id))),expected);
calls.length=0;
for(const [power,options] of [[49,{}],[50,{}],[50,{guarded:true}],[50,{evaded:true}],[49,{charged:true}]]){
  catalog.gameAudioMoveImpact(['通常攻撃',power,'normal'],options.evaded?0:10,1,options);
}
assert.deepEqual(calls,[[['hit'],false],[['hitHeavy'],false],[['guard'],false],['miss',undefined],[['special'],false]]);
for(const [text,expected] of [['戻る','cancel'],['閉じる','menuClose'],['メニュー','menuOpen'],['決定','confirm']]){ctx.el={disabled:false,dataset:{},textContent:text,getAttribute:()=>'',matches:()=>false};assert.equal(vm.runInContext('gameAudioUiKey(el)',ctx),expected);}
// Resolve attacks through the same combat functions used by single and multi battles.
// Only rendering, the random inputs and audio output are substituted.
const cues=[];
const battle=vm.createContext({
  structuredClone,
  GameAudio:{
    playSe:key=>cues.push(key),
    playImpactGroup:keys=>cues.push(...keys)
  }
});
const run=code=>vm.runInContext(code,battle);
for(const file of ['data','core','state','game-audio-ui','battle-feedback','battle-rules','multi-battle']){
  run(fs.readFileSync('js/'+file+'.js','utf8'));
}
run(`
  const document={getElementById:id=>id==='log'?{}:null};
  function playerMaxHp(){return 500;}
  function enemyMaxHp(){return 500;}
  function update(){}
  function updateMultiBattleView(){}
  function appendMultiLog(){}
  function captureBattleLog(){}
  function beginBattleAction(){}
  function renderBattleInputState(){}
  function battleHistoryEntry(){}
  function combatRandom(){return .5;}
  let link=null,accuracy=1;
  function kokoroLinkEffectForInstance(){return link;}
  function kokoroLinkEnemyAccuracyFor(){return accuracy;}
  activeHuntRequest={difficultyId:'d2',enemyLevel:10};
  activeInstance={uid:'test',level:10};
  player={...by('slime'),types:['normal']};
  enemy={...player};
  function setup(multi){
    pHp=eHp=500;
    pGuard=eGuard=pFlareCharge=eFlareCharge=false;
    link=null;accuracy=1;
    multiBattle=multi?{active:true,enemies:[createMultiEnemy(enemy,'enemy_a'),createMultiEnemy(enemy,'enemy_b')]}:null;
    if(multi)multiBattle.enemies[0].hp=multiBattle.enemies[0].maxHp=500;
  }
  function attack(id,ally){
    const move=skillToMove(id);
    if(!multiBattle)return doAttack(ally?player:enemy,ally?enemy:player,move,ally);
    const front={kind:'player'},foe=multiBattle.enemies[0];
    return performMultiAttack(ally?front:foe,ally?foe:front,move);
  }
`);
for(const multi of [false,true]){
  const reset=()=>battle.setup(multi);
  const check=async(id,ally,expected)=>{
    cues.length=0;
    await battle.attack(id,ally);
    assert.deepEqual(cues,expected,JSON.stringify({multi,id,ally,cues}));
    assert.ok(cues.filter(key=>['guard','hit','hitHeavy'].includes(key)).length<=1);
  };
  for(const [id,keys] of [
    ['s110_001',['hit']],['s110_041',['slashDouble']],['s110_042',['slashHeavy','hitHeavy']],
    ['skill_elna_water_01',['slashWater','hitHeavy']],['skill_elna_kaen_01',['slashFlame','fire','hitHeavy']],
    ['s110_046',['bite','fire']],['s110_047',['bite']],['s110_043',['slashLight','fire']],
    ['s110_027',['hit','charge']],['s110_109',['charge']],['skill_freigal_04',['fire','charge']]
  ]){
    reset();
    await check(id,true,keys);
  }
  reset();
  await check('s110_010',true,['charge']);
  await check('s110_001',true,['special']);
  await check('s110_001',true,['hit']);
  for(const id of ['s110_001','skill_aquaron_01']){
    reset();run('pGuard=true');
    await check(id,false,['guard']);
    assert.equal(run('pGuard'),false);
    reset();run('accuracy=0');
    await check(id,false,['miss']);
    reset();run("link={powerAbility:{id:'evasion',charges:1,chance:1}}");
    await check(id,false,['miss']);
    assert.equal(run('pHp'),500);
  }
  reset();run('pGuard=true');
  await check('s110_042',false,['slashHeavy','guard']);
  reset();run("link={powerAbility:{id:'evasion',charges:1,chance:1}}");
  await check('s110_041',false,['miss']);
  reset();run('pHp=1');
  await check('s110_001',false,['hit','faint']);
  reset();run(multi?'multiBattle.enemies[0].hp=1':'eHp=1');
  await check('s110_001',true,['hit','enemyDefeat']);
  assert.equal(cues.includes('critical'),false);
}
const html=fs.readFileSync('index.html','utf8');assert.ok(html.indexOf('js/game-audio.js')<html.indexOf('js/game-audio-ui.js'));assert.ok(html.indexOf('js/game-audio-ui.js')<html.indexOf('js/init.js'));assert.ok(!/<audio[^>]*loop/i.test(html));assert.ok(!/src=["'][^"']*sound\.js/.test(html));
console.log('Sound integration: 12 recorded AAC-LC derivatives and 36 SE including reserved critical; scene latching, adopted effects, fire layering, UI keys and script order PASS');
