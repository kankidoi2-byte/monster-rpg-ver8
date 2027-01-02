/* Three-way battle foundation. The combatant array is intentionally open-ended. */
function ensureMultiBattleDom() {
  const enemyName=document.getElementById('eName');
  const singleBox=enemyName?.closest?.('.box');
  if(singleBox&&!singleBox.id)singleBox.id='singleEnemyBox';
  const arena=singleBox?.parentElement;
  if(arena&&!document.getElementById('multiEnemyGrid'))arena.insertAdjacentHTML('beforeend','<div id="multiEnemyGrid" class="multi-enemy-grid hidden"></div>');
  const commands=document.getElementById('commands');
  if(commands&&!document.getElementById('multiTargetSelect'))commands.insertAdjacentHTML('afterend','<div id="multiTargetSelect" class="multi-target-select hidden"></div>');
  const itemText=document.getElementById('itemText');
  if(itemText&&!document.getElementById('multiContractPanel'))itemText.insertAdjacentHTML('afterend','<div id="multiContractPanel" class="multi-contract-panel hidden"></div>');
}

function setMultiBattleLayout(active) {
  if(typeof clearBattleVisuals==='function')clearBattleVisuals();
  const battleScreen = document.getElementById('battle');
  if (battleScreen) battleScreen.classList.toggle('is-multi-battle', !!active);
  if(typeof syncSingleBattleStage==='function')syncSingleBattleStage();
}

function createMultiEnemy(mon, factionId) {
  const storySpec=['map_story','prologue_part2'].includes(activeHuntRequest?.source)?activeHuntRequest.enemies[factionId==='enemy_b'?1:0]:null;
  if(storySpec)mon=activeHuntRequest.source==='prologue_part2'?createProloguePart2Enemy(storySpec):createMapStoryEnemy(storySpec);
  const primary=factionId==='enemy_a';
  const difficulty=huntDifficulty(activeHuntRequest?.difficultyId);
  const level=storySpec?.level||(primary?activeHuntRequest?.enemyLevel:null)||huntLevelFor(mon,difficulty.id,combatRandom);
  const max=primary&&!storySpec&&activeHuntRequest?.enemyHp?activeHuntRequest.enemyHp:Math.max(1,Math.round(maxHp(mon,level)*(storySpec?(storySpec.hpMultiplier||1):difficulty.hpMultiplier)));
  const attackMultiplier=storySpec?storySpec.attackMultiplier:primary?(Number(activeHuntRequest?.attackMultiplier)||difficulty.attackMultiplier):difficulty.attackMultiplier;
  const rewardMultiplier=primary?(Number(activeHuntRequest?.rewardMultiplier)||difficulty.rewardMultiplier):difficulty.rewardMultiplier;
  return {
    id:factionId, factionId, mon:structuredClone(mon), level, hp:max, maxHp:max, attackMultiplier, rewardMultiplier,
    attack:1, guard:false, status:null, poisonTurns:0, paralysisTurns:0,
    confusionTurns:0, sleepTurns:0, freezeTurns:0, flareCharge:false, aquaShield:false,
    poisonSourceIsPlayer:false, alive:true, defeatedByPlayer:false, rewardGranted:false
  };
}

function beginThreeWayBattle() {
  ensureMultiBattleDom();
  const second = by(activeHuntRequest.secondEnemyId);
  if (!second) {
    activeHuntRequest.battleMode = 'single';
    beginChosenBattle(selectedMap.id, enemy.id, activeHuntRequest.difficultyId, activeHuntRequest);
    return;
  }
  multiBattle = {
    active:true, finished:false, pendingMoveIndex:null,
    enemies:[createMultiEnemy(enemy, 'enemy_a'), createMultiEnemy(second, 'enemy_b')],
    contractAttempts:Object.create(null)
  };
  busy = false;if(typeof renderBattleInputState==='function')renderBattleInputState();
  pendingMultiBattleContractId = null;
  setMultiBattleLayout(true);
  hideBattleOutcome();
  document.getElementById('singleEnemyBox').classList.add('hidden');
  document.getElementById('multiEnemyGrid').classList.remove('hidden');
  const targetSelect = document.getElementById('multiTargetSelect');
  targetSelect.classList.add('hidden');
  targetSelect.innerHTML = '';
  const contractPanel = document.getElementById('multiContractPanel');
  contractPanel.classList.add('hidden');
  contractPanel.innerHTML = '';
  show('battle');
  setupMultiBattle();
  document.getElementById('log').innerHTML =
    `${selectedMap.name}の${activeHuntRequest.difficultyLabel}討伐依頼を開始！<br>`+
    `<b>${multiBattle.enemies[0].mon.name}</b>と<b>${multiBattle.enemies[1].mon.name}</b>が互いを警戒している！<br>${battleOvertierLog()}${player.name}、三つ巴を制せ！`;if(typeof captureBattleLog==='function')captureBattleLog();
  if(activeHuntRequest.source==='map_story')mapStoryBattleBanner();
  else if(activeHuntRequest.source==='prologue_part2')prologuePart2BattleBanner();
  else if(typeof startTutorialFeatureGuide==='function')startTutorialFeatureGuide('threeWay',TUTORIAL_THREE_WAY_FLOW_ID);
}

function createExistingMultiEnemy() {
  const entry = createMultiEnemy(enemy, 'enemy_a');
  entry.level = activeHuntRequest?.enemyLevel || entry.level;
  entry.maxHp = enemyMaxHp();
  entry.hp = Math.max(0, eHp);
  entry.alive=entry.hp>0;
  entry.attack = eAtk;
  entry.guard = eGuard;
  entry.status = eStatus;
  entry.poisonTurns = ePoisonTurns;
  entry.poisonSourceIsPlayer = eStatus === 'poison' && ePoisonTurns > 0;
  entry.paralysisTurns = eParalysisTurns;
  entry.confusionTurns = eConfusionTurns;
  entry.sleepTurns = eSleepTurns;
  entry.freezeTurns = eFreezeTurns;
  entry.flareCharge = eFlareCharge;
  entry.aquaShield = eAquaShield;
  return entry;
}

function triggerInvasionIfDue() {
  if (multiBattle?.active || activeHuntRequest?.battleMode !== 'invasion_pending') return false;
  if (battleTurnCount < Number(activeHuntRequest.invasionTurn || 0) && !(activeHuntRequest.source==='prologue_part2'&&eHp<=0)) return false;
  const invader = by(activeHuntRequest.invasionEnemyId);
  if (!invader || (eHp <= 0 && activeHuntRequest.source!=='prologue_part2') || pHp <= 0) return false;
  ensureMultiBattleDom();
  multiBattle = {
    active:true, finished:false, pendingMoveIndex:null, invasion:true,
    enemies:[createExistingMultiEnemy(), createMultiEnemy(invader, 'enemy_b')],
    contractAttempts:Object.create(null)
  };
  moveKokoroLinkEnemyTarget(singleEnemyKokoroLinkKey(),'enemy_a');
  if(typeof traitMoveEnemyTarget==='function')traitMoveEnemyTarget('single','enemy_a');
  activeHuntRequest.battleMode = 'invasion_active';
  pendingMultiBattleContractId = null;
  setMultiBattleLayout(true);
  document.getElementById('singleEnemyBox').classList.add('hidden');
  document.getElementById('multiEnemyGrid').classList.remove('hidden');
  document.getElementById('multiTargetSelect').classList.add('hidden');
  document.getElementById('multiContractPanel').classList.add('hidden');
  setupMultiBattle();
  if(typeof renewalBanner==='function')renewalBanner('乱入！','invasion');
  appendMultiLog(`不穏な気配の正体は<b>${invader.name}</b>だった！<br>乱入した${invader.name}は周囲を警戒している。次のターンから行動する！`);
  busy = false;
  if(activeHuntRequest.source==='prologue_part2')prologuePart2InvasionStarted();
  else if(typeof startTutorialFeatureGuide==='function')startTutorialFeatureGuide('invasion',TUTORIAL_INVASION_FLOW_ID);
  if(typeof renderBattleInputState==='function')renderBattleInputState();
  return true;
}

