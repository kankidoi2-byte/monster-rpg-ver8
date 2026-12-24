import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {runtime} from '../tools/balance-audit/runtime.mjs';
const r=runtime();
for(const file of ['skill-synthesis','skill-synthesis-ui'])vm.runInContext(fs.readFileSync(new URL(`../js/${file}.js`,import.meta.url),'utf8'),r.context);
let confirmed=false,question='',notices=[],results=[],draws=0;
r.context.gameConfirm=async options=>{
  if(options.cancelLabel==='閉じる'){results.push(options);return false;}
  assert.equal(options.title,'技カードの合成');
  question=options.body;return confirmed;
};
r.context.showUiNotice=(message,kind)=>notices.push({message,kind});
r.context.testDraw=()=>{draws++;return .99;};r.run('Math.random=testDraw;save=initSave();save.skillCards={};save.equippedSkills={};renderSkillSynthesis()');
const markup=()=>r.elements.get('skillSynthesisList').innerHTML;
assert.equal((markup().match(/data-synthesis-id=/g)||[]).length,4);assert(markup().includes('この級の技カードを持っていません'));assert.match(markup(),/id="skillSynthesisSubmit"[^>]*disabled/);
r.run("save.skillCards={s110_001:4,s110_002:2};renderSkillSynthesis();changeSkillSynthesisMaterial('s110_001',1);changeSkillSynthesisMaterial('s110_001',1);changeSkillSynthesisMaterial('s110_002',1);");
assert.equal(r.run('JSON.stringify(synthesisSelection())'),'{"s110_001":2,"s110_002":1}');
r.run("changeSkillSynthesisMaterial('s110_002',1)");assert.equal(r.run('synthesisSelection().s110_002'),1,'cannot exceed 3 selected');
assert.equal((markup().match(/data-slot=/g)||[]).length,3);
assert.match(markup(),/id="synthesisAuto"[^>]*disabled/);assert(!/id="skillSynthesisSubmit"[^>]*disabled/.test(markup()));assert(markup().includes('上級 30%'));
const before=r.run('JSON.stringify(save)');await r.run('confirmSkillSynthesis()');assert.equal(r.run('JSON.stringify(save)'),before);assert.equal(draws,0);assert.equal(question,'一撃 ×2 ＋ 強打 ×1');
confirmed=true;await r.run('confirmSkillSynthesis()');assert.equal(draws,2);assert.equal(r.run('save.skillCards.s110_090'),1);assert.equal(r.run('save.skillCards.s110_001'),2);assert.equal(r.run('save.skillCards.s110_002'),1);assert.equal(results.length,1);
assert.equal(results[0].title,'上級の技が完成！');
assert.equal(results[0].okLabel,'続けておまかせ');
assert.equal(notices.length,0,'no success notice');
r.run("changeSkillSynthesisMaterial('s110_001',1)");assert(!markup().includes('id="skillSynthesisResult"'),'starting another selection cannot replay previous success');
assert.equal(r.run('skillSynthesisUiBusy'),false);assert.equal(r.run('skillSynthesisBusy'),false);
r.run("selectSkillSynthesisTier('synth_tier_super_v1')");assert.equal(r.run('JSON.stringify(synthesisSelection())'),'{}');assert(markup().includes('最強 10%'));assert(!markup().includes('id="skillSynthesisResult"'));
// Stale inventory can be corrected by reducing the selected count.
r.run("selectSkillSynthesisTier('synth_tier_low_v1');save.skillCards.s110_001=3;changeSkillSynthesisMaterial('s110_001',1);changeSkillSynthesisMaterial('s110_001',1);changeSkillSynthesisMaterial('s110_001',1);save.skillCards.s110_001=1;changeSkillSynthesisMaterial('s110_001',-1);changeSkillSynthesisMaterial('s110_001',-1);");
assert.equal(r.run('synthesisSelection().s110_001'),1);
r.run("selectSkillSynthesisTier('synth_tier_super_v1')");
// Confirmation names each equipped slot before consuming repeated material copies.
r.run("save=initSave();save.instances=[];save.party=[];var synthesisIns=addInstance('freigal',100);save.skillCards={s110_091:3};save.equippedSkills={[synthesisIns.uid]:['s110_091']};renderSkillSynthesis();changeSkillSynthesisMaterial('s110_091',1);changeSkillSynthesisMaterial('s110_091',1);changeSkillSynthesisMaterial('s110_091',1);");
confirmed=false;const equippedBefore=r.run('JSON.stringify(save)');await r.run('confirmSkillSynthesis()');assert.equal(r.run('JSON.stringify(save)'),equippedBefore);assert(question.includes(r.run('synthesisIns.uid')));assert(question.includes('フレイガル'));assert(question.includes('装備が外れ'));
confirmed=true;await r.run('confirmSkillSynthesis()');assert.equal(r.run('save.skillCards.s110_110'),1);assert(!r.run("save.equippedSkills[synthesisIns.uid].includes('s110_091')"));
// Failure shows no completed result, retains selection and locked draw for exact retry.
r.run("save=initSave();save.skillCards={s110_091:3};save.equippedSkills={};renderSkillSynthesis();changeSkillSynthesisMaterial('s110_091',1);changeSkillSynthesisMaterial('s110_091',1);changeSkillSynthesisMaterial('s110_091',1);saveGame=()=>false;");
const beforeResults=results.length;
const failBefore=r.run('JSON.stringify(save)');await r.run('confirmSkillSynthesis()');assert.equal(r.run('JSON.stringify(save)'),failBefore);assert(!markup().includes('id="skillSynthesisResult"'));assert.equal(r.run('synthesisSelection().s110_091'),3);
assert.equal(results.length,beforeResults);
assert.equal(notices.at(-1).kind,'error');
const rolled=draws;await r.run('saveGame=()=>true;confirmSkillSynthesis()');assert.equal(draws,rolled);assert.equal(r.run('save.skillCards.s110_110'),1);
// Same-content profile replacement clears picker/result and cannot consume old UI selection.
await r.run('save=JSON.parse(JSON.stringify(save));confirmSkillSynthesis()');assert.equal(r.run('JSON.stringify(synthesisSelection())'),'{}');assert(!markup().includes('id="skillSynthesisResult"'));
// Rerank after each pick. Equal spare counts use COST, then the visible order.
const picks=()=>r.run('skillSynthesisSlots.join(",")');
r.run(`save=initSave();save.skillCards={s110_002:5,s110_001:3,s110_010:3,s110_061:12};
  save.equippedSkills={a:['s110_002'],b:['s110_002']};selectSkillSynthesisTier('synth_tier_low_v1');`);
