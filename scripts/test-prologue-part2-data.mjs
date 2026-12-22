import {createHash} from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const context={};vm.createContext(context);
vm.runInContext(fs.readFileSync('js/data.js','utf8')+';globalThis.master=M;',context);
vm.runInContext(fs.readFileSync('js/prologue-part2-data.js','utf8'),context);
const d=context.PROLOGUE_PART2_DATA;
const characters=vm.runInContext(fs.readFileSync('js/story-characters.js','utf8')+';STORY_CHARACTERS',context);
const portraits=Object.fromEntries(Object.values(characters).map(p=>[p.name,p.portrait]));
// Golden values from the reviewed legacy script, including branch text and numeric cursor order.
const contentSnapshot=data=>[data.episodes.map(e=>[e.id,e.rewards,e.steps.map(s=>[s.id,s.kind,s.speaker,s.text,s.sourceText,s.variants,s.when,s.action,s.battleId])]),data.optionalCards.map(s=>[s.id,s.speaker,s.text,s.display]),Object.values(data.battles).flatMap(b=>(b.interruptCards||[]).map(s=>[s.id,s.kind,s.speaker,s.text]))];
assert.equal(createHash('sha256').update(JSON.stringify(contentSnapshot(d))).digest('hex'),'3a77524e6ccd3a05f66ccc7f5a6510605d20f746d2001cac405bee114397a037');
// Keep the speaking cards and the on-stage cast on the same reviewed character form.
const fullBodyCast = {
  'トビア':'tobia_2', 'ボルド':'bordo_3', 'リゼ':'lize_2', 'ブリジット':'brigitte_3',
  'セレネ':'selene_2', 'ローデン':'roden_2', 'サフィラ':'safira_2', 'レグス':'regus_2', 'レムネス':'remnes_3', 'ニコ':'nico_2', 'ミレーユ':'mireille_2'
};
for (const [speaker, form] of Object.entries(fullBodyCast)) {
  const portrait = portraits[speaker];
  assert.match(portrait, new RegExp(`^images/monsters/character_${form}_fullbody_[0-9]{8}\\.webp$`), speaker);
}
assert.equal(d.episodes.length,17);
assert.equal(Object.keys(d.battles).length,15);
assert.equal(d.episodes.reduce((s,e)=>s+e.rewards.exp,0),6120);
assert.equal(d.episodes.reduce((s,e)=>s+e.rewards.coins,0),1980);
const ids=new Set();let count=0;
const sourceCards=ep=>[...ep.steps,...(ep.id==='pb_14'?d.battles.p2_14_a.interruptCards:[])].filter(card=>card.sourceLine);
for(const ep of d.episodes){
 assert.equal(ep.id,ep.number===23?'pb_ep':`pb_${String(ep.number).padStart(2,'0')}`);
 for(const c of sourceCards(ep)){assert(!ids.has(c.id),`duplicate source id ${c.id}`);ids.add(c.id);count++;}
 assert.equal(ep.steps.at(-1).kind,'complete');
 assert(fs.existsSync(ep.background),ep.background);
 for(const step of ep.steps){
  if(step.background)assert(fs.existsSync(step.background),step.background);
  if(step.kind==='dialogue' && portraits[step.speaker])assert(Object.values(step.stage).some(id=>characters[id]?.name===step.speaker),step.id);
  if(step.portrait)assert(fs.existsSync(step.portrait),step.portrait);
  if(step.kind==='battle')assert(d.battles[step.battleId]);
  if(step.kind==='production')assert.equal(step.display,false);
 }
}
assert.equal(count,520);
for(const b of Object.values(d.battles)){
 assert.equal(b.contractAllowed,b.id==='p2_07_a');
 for(const e of b.enemies){
  const u=context.master.find(x=>x.id===e.speciesId);assert(u,e.speciesId);
  assert.deepEqual(Array.from(e.moveIds),Array.from(u.moves,m=>m[8]));
 }
}
const ep=id=>d.episodes.find(e=>e.id===id);
// Only the chapel sequence uses the night art. The episode list and village
// exit still use the original image, including the automatic evidence step.
const village=ep('pb_15');
const dayArt='images/maps/bg_ruined_chapel.webp';
const nightArt='images/maps/bg_ruined_chapel_night.webp';
assert.equal(village.background,dayArt,'episode list thumbnail');
const chapel=village.steps.filter(s=>s.scene==='chapel');
assert.equal(chapel.length,15);
assert.equal(chapel[0].id,'pb_15_pre_01');
assert.equal(chapel.at(-1).id,'pb_15_post_07');
assert(chapel.some(s=>s.battleId==='p2_15_a'));
for(const step of chapel)assert.equal(step.background,nightArt,step.id);
for(const episode of d.episodes){
 if(episode===village)continue;
 assert.notEqual(episode.background,nightArt,episode.id);
 for(const step of episode.steps)assert.notEqual(step.background,nightArt,step.id);
}
const exit=village.steps.filter(s=>s.scene==='village-exit');
assert.equal(exit[0].id,'pb_15_post_08');
assert.equal(exit.length,7);
for(const step of exit)assert.equal(step.background||village.background,dayArt,step.id);
assert.equal(ep('pb_22').battleIds.length,0);
assert(!d.battles.p2_22_a);
assert(!ids.has('pb_ep_dragon_18'));assert(!ids.has('pb_ep_post_05a'));
assert(!ids.has('pb_21_post_11'));
assert(!ep('pb_14').steps.some(s=>/^pb_14_post_0[123]$/.test(s.id)));
assert.deepEqual(Array.from(d.battles.p2_14_a.interruptCards,s=>s.id),['pb_14_post_01','pb_14_post_02','pb_14_post_03']);
const ordered=['pb_ep_dragon_15','pb_ep_post_03','pb_ep_post_04','pb_ep_post_05','pb_ep_dragon_16','pb_ep_dragon_17','pb_ep_post_05b','pb_ep_post_05c','pb_ep_post_05d','pb_ep_dragon_19','pb_ep_dragon_20','pb_ep_dragon_21','pb_ep_dragon_22','pb_ep_post_01','pb_ep_post_02','pb_ep_gacha_01'];
const epids=ep('pb_ep').steps.map(s=>s.id);for(let i=1;i<ordered.length;i++)assert(epids.indexOf(ordered[i-1])<epids.indexOf(ordered[i]),ordered[i]);
for(const [id,bid] of [['pb_09_post_06','p2_09_b'],['pb_13_post_09','p2_13_b'],['pb_17_post_08','p2_17_b'],['pb_19_post_04','p2_19_b']]){const steps=ep(id.slice(0,5)).steps;const at=steps.findIndex(s=>s.id===id);assert.equal(steps[at-1].battleId,bid);}
assert.equal(d.optionalCards.find(c=>c.id==='pb_opt_gacha_01').display,false);
assert.equal(ep('pb_16').steps.filter(s=>s.kind==='event').length,0);
assert.equal(ep('pb_11').steps.find(s=>s.action==='synthesis').resultId,'s110_061');
// Exact-source verification is optional locally; CI uses fixed counts/order and the recorded source hashes.
const source='/tmp/prologue-sources-20261114/late.txt';
if(fs.existsSync(source)){
 const lines=fs.readFileSync(source,'utf8').split(/\r?\n/);
 for(const e of d.episodes)for(const c of sourceCards(e))assert.equal(lines[c.sourceLine-1],`${c.id}｜${c.sourceText}`);
}
console.log('Prologue part 2 data: 17 episodes, 520 exact source cards, 15 battles, rewards, source order, IDs, assets and fixed skills passed.');
const scene=id=>d.episodes.flatMap(e=>e.steps).find(s=>s.id===id);
assert.equal(scene('pb_22_pre_01').effect,'fracture');
assert(scene('pb_22_pre_01').stage.right==='false_dragon_alfa');
assert.equal(scene('pb_22_post_15').effect,'blackout');
assert.equal(scene('pb_22_post_13').effect,'transfer');
assert.equal(scene('pb_21_post_02').effect,'silhouette');
assert.equal(scene('pb_ep_dragon_03').effect,'eyeContact');
assert.equal(scene('pb_ep_kenno_01').effect,'pledgeLight');
for(const e of d.episodes)for(const s of e.steps){
 if(s.effect)assert(d.sceneEffects.includes(s.effect),s.effect);
 assert(s.stage&&s.scene,s.id);
 if(s.kind==='dialogue'&&!['契約者','門番','旅人','御者'].includes(s.speaker))assert(portraits[s.speaker],s.id);
 const actors=Object.values(s.stage);
 assert.equal(new Set(actors).size,actors.length,s.id);
 for(const id of actors){assert(characters[id],id);assert(fs.existsSync(characters[id].portrait),s.id);}
 if(s.kind==='production')assert(['picture','narration','skip'].includes(s.presentation),s.id);
 if(s.faceArt)assert(fs.existsSync(characters[s.faceArt].facePortrait),s.id);
 if(s.face&&s.faceArt)assert(fs.existsSync('images/story/faces/elna/erna_'+s.face+'.webp'),s.id);
}
for(const e of d.episodes){
 for(let i=1;i<e.steps.length;i++){
  const previous=e.steps[i-1],now=e.steps[i];
  if(previous.scene!==now.scene)continue;
  for(const [slot,id] of Object.entries(previous.stage)){
   if(Object.values(now.stage).includes(id))assert.equal(now.stage[now.move?.[id]||slot],id,now.id);
  }
 }
}
assert.equal(d.episodes.flatMap(e=>e.steps).length,533);
assert.equal(d.optionalRoutes.length,6);
for(const route of d.optionalRoutes){
 assert.equal(route.required,false);assert.equal(route.skippable,true);assert.equal(route.unlockTarget,false);assert.equal(route.rewards,false);
 for(const id of route.cardIds){const card=d.optionalCards.find(c=>c.id===id);assert(card,id);assert.notEqual(card.display,false,id);}
}
assert.equal(d.optionalRoutes.find(r=>r.id==='gacha').afterEpisode,'pb_ep');
console.log('533 authored stages, full dragon assets, abstract silhouette and six non-blocking optional routes passed.');