function setupMultiBattle() {
  setupBattle();
  document.getElementById('singleEnemyBox').classList.add('hidden');
  document.getElementById('multiEnemyGrid').classList.remove('hidden');
  const request = activeHuntRequest;
  document.getElementById('battleMapBanner').innerHTML =
    `<div class="panel"><img class="map-img" src="${battleMapImage(selectedMap)}" alt="${selectedMap.name}"><h2>${selectedMap.name}</h2>`+
    `<div class="battle-hunt-summary"><span class="hunt-difficulty difficulty-${request.difficultyId}">${request.difficultyLabel}</span><span>${multiBattle?.invasion?'乱入戦':'三つ巴'}</span><span>${multiBattle.enemies.map((entry,index)=>`敵${index===0?'A':'B'} Lv.${entry.level}`).join(' / ')}</span><span>報酬：2体分</span></div>`+
    `<details class="battle-hunt-conditions"><summary>条件</summary>${huntConditionsHtml(request, true)}</details></div>`;
  renderSkillButtons();
  updateMultiBattleView();
}

function aliveMultiEnemies() { return multiBattle?.enemies?.filter(entry => entry.alive && entry.hp > 0) || []; }
function multiEnemy(id) { return multiBattle?.enemies?.find(entry => entry.id === id) || null; }
function multiStatusHtml(entry) { return statusHtml(entry.status,entry.poisonTurns,entry.paralysisTurns,entry.confusionTurns,entry.sleepTurns,entry.flareCharge,entry.aquaShield,entry.freezeTurns)+kokoroLinkEnemyChips(entry.id); }
function multiEnemyKokoroLinkSpeed(entry){return enemyKokoroLinkSpeed(entry.mon,entry.id,entry.level);}
function multiStatChangeHtml(entry) {
  const changes=[];
  if(entry.attack>1)changes.push('攻撃↑');
  if(entry.attack<1)changes.push('攻撃↓');
  if(entry.guard)changes.push('防御中');
  if(entry.flareCharge)changes.push('攻撃強化');
  if(entry.aquaShield)changes.push('水の盾');
  return changes.length?changes.map(text=>`<span>${text}</span>`).join(''):'<span>変化なし</span>';
}

function updateMultiBattleView() {
  if (!multiBattle?.active) return;
  pHp = Math.max(0,pHp);
  const pm=playerMaxHp(), lv=activeInstance?.level||1, xp=activeInstance?.exp||0, nd=needExp(lv);
  document.getElementById('pInfo').innerHTML=`Lv.${lv} ${typesHtml(player.types)} / 素早さ:${Math.round(typeof traitPlayerSpeed==='function'?traitPlayerSpeed(monSpd(player,activeInstance)):monSpd(player,activeInstance))}`;
  const pp=pHp/pm*100, pBar=document.getElementById('pHpBar'); pBar.style.width=pp+'%'; pBar.className='hp'+(pp<=20?' hp-danger':pp<=50?' hp-warn':'');document.getElementById('pHpTrail').style.width=pp+'%';
  document.getElementById('pHpText').textContent=`${pHp} / ${pm}`; document.getElementById('pExpBar').style.width=(isMaxLevel(lv)?100:xp/nd*100)+'%'; document.getElementById('pExpText').textContent=isMaxLevel(lv)?'EXP MAX':`EXP ${xp} / ${nd}`;
  const cardsHtml=multiBattle.enemies.map((entry,index)=>{
    const pct=Math.max(0,entry.hp)/entry.maxHp*100;
    const linkTargeting=Boolean(pendingKokoroLinkStatusSourceUid);
    const targetable=(multiBattle.pendingMoveIndex!==null||linkTargeting)&&entry.alive;
    const enemyLabel = index === 0 ? '敵A' : '敵B';
    const cardLabel=linkTargeting&&entry.alive?`${entry.mon.name}へリンク能力を発動する`:targetable?`${entry.mon.name}を攻撃対象にする`:`${entry.mon.name}の詳細を開く`;
    return `<article id="${entry.id}Card" class="box multi-enemy-card ${targetable?'is-targetable':''} ${entry.alive?'':'is-defeated'}" role="button" tabindex="0" aria-label="${cardLabel}" aria-expanded="${entry.detailsOpen?'true':'false'}" onclick="handleMultiEnemyCard('${entry.id}')" onkeydown="handleMultiEnemyCardKey(event,'${entry.id}')">`+
      `<div class="multi-enemy-label">${enemyLabel}</div>`+
      `<div class="multi-enemy-visual" id="${entry.id}Vis">${battleFieldVisual(entry.mon)}</div>`+
      `<div class="multi-enemy-copy"><div class="multi-enemy-heading"><div><span class="battle-side-label">${enemyLabel} ANIMA</span><h2>${entry.mon.name}</h2></div>${targetable?`<span class="multi-target-cue">${linkTargeting?'リンク対象':'照準中'}</span>`:''}</div>`+
      `<div id="${entry.id}Status" class="battle-status" aria-label="${enemyLabel}の有効状態"></div>`+
      `<div class="multi-enemy-hp"><div class="battle-hp-line"><strong>HP</strong><span>${Math.max(0,entry.hp)} / ${entry.maxHp}</span></div><div class="bar"><div class="hp-trail" style="width:${pct}%" aria-hidden="true"></div><div class="hp${pct<=20?' hp-danger':pct<=50?' hp-warn':''}" style="width:${pct}%"></div></div></div>`+
      `<p class="multi-warning">${linkTargeting&&entry.alive?'タップしてリンク能力を発動':targetable?'タップして攻撃':entry.alive?'タップで詳細':['map_story','prologue_part2'].includes(activeHuntRequest?.source)?'その場を離れた':'撃破済み'}</p>`+
      `${entry.detailsOpen?`<div class="multi-enemy-details"><span>Lv.${entry.level}</span><span>${typesHtml(entry.mon.types)}</span><span>素早さ ${multiEnemyKokoroLinkSpeed(entry)}</span><small>もう一方の敵とプレイヤーの両方を攻撃対象にする。</small></div>`:''}</div></article>`;
  }).join('');
  if(typeof renderMultiBattleCards==='function')renderMultiBattleCards(cardsHtml);else document.getElementById('multiEnemyGrid').innerHTML=cardsHtml;
  if(typeof refreshBattleFeedback==='function')refreshBattleFeedback();
  if(typeof battleTempo!=='undefined')battleTempo.restore();
}
function handleMultiTargetKey(event,targetId){if(event.key!=='Enter'&&event.key!==' ')return;event.preventDefault();startMultiBattleTurn(targetId);}
function handleMultiEnemyCard(targetId){
  const entry=multiEnemy(targetId);if(!entry||busy)return;
  if(pendingKokoroLinkStatusSourceUid&&entry.alive){selectKokoroLinkStatusTarget(targetId);return;}
  const action=multiEnemyCardAction(entry,multiBattle?.pendingMoveIndex);
  if(action==='target'){startMultiBattleTurn(targetId);return;}
  if(action!=='details')return;
  if(typeof renewalSelectTarget==='function'){renewalSelectTarget(targetId);return;}
  entry.detailsOpen=!entry.detailsOpen;updateMultiBattleView();
}
function handleMultiEnemyCardKey(event,targetId){if(event.key!=='Enter'&&event.key!==' ')return;event.preventDefault();handleMultiEnemyCard(targetId);}

