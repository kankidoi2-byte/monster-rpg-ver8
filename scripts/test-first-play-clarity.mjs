import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Deliberately DOM-light: verifies state/rendered HTML, not mobile layout or play time.
const read=file=>fs.readFileSync(new URL(`../${file}`,import.meta.url),'utf8');
const roster={innerHTML:'',scrollTop:0};
const nodes=new Map([['partyList',roster]]);
for(const id of ['battle','battleOutcome','battleOutcomeIcon','battleOutcomeEyebrow','battleOutcomeTitle','battleOutcomeRewards','battleOutcomeNote','next','expeditionNav','expedition'])nodes.set(id,{classList:{add(){},remove(){}},textContent:'',innerHTML:''});
const mon={id:'m',name:'テスト仲間',rarity:'★',types:['fire'],desc:''};
const item={id:'kilo_data',name:'キロデータ',expItem:true,expAmount:20};
const context=vm.createContext({
  console,document:{getElementById:id=>nodes.get(id)||null},
  save:{instances:[{id:'m',uid:'first',level:1,exp:0},{id:'m',uid:'second',level:1,exp:0}],party:['first','second'],items:{kilo_data:3},coins:0,expeditions:{active:[]}},
  by:()=>mon,instanceEvolutionRoutes:()=>[],ensureContractScrollItem(){},getDataItems:()=>[item],itemCountText:()=>'',itemInlineVisual:()=>'',
  ITEM_DEX_BY_ID:{water_mirror:{}},ITEM_BY_ID:{kilo_data:item},SHOP_ITEMS:[],vis:()=>'',typesHtml:()=>'',
  MAX_LEVEL:100,isMaxLevel:level=>level>=100,needExp:()=>100,getEquippedSkillIds:()=>[],SKILL_BY_ID:{},equippedSkillCost:()=>0,skillCostLimitFor:()=>1,isCharacterUnit:()=>false,
  pendingEvolutions:[],checkEvolution(){},saveGame:()=>true,alert(){throw Error('native alert is forbidden here');},showUiNotice(){},setTimeout,clearTimeout,
  // Persistence is exercised by test-save-transactions; this fixture isolates roster rendering.
  commitSaveMutation:mutate=>{mutate();return true;},showCommittedSaveResult:render=>render(),
  activeHuntRequest:null
});
context.getInstance=uid=>context.save.instances.find(ins=>ins.uid===uid);
context.isInstanceOnExpedition=uid=>context.save.expeditions.active.some(entry=>entry.memberUids.includes(uid));
for(const file of ['js/party.js','js/items.js','js/battle-view.js','js/expedition.js'])vm.runInContext(read(file),context,{filename:file});
context.renderParty();
vm.runInContext("rosterUi.detailUid='second'",context);
roster.scrollTop=130;
context.useExpItemOnInstance('kilo_data','second');
assert.equal(context.save.items.kilo_data,2);
assert.equal(context.save.instances[1].exp,20);
assert.equal(vm.runInContext('rosterUi.detailUid',context),'second','using data keeps the same individual detail open');
assert.equal(roster.scrollTop,130,'using data keeps the list scroll position');
context.toggleInstanceLock('second');
assert.equal(vm.runInContext('rosterUi.detailUid',context),'second','locking keeps the same detail open');
context.closeRosterSheet();context.renderParty();
assert.equal(vm.runInContext('rosterUi.detailUid',context),null,'closed details stay closed');
context.save.instances.pop();context.renderParty();
assert.doesNotMatch(roster.innerHTML,/data-instance-uid="second"/,'removed individuals disappear');

for(const kind of ['victory','defeat','retreat']){
  context.activeHuntRequest={worldMapExploration:true};
  context.showBattleOutcome({kind,title:'test'});
  assert.equal(nodes.get('next').textContent,'探索先へ戻る ›');
  context.activeHuntRequest={};
  context.showBattleOutcome({kind,title:'test'});
  assert.equal(nodes.get('next').textContent,kind==='victory'?'次の討伐依頼へ ›':'依頼を選び直す ›','tutorial retry instructions must retain their matching button label');
}
context.save.instances.push({id:'m',uid:'second',level:1,exp:0});
assert.match(context.expeditionEmptyMemberGuide(),/戦闘用の仲間を1体以上残して/);
assert.match(context.expeditionEmptyMemberGuide(),/パーティー編成を開く/);
context.save.party=['first'];context.save.expeditions.active=[{memberUids:['second']}];
assert.match(context.expeditionEmptyMemberGuide(),/戦闘用の仲間を1体残しましょう/);
context.save.party=[];context.save.expeditions.active=[{memberUids:['first','second']}];
assert.match(context.expeditionEmptyMemberGuide(),/途中帰還/);
assert.doesNotMatch(context.expeditionEmptyMemberGuide(),/パーティーから外/);
context.save.instances=[];assert.match(context.expeditionEmptyMemberGuide(),/仲間を増やしましょう/);
console.log('First-play clarity validation passed: repeated EXP/lock renders, duplicate UID isolation, closed/removed details, 6 outcome labels, 4 expedition empty states. DOM-light only; browser/device QA remains pending.');