context.by=id=>context.master.find(unit=>unit.id===id);
vm.runInContext(fs.readFileSync('js/prologue-part2.js','utf8'),context);
const firstExplanation=[];
for(const battle of Object.values(d.battles)){
 const text=context.prologuePart2BattlePreparationText(battle);
 const opening=battle.mode==='invasion'?battle.enemies.slice(0,1):battle.enemies;
 const [opponents,notice]=text.split('\n');
 assert.equal(opponents,'対戦相手：'+opening.map(e=>context.by(e.speciesId).name).join('・'));
 if(battle.contractAllowed){
  assert.match(notice,/勝利後、通常の条件で契約できます/);
  assert.doesNotMatch(notice,/契約不可/);
 }else if(notice.includes('通常探索')){
  firstExplanation.push(battle.id);
 }else{
  assert.equal(notice,'契約不可');
 }
}
assert.deepEqual(firstExplanation,['p2_07_b'],'explain contract restrictions only at the first restricted battle');
assert.equal(context.prologuePart2BattlePreparationText(null),'','non-battle cards do not get prep text');
console.log('PASS prologue prep: names and contract availability derive from all 15 encounters; first restricted encounter explains the rule');

// Presentation may quote an exact narrative passage from a mixed direction.
context.save={};
const production=d.episodes.flatMap(e=>e.steps).filter(s=>s.kind==='production');
assert.equal(production.length,119);
for(const s of [...production,...d.battles.p2_14_a.interruptCards.filter(s=>s.kind==='production')]){
 if(s.presentation==='narration'){
  const body=context.prologuePart2ResolveText(s);
  assert(body.length>0&&s.sourceText.includes(body),s.id);
  assert.doesNotMatch(body,/制作注記|演出：|カメラ|戦闘なし|二戦目へ|勝利後|確定表示/,s.id);
 }
 if(s.presentation==='picture')assert(d.sceneEffects.includes(s.effect),s.id);
}
assert.equal(scene('pb_ep_post_08').presentation,'narration');
assert.equal(scene('pb_ep_dragon_03').gesture,'bow');
assert.equal(scene('pb_ep_dragon_05').gesture,'nod');
const focus=['08','09','10','13','14','16','17','18','20'];
for(const episode of focus)assert.equal(scene('pb_'+episode+'_pre_01').presentation,'narration');