function chooseMultiBattleTarget(moveIndex) {
  if (busy || !multiBattle?.active || multiBattle.finished) return;
  if(pendingKokoroLinkStatusSourceUid)cancelKokoroLinkStatusTarget();
  const living=aliveMultiEnemies();
  if (!living.length) return;
  if(typeof renewalTarget==='function'){multiBattle.pendingMoveIndex=moveIndex;startMultiBattleTurn(renewalTarget().id);return;}
  multiBattle.enemies.forEach(entry=>{entry.detailsOpen=false;});
  multiBattle.pendingMoveIndex=moveIndex;
  const picker=document.getElementById('multiTargetSelect');
  const chosenMove=getEquippedMovesForInstance(activeInstance)[moveIndex]||['通常攻撃',24,'normal'];
  const selectionText=typeof battleUiEscape==='function'?`選択中：${battleUiEscape(chosenMove[0])} / 効果の対象：${battleUiMoveTarget(chosenMove)}。${battleUiMoveTarget(chosenMove)==='自分'?'敵の選択にかかわらず自分へ発動します。':''}`:'';
  picker.innerHTML=`<p><b>攻撃対象を選択</b><span>${selectionText}</span><span>敵A・敵Bの名前とHPを確認して選択</span></p>${living.map(entry=>`<button onclick="startMultiBattleTurn('${entry.id}')">${entry.id==='enemy_a'?'敵A':'敵B'}：${entry.mon.name}（HP ${entry.hp} / ${entry.maxHp}）を狙う</button>`).join('')}<button onclick="battleUiBack()" class="secondary-button">やめる</button>`;
  picker.classList.remove('hidden');
  updateMultiBattleView();
}
function cancelMultiBattleTarget(){ if(!multiBattle)return; multiBattle.pendingMoveIndex=null; document.getElementById('multiTargetSelect').classList.add('hidden'); updateMultiBattleView(); }

function startMultiBattleTurn(targetId) {
  if (busy || multiBattle?.pendingMoveIndex===null || multiBattle?.pendingMoveIndex===undefined) return;
  if(typeof battleUiCanAct==='function'&&!battleUiCanAct())return;
  const selected=multiEnemy(targetId);
  if(!selected?.alive||selected.hp<=0){chooseMultiBattleTarget(multiBattle.pendingMoveIndex);return;}
  const moveIndex=multiBattle.pendingMoveIndex; multiBattle.pendingMoveIndex=null;
  document.getElementById('multiTargetSelect').classList.add('hidden'); busy=true;if(typeof renderBattleInputState==='function')renderBattleInputState(); startBattleTurn();
  const prioritized=typeof consumeKokoroLinkActionPriority==='function'&&consumeKokoroLinkActionPriority(activeInstance);
  const actions=[{kind:'player',speed:prioritized?Infinity:(typeof traitPlayerSpeed==='function'?traitPlayerSpeed(monSpd(player,activeInstance)):monSpd(player,activeInstance)),targetId,move:getEquippedMovesForInstance(activeInstance)[moveIndex]||['通常攻撃',24,'normal']}];
  aliveMultiEnemies().forEach(actor=>{const delayed=consumeKokoroLinkEnemyActionDelay(actor.id),enemyAction=nextEnemyMoveWithKokoroLinkForesight(actor.id,actor.mon);actions.push({kind:'enemy',actorId:actor.id,speed:delayed?-Infinity:multiEnemyKokoroLinkSpeed(actor),move:enemyAction.move});});
  actions.sort((a,b)=>b.speed-a.speed || combatRandom()-.5);
  runMultiActions(actions,0);
}

async function runMultiActions(actions,index) {
  if(index===0){
    actions.storyToken=typeof mapStoryBattleToken==='function'?mapStoryBattleToken():null;
    actions.playerUid=activeInstance?.uid;
  }
  if(typeof mapStoryTokenValid==='function'&&!mapStoryTokenValid(actions.storyToken))return;
  if (!multiBattle?.active || multiBattle.finished) return;
  if (index>=actions.length) { return finishMultiBattleTurn(); }
  const action=actions[index];
  const participates=action.kind==='player'?pHp>0&&activeInstance?.uid===actions.playerUid:multiEnemy(action.actorId)?.alive;
  if(!participates)return runMultiActions(actions,index+1);
  const scene=typeof battleTempo!=='undefined'&&battleTempo.begin(action.kind==='player'?'ally':'enemy');
  if (action.kind==='player') {
    // A reserve that replaces a fainted member did not choose this action.
    // Match single battles: do not let it execute the previous member's skill.
    let canAct=pHp>0 && activeInstance?.uid===actions.playerUid;
    if(canAct && typeof beginBattleAction==='function')beginBattleAction(player,action.move,true);
    if(canAct){const frozen=consumeBattleFreeze(tacticalCombatant(true));if(frozen){appendMultiLog(frozen);canAct=false;}}
    if (canAct && pSleepTurns>0) { pSleepTurns--; appendMultiLog(`${player.name}は眠っていて動けない！`); canAct=false; }
    if (canAct && pParalysisTurns>0) { pParalysisTurns--; if(combatRandom()<.30){appendMultiLog(`${player.name}は体がしびれて動けない！`);canAct=false;} }
    if (canAct && pConfusionTurns>0) {
      pConfusionTurns--;
      const roll=combatRandom();
      if(roll>=.50&&roll<.75){appendMultiLog(`${player.name}はこんらんして動けない！`);canAct=false;}
      if(roll>=.75){
        const raw=confusionSelfDamage(player,activeInstance?.level,pAtk*playerAttackInstanceMultiplier(),playerLinkDefenseMultiplier(true)),barrier=resolvePlayerIncomingDamage(raw),dmg=barrier.hpDamage,defense=kokoroLinkDefenseMessage(barrier);
        const before=pHp;
        pHp=Math.max(0,pHp-dmg);
        if(dmg>0&&typeof battleHpResult==='function')battleHpResult('pVis',before,pHp,{label:BATTLE_STATUS_CHIP_NAMES.confusion});
        if(partyBattle[activePartyIdx])partyBattle[activePartyIdx].hp=pHp;
        appendMultiLog(`${player.name}はこんらんして自分に${dmg}ダメージ！${defense?`<br>${defense}`:''}`);
        canAct=false;
      }
    }
    if(canAct){
      const resolvedTargetId=resolveLivingMultiTargetId(multiBattle.enemies,action.targetId);
      const target=multiEnemy(resolvedTargetId);
      if (target) await performMultiAttack({kind:'player'},target,action.move);
    }
  } else {
    const actor=multiEnemy(action.actorId);
    if(actor?.alive){
      const targets=[{kind:'player',id:'player'},...aliveMultiEnemies().filter(entry=>entry.id!==actor.id).map(entry=>({kind:'enemy',id:entry.id}))];
      const targetDescriptor=targets[Math.floor(combatRandom()*targets.length)];
      const target=targetDescriptor?.kind==='enemy' ? multiEnemy(targetDescriptor.id) : targetDescriptor;
      if (target) await performMultiAttack(actor,target,action.move);
    }
  }
  if(typeof mapStoryTokenValid==='function'&&!mapStoryTokenValid(actions.storyToken))return;
  if(scene){
    if(!await battleTempo.finish(scene))return;
  }else await battleMotionDelay(action.kind==='player'?450:300);
  if(typeof mapStoryTokenValid==='function'&&!mapStoryTokenValid(actions.storyToken))return;
  // Match single battles: enemy annihilation wins before a forced party switch.
  if (!aliveMultiEnemies().length) { winMultiBattle(); return; }
  if (pHp<=0 && !(await switchPartyMember())) return;
  return runMultiActions(actions,index+1);
}

