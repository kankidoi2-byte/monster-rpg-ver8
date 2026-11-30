const MATERIAL_QUEST_RUN_MAP='material_quest';
let materialQuestConnectionTimer=null,materialQuestPartyReturn=null,materialQuestTierId=null,materialQuestRuns=null,materialQuestFocus=null;

function materialQuestUnlocked(payload=save){
  return payload?.prologuePart2?.completed===true;
}
function materialQuestCleared(id){
  return save.materialQuest?.clearedDifficultyIds?.includes(id)===true;
}
function materialQuestRenderEntry(visible=true){
  const el=document.getElementById('materialQuestActions');
  if(!el)return;
  el.hidden=!visible||!materialQuestUnlocked();
  if(el.hidden){el.replaceChildren();return;}
  el.innerHTML=materialQuestEntryMarkup(save.materialQuest?.seen===true);
  el.firstElementChild.onclick=materialQuestEnter;
}
function materialQuestEnter(){
  if(!materialQuestUnlocked()||materialQuestConnectionTimer!==null||
    !document.querySelector('#battleChoices.active .world-map-root'))return;
  if(!save.materialQuest?.seen&&!commitSaveMutation(()=>{
    save.materialQuest=normalizeMaterialQuest(save.materialQuest);save.materialQuest.seen=true;
  },{requireReadable:true})){
    showUiNotice('初回の入場を保存できませんでした。もう一度お試しください。','warning');
    return;
  }
  materialQuestRenderEntry();
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){materialQuestShow();return;}
  const screen=document.getElementById('battleChoices');
  const connection=document.getElementById('materialQuestConnection');
  connection.hidden=false;screen.setAttribute('aria-busy','true');
  materialQuestConnectionTimer=setTimeout(()=>{
    materialQuestCancelConnection();
    if(screen.classList.contains('active'))materialQuestShow();
  },MATERIAL_QUEST_DATA.connectionMs);
}
function materialQuestCancelConnection(){
  clearTimeout(materialQuestConnectionTimer);materialQuestConnectionTimer=null;
  const screen=document.getElementById('battleChoices');
  screen?.removeAttribute('aria-busy');
  const connection=document.getElementById('materialQuestConnection');
  if(connection)connection.hidden=true;
}
function materialQuestScreenChanged(id){
  const battle=document.getElementById('battle');
  if(battle)battle.classList.toggle('mq-battle',id==='battle'&&activeHuntRequest?.source==='material_quest');
  if(id!=='partySet'&&id!=='battleChoices')materialQuestPartyReturn=null;
  if(id==='battleChoices')return;
  materialQuestCancelConnection();
  materialQuestCloseScene(false);
}
function materialQuestCloseScene(restoreFocus=true){
  const screen=document.getElementById('battleChoices');
  if(!screen?.classList.contains('material-quest-open'))return;
  materialQuestCloseSheet(false);
  screen.classList.remove('material-quest-open');
  const scene=document.getElementById('materialQuestScene');scene.hidden=true;
  const list=document.getElementById('battleChoiceList');if(list)list.inert=false;
  if(restoreFocus)document.querySelector('#materialQuestActions button')?.focus({preventScroll:true});
}
function materialQuestShow({tier=null,runs=null}={}){
  if(!materialQuestUnlocked())return false;
  if(!document.querySelector('#battleChoices.active .world-map-root'))showBattleChoices();
  const screen=document.getElementById('battleChoices'),scene=document.getElementById('materialQuestScene');
  if(!screen?.classList.contains('active')||!scene)return false;
  screen.classList.add('material-quest-open');
  const list=document.getElementById('battleChoiceList');if(list)list.inert=true;
  scene.innerHTML=materialQuestListMarkup(save.materialQuest?.clearedDifficultyIds||[]);
  scene.hidden=false;scene.onclick=materialQuestHandleAction;
  if(tier){materialQuestOpenSheet(tier,runs);return true;}
  scene.querySelector('[data-mq-action="map"]')?.focus({preventScroll:true});return true;
}
function materialQuestOpenSheet(tier,runs=null){
  const container=document.getElementById('materialQuestSheet'),scene=document.getElementById('materialQuestScene');
  if(!container||!scene||scene.hidden)return;
  if(container.hidden)materialQuestFocus=document.activeElement;
  materialQuestTierId=tier;
  materialQuestRuns=materialQuestCleared(tier)&&MATERIAL_QUEST_DATA.runCounts.includes(runs)?runs:null;
  container.innerHTML=tier?materialQuestDetailMarkup(tier,materialQuestCleared(tier),materialQuestRuns):materialQuestBagMarkup(save.items||{});
  container.hidden=false;scene.inert=true;container.onclick=materialQuestHandleAction;
  container.onkeydown=materialQuestSheetKeydown;
  container.querySelector('.mq-close')?.focus({preventScroll:true});
}
function materialQuestCloseSheet(restoreFocus=true){
  const container=document.getElementById('materialQuestSheet'),scene=document.getElementById('materialQuestScene');
  if(container){container.hidden=true;container.replaceChildren();container.onclick=null;container.onkeydown=null;}
  if(scene)scene.inert=false;
  if(restoreFocus&&materialQuestFocus?.isConnected)materialQuestFocus.focus({preventScroll:true});
  materialQuestTierId=materialQuestRuns=materialQuestFocus=null;
}
function materialQuestSheetKeydown(event){
  if(event.key==='Escape'){event.preventDefault();materialQuestCloseSheet();return;}
  if(event.key!=='Tab')return;
  const items=[...event.currentTarget.querySelectorAll('.mq-sheet button:not(:disabled)')];
  const first=items.at(0),last=items.at(-1);
  if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
  if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
}
function materialQuestHandleAction(event){
  const button=event.target.closest('button');
  if(!button||button.disabled)return;
  const {mqAction:action,mqTier:tier,mqRuns:runs}=button.dataset;
  if(tier){materialQuestOpenSheet(tier,materialQuestRuns);return;}
  if(runs){
    const next=Number(runs);
    materialQuestRuns=materialQuestRuns===next?null:next;
    for(const option of event.currentTarget.querySelectorAll('[data-mq-runs]'))option.setAttribute('aria-pressed',Number(option.dataset.mqRuns)===materialQuestRuns);
    return;
  }
  if(button.hasAttribute('data-wm-party-edit')){
    materialQuestPartyReturn={identity:saveTransactionIdentity(),tier:materialQuestTierId,runs:materialQuestRuns};
    show('partySet');return;
  }
  if(action==='map')materialQuestCloseScene();
  if(action==='bag')materialQuestOpenSheet(null);
  if(action==='close')materialQuestCloseSheet();
  if(action==='depart')materialQuestDepart(materialQuestTierId,materialQuestRuns);
}
function returnToMaterialQuestFromParty(){
  const route=materialQuestPartyReturn;materialQuestPartyReturn=null;
  if(!route||route.identity!==saveTransactionIdentity())return false;
  return materialQuestShow(route);
}

