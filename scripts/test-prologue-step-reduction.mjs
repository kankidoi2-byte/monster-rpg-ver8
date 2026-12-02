import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read=file=>fs.readFileSync(new URL(`../${file}`,import.meta.url),'utf8');
const tutorial=read('js/tutorial.js');
const index=read('index.html');
const packageJson=JSON.parse(read('package.json'));

const flowStart=tutorial.indexOf('registerTutorialFlow(TUTORIAL_MAIN_FLOW_ID');
const flowEnd=tutorial.indexOf('registerTutorialFlow(TUTORIAL_HELP_FLOW_ID',flowStart);
assert.ok(flowStart>=0&&flowEnd>flowStart,'the prologue main flow is missing');
const main=tutorial.slice(flowStart,flowEnd);
const ids=[...main.matchAll(/^\s{2}\{id:'([^']+)'/gm)].map(match=>match[1]);
assert.equal(ids.length,102,'the reduced prologue includes rescue, Royal Capital facilities, first-alchemy farewell, and the final party swap');
assert.equal(new Set(ids).size,ids.length,'the reduced prologue must not contain duplicate step IDs');
assert.equal(ids.indexOf('battle_enemy'),ids.indexOf('elna_rescue_start')+1,'rescue start must advance from 13/86 to the adjacent battle step, not jump to 60/86');
assert.equal(ids.indexOf('home_party'),ids.indexOf('elna_contract_body')+1,'the contract must continue to the adjacent home guidance');
assert.equal(ids.indexOf('expedition_party_plan'),ids.indexOf('expedition_intro')+1,'the expedition introduction must continue to the party plan');
assert.equal(ids.indexOf('expedition_home_open'),ids.indexOf('expedition_party_save')+1,'the saved Galdra party must continue to expedition');

const removed=[
  'party_review','dex_elna_detail','dex_aquaron','growth_elna','growth_skill_current','growth_skill_cards',
  'request_board','request_reward_preview','stella_card_offer','stella_card_received','stella_skill_current',
  'stella_skill_card_detail','stella_type_special','stella_mock_actor','lumina_recipe_offer','lumina_recipe',
  'lumina_coin','lumina_rate','lumina_materials','lumina_confirm','battle_ally','battle_hp','battle_type','battle_turn','battle_skill_cost',
  'first_hunt','tutorial_hunt_request','battle_retry','victory_exp','victory_coin','victory_material','victory_rank',
  'first_contract','contract_confirm','contract_success','contract_card','contract_type','contract_skills',
  'contract_list','contract_future','growth_open','growth_overview','party_edit_open','party_edit_contract',
  'home_finish','tutorial_complete','prologue_complete'
];
for(const id of removed){
  assert.ok(!ids.includes(id),`obsolete or duplicate step must stay out of the main flow: ${id}`);
  assert.match(tutorial,new RegExp(`(?:^|[,\\n]\\s*)${id}:'[^']+'`),`old saves need a redirect for removed step: ${id}`);
}
assert.ok(tutorial.includes('const resolvedId=TUTORIAL_REMOVED_STEP_REDIRECTS[stepId]||stepId'),'removed-step redirects must be applied before resuming');

const mainSteps=[...main.matchAll(/\{id:'([^']+)'([^\n]*)/g)].map(([,id,rest])=>{
  const persistAs=rest.match(/\bpersistAs:'([^']+)'/)?.[1]||null;
  return {id,...(persistAs?{persistAs}:{})};
});
const redirectStart=tutorial.indexOf('const TUTORIAL_REMOVED_STEP_REDIRECTS');
const redirectEnd=tutorial.indexOf('function calculateTutorialStoryPlacement',redirectStart);
const startFlowStart=tutorial.indexOf('function persistTutorialStep');
const startFlowEnd=tutorial.indexOf('function tutorialPrevious',startFlowStart);
assert.ok(redirectStart>=0&&redirectEnd>redirectStart&&startFlowStart>=0&&startFlowEnd>startFlowStart,
  'the runtime resume functions must be available for old-save execution checks');