async function performMultiAttack(actor,target,move) {
  if(typeof runTraitAttack!=='function')return performMultiAttackBase(actor,target,move);
  const actorIsPlayer=actor.kind==='player';
  return runTraitAttack(effectiveMove=>performMultiAttackBase(actor,target,effectiveMove),move,actorIsPlayer,actorIsPlayer?null:actor,target);
}
// Enemies consume turn restrictions before announcing a target or playing a move.
function multiEnemyActionBlocked(actor,mon){
  const frozen=consumeBattleFreeze(tacticalCombatant(false,actor));
  if(frozen){
    appendMultiLog(frozen);
    return true;
  }
  if(actor.sleepTurns>0){
    actor.sleepTurns--;
    appendMultiLog(`${mon.name}は眠っていて動けない！`);
    return true;
  }
  if(actor.paralysisTurns>0){
    actor.paralysisTurns--;
    if(combatRandom()<.30){
      appendMultiLog(`${mon.name}は体がしびれて動けない！`);
      return true;
    }
  }
  if(!(actor.confusionTurns>0))return false;
  actor.confusionTurns--;
  const roll=combatRandom();
  if(!(roll>=.50))return false;
  if(roll<.75){
    appendMultiLog(`${mon.name}はこんらんして動けない！`);
    return true;
  }
  const multiplier=actor.attackMultiplier??huntDifficulty(activeHuntRequest?.difficultyId).attackMultiplier;
  const dmg=confusionSelfDamage(mon,actor.level,actor.attack*multiplier*enemyKokoroLinkAttackMultiplier(actor.id));
  const before=actor.hp;
  actor.hp=Math.max(0,actor.hp-dmg);
  if(dmg>0&&typeof battleHpResult==='function')battleHpResult(`${actor.id}Vis`,before,actor.hp,{label:BATTLE_STATUS_CHIP_NAMES.confusion});
  appendMultiLog(`${mon.name}はこんらんして自分に${dmg}ダメージ！`);
  if(actor.hp<=0){
    actor.alive=false;
    actor.defeatedByPlayer=false;
  }
  return true;
}
function announceMultiTarget(actor,target,move){
  if(typeof battleFeedback==='undefined')return;
  const [name,power,,effect]=move;
  const label=entry=>entry.kind==='player'?`味方・${player.name}`:`敵${multiBattle.enemies.indexOf(entry)===0?'A':'B'}・${entry.mon.name}`;
  const tactical=tacticalSkillProfile(move);
  const selfEffect=['guard','heal','aqua_shield'].includes(effect)||(effect==='buff'&&power<=0)||
    (effect==='tactical'&&power<=0&&!tactical?.debuff&&!tactical?.dispel);
  battleFeedback.action=`${label(actor)} → ${label(selfEffect?actor:target)}：「${name}」`;
  battleHistoryEntry(battleFeedback.action,'target');
  renderBattleInputState();
}
// Keep the existing redraw schedule. Buffs, debuffs and shields only update the log.
function resolveMultiSupport(actor,target,move,sourceId,a,d){
  const [name,power,,effect,effectChance]=move;
  const actorIsPlayer=actor.kind==='player', defenderIsPlayer=target.kind==='player';
  if(effect==='tactical'&&power<=0){
    appendMultiLog(`${a.name}の「${name}」！<br>${resolveTacticalSkillEffects(move,actorIsPlayer,actorIsPlayer?null:actor,target)}`);
  }else if(effect==='guard'){
    if(actorIsPlayer)pGuard=true;else actor.guard=true;
    appendMultiLog(`${a.name}は身を守った！`);
  }else if(effect==='heal'){
    const baseHealing=normalBattleHealing(actorIsPlayer ? playerMaxHp() : actor.maxHp);
    const amount=typeof traitHealing==='function'?traitHealing(baseHealing,actorIsPlayer):baseHealing;
    const before=actorIsPlayer?pHp:actor.hp;
    if(actorIsPlayer)pHp=Math.min(playerMaxHp(),pHp+amount);
    else actor.hp=Math.min(actor.maxHp,actor.hp+amount);
    const healed=(actorIsPlayer?pHp:actor.hp)-before;
    if(typeof battleHpResult==='function')battleHpResult(sourceId,before,actorIsPlayer?pHp:actor.hp,{label:'回復'});
    appendMultiLog(`${a.name}はHPを${healed}回復した！`);
  }else if(effect==='buff'&&power<=0){
    const before=actorIsPlayer?pAtk:actor.attack;
    if(actorIsPlayer)pAtk=Math.min(1.6,pAtk+.25);else actor.attack=Math.min(1.6,actor.attack+.25);
    if(typeof gameAudioAttackChanged==='function')gameAudioAttackChanged(before,actorIsPlayer?pAtk:actor.attack,false);
    appendMultiLog(`${a.name}の攻撃力が上がった！`);
    return true;
  }else if(effect==='debuff'&&power<=0){
    const before=defenderIsPlayer?pAtk:target.attack;
    if(defenderIsPlayer)pAtk=Math.max(.65,pAtk-.2);else target.attack=Math.max(.65,target.attack-.2);
    if(typeof gameAudioAttackChanged==='function')gameAudioAttackChanged(before,defenderIsPlayer?pAtk:target.attack,false);
    appendMultiLog(`${d.name}の攻撃力が下がった！`);
    return true;
  }else if(effect==='aqua_shield'){
    if(actorIsPlayer)pAquaShield=true;else actor.aquaShield=true;
    appendMultiLog(`${a.name}は水の盾を展開した！`);
    return true;
  }else if(effect==='sleep'&&power<=0){
    const chance=actorIsPlayer?playerKokoroLinkChance(effectChance??.7):{chance:effectChance??.7,boosted:false};
    const boostMsg=chance.boosted?'<br>星運上昇で成功率アップ！':'';
    if(combatRandom()<chance.chance&&tacticalCombatant(defenderIsPlayer,defenderIsPlayer?null:target).freeze<=0){
      let applied=true;
      if(!defenderIsPlayer)target.sleepTurns=2;
      else if(typeof traitReceiveStatus==='function')applied=traitReceiveStatus('sleep',()=>{pSleepTurns=2;},actor);
      else pSleepTurns=2;
      if(applied)appendMultiLog(`${a.name}の「${name}」！${boostMsg}<br>${d.name}はねむり状態になった！`);
    }else appendMultiLog(`${a.name}の「${name}」！${boostMsg} しかし効かなかった！`);
  }else return false;
  updateMultiBattleView();
  return true;
}
async function performMultiAttackBase(actor,target,move) {
  const storyToken=typeof mapStoryBattleToken==='function'?mapStoryBattleToken():null;
  const actorIsPlayer=actor.kind==='player'; const defenderIsPlayer=target.kind==='player';
  const a=actorIsPlayer?player:actor.mon; const d=defenderIsPlayer?player:target.mon;
  const [name,power,type,effect,effectChance]=move; let msg='';
  if(typeof beginBattleAction==='function'&&!actorIsPlayer)beginBattleAction(a,move,false);
  if(!actorIsPlayer&&multiEnemyActionBlocked(actor,a))return;
  announceMultiTarget(actor,target,move);
  const adoptedMove=skill110BattleMove(move);
  if(adoptedMove)return performSkill110Attack(adoptedMove,actorIsPlayer,actorIsPlayer?null:actor,target);
  const sourceId=actorIsPlayer?'pVis':`${actor.id}Vis`,impactTargetId=defenderIsPlayer?'pVis':`${target.id}Vis`;
  const supportTargetId=legacySupportTarget(move,sourceId,impactTargetId);
  const supportAnimated=power<=0&&typeof playBattleSkillMotion==='function'?await playBattleSkillMotion(sourceId,supportTargetId,move,{untilImpact:true}):false;
  if(typeof mapStoryTokenValid==='function'&&!mapStoryTokenValid(storyToken))return {animated:false};
  const targetEntry=defenderIsPlayer?null:target;
  if(resolveMultiSupport(actor,target,move,sourceId,a,d)){
    return typeof finishBattleSkillMotion==='function'?await finishBattleSkillMotion(supportAnimated):{animated:supportAnimated};
  }
  const animated=power>0&&typeof playBattleSkillMotion==='function'?await playBattleSkillMotion(sourceId,impactTargetId,move,{untilImpact:true}):false;
  if(typeof mapStoryTokenValid==='function'&&!mapStoryTokenValid(storyToken))return {animated:false};
  if(!actorIsPlayer&&power>0&&enemyKokoroLinkMisses(actor.id)){
    if(typeof gameAudioPlay==='function')gameAudioPlay('miss');
    appendMultiLog(`${a.name}の「${name}」！<br>目くらましで攻撃は外れた！`);return typeof finishBattleSkillMotion==='function'?await finishBattleSkillMotion(animated):{animated};}
  const atk=(actorIsPlayer?pAtk*playerAttackInstanceMultiplier():actor.attack*enemyKokoroLinkAttackMultiplier(actor.id))*(actor.flareCharge||actorIsPlayer&&pFlareCharge?1.2:1);
  const resolvedPower=tacticalSkillPower(move,actorIsPlayer,actorIsPlayer?null:actor,target);
  const powerBoost=actorIsPlayer&&typeof kokoroLinkMovePowerMultiplierFor==='function'?kokoroLinkMovePowerMultiplierFor(activeInstance,resolvedPower):{multiplier:1,boosted:false};
  const penetration=actorIsPlayer&&typeof consumeKokoroLinkPenetration==='function'?consumeKokoroLinkPenetration(activeInstance,power):{rate:0,penetrated:false};
  const effectivePower=resolvedPower*powerBoost.multiplier;
  const guard=defenderIsPlayer?pGuard:targetEntry.guard, shield=defenderIsPlayer?pAquaShield:targetEntry.aquaShield;
  const r=typeEff(type,d.types), difficulty=actorIsPlayer?1:(actor.attackMultiplier??huntDifficulty(activeHuntRequest?.difficultyId).attackMultiplier), map=power>0?huntMapAttackMultiplier(moveTypes(move)):1;
  const effectiveType=kokoroLinkPenetratedMultiplier(r,penetration.rate),attackDefense={};
  const actorLevel=actorIsPlayer?activeInstance?.level:actor.level;
  const targetLevel=defenderIsPlayer?activeInstance?.level:targetEntry.level;
  const statMultiplier=battleStatDamageMultiplier(a,actorLevel,d,targetLevel,playerLinkDefenseMultiplier(defenderIsPlayer))*(typeof traitDamageMultiplier==='function'?traitDamageMultiplier(actorIsPlayer,move,actorIsPlayer?null:actor,target):1);
  const rawDamage=(effectivePower*atk*effectiveType+combatRandom()*9)*difficulty*map*statMultiplier;
  const linkBarrier=legacyAttackDefense(rawDamage,defenderIsPlayer,guard,shield,penetration.rate,attackDefense);
  const damage=linkBarrier.hpDamage;
  const defenderHpBefore=defenderIsPlayer?pHp:targetEntry.hp;
  if(defenderIsPlayer){pHp=Math.max(0,pHp-damage);pGuard=false;pAquaShield=false;if(partyBattle[activePartyIdx])partyBattle[activePartyIdx].hp=pHp;}
  else{targetEntry.hp=Math.max(0,targetEntry.hp-damage);targetEntry.guard=false;targetEntry.aquaShield=false;}
  if(typeof gameAudioMoveImpact==='function')gameAudioMoveImpact(move,defenderHpBefore-(defenderIsPlayer?pHp:targetEntry.hp),r,{
    sourceId,guarded:guard,charged:actor.flareCharge||(actorIsPlayer&&pFlareCharge),evaded:linkBarrier.evaded
  });
  if(typeof battleHpResult==='function')battleHpResult(impactTargetId,defenderHpBefore,defenderIsPlayer?pHp:targetEntry.hp,{label:linkBarrier.evaded?'回避':`被弾${guard?'・防御':''}${shield?'・水の盾':''}`,damage,barrier:linkBarrier.absorbed,reduced:linkBarrier.reduced,effectiveness:r,types:moveTypes(move),power,impact:true});
  else if(typeof playBattleImpact==='function')playBattleImpact(impactTargetId,damage,r,moveTypes(move),power);
  msg=`${a.name}の「${name}」！ ${d.name}に<b>${damage}</b>ダメージ！`;
  msg+=thawBattleFreeze(tacticalCombatant(defenderIsPlayer,defenderIsPlayer?null:targetEntry),move,!linkBarrier.evaded);
  const defenseMsg=kokoroLinkDefenseMessage(linkBarrier);if(defenseMsg)msg+=`<br>${defenseMsg}`;
  if(powerBoost.boosted)msg+='<br>竜威増幅で技威力アップ！';
  if(penetration.penetrated)msg+='<br>竜牙貫通で耐性・軽減を20%分貫通！';
  if(r>1)msg+='<br>効果はバツグン！';if(r<1)msg+='<br>効果はいまひとつ……';if(map>1)msg+='<br>マップ属性強化！（×1.2）';
  if(effect==='drain'){const before=actorIsPlayer?pHp:actor.hp;const baseHeal=adjustedBattleHealing(Math.floor(damage/2)),heal=typeof traitHealing==='function'?traitHealing(baseHeal,actorIsPlayer):baseHeal;if(actorIsPlayer)pHp=Math.min(playerMaxHp(),pHp+heal);else actor.hp=Math.min(actor.maxHp,actor.hp+heal);const healed=(actorIsPlayer?pHp:actor.hp)-before;if(typeof battleHpResult==='function')battleHpResult(sourceId,before,actorIsPlayer?pHp:actor.hp,{label:'吸収'});msg+=`<br>HPを${healed}吸収した！`;}
  if(actorIsPlayer){const linkHeal=applyPlayerKokoroLinkLifeSteal(Math.min(damage,Math.max(0,defenderHpBefore)));if(linkHeal)msg+=`<br>${linkHeal}`;}
  if(effect==='repeat_attack'&&(defenderIsPlayer?pHp:targetEntry.hp)>0){
    const chance=actorIsPlayer?playerKokoroLinkChance(effectChance??.3):{chance:effectChance??.3,boosted:false};
    if(chance.boosted)msg+='<br>星運上昇で成功率アップ！';
    if(combatRandom()<chance.chance){
    if(typeof finishBattleSkillMotion==='function')await finishBattleSkillMotion(animated);
    if(typeof playBattleSkillMotion==='function')await playBattleSkillMotion(sourceId,impactTargetId,move,{untilImpact:true});
    const rawSecond=(effectivePower*atk*effectiveType+combatRandom()*9)*difficulty*map*statMultiplier;
    const secondBarrier=legacyAttackDefense(rawSecond,defenderIsPlayer,guard,shield,penetration.rate,attackDefense);
    const second=secondBarrier.hpDamage;const secondHpBefore=defenderIsPlayer?pHp:targetEntry.hp;
    if(defenderIsPlayer){pHp=Math.max(0,pHp-second);if(partyBattle[activePartyIdx])partyBattle[activePartyIdx].hp=pHp;}else targetEntry.hp=Math.max(0,targetEntry.hp-second);
    if(!secondBarrier.evaded&&typeof gameAudioMoveImpact==='function')gameAudioMoveImpact(move,secondHpBefore-(defenderIsPlayer?pHp:targetEntry.hp),r,{sourceId,guarded:guard});
    if(typeof battleHpResult==='function')battleHpResult(impactTargetId,secondHpBefore,defenderIsPlayer?pHp:targetEntry.hp,{label:'追加攻撃',damage:second,barrier:secondBarrier.absorbed,reduced:secondBarrier.reduced,effectiveness:r,types:moveTypes(move),power,impact:true});
    msg+=`<br>電撃が連鎖した！ 追加で<b>${second}</b>ダメージ！`;
    const secondDefense=kokoroLinkDefenseMessage(secondBarrier);if(secondDefense)msg+=`<br>${secondDefense}`;
    }
  }
  // Apply legacy attack modifiers once, after the normal damage path.
  if(effect==='buff'){
    const before=actorIsPlayer?pAtk:actor.attack;
    if(actorIsPlayer)pAtk=Math.min(1.6,pAtk+.25);else actor.attack=Math.min(1.6,actor.attack+.25);
    if(typeof gameAudioAttackChanged==='function')gameAudioAttackChanged(before,actorIsPlayer?pAtk:actor.attack,true);
    msg+=`<br>${a.name}の攻撃力が上がった！`;
  }
  if(effect==='debuff'){
    const before=defenderIsPlayer?pAtk:targetEntry.attack;
    if(defenderIsPlayer)pAtk=Math.max(.65,pAtk-.2);else targetEntry.attack=Math.max(.65,targetEntry.attack-.2);
    if(typeof gameAudioAttackChanged==='function')gameAudioAttackChanged(before,defenderIsPlayer?pAtk:targetEntry.attack,true);
    msg+=`<br>${d.name}の攻撃力が下がった！`;
  }
  if(effect==='recoil'||effect==='alchemy_recoil'){
    const recoil=effect==='recoil'?normalRecoilDamage(actorIsPlayer?playerMaxHp():actor.maxHp):alchemyRecoilDamage(Math.min(damage,Math.max(0,defenderHpBefore))),guarded=actorIsPlayer&&typeof consumeKokoroLinkRecoilGuard==='function'&&consumeKokoroLinkRecoilGuard(activeInstance);
    if(guarded)msg+='<br>炎身不動が反動ダメージを無効化！';else{const before=actorIsPlayer?pHp:actor.hp;if(actorIsPlayer)pHp=Math.max(0,pHp-recoil);else actor.hp=Math.max(0,actor.hp-recoil);if(typeof battleHpResult==='function')battleHpResult(sourceId,before,actorIsPlayer?pHp:actor.hp,{label:'反動',damage:recoil});msg+=`<br>${a.name}は反動で${recoil}ダメージ！`;}
  }
  if(effect==='flare_charge'&&typeof gameAudioPlay==='function')gameAudioPlay('charge',.11,sourceId);
  if(effect==='flare_charge'){if(actorIsPlayer)pFlareCharge=true;else actor.flareCharge=true;}else if(power>0){if(actorIsPlayer)pFlareCharge=false;else actor.flareCharge=false;}
  if(effect==='tactical'){
    const tacticalMessage=resolveTacticalSkillEffects(move,actorIsPlayer,actorIsPlayer?null:actor,target,Math.min(damage,Math.max(0,defenderHpBefore)));
    if(tacticalMessage)msg+=`<br>${tacticalMessage}`;
  }
  if((defenderIsPlayer?pHp:targetEntry.hp)>0){
    if(effect==='poison'){
      const chance=actorIsPlayer?playerKokoroLinkChance(effectChance??.5):{chance:effectChance??.5,boosted:false};if(chance.boosted)msg+='<br>星運上昇で成功率アップ！';if(combatRandom()<chance.chance){
      let applied=true;
      if(defenderIsPlayer){const apply=()=>{pStatus='poison';pPoisonTurns=BATTLE_STATUS_EFFECTS.poison.duration;};if(typeof traitReceiveStatus==='function')applied=traitReceiveStatus('poison',apply,actor);else apply();}else{removeKokoroLinkEnemyEffectCategory(targetEntry.id,'poison');targetEntry.status='poison';targetEntry.poisonTurns=BATTLE_STATUS_EFFECTS.poison.duration;targetEntry.poisonSourceIsPlayer=actorIsPlayer;}
      if(applied)msg+='<br>毒状態になった！';
      }
    }
    if(effect==='paralysis'&&tacticalCombatant(defenderIsPlayer,targetEntry).freeze<=0){const chance=actorIsPlayer?playerKokoroLinkChance(effectChance??.3):{chance:effectChance??.3,boosted:false};if(chance.boosted)msg+='<br>星運上昇で成功率アップ！';if(combatRandom()<chance.chance){let applied=true;if(defenderIsPlayer){if(typeof traitReceiveStatus==='function')applied=traitReceiveStatus('paralysis',()=>{pParalysisTurns=3;},actor);else pParalysisTurns=3;}else targetEntry.paralysisTurns=3;if(applied)msg+='<br>麻痺状態になった！';}}
    if(effect==='confusion'&&tacticalCombatant(defenderIsPlayer,targetEntry).freeze<=0){const chance=actorIsPlayer?playerKokoroLinkChance(effectChance??.6):{chance:effectChance??.6,boosted:false};if(chance.boosted)msg+='<br>星運上昇で成功率アップ！';if(combatRandom()<chance.chance){const turns=2+Math.floor(combatRandom()*2);let applied=true;if(defenderIsPlayer){if(typeof traitReceiveStatus==='function')applied=traitReceiveStatus('confusion',()=>{pConfusionTurns=turns;},actor);else pConfusionTurns=turns;}else targetEntry.confusionTurns=turns;if(applied)msg+='<br>こんらんした！';}}
  }
  appendMultiLog(msg);
  if(!defenderIsPlayer&&targetEntry.hp<=0){targetEntry.alive=false;targetEntry.defeatedByPlayer=actorIsPlayer;appendMultiLog(`${targetEntry.mon.name}は${a.name}に倒された！`);}
  if(!actorIsPlayer&&actor.hp<=0){actor.alive=false;actor.defeatedByPlayer=false;appendMultiLog(`${actor.mon.name}は反動で倒れた！`);}
  updateMultiBattleView();
  if(typeof finishBattleSkillMotion==='function')await finishBattleSkillMotion(animated);
  return {animated};
}

