function battleOvertierLabel(request=activeHuntRequest){
  return request?.overtier==='nushi'?'ヌシ':request?.overtier==='stronger'?'格上':'';
}
function battleOvertierLog(){
  const label=battleOvertierLabel();
  return label?`${label}の相手だ！<br>`:'';
}
function prepareBattleParty(storyInstances=null) {
  if (typeof resetKokoroLinkBattleState === 'function') resetKokoroLinkBattleState();
  if (typeof resetTraitBattleState === 'function') resetTraitBattleState();
  if (typeof resetTraitRewardState === 'function') resetTraitRewardState();
  const savedParty = storyInstances || getPartyInstances();
  const party = !storyInstances && typeof tutorialBattlePartyInstances === 'function'
    ? tutorialBattlePartyInstances(savedParty)
    : savedParty;
  partyBattle = party.map(ins => ({
    uid:ins.uid, inst:ins,
    mon:structuredClone(by(ins.id)),
    hp:instanceMaxHp(ins), fainted:false,
    ...(typeof authorityNumericMultiplier==='function'?{authorityMaxHp:instanceMaxHp(ins)}:{})
  }));
  activePartyIdx = 0;
  activeInstance = partyBattle[0].inst;
  player = partyBattle[0].mon;
  pHp = partyBattle[0].hp;
}
function worldMapBattleSavePending(){
  return typeof activeHuntRequest!=='undefined'&&activeHuntRequest?.worldMapExpiryPending===true;
}
function startBattleFromParty() {
  if(worldMapBattleSavePending()){show('battle');return;}
  if(normalVictoryPending())return;
  const party = getPartyInstances();
  if (!party.length) { showUiNotice('パーティーにアニマを入れてください。','warning'); return; }
  prepareBattleParty();
  showBattleChoices();
}
function huntRecommendationScore(request, monster) {
  const party = getPartyInstances();
  if (!party.length || !monster) return -Infinity;
  const bestMatchup = Math.max(...party.map(ins => {
    const moves = getEquippedMovesForInstance(ins).filter(move => Number(move[1]) > 0);
    return moves.length ? Math.max(...moves.map(move => typeEff(moveTypes(move), monster.types))) : 1;
  }));
  const averageLevel = party.reduce((sum, ins) => sum + (ins.level || 1), 0) / party.length;
  const levelMargin = Math.max(-1, Math.min(1, (averageLevel - request.enemyLevel) / 5));
  return bestMatchup * 10 + levelMargin - (request.difficultyId === 'extreme' ? .5 : 0);
}
function showBattleChoices() {
  if(typeof cleanupWorldMapViewport==='function')cleanupWorldMapViewport({reset:true});
  if(normalVictoryPending()||worldMapBattleSavePending()){show('battle');return;}
  activeHuntRequest = null;
  resetHuntRequestChoices();
  resetBattleTurnCounter();
  show('battleChoices');
  if(typeof materialQuestRenderEntry==='function')materialQuestRenderEntry(false);
  const list = document.getElementById('battleChoiceList');
  list?.classList?.remove('world-map-root');
  if(list)list.onclick=null;
  if(typeof renderTutorialHuntChoice==='function'&&renderTutorialHuntChoice(list))return;
  if(typeof renderWorldMap==='function'&&renderWorldMap(list))return;
  const normal = MAPS.filter(m => !m.bossOnly && !m.rareOnly && !m.goldenLand);
  const special = MAPS.filter(m => (m.bossOnly || m.rareOnly) && !m.goldenLand);
  const goldenLand = MAPS.find(m => m.goldenLand);
  let entries = [...normal].sort(()=>Math.random()-.5).slice(0,3)
    .map(map => ({map, difficulty:rollHuntDifficulty(map)}));
  // Ver8.0 Claude修正: 複数のレア/ボスマップが同時に抽選成功すると、
  // forEachの上書きにより最後に処理された1つ以外の当選チャンスが
  // 静かに消えていたバグを修正。当選した候補を全て集めてから
  // その中でランダムに1つを選んで反映する。
  const mapEntryReady = goldenLandMapIsReady();
  const triggeredSpecials = special.filter(sm => Math.random() < (sm.appearRate||0.1))
    .map(map => ({map, difficulty:rollHuntDifficulty(map)}));
  const lastDifficulty = entries[2]?.difficulty || HUNT_DIFFICULTIES.d2;
  if (!mapEntryReady && goldenLand && rollGoldenLand(lastDifficulty.id)) {
    triggeredSpecials.push({map:goldenLand, difficulty:lastDifficulty});
  }
  if (mapEntryReady && goldenLand) {
    const forcedDifficulty = ['d4','d5','extreme'].includes(lastDifficulty.id) ? lastDifficulty : HUNT_DIFFICULTIES.d4;
    const forcedEntry = {map:goldenLand, difficulty:forcedDifficulty, goldenLandMapEntry:true};
    if (entries.length >= 3) entries[2] = forcedEntry; else entries.push(forcedEntry);
  } else if (triggeredSpecials.length) {
    const chosenSpecial = triggeredSpecials[Math.floor(Math.random()*triggeredSpecials.length)];
    if (entries.length >= 3) entries[2] = chosenSpecial; else entries.push(chosenSpecial);
  }
  const preparedEntries = entries.map(({map,difficulty,goldenLandMapEntry=false}) => {
    const candidates = huntCandidatesFor(map, difficulty.id);
    const m = candidates[Math.floor(Math.random()*candidates.length)];
    if (!m) return null;
    const conditionIds = rollHuntConditionIds(difficulty.id);
    const request = registerHuntRequest(createHuntRequest(map, m, difficulty.id, conditionIds));
    request.goldenLandMapEntry = goldenLandMapEntry;
    return {map,difficulty,goldenLandMapEntry,m,request};
  }).filter(Boolean);
  let discoveredNewMap=false;
  preparedEntries.forEach(({map})=>{if(typeof registerMapDex==='function'&&registerMapDex(map.id))discoveredNewMap=true;});
  if(discoveredNewMap)/* save-result-allow: battle-choice-map-dex */saveGame();
  const recommended = preparedEntries.reduce((best, entry) => {
    const score = huntRecommendationScore({...entry.request,enemyLevel:entry.difficulty.levelRange[0],enemyHp:maxHp(entry.m,entry.difficulty.levelRange[0])*entry.difficulty.hpMultiplier,rewardMultiplier:entry.difficulty.rewardMultiplier}, entry.m);
    return !best || score > best.score ? {requestId:entry.request.requestId,score} : best;
  }, null)?.requestId;
  list.innerHTML = preparedEntries.map(({map,difficulty,goldenLandMapEntry,m,request}) => {
    const secondEnemy = request.secondEnemyId ? by(request.secondEnemyId) : null;
    const hasInvasion = request.battleMode === 'invasion_pending' && request.invasionEnemyId;
    const isRecommended = request.requestId === recommended;
    return `<article class="enemy-choice-card difficulty-card-${difficulty.id}${isRecommended?' is-recommended':''}" ${map.goldenLand?'data-tutorial-golden-land':''}>
      <div class="hunt-card-visual"><img class="map-img" src="${mapPortraitImage(map)}" alt="${map.name}"><div class="hunt-card-shade"></div>
        <div class="hunt-card-badges">${isRecommended?'<span class="hunt-recommended">おすすめ</span>':''}<span class="hunt-difficulty difficulty-${difficulty.id}">${difficulty.label}</span></div>
        <div class="hunt-card-title"><small>${map.name}</small><h2>${difficulty.label}の探索</h2><p>出会う相手は出発後に分かります</p></div>
      </div>
      <div class="hunt-card-body">
        <div class="hunt-primary-rewards"><span><small>ENEMY</small><strong>Lv.${difficulty.levelRange.join("〜")}</strong></span><span><small>REWARD</small><strong>×${difficulty.rewardText}</strong></span></div>
        ${secondEnemy ? `<div class="three-way-preview"><b>三つ巴バトル</b><span>敵2体分の報酬を獲得できる</span></div>` : ''}
        ${hasInvasion ? '<div class="three-way-preview"><b>不穏な気配</b><span>戦闘中に別の敵が現れる可能性あり</span></div>' : ''}
        ${goldenLandMapEntry?'<p class="hunt-map-notice">地図で出現確定・出発時に1枚消費</p>':''}
        <details class="hunt-card-details"><summary>依頼の詳細を見る</summary>
          <p class="hunt-danger">${difficulty.danger}</p>
          <div class="hunt-stats"><span>攻撃 ×${difficulty.attackText}</span></div>
          ${map.rareOnly?'<p>特殊マップ</p>':''}${map.goldenLand?'<p>ゴールド系アニマ限定</p>':''}
          ${huntConditionsHtml(request)}
        </details>
        <button class="hunt-accept-button" onclick="startChosenBattle('${map.id}','${request.enemyId}','${difficulty.id}','${request.requestId}')">この依頼へ出発 ›</button>
      </div></article>`;
  }).join('');
  if(preparedEntries.some(entry=>entry.map.goldenLand)&&typeof offerGoldenLandTutorialGuide==='function')setTimeout(offerGoldenLandTutorialGuide,0);
}
function isBossClassMonster(mon){
  return !!(mon && typeof mon.bossClass === 'string' && mon.bossClass.trim());
}
function playBossCaution(mon, onComplete){
  if(bossCautionPlaying) return;
  if(typeof autoFastForward==='function'&&autoFastForward()){onComplete();return;}
  bossCautionPlaying = true;
  busy = true;if(typeof renderBattleInputState==='function')renderBattleInputState();

  const overlay = document.getElementById('bossCautionOverlay');
  const enemyName = document.getElementById('cautionEnemyName');
  const bossClass = document.getElementById('cautionBossClass');

  if(!overlay){
    bossCautionPlaying = false;
    busy = false;if(typeof renderBattleInputState==='function')renderBattleInputState();
    onComplete();
    return;
  }

  enemyName.textContent = mon?.name || 'UNKNOWN';
  bossClass.textContent = mon?.bossClass || 'ボス級';
  overlay.classList.add('active');
  overlay.setAttribute('aria-hidden','false');

  if(bossCautionTimer) clearTimeout(bossCautionTimer);
  bossCautionTimer = setTimeout(() => {
    overlay.classList.remove('active');
    overlay.setAttribute('aria-hidden','true');
    bossCautionPlaying = false;
    busy = false;if(typeof renderBattleInputState==='function')renderBattleInputState();
    bossCautionTimer = null;
    onComplete();
  }, 1800);
}
function startChosenBattle(mapId, enemyId, difficultyId='normal', requestId=null){
  if(normalVictoryPending()||worldMapBattleSavePending())return;
  if(bossCautionPlaying) return;
  const chosenEnemy = by(enemyId);
  if(!chosenEnemy) return;
  const normalizedDifficultyId = huntDifficulty(difficultyId).id;
  const request = preparedHuntRequest(requestId, mapId, enemyId, normalizedDifficultyId);

  if(isBossClassMonster(chosenEnemy)){
    playBossCaution(chosenEnemy, () => beginChosenBattle(mapId, enemyId, normalizedDifficultyId, request));
  }else{
    beginChosenBattle(mapId, enemyId, normalizedDifficultyId, request);
  }
}
function beginChosenBattle(mapId, enemyId, difficultyId='normal', request=null) {
  if(normalVictoryPending()||worldMapBattleSavePending())return;
  selectedMap = MAPS.find(m => m.id === mapId) || MAPS[0];
  if(request?.source==='material_quest')selectedMap={...selectedMap,name:'電脳回廊',storyBattleImage:'images/maps/material-quest-battle.webp'};
  if(request?.source==='prologue_part2'&&request.battleBackground)selectedMap={...selectedMap,name:request.battleLocation||selectedMap.name,storyBattleImage:request.battleBackground};
  enemy = structuredClone(by(enemyId));
  if (!enemy) return;
  activeHuntRequest = request || createHuntRequest(selectedMap, enemy, difficultyId, []);
  if(activeHuntRequest.source==='prologue_part2')enemy=createProloguePart2Enemy(activeHuntRequest.enemies[0]);
  else if(activeHuntRequest.source==='map_story')enemy=createMapStoryEnemy(activeHuntRequest.enemies[0]);
  else if(activeHuntRequest.enemyId&&activeHuntRequest.enemyId!==enemy.id)enemy=structuredClone(by(activeHuntRequest.enemyId));
  if (activeHuntRequest.goldenLandMapEntry) {
    const previousMapCount=save.items.golden_land_map;
    if (!consumeReservedGoldenLandMap()) {
      showUiNotice('黄金郷への地図が見つかりません。討伐依頼を選び直してください。','warning');
      showBattleChoices();
      return;
    }
    if(!saveGame()){
      save.items.golden_land_map=previousMapCount;
      save.goldenLandMapReady=true;
      showBattleChoices();
      return;
    }
    updateItems();
  }
  if(typeof resetBattleFeedback==='function')resetBattleFeedback();
  normalVictoryReceipt=null;
  battleRewardGranted = false;
  singleBattleContractAttempted = false;
  postBattleContractRetry = null;
  resetBattleTurnCounter();
  if(typeof resetTraitBattleState==='function')resetTraitBattleState();
  if(typeof resetTraitRewardState==='function')resetTraitRewardState();
  if (!partyBattle.length) prepareBattleParty();
  if(typeof applyAuthorityBattleContext==='function')applyAuthorityBattleContext();
  activePartyIdx = partyBattle.findIndex(p => !p.fainted && p.hp > 0);
  if (activePartyIdx < 0) activePartyIdx = 0;
  activeInstance = partyBattle[activePartyIdx].inst;
  player = partyBattle[activePartyIdx].mon;
  pHp = partyBattle[activePartyIdx].hp;
  eHp = enemyMaxHp();
  pAtk = eAtk = 1; pGuard = eGuard = false;
  for(const member of partyBattle){member.itemDefense=null;member.itemSpeed=null;member.mon.itemDefense=1;member.mon.itemSpeed=1;}
  resetBattleTransientEffects();
  if (activeHuntRequest.battleMode === 'three_way' && activeHuntRequest.secondEnemyId) {
    beginThreeWayBattle();
    return;
  }
  multiBattle = null;
  if (typeof setMultiBattleLayout === 'function') setMultiBattleLayout(false);
  pendingMultiBattleContractId = null;
  busy = false;if(typeof renderBattleInputState==='function')renderBattleInputState();
  hideBattleOutcome();
  show('battle');
  setupBattle();
  document.getElementById('log').innerHTML =
    `${selectedMap.name}の${activeHuntRequest.difficultyLabel}討伐依頼を開始！<br><b>Lv.${activeHuntRequest.enemyLevel} ${enemy.name}</b>が現れた！<br>${battleOvertierLog()}${player.name}、出番だ！`;if(typeof captureBattleLog==='function')captureBattleLog();
}
function afterBattleNext() {
  if(typeof isProloguePart2Battle==='function'&&isProloguePart2Battle())return;
  if(typeof autoRun!=='undefined'&&autoRun)return;
  if(normalVictoryPending())return;
  if(worldMapBattleSavePending()&&recordWorldMapBattleResult({saveNow:true})===null)return;
  if(typeof isMapStoryBattle==='function'&&isMapStoryBattle()){resumeMapStoryAfterBattle();return;}
  if(activeHuntRequest?.source==='material_quest'){materialQuestFinishAction('corridor');return;}
  singleBattleContractAttempted = false;
  postBattleContractRetry = null;
  endPartyRecovery();
  hideBattleOutcome();
  showBattleChoices();
  // Result actions, including contract animation, finish before evolution.
  if(typeof tutorialUiState!=='undefined'&&tutorialUiState.active)return;
  if(typeof processNextEvolution==='function')processNextEvolution();
}
function livingPartySwitchCandidates(entries=partyBattle, currentIndex=activePartyIdx) {
  return (entries || []).map((entry,index) => ({entry,index}))
    .filter(({entry,index}) => index !== currentIndex && entry && !entry.fainted && entry.hp > 0);
}
function changeActivePartyMember(nextIndex, {faintCurrent=false, message=''}={}) {
  const current = partyBattle[activePartyIdx];
  const next = partyBattle[nextIndex];
  if (!next || nextIndex === activePartyIdx || next.fainted || next.hp <= 0) return false;
  if (current) {
    current.mon.itemDefense=1;current.mon.itemSpeed=1;
    current.hp = faintCurrent ? 0 : Math.max(0,pHp);
    if (faintCurrent) current.fainted = true;
  }
  if(typeof gameAudioPlay==='function'){if(!faintCurrent)gameAudioPlay('page');gameAudioPlay('turn',faintCurrent?0:0.1);}
  activePartyIdx = nextIndex;
  activeInstance = next.inst;
  player = next.mon;
  pHp = next.hp;
  if(typeof traitPartyChanged==='function')traitPartyChanged(current,next,faintCurrent);
  next.mon.itemDefense=next.itemDefense||1;next.itemDefense=null;
  next.mon.itemSpeed=next.itemSpeed||1;next.itemSpeed=null;
  pAtk = next.itemAttack||1; next.itemAttack=null; pGuard = false; pStatus = null; pPoisonTurns = 0; pParalysisTurns = 0; pConfusionTurns = 0; pSleepTurns = 0; pFreezeTurns = 0; pFlareCharge = false; pAquaShield = false;
  const log = document.getElementById('log');
  if (message && log) log.innerHTML += `${log.innerHTML?'<br>':''}${message}`;if(typeof captureBattleLog==='function')captureBattleLog();
  document.getElementById('pName').textContent = player.name;
  if(typeof clearBattleVisuals==='function')clearBattleVisuals();
  document.getElementById('pVis').innerHTML = battleFieldVisual(player);
  renderSkillButtons();
  if (typeof renderKokoroLinkPanel === 'function') renderKokoroLinkPanel();
  if (typeof renderBattleSwitchButton === 'function') renderBattleSwitchButton();
  update();
  return true;
}
// When the front member faints, the player picks the next one (auto runs keep the first candidate).
let faintSwitchPending=null,faintSwitchSerial=0;
function faintSwitchShouldAsk(){
  if(typeof document==='undefined'||!document.getElementById('battleSwitchLayer'))return false;
  if(!document.getElementById('battle')?.classList?.contains?.('active'))return false;
  if(typeof autoRun!=='undefined'&&autoRun?.phase==='fight'&&!autoRun.manual)return false;
  if(typeof tutorialUiState!=='undefined'&&tutorialUiState.active)return false;
  return typeof showBattleSwitchSheet==='function';
}
function requestFaintSwitchChoice(){
  resolveFaintSwitchChoice(null);
  const serial=++faintSwitchSerial;
  return new Promise(resolve=>{
    faintSwitchPending={serial,resolve};
    if(!showBattleSwitchSheet('faint')){faintSwitchPending=null;resolve(null);return;}
    if(typeof renderBattleSwitchSheet==='function')renderBattleSwitchSheet();
  });
}
function resolveFaintSwitchChoice(index){
  const pending=faintSwitchPending;
  if(!pending)return false;
  faintSwitchPending=null;
  pending.resolve(index);
  return true;
}
async function switchPartyMember() {
  const current = partyBattle[activePartyIdx];
  if (current) { current.hp = 0; current.fainted = true; }
  const candidates = livingPartySwitchCandidates(partyBattle, activePartyIdx);
  if (!candidates.length) { losePartyBattle(); return false; }
  let next = candidates[0];
  if (candidates.length > 1 && faintSwitchShouldAsk()) {
    const storyToken=typeof mapStoryBattleToken==='function'?mapStoryBattleToken():null;
    const party=partyBattle,faintedIndex=activePartyIdx;
    const chosen=await requestFaintSwitchChoice();
    if(typeof clearBattleSwitchSheet==='function'&&battleSwitchMode==='faint')clearBattleSwitchSheet();
    // The battle may have ended or been replaced while the sheet was open.
    if(party!==partyBattle||activePartyIdx!==faintedIndex)return false;
    if(typeof mapStoryTokenValid==='function'&&!mapStoryTokenValid(storyToken))return false;
    if(!document.getElementById('battle')?.classList?.contains?.('active'))return false;
    const live=livingPartySwitchCandidates(partyBattle, activePartyIdx);
    if(!live.length){losePartyBattle();return false;}
    next=live.find(candidate=>candidate.index===chosen)||live[0];
  }
  return changeActivePartyMember(next.index, {faintCurrent:true, message:`<b>${next.entry.mon.name}</b>に交代した！`});
}
function performManualPartySwitch(nextIndex) {
  if (busy || !livingPartySwitchCandidates().some(candidate => candidate.index === nextIndex)) return false;
  const storyToken=typeof mapStoryBattleToken==='function'?mapStoryBattleToken():null;
  const previousName = player.name;
  busy = true;if(typeof renderBattleInputState==='function')renderBattleInputState();
  const freeTraitSwitch=typeof traitValue==='function'&&traitValue(partyBattle[nextIndex].inst,'swift',0)>0;
  if(!freeTraitSwitch)startBattleTurn();
  if (!changeActivePartyMember(nextIndex, {message:`${previousName}から<b>${partyBattle[nextIndex].mon.name}</b>へ交代した！`})) {
    busy = false;if(typeof renderBattleInputState==='function')renderBattleInputState();
    return false;
  }
  if(freeTraitSwitch){busy=false;if(typeof renderBattleInputState==='function')renderBattleInputState();return true;}
  if (multiBattle?.active) {
    const actions = aliveMultiEnemies().map(actor => {
      const delayed = consumeKokoroLinkEnemyActionDelay(actor.id);
      const enemyAction = nextEnemyMoveWithKokoroLinkForesight(actor.id,actor.mon);
      return {kind:'enemy',actorId:actor.id,speed:delayed?-Infinity:multiEnemyKokoroLinkSpeed(actor),move:enemyAction.move};
    }).sort((a,b) => b.speed-a.speed || Math.random()-.5);
    runMultiActions(actions,0);
    return true;
  }
  const enemyAction = nextEnemyMoveWithKokoroLinkForesight(singleEnemyKokoroLinkKey(),enemy);
  const delayed = typeof consumeKokoroLinkEnemyActionDelay === 'function' && consumeKokoroLinkEnemyActionDelay(singleEnemyKokoroLinkKey());
  setTimeout(async () => {
    if(typeof mapStoryTokenValid==='function'&&!mapStoryTokenValid(storyToken))return;
    await performAction(enemy,player,enemyAction.move,false);
    if(typeof mapStoryTokenValid==='function'&&!mapStoryTokenValid(storyToken))return;
    if (eHp <= 0) { win(); return; }
    if (pHp <= 0) {
      if (!(await switchPartyMember())) return;
      if(typeof mapStoryTokenValid==="function"&&!mapStoryTokenValid(storyToken))return;
      completeBattleTurn();
      if (triggerInvasionIfDue()) return;
      busy = false;if(typeof renderBattleInputState==='function')renderBattleInputState();
      return;
    }
    finishTurnWithPoison();
  }, delayed ? 850 : 550);
  return true;
}
function losePartyBattle() {
  if(typeof prologuePart2BattleOutcome==='function'&&prologuePart2BattleOutcome('defeat'))return;
  if(typeof mapStoryOutcome==='function'&&mapStoryOutcome('defeat'))return;
  if(typeof recordWorldMapBattleResult==='function')recordWorldMapBattleResult({saveNow:true,autoEnd:'defeat'});
  completeBattleTurn();
  document.getElementById('log').innerHTML += '<br>パーティーが全滅した……敗北！';if(typeof captureBattleLog==='function')captureBattleLog();
  endPartyRecovery();
  showBattleOutcome({kind:'defeat',title:'パーティー全滅',note:'編成や相性を見直して、もう一度挑もう。'});
  if(typeof handleTutorialBattleOutcome==='function')handleTutorialBattleOutcome('defeat');
  busy = true;if(typeof renderBattleInputState==='function')renderBattleInputState();
}
// Outcome cleanup deliberately preserves HP, kill attribution and reward flags
// for the result/contract screen; only temporary combat effects are cleared.
function resetBattleTransientEffects(){
  pAtk=eAtk=1;pGuard=eGuard=false;
  pStatus=eStatus=null;pPoisonTurns=ePoisonTurns=0;
  pParalysisTurns=eParalysisTurns=pConfusionTurns=eConfusionTurns=pSleepTurns=eSleepTurns=pFreezeTurns=eFreezeTurns=0;
  pFlareCharge=eFlareCharge=pAquaShield=eAquaShield=false;
  for(const entry of multiBattle?.enemies||[]){
    entry.attack=1;entry.guard=false;entry.status=null;
    entry.poisonTurns=entry.paralysisTurns=entry.confusionTurns=entry.sleepTurns=0;
    entry.flareCharge=entry.aquaShield=false;
  }
}
function endPartyRecovery() {
  partyBattle.forEach(p => { p.hp = instanceMaxHp(p.inst); p.fainted = false; });
  partyBattle = []; activePartyIdx = 0;
  resetBattleTransientEffects();
  multiBattle = null;
  pendingMultiBattleContractId = null;
  if (typeof setMultiBattleLayout === 'function') setMultiBattleLayout(false);
  if (typeof resetKokoroLinkBattleState === 'function') resetKokoroLinkBattleState();
  resetBattleTurnCounter();
}
function runAway() {
  if (busy) return;
  if(typeof prologuePart2BattleOutcome==='function'&&prologuePart2BattleOutcome('retreat'))return;
  if(typeof mapStoryOutcome==='function'&&mapStoryOutcome('retreat'))return;
  if (multiBattle?.active) { runAwayFromMultiBattle(); return; }
  const traitReward=activeHuntRequest?.source!=='material_quest'&&typeof settleTraitRetreatReward==='function'?settleTraitRetreatReward():{exp:0,materials:[]};
  if(!traitReward)return;
  if(typeof recordWorldMapBattleResult==='function')recordWorldMapBattleResult({saveNow:true,autoEnd:'retreat'});
  resetBattleTransientEffects();
  if (typeof resetKokoroLinkBattleState === 'function') resetKokoroLinkBattleState();
  resetBattleTurnCounter();
  document.getElementById('log').innerHTML = 'うまく逃げきった！';if(typeof captureBattleLog==='function')captureBattleLog();
  showBattleOutcome({kind:'retreat',title:'撤退成功',...traitReward,note:'態勢を整えてから再挑戦できる。'});
  if(typeof handleTutorialBattleOutcome==='function')handleTutorialBattleOutcome('retreat');
  busy = true;if(typeof renderBattleInputState==='function')renderBattleInputState();
}
function win() {
  if (eHp > 0) return;
  if(typeof prologuePart2BattleOutcome==='function'&&prologuePart2BattleOutcome('victory'))return;
  if(typeof mapStoryOutcome==='function'&&mapStoryOutcome('victory'))return;
  if (typeof continueTutorialRescueWave === 'function' && continueTutorialRescueWave()) return;
  if (typeof completeTutorialStellaMockVictory === 'function' && completeTutorialStellaMockVictory()) {resetBattleTransientEffects();return;}
  if (battleRewardGranted) return;
  settleNormalVictory(false);
}
// These drops are per completed world-map battle, not per enemy. The primary
// request is the only source of a 格上 / ヌシ encounter; secondary enemies opt out.
const HUNT_GOLD_DUST_RATES=Object.freeze({d1:0,d2:.01,d3:.02,d4:.03,d5:.04,extreme:.05});
function canDropGodCoreFromVictory(request, defeatedEnemy){
  if(!request?.worldMapExploration||request.worldMapResultRecorded||request.source==='map_story'||
    request.mapId!=='light_plain'||request.worldMapEventKey!=='elysia'||
    request.worldMapEventMonsterId!=='hikari'||defeatedEnemy?.id!=='hikari'||
    !['d4','d5'].includes(huntDifficulty(request.difficultyId).id))return false;
  const event=normalizeWorldMapState(save.worldMap).active.elysia;
  return event?.mapId==='light_plain'&&event.monsterId==='hikari';
}
function grantWorldMapVictoryItems(request,randomFn=Math.random,godCoreEligible=false){
  if(!request?.worldMapExploration||request.source==='map_story'||
    (typeof tutorialBattleSession!=='undefined'&&tutorialBattleSession.active))return [];
  const nushi=request.overtier==='nushi';
  const rate=HUNT_GOLD_DUST_RATES[huntDifficulty(request.difficultyId).id];
  const ids=[];
  if(nushi||(request.overtier==='stronger'&&randomFn()<.25)){
    ids.push(randomFn()<.60?'max_potion':'revive_drop');
  }
  if(nushi||(rate>0&&randomFn()<rate))ids.push('gold_dust');
  if(godCoreEligible&&randomFn()<.30)ids.push('god_core');
  return ids.map(id=>{
    save.items[id]=(save.items[id]||0)+1;
    return ITEM_DEX_BY_ID[id].name;
  });
}
function huntVictoryItemsLine(items){
  return items.map(name=>`${name} ×1`).join('・');
}
function prepareSingleVictoryReward(){
  const bless=beginGBlessVictory();
  const turnBonusActive = hasHuntCondition('swift_clear');
  const turnBonusSucceeded = huntTurnBonusSucceeded();
  const baseExpGain = enemy.expBonus || (35 + Math.floor(Math.random()*25));
  const baseCoinGain = enemy.coinBonus || (8 + Math.floor(Math.random()*10));
  const expGain = gBlessHuntReward(baseExpGain,turnBonusSucceeded,'exp',bless);
  const rawCoins = gBlessHuntReward(baseCoinGain,turnBonusSucceeded,'coins',bless);
  const coinGain = typeof traitCoinReward==='function'?traitCoinReward(rawCoins):rawCoins;
  let displayedCoinGain = coinGain;
  save.coins += coinGain;
  let msg = '';
  const materialRewards=[];
  if (turnBonusActive) {
    msg += turnBonusSucceeded
      ? `${battleTurnCount}ターンで撃破！ 迅速討伐達成（経験値・コイン50％追加）<br>`
      : `${battleTurnCount}ターンで撃破。迅速討伐失敗（8ターン以内）<br>`;
  }
  msg += grantPartyExp(expGain,{saveNow:false,animate:false});
  msg += `<br>コイン${coinGain}枚獲得！`;
  if (selectedMap?.goldenLand) {
    const rawBonus=goldenLandCoinBonus(activeHuntRequest?.difficultyId);
    const bonus = typeof traitCoinReward==='function'?traitCoinReward(rawBonus):rawBonus;
    save.coins += bonus;
    displayedCoinGain += bonus;
    if(bless){bless.baseCoins+=bonus;bless.fixedCoins=bonus;}
    msg += `<br>黄金郷ボーナス：コイン${bonus}枚獲得！`;
  } else if (grantGoldenLandMapFromHuntWin(activeHuntRequest?.difficultyId)) {
    msg += '<br>黄金郷への地図を入手！';
  }
  if (enemy.dropItem) {
    const dropRate = Number.isFinite(enemy.dropRate) ? enemy.dropRate : 1;
    if (Math.random() < (typeof traitDropRate==='function'?traitDropRate(dropRate):dropRate)) {
      save.items[enemy.dropItem] = (save.items[enemy.dropItem]||0)+1;
      materialRewards.push(enemy.dropItemName||ITEM_BY_ID[enemy.dropItem]?.name||enemy.dropItem);
      const dropVisual = enemy.dropItem === 'fire_orb' ? `${itemInlineVisual(ITEM_DEX_BY_ID.fire_orb)} ` : '';
      msg += `<br>${dropVisual}${enemy.dropItemName||enemy.dropItem}を入手！`;
    }
  }
  const alchemyMaterial = grantAlchemyMaterialReward();
  if (alchemyMaterial) {
    materialRewards.push(alchemyMaterial.name);
    msg += `<br>${itemInlineVisual(alchemyMaterial)} ${alchemyMaterial.name}を入手！`;
  }
  save.history.wins = (save.history.wins||0)+1;
  save.history.logs = save.history.logs||[];
  save.history.logs.push(`${enemy.name}に勝利`);
  if (save.history.logs.length > 30) save.history.logs = save.history.logs.slice(-30);
  const contractorReward=typeof grantContractorBattleWin==='function'?grantContractorBattleWin({difficultyId:activeHuntRequest?.difficultyId||'normal',enemies:[enemy]}):{amount:0};
  if(typeof progressActiveExpeditions==='function') progressActiveExpeditions(Math.random,{saveNow:false});
  // The event is resolved before rewards are staged; capture eligibility first.
  const godCoreEligible=canDropGodCoreFromVictory(activeHuntRequest,enemy);
  if(typeof recordWorldMapVictory==='function') recordWorldMapVictory();
  const itemRewards=grantWorldMapVictoryItems(activeHuntRequest,Math.random,godCoreEligible);
  if(itemRewards.length)msg+=`<br>${huntVictoryItemsLine(itemRewards)}を入手！`;
  return {message:msg,outcome:{
    kind:'victory', title:`${enemy.name}を討伐！`, exp:expGain, coins:displayedCoinGain, ...(bless?{bless}:{}),
    ...(itemRewards.length?{itemRewards}:{}),
    materials:materialRewards,contractorExp:contractorReward.amount,
    note:turnBonusActive && turnBonusSucceeded ? `迅速討伐達成・${battleTurnCount}ターン` : `${battleTurnCount}ターンで勝利`
  }};
}