const resumeContext=vm.createContext({
  TUTORIAL_MAIN_FLOW_ID:'prologue',
  document:{activeElement:null},
  tutorialUiState:{active:false,flowId:null,steps:[],index:0,persist:false,replay:false,returnScreen:null,previousFocus:null,lastFocusedStep:null},
  tutorialFlowSteps:()=>mainSteps,
  resolveTutorialExpeditionResumeStep:(_flowId,stepId)=>stepId,
  // This fixture isolates removed-step redirects; real COST-aware resume is covered by test-skill110-tutorial.
  resolveTutorialStellaSkillResumeStep:stepId=>stepId,
  clearTutorialUi:()=>{resumeContext.tutorialUiState.active=false;resumeContext.tutorialUiState.steps=[];resumeContext.tutorialUiState.index=0;},
  renderTutorialStep:()=>{resumeContext.rendered=true;},
  updateTutorialMenuSummary:()=>{},
  currentTutorialState:()=>resumeContext.save.progress.tutorial,
  commitSaveMutation:mutate=>{mutate();return resumeContext.saveGame();},
  setTutorialStep:id=>{resumeContext.save.progress.tutorial.stepId=id;resumeContext.save.progress.tutorial.status='in_progress';},
  saveGame:()=>{resumeContext.saveCalls+=1;return true;}
});
vm.runInContext(`${tutorial.slice(redirectStart,redirectEnd)}\n${tutorial.slice(startFlowStart,startFlowEnd)}`,resumeContext);
const runtimeRedirects=vm.runInContext('Object.fromEntries(Object.entries(TUTORIAL_REMOVED_STEP_REDIRECTS))',resumeContext);
assert.deepEqual(Object.keys(runtimeRedirects).sort(),removed.slice().sort(),'every deleted STEP must be exercised by the runtime migration test');

const legacyRewardSnapshot=()=>({
  instances:[
    {uid:'legacy_freigal',id:'freigal',level:7,exp:3},
    {uid:'legacy_aquaron',id:'aquaron',level:7,exp:3},
    {uid:'legacy_elna',id:'elna_beginner',level:7,exp:3},
    {uid:'legacy_alchemion',id:'alchemion',level:1,exp:0}
  ],
  coins:777,
  items:{monster_bone:7,magic_crystal:7,metal_ore:7,unstable_alchemy_matter:7},
  skillCards:{s110_041:2},
  expeditions:{completedCount:4,active:[{id:'legacy_short',mapId:'grassland',distanceId:'short',memberUids:['legacy_alchemion'],progress:0,status:'active'}]},
  progress:{tutorial:{
    id:'prologue',version:2,status:'in_progress',stepId:null,replaying:false,
    starterContractsGranted:true,elnaContractGranted:true,stellaSkillCardGranted:true,
    alchemySuppliesGranted:true,alchemyLessonPrepared:true,alchemyLessonCompleted:true,
    expeditionDispatched:true,prologueCompleted:false
  }}
});
const rewardDigest=save=>JSON.stringify({
  instances:save.instances,coins:save.coins,items:save.items,skillCards:save.skillCards,expeditions:save.expeditions,
  flags:Object.fromEntries(['starterContractsGranted','elnaContractGranted','stellaSkillCardGranted','alchemySuppliesGranted','alchemyLessonPrepared','alchemyLessonCompleted','expeditionDispatched'].map(flag=>[flag,save.progress.tutorial[flag]]))
});
for(const oldStepId of [...removed,'lumina_start','lumina_execute','lumina_wait']){
    resumeContext.save=legacyRewardSnapshot();
    resumeContext.save.progress.tutorial.stepId=oldStepId;
    resumeContext.saveCalls=0;resumeContext.rendered=false;
    const before=rewardDigest(resumeContext.save);
    resumeContext.oldStepId=oldStepId;
    assert.equal(vm.runInContext("startTutorialFlow('prologue',{stepId:oldStepId,persist:true})",resumeContext),true,
      `deleted STEP must resume in the main tutorial: ${oldStepId}`);
    const target=runtimeRedirects[oldStepId]||'lumina_alchemy';
    const targetStep=mainSteps.find(step=>step.id===target);
    assert.ok(targetStep,`redirect target must exist at runtime: ${oldStepId} -> ${target}`);
    assert.equal(resumeContext.tutorialUiState.steps[resumeContext.tutorialUiState.index].id,target,
      `deleted STEP must open its safe current target: ${oldStepId}`);
    assert.notEqual(resumeContext.tutorialUiState.index,0,`deleted STEP must not reset to the prologue start: ${oldStepId}`);
    assert.equal(resumeContext.save.progress.tutorial.stepId,targetStep.persistAs||target,
      `the migrated current checkpoint must be persisted: ${oldStepId}`);
    assert.equal(resumeContext.saveCalls,1,`the migrated checkpoint must be saved once: ${oldStepId}`);
    assert.equal(resumeContext.rendered,true,`the migrated checkpoint must render: ${oldStepId}`);
    assert.equal(rewardDigest(resumeContext.save),before,
      `resume must not duplicate contracts, coins, materials, cards, or expeditions: ${oldStepId}`);
}