const originalSave=r.run('JSON.stringify(save)');
r.run('autoSelectSynthesis()');
assert.equal(picks(),'s110_002,s110_001,s110_010');
r.run("changeSkillSynthesisMaterial('s110_001',-1,1);autoSelectSynthesis()");
assert.equal(picks(),'s110_002,s110_010,s110_001','fill only the free slot');
r.run("selectSkillSynthesisTier('synth_tier_low_v1');changeSkillSynthesisMaterial('s110_010',1);autoSelectSynthesis()");
assert.equal(picks(),'s110_010,s110_002,s110_001');
assert.equal(r.run('JSON.stringify(save)'),originalSave,'picking only changes the UI');
// Same cost and same spare count, but a later catalog entry is earlier in the hand.
r.run(`save.skillCards={s110_001:3,s110_010:3};save.equippedSkills={a:['s110_001']};
  selectSkillSynthesisTier('synth_tier_low_v1');autoSelectSynthesis()`);
assert.equal(picks(),'s110_010,s110_001,s110_010');
// Keep one is a floor, not a second reservation on top of equipment.
r.run(`save.skillCards={s110_001:3,s110_002:1,s110_010:1};
  save.equippedSkills={a:['s110_001','s110_010'],b:['s110_001']};
  selectSkillSynthesisTier('synth_tier_low_v1');autoSelectSynthesis()`);
assert.equal(picks(),'s110_001');
assert.match(markup(),/おまかせで選べるカードが足りません/);
const partialSave=r.run('JSON.stringify(save)');
r.run('setSynthesisKeepOne(false);autoSelectSynthesis()');
assert.equal(picks(),'s110_001,s110_002','last unequipped copy only');
assert.equal(r.run('JSON.stringify(save)'),partialSave);
r.run("changeSkillSynthesisMaterial('s110_010',1)");
assert(!markup().includes('おまかせで選べるカードが足りません'));
assert.equal(r.run('skillSynthesisPlan(skillSynthesisUiTier,synthesisSelection()).equipmentChanges.length'),1);
r.run("showSkillSynthesis();save.skillCards={s110_107:3};selectSkillSynthesisTier('synth_tier_ultimate_v1');autoSelectSynthesis()");
assert.equal(r.run('skillSynthesisKeepOne'),true);
assert.equal(picks(),'s110_107,s110_107');
assert.equal((markup().match(/data-slot=/g)||[]).length,2);
assert.match(markup(),/最強 100%/);
console.log('PASS synthesis UI: ordered slots, reranking, keep one, equipment, shortage, cancel, results, failure/retry and profile reset.');

// A tier change and a successful craft clear materials but preserve the checkbox.
// A new visit or a different profile must restore the default instead.
const selectionState=()=>JSON.parse(r.run('JSON.stringify([skillSynthesisSlots,skillSynthesisShortage,skillSynthesisKeepOne])'));
r.run(`save=initSave();save.skillCards={s110_001:4};save.equippedSkills={};
  renderSkillSynthesis();setSynthesisKeepOne(false);autoSelectSynthesis()`);
assert.deepEqual(selectionState(),[[],true,false]);
r.run("selectSkillSynthesisTier('synth_tier_low_v1')");
assert.deepEqual(selectionState(),[[],false,false]);
r.run('autoSelectSynthesis()');
assert.deepEqual(selectionState(),[['s110_001','s110_001','s110_001'],false,false]);
confirmed=true;
await r.run('confirmSkillSynthesis()');
assert.deepEqual(selectionState(),[[],false,false]);
r.run('autoSelectSynthesis();showSkillSynthesis()');
assert.deepEqual(selectionState(),[[],false,true]);
r.run('setSynthesisKeepOne(false);autoSelectSynthesis();save=structuredClone(save);renderSkillSynthesis()');
assert.deepEqual(selectionState(),[[],false,true]);
console.log('PASS synthesis selection, shortage and checkbox lifetimes');