function appendMultiLog(message){if(typeof activeHuntRequest!=='undefined'&&['map_story','prologue_part2'].includes(activeHuntRequest?.source))message=message.replaceAll('に倒された！','の攻撃でその場を離れた！').replaceAll('反動で倒れた！','反動で動きが鈍った！').replaceAll('毒で倒れた！','毒で動きが鈍った！');const el=document.getElementById('log');if(el)el.innerHTML=message;if(typeof captureBattleLog==='function')captureBattleLog();if(typeof refreshBattleFeedback==='function')refreshBattleFeedback();}
async function finishMultiBattleTurn(){
  const scene=typeof battleTempo!=='undefined'&&battleTempo.beginTicks();
  completeBattleTurn();
  const poison=BATTLE_STATUS_EFFECTS.poison;
  if(pStatus==='poison'&&pPoisonTurns>0&&pHp>0){const dmg=Math.max(1,Math.floor(playerMaxHp()*poison.maxHpDamageRate));const before=pHp;pHp=Math.max(0,pHp-dmg);if(typeof battleHpResult==='function')battleHpResult('pVis',before,pHp,{label:'毒',damage:dmg});pPoisonTurns--;appendMultiLog(`${player.name}は毒で${dmg}ダメージ！`);if(!pPoisonTurns)pStatus=null;}
  aliveMultiEnemies().forEach(entry=>{if(entry.status==='poison'&&entry.poisonTurns>0){const dmg=Math.max(1,Math.floor(entry.maxHp*poison.maxHpDamageRate));const before=entry.hp;entry.hp=Math.max(0,entry.hp-dmg);if(typeof battleHpResult==='function')battleHpResult(`${entry.id}Vis`,before,entry.hp,{label:'毒',damage:dmg});entry.poisonTurns--;appendMultiLog(`${entry.mon.name}は毒で${dmg}ダメージ！`);if(!entry.poisonTurns)entry.status=null;if(entry.hp<=0){entry.alive=false;entry.defeatedByPlayer=entry.poisonSourceIsPlayer;appendMultiLog(`${entry.mon.name}は毒で倒れた！`);}}});
  aliveMultiEnemies().forEach(entry=>{const result=tickKokoroLinkEnemyEffects(entry.id,entry.hp,entry.maxHp);entry.hp=result.hp;if(result.damage)appendMultiLog(`${entry.mon.name}はリンク状態異常で${result.damage}ダメージ！`);if(result.expiredLabels.length&&entry.hp>0)appendMultiLog(`${[...new Set(result.expiredLabels)].join('・')}の効果が切れた！`);if(entry.hp<=0){entry.alive=false;entry.defeatedByPlayer=true;appendMultiLog(`${entry.mon.name}はリンク状態異常で倒れた！`);}});
  if(pHp>0){const regenMsg=applyPlayerKokoroLinkRegeneration();if(regenMsg)appendMultiLog(regenMsg);}
  if(typeof traitEndTurn==='function')traitEndTurn();
  updateMultiBattleView();
  if(scene&&!await battleTempo.finish(scene))return;
  // Resolve every end-of-turn effect before testing victory, then party survival.
  if (!aliveMultiEnemies().length) { winMultiBattle(); return; }
  if (pHp<=0 && !(await switchPartyMember())) return;
  busy=false;if(typeof renderBattleInputState==='function')renderBattleInputState();
}