for(const stepId of ['first_hunt','request_reward_preview','stella_card_offer','lumina_recipe_offer']){
  const fixture=JSON.parse(read(`test-fixtures/prologue-legacy-steps/${stepId}.json`));
  assert.equal(fixture.schemaVersion,4,`device fixture must use the current additive save schema: ${stepId}`);
  assert.equal(fixture.progress?.tutorial?.version,2,`device fixture must represent a v2 STEP save: ${stepId}`);
  assert.equal(fixture.progress?.tutorial?.stepId,stepId,`device fixture must stop at its named deleted STEP: ${stepId}`);
  assert.ok(removed.includes(stepId),`device fixture must target a deleted STEP: ${stepId}`);
  assert.equal(fixture.coins,777,`device fixture must expose a stable coin sentinel: ${stepId}`);
  assert.equal(fixture.skillCards?.skill_elna_middle_01,2,`device fixture must expose a stable card sentinel: ${stepId}`);
  assert.equal(fixture.instances.length,4,`device fixture must expose a stable companion count: ${stepId}`);
}

const requiredActions=[
  'gnosis_name','elna_rescue_start','battle_actor_open','battle_actor_select','battle_target','battle_normal_attack',
  'battle_choose_skill','battle_free','elna_contract_execute','party_save','home_dex_open','menu_dex_open',
  'dex_elna_open','growth_skill_open','request_accept','request_reward_claim','stella_card_receive',
  'stella_skill_open','stella_skill_unequip','stella_skill_equip','stella_mock_advantage','lumina_start',
  'lumina_execute','expedition_member','expedition_dispatch','prologue_epilogue'
];
for(const id of requiredActions)assert.ok(ids.includes(id),`essential operation is missing after reduction: ${id}`);

assert.match(main,/id:'battle_enemy'[^\n]+敵・味方・HP[^\n]+1ターン/,'battle overview must retain the merged enemy, ally, HP, and turn explanation');
assert.match(main,/id:'battle_choose_skill'[^\n]+COST[^\n]+実際に使って/,'skill selection must retain the cost explanation and real operation');
assert.match(main,/id:'stella_skill_equip'[^\n]+無属性・COST 3[^\n]+剣を使う仲間/,'Stella equip must retain the card details');
assert.match(main,/id:'lumina_start'[^\n]+4種類[^\n]+250枚[^\n]+必ず成功[^\n]+契約体は消費しない/,'Gnosis must retain all first-alchemy conditions');

const idSet=new Set(ids);
for(const [,key,target] of main.matchAll(/\b(nextStepId|replayNextStepId|continueAt):'([^']+)'/g)){
  assert.ok(idSet.has(target),`${key} points to a missing prologue step: ${target}`);
}

assert.ok(tutorial.includes('tutorialMonsterInLineage'),'evolved Freigal/Aquaron must remain valid tutorial actors');
assert.match(main,/id:'home_dex_open'[^\n]+target:'\[data-nav="more"\]'/,'the mobile dex route must open Menu first');
assert.match(main,/id:'menu_dex_open'[^\n]+target:'#homeDexButton'/,'the visible dex button must remain the spotlight target');
assert.match(main,/id:'request_reward_claim'[^\n]+externalAdvance:true/,'reward receipt must remain an event-backed operation');
assert.match(main,/id:'expedition_member'[^\n]+data-tutorial-expedition-member/,'expedition must retain an unambiguous member target');
assert.match(main,/id:'prologue_epilogue'[^\n]+speaker:'グノーシス'[^\n]+portrait:/,'the finale must retain Gnosis instead of an empty background');
assert.ok(tutorial.includes("classList.toggle('is-ui-guide-step',Boolean(step?.target))"),'target steps must keep portraits away from controls');

assert.ok(index.includes('prologue-world-map-facilities-1'),'the browser must fetch the Royal Capital facility tutorial route');
assert.equal(packageJson.scripts['check:prologue-step-reduction'],'node scripts/test-prologue-step-reduction.mjs');
assert.ok(packageJson.scripts.check.includes('npm run check:prologue-step-reduction'));

console.log('Prologue step reduction validation passed (130 -> 102, including the two Royal Capital selections and final Galdra party swap and reserve Freigal expedition).');

assert.equal(ids.indexOf('expedition_battle_open'),ids.indexOf('expedition_home_open')+1);
assert.equal(ids.indexOf('expedition_destination'),ids.indexOf('expedition_battle_open')+1);