// The first visible step can be dialogue or an interactive boundary. Resuming
// an old cursor only projects the page. A real advance writes the next ID.
for(const boundary of [scene('pb_08_post_02'),scene('pb_08_battle'),scene('p2_19_b_start'),scene('pb_ep_complete')]){
 const steps=[scene('pb_10_battle'),scene('pb_16_battle'),boundary];
 const episode={id:'fixture',steps};
 const state={};
 context.save={prologuePart2:{episodes:{fixture:state},grants:{},evidence:{}}};
 for(const cursor of [0,1,steps[0].id,steps[1].id]){
  state.cursor=cursor;
  assert.equal(context.prologuePart2Index(episode,{replay:false}),2);
  assert.equal(state.cursor,cursor);
 }
 assert.equal(context.prologuePart2Index(episode,{replay:true,index:0}),2);
 context.prologuePart2SetNext(episode,-1);
 assert.equal(state.cursor,boundary.id);
}
const checkpoint=scene('pb_08_receive_stipend'),shop=scene('pb_08_battle');
const episode={id:'fixture',steps:[scene('pb_10_battle'),checkpoint,scene('pb_16_battle'),shop]};
const state={cursor:checkpoint.id};
context.save={coins:0,prologuePart2:{episodes:{fixture:state},grants:{},evidence:{}}};
assert.equal(context.prologuePart2Index(episode,{replay:false}),1);
assert.equal(context.prologuePart2Index(episode,{replay:true,index:0}),3);
assert.equal(context.save.coins,0);
context.prologuePart2SetNext(episode,-1);
assert.equal(state.cursor,shop.id);
assert.equal(context.save.coins,checkpoint.coins);
context.prologuePart2SetNext(episode,-1);
assert.equal(context.save.coins,checkpoint.coins);
console.log('PASS production text, nine former blank openings, consecutive directions and idempotent milestone boundaries');