function grantMultiEnemyReward(entry,turnBonus,bless=null){
  if(entry.rewardGranted)return {exp:0,coins:0,message:''};entry.rewardGranted=true;
  const baseExp=entry.mon.expBonus||(35+Math.floor(Math.random()*25)),baseCoins=entry.mon.coinBonus||(8+Math.floor(Math.random()*10));
  const exp=gBlessHuntReward(baseExp,turnBonus,'exp',bless,entry.rewardMultiplier),rawCoins=gBlessHuntReward(baseCoins,turnBonus,'coins',bless,entry.rewardMultiplier),coins=typeof traitCoinReward==='function'?traitCoinReward(rawCoins):rawCoins;save.coins+=coins;let message=`<b>${entry.mon.name}</b>：EXP ${exp}・コイン${coins}枚`;
  if(entry.mon.dropItem&&Math.random()<(typeof traitDropRate==='function'?traitDropRate(Number.isFinite(entry.mon.dropRate)?entry.mon.dropRate:1):(Number.isFinite(entry.mon.dropRate)?entry.mon.dropRate:1))){save.items[entry.mon.dropItem]=(save.items[entry.mon.dropItem]||0)+1;message+=`・${entry.mon.dropItemName||entry.mon.dropItem}入手`;}
  const material=grantAlchemyMaterialReward();if(material)message+=`・${material.name}入手`;
  return {exp,coins,message};
}
function winMultiBattle(){
  if(typeof prologuePart2BattleOutcome==='function'&&prologuePart2BattleOutcome('victory'))return;
  if(typeof mapStoryOutcome==='function'&&mapStoryOutcome('victory'))return;
  if(battleRewardGranted)return;
  settleNormalVictory(true);
}
function prepareMultiVictoryReward(){
  const bless=beginGBlessVictory();
  const turnBonus=huntTurnBonusSucceeded(), rewards=multiBattle.enemies.map(entry=>grantMultiEnemyReward(entry,turnBonus,bless));
  const totalExp=rewards.reduce((sum,r)=>sum+r.exp,0);let msg=`${multiBattle.invasion?'乱入戦':'三つ巴バトル'}に勝利！<br>`+rewards.map(r=>r.message).join('<br>');
  if(hasHuntCondition('swift_clear'))msg+=turnBonus?`<br>${battleTurnCount}ターンで迅速討伐達成！`:`<br>迅速討伐失敗（8ターン以内）`;
  if(!selectedMap?.goldenLand&&grantGoldenLandMapFromHuntWin(activeHuntRequest?.difficultyId))msg+='<br>黄金郷への地図を入手！';
  msg+='<br>'+grantPartyExp(totalExp,{saveNow:false,animate:false});save.history.wins=(save.history.wins||0)+1;save.history.logs=save.history.logs||[];save.history.logs.push(`${multiBattle.enemies.map(e=>e.mon.name).join('・')}との${multiBattle.invasion?'乱入戦':'三つ巴'}に勝利`);if(save.history.logs.length>30)save.history.logs=save.history.logs.slice(-30);if(typeof grantContractorBattleWin==='function')grantContractorBattleWin({difficultyId:activeHuntRequest?.difficultyId||'normal',multi:true,enemies:multiBattle.enemies.map(entry=>entry.mon)});if(typeof progressActiveExpeditions==='function')progressActiveExpeditions(Math.random,{saveNow:false});if(typeof recordWorldMapVictory==='function')recordWorldMapVictory();
  const itemRewards=grantWorldMapVictoryItems(activeHuntRequest);
  if(itemRewards.length)msg+=`<br>${huntVictoryItemsLine(itemRewards)}を入手！`;
  return {message:msg,outcome:{...(bless?{bless}:{}),...(itemRewards.length?{itemRewards}:{}),kind:'victory',title:multiBattle.invasion?'乱入戦を制覇！':'三つ巴を制覇！',exp:totalExp,coins:rewards.reduce((sum,r)=>sum+r.coins,0),note:`${battleTurnCount}ターンで勝利・報酬2体分`}};
}