// Memory-only receipt: the candidate is rolled once and retained until committed.
// No storage writers are replaced; only the two reward helpers opt out of saving.
let normalVictoryReceipt=null;
let normalVictoryPreparing=false;
let normalVictorySettling=false;
function normalVictoryPending(){return !!normalVictoryReceipt&&!normalVictoryReceipt.committed;}
function normalVictoryContext(){
  return JSON.stringify({request:activeHuntRequest,map:selectedMap,enemy,enemyHp:eHp,turnCount:battleTurnCount,tutorial:typeof tutorialBattleSession!=='undefined'?tutorialBattleSession:null,evolutions:pendingEvolutions,participants:partyBattle.map(p=>p.inst?.uid),
    enemies:multiBattle?.enemies.map(e=>({id:e.id,mon:e.mon,hp:e.hp,defeatedByPlayer:e.defeatedByPlayer,rewardGranted:e.rewardGranted}))});
}
function readNormalVictoryDisk(){
  lastSaveError=null;
  const raw=safeStorageGet(SAVE_KEY);
  if(lastSaveError)throw new Error('victory_storage_read');
  return raw;
}
function rebindNormalVictoryInstances(){
  if(activeInstance&&!activeInstance.guest)activeInstance=save.instances.find(p=>p.uid===activeInstance.uid)||activeInstance;
  partyBattle.forEach(p=>{if(!p.inst?.guest)p.inst=save.instances.find(ins=>ins.uid===p.inst?.uid)||p.inst;});
}
function prepareNormalVictory(receipt){
  const originalSave=save,originalEvolutions=pendingEvolutions,request=activeHuntRequest,battle=multiBattle;
  const selection=typeof worldMapSelectedEvent!=='undefined'?worldMapSelectedEvent:null;
  try{
    save=JSON.parse(receipt.before);pendingEvolutions=structuredClone(originalEvolutions);
    activeHuntRequest=request?structuredClone(request):request;
    multiBattle=battle?structuredClone(battle):battle;
    normalVictoryPreparing=true;
    if(typeof autoRecordVictory==='function')autoRecordVictory(receipt.multi);
    const result=receipt.multi?prepareMultiVictoryReward():
      activeHuntRequest?.source==='material_quest'?prepareMaterialQuestVictoryReward():prepareSingleVictoryReward();
    // Include catalog/rank effects of all drops before the single primary write.
    syncItemDexFromInventory();
    if(typeof prepareTutorialBattleVictoryCheckpoint==='function')prepareTutorialBattleVictoryCheckpoint();
    const autoResult=typeof autoPrepareVictory==='function'?autoPrepareVictory(receipt,result.outcome):null;
    return {...result,autoResult,after:JSON.stringify(save),evolutions:structuredClone(pendingEvolutions),
      request:activeHuntRequest?structuredClone(activeHuntRequest):null,selection:typeof worldMapSelectedEvent!=='undefined'?worldMapSelectedEvent:null};
  }finally{
    save=originalSave;pendingEvolutions=originalEvolutions;activeHuntRequest=request;multiBattle=battle;
    if(typeof worldMapSelectedEvent!=='undefined')worldMapSelectedEvent=selection;
    normalVictoryPreparing=false;
  }
}
function showNormalVictoryRetry(stale=false,retryStory=null){
  busy=true;
  const message=retryStory?'勝利を保存できませんでした。再読み込みや終了をせず、保存を再試行してください。':stale?'別の保存や戦闘の変更を検出したため、報酬の確定を停止しました。再読み込み前にセーブを書き出して保管してください。'
    :'獲得はまだ確定していません。再読み込みや終了をせず、保存を再試行してください。';
  const log=document.getElementById('log');if(log)log.textContent=message;
  // The legacy log is hidden in the current UI. Use the visible result surface,
  // with no victory label or reward amounts, until the candidate is committed.
  document.getElementById('battle')?.classList.add('is-finished');
  const outcome=document.getElementById('battleOutcome');if(outcome)outcome.className='battle-outcome is-save-pending';
  document.getElementById('battleOutcomeIcon').textContent='';
  document.getElementById('battleOutcomeEyebrow').textContent='SAVE PENDING';
  document.getElementById('battleOutcomeTitle').textContent=retryStory?'勝利の保存待ち':stale?'報酬の確定を停止しました':'勝利報酬の保存待ち';
  document.getElementById('battleOutcomeRewards').innerHTML='';
  document.getElementById('battleOutcomeNote').textContent=message;
  if(typeof dismissUiNotice==='function')dismissUiNotice();
  const actions=document.getElementById('battleOutcomeActions');
  actions.innerHTML=stale?'':'<button onclick="retryNormalVictorySave()">保存を再試行</button>';
  if(retryStory)actions.querySelector('button').onclick=retryStory;
  document.getElementById('next')?.classList.add('hidden');
  document.getElementById('singleContractPanel')?.classList.add('hidden');
  document.getElementById('multiContractPanel')?.classList.add('hidden');
  if(typeof renderBattleInputState==='function')renderBattleInputState();
}
function retryNormalVictorySave(){
  if(!normalVictoryPending())return false;
  return settleNormalVictory(normalVictoryReceipt.multi);
}
function settleNormalVictory(multi){
  if(normalVictorySettling||battleRewardGranted)return false;
  normalVictorySettling=true;
  try{
    if(!normalVictoryReceipt){
      completeBattleTurn();
      normalVictoryReceipt={identity:saveTransactionIdentity(),before:JSON.stringify(save),context:normalVictoryContext(),
        request:activeHuntRequest,battle:multiBattle,multi,committed:false,candidate:null,disk:undefined};
    }
    const receipt=normalVictoryReceipt;
    if(receipt.committed)return true;
    if(receipt.identity!==saveTransactionIdentity()||receipt.before!==JSON.stringify(save)||receipt.context!==normalVictoryContext()||receipt.request!==activeHuntRequest||receipt.battle!==multiBattle){
      showNormalVictoryRetry(true);return false;
    }
    const disk=readNormalVictoryDisk();
    if(receipt.disk===undefined)receipt.disk=disk;
    if(receipt.disk!==disk){showNormalVictoryRetry(true);return false;}
    // Profile guard also rejects a save that predates this battle's receipt.
    if(typeof MonsterProfiles!=='undefined'&&!MonsterProfiles.beforeSave()){showNormalVictoryRetry(true);return false;}
    if(receipt.preparationFailed){showNormalVictoryRetry(true);return false;}
    if(!receipt.candidate){
      try{receipt.candidate=prepareNormalVictory(receipt);}catch(error){receipt.preparationFailed=true;throw error;}
    }
    const candidate=receipt.candidate;
    if(!commitSaveMutation(()=>{save=JSON.parse(candidate.after);pendingEvolutions=structuredClone(candidate.evolutions);rebindNormalVictoryInstances();},{requireReadable:true})){
      showNormalVictoryRetry();return false;
    }
    // From here on display failures must never roll back a committed reward.
    receipt.committed=true;battleRewardGranted=true;busy=true;if(!multi)eHp=0;
    if(activeHuntRequest&&candidate.request)Object.assign(activeHuntRequest,candidate.request);
    if(multiBattle){multiBattle.finished=true;multiBattle.enemies.forEach(e=>{e.rewardGranted=true;});}
    showCommittedSaveResult(()=>{
      resetBattleTransientEffects();
      if(typeof worldMapSelectedEvent!=='undefined')worldMapSelectedEvent=candidate.selection;
      if(typeof resetKokoroLinkBattleState==='function')resetKokoroLinkBattleState();
      document.getElementById('log').innerHTML=candidate.message;
      const before=JSON.parse(receipt.before);
      if(save.instances.some(ins=>ins.level>(before.instances.find(old=>old.uid===ins.uid)?.level||ins.level))){
        const pv=document.getElementById('pVis');
        if(pv){pv.classList.remove('levelup-anim');void pv.offsetWidth;pv.classList.add('levelup-anim');}
      }
      document.getElementById('battleOutcomeActions').innerHTML='';
      const tutorialOutcomeHandled=!multi&&typeof handleTutorialBattleOutcome==='function'&&handleTutorialBattleOutcome('victory',candidate.outcome,{victorySaved:true});
      if(!tutorialOutcomeHandled){
        showBattleOutcome(candidate.outcome);
        if(multi)renderMultiContractPanel();
        else if(activeHuntRequest?.source!=='material_quest')renderSingleBattleContractPanel();
      }
      if(typeof autoVictoryCommitted==='function')autoVictoryCommitted(candidate.outcome,candidate.autoResult);
      if(typeof refreshContractorRankUi==='function')refreshContractorRankUi();
      renderParty();
    });
    return true;
  }catch(error){console.error('Victory save failed:',error);showNormalVictoryRetry();return false;}
  finally{normalVictorySettling=false;}
}