function materialQuestDepart(id,runs=null){
  if(!materialQuestUnlocked()||!materialQuestTier(id)||autoRun||normalVictoryPending())return false;
  if(!getPartyInstances().length){showUiNotice('パーティーにモンスターを入れてください。','warning');return false;}
  if(runs!==null){
    if(!materialQuestCleared(id)||!MATERIAL_QUEST_DATA.runCounts.includes(runs))return false;
    autoRun=autoNewRun(MATERIAL_QUEST_RUN_MAP,id,runs,true);
    Object.assign(autoRun.settings,{contract:'skip',stopOnBlessEmpty:false,stopOnNewDex:false});
  }
  return materialQuestStartBattle(id);
}
function materialQuestStartBattle(id){
  if(!materialQuestUnlocked()||!getPartyInstances().length||normalVictoryPending()||worldMapBattleSavePending())return false;
  if(autoRun?.map===MATERIAL_QUEST_RUN_MAP&&!materialQuestCleared(id))return false;
  const request=materialQuestBuildHuntRequest(id,autoDepartureRandom());
  if(!request)return false;
  const base=MAPS.find(m=>m.id===request.mapId);
  if(!autoBindDeparture(base,request,null)){
    showUiNotice('周回を保存できませんでした。もう一度お試しください。','warning');return false;
  }
  prepareBattleParty();
  beginChosenBattle(request.mapId,request.enemyId,id,request);
  return true;
}