function renderMultiContractPanel(){
  if(activeHuntRequest?.source==='prologue_part2')return;
  if(typeof renewalContracts==='function'&&renewalContracts())return;
  if(typeof isMapStoryBattle==='function'&&isMapStoryBattle())return;
  const panel=document.getElementById('multiContractPanel');if(!panel||!multiBattle?.finished)return;
  const outcomeActions=document.getElementById('battleOutcomeActions');if(outcomeActions&&panel.parentElement!==outcomeActions)outcomeActions.appendChild(panel);
  const candidates=multiBattle.enemies.filter(entry=>entry.defeatedByPlayer&&isContractableUnit(entry.mon)&&!multiBattle.contractAttempts[entry.id]);
  panel.classList.remove('hidden');panel.innerHTML=`<h3>契約候補</h3>${candidates.length?candidates.map(entry=>`<button onclick="selectMultiBattleContractTarget('${entry.id}')">${entry.mon.name}と契約</button>`).join(''):'<p class="small">契約できる相手はいません（プレイヤーが倒した相手のみ）。</p>'}`;
}
function selectMultiBattleContractTarget(id){if(normalVictoryPending())return;const entry=multiEnemy(id);if(!entry?.defeatedByPlayer||!isContractableUnit(entry.mon)||multiBattle.contractAttempts[id])return;pendingMultiBattleContractId=id;enemy=entry.mon;askUseContractScroll();}
async function useMultiBattleContractScroll(itemId){
  if(activeHuntRequest?.source==='prologue_part2')return false;
  if(normalVictoryPending())return false;
  if(typeof isMapStoryBattle==='function'&&isMapStoryBattle())return false;
  if(postBattleContractBusy||!multiBattle?.active||!multiBattle.finished)return false;
  const battle=multiBattle,entry=multiEnemy(pendingMultiBattleContractId),it=ITEM_BY_ID[itemId]||ITEM_BY_ID.contract_scroll;
  if(!entry?.defeatedByPlayer||!isContractableUnit(entry.mon)||battle.contractAttempts[entry.id])return false;
  if((save.items[itemId]||0)<=0){saveTransactionNotice(`${it.name}を持っていません。`);return false;}
  const snapshot=captureSaveTransaction(),animationStage=postBattleContractStage(entry.mon,itemId,entry),ok=animationStage===3;
  let committed=false;postBattleContractBusy=true;
  try{
    save.items[itemId]--;
    if(ok){addInstance(entry.mon.id);if(typeof grantContractorContractSuccess==='function')grantContractorContractSuccess(entry.mon.id);}
    if(typeof autoPrepareContractCheckpoint==='function')autoPrepareContractCheckpoint(entry.mon,entry.id,ok);
    if(!saveGame())throw new Error('multi_contract_save');
    committed=true;battle.contractAttempts[entry.id]=true;pendingMultiBattleContractId=null;postBattleContractRetry=null;
    busy=true;show('battle');await playContractAnimation({monsterName:entry.mon.name,stage:animationStage});
    if(snapshot.identity!==saveTransactionIdentity()||multiBattle!==battle)return true;
    appendMultiLog(ok?`${it.name}を使い、${entry.mon.name}との契約に成功した！`:`${it.name}を使ったが、${entry.mon.name}との契約には失敗した……`);
    updateItems();renderParty();renderDex();show('battle');renderMultiContractPanel();return true;
  }catch(error){
    if(!committed)rollbackSaveTransaction(snapshot);
    saveTransactionNotice(committed?'契約結果は保存済みです。手持ちと契約書の枚数をご確認ください。':'契約結果を保存できませんでした。契約書は消費していません。');
    console.error('multi-battle contract failed:',error);
    try{show('battle');renderMultiContractPanel();}catch(displayError){console.error(displayError);}
    return committed;
  }finally{postBattleContractBusy=false;busy=false;}
}
function runAwayFromMultiBattle(){if(typeof prologuePart2BattleOutcome==='function'&&prologuePart2BattleOutcome('retreat'))return;
  if(typeof mapStoryOutcome==='function'&&mapStoryOutcome('retreat'))return;const traitReward=typeof settleTraitRetreatReward==='function'?settleTraitRetreatReward():{exp:0,materials:[]};if(!traitReward)return;resetBattleTransientEffects();if(typeof recordWorldMapBattleResult==='function')recordWorldMapBattleResult({saveNow:true,autoEnd:'retreat'});if(typeof resetKokoroLinkBattleState==='function')resetKokoroLinkBattleState();multiBattle.finished=true;multiBattle.active=false;document.getElementById('log').innerHTML=`${multiBattle.invasion?'乱入戦':'三つ巴'}の戦場から逃げきった！`;if(typeof captureBattleLog==='function')captureBattleLog();showBattleOutcome({kind:'retreat',title:'戦場から撤退',...traitReward,note:'パーティーを立て直して再挑戦できる。'});busy=true;if(typeof renderBattleInputState==='function')renderBattleInputState();}