function materialQuestGrantVictory(id,random=Math.random){
  const tier=materialQuestTier(id);
  if(!tier)throw new Error('invalid_material_quest_tier');
  save.materialQuest=normalizeMaterialQuest(save.materialQuest);
  const data=materialQuestRollDrops(id,random);
  for(const item of data)save.items[item.id]=(save.items[item.id]||0)+item.count;
  const firstCoins=materialQuestCleared(id)?0:tier.firstCoins;
  if(firstCoins){
    save.materialQuest.clearedDifficultyIds=normalizeMaterialQuest({
      ...save.materialQuest,clearedDifficultyIds:[...save.materialQuest.clearedDifficultyIds,id]
    }).clearedDifficultyIds;
    save.coins+=firstCoins;
  }
  return {items:Object.fromEntries(data.map(i=>[i.id,i.count])),firstCoins};
}
function materialQuestRenderResult({kind,tierId,reward=null,run=null}){
  const tier=materialQuestTier(tierId);
  const outcome=document.getElementById('battleOutcome');if(!outcome||!tier)return;
  const win=kind==='victory';
  if(run){
    document.getElementById('battle')?.classList.add('is-finished','mq-battle');
    outcome.className='battle-outcome is-'+kind;
    document.getElementById('battleOutcomeIcon').textContent='';
  }
  document.getElementById('battleOutcomeEyebrow').textContent=win?'QUEST CLEAR':kind==='retreat'?'RETREAT':'QUEST LOST';
  document.getElementById('battleOutcomeTitle').textContent='電脳回廊 '+tier.name;
  const data=document.getElementById('battleOutcomeRewards');
  data.innerHTML=materialQuestRewardRows((run?run.items:reward?.items)||{})||(win?'':'<span class="battle-outcome-empty">報酬なし</span>');
  const note=document.getElementById('battleOutcomeNote');
  const wins=run?.battles.filter(v=>v==='win').length;
  note.textContent=run?(wins+'回周回した合計'+(wins<run.times&&run.reason?' / '+run.reason:'')):
    reward?.firstCoins?'初回クリア報酬 コイン ×'+reward.firstCoins.toLocaleString('ja-JP'):'';
  const actions=document.getElementById('battleOutcomeActions');actions.innerHTML=materialQuestResultActions();
  actions.onclick=event=>{
    const target=event.target.closest('[data-mq-result]')?.dataset.mqResult;
    if(target)materialQuestFinishAction(target,tierId);
  };
  document.getElementById('next').classList.add('hidden');
}
function materialQuestFinishAction(action,tierId=activeHuntRequest?.difficultyId){
  const auto=autoRun?.map===MATERIAL_QUEST_RUN_MAP?autoRun:null;
  if(normalVictoryPending()||(auto&&auto.phase!=='summary'))return false;
  if(auto&&!autoPersist(auto,null))return false;
  const repeats=auto?.times??null;
  if(auto){autoClearTimer();autoRun=null;}
  endPartyRecovery();hideBattleOutcome();showBattleChoices();
  materialQuestShow();
  if(typeof processNextEvolution==='function')processNextEvolution();
  if(!currentEvolution&&action==='repeat')return materialQuestDepart(tierId,repeats);
  return true;
}

/* Keep ordinary world-map rewards untouched. This route shares their core EXP,
   coin, G-BLESS, and rank calculations, but never enters the field-loot path. */
function prepareMaterialQuestVictoryReward(){
  const bless=beginGBlessVictory();
  const baseExp=enemy.expBonus||(35+Math.floor(Math.random()*25));
  const baseCoins=enemy.coinBonus||(8+Math.floor(Math.random()*10));
  const exp=gBlessHuntReward(baseExp,false,'exp',bless);
  const rawCoins=gBlessHuntReward(baseCoins,false,'coins',bless);
  const coins=typeof traitCoinReward==='function'?traitCoinReward(rawCoins):rawCoins;
  save.coins+=coins;
  let message=enemy.name+'を倒した！<br>'+grantPartyExp(exp,{saveNow:false,animate:false});
  message+='<br>コイン'+coins+'枚獲得！';
  save.history.wins=(save.history.wins||0)+1;
  save.history.logs=save.history.logs||[];
  save.history.logs.push(enemy.name+'に勝利');
  if(save.history.logs.length>30)save.history.logs=save.history.logs.slice(-30);
  const difficultyId=activeHuntRequest.difficultyId;
  const contractorExp=typeof grantContractorBattleWin==='function'?grantContractorBattleWin({difficultyId,enemies:[enemy]}).amount:0;
  if(typeof progressActiveExpeditions==='function')progressActiveExpeditions(Math.random,{saveNow:false});
  const reward=materialQuestGrantVictory(difficultyId);
  return {message,outcome:{kind:'victory',title:enemy.name+'を討伐！',exp,coins,contractorExp,
    ...(bless?{bless}:{}),materialQuestReward:reward,note:battleTurnCount+'ターンで勝利'}};
}
