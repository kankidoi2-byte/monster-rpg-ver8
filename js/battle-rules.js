function combatRandom(){
  if(typeof autoRun!=='undefined'&&autoRun?.phase==='fight'&&autoRun.fightRandom)return autoRun.fightRandom();
  return Math.random();
}
function typeEff(atkTypeOrTypes, defTypes) {
  const attackTypes=normalizeMoveTypes(atkTypeOrTypes);
  const defenseTypes=normalizeMoveTypes(defTypes);
  const multipliers = attackTypes.flatMap(atkType =>
    defenseTypes.map(defType => ADV[atkType]?.[defType] ?? 1)
  );
  return multipliers.length ? Math.max(...multipliers) : 1;
}
// index.html loads multi-battle.js once, in parser order. A second asynchronous
// legacy URL could overwrite the current victory/save hooks after startup.
function alchemyRecoilDamage(actualDamage){
  return Math.max(1, Math.floor(Math.max(0, Number(actualDamage) || 0) * .25));
}
function resolvePlayerIncomingDamage(damage){
  if(typeof absorbKokoroLinkDamage==='function'){const result=absorbKokoroLinkDamage(activeInstance,damage);return typeof traitIncomingDamage==='function'?traitIncomingDamage(result):result;}
  const incoming=Math.max(0,Math.floor(Number(damage)||0));
  const result={incoming,afterReduction:incoming,hpDamage:incoming,absorbed:0,reduced:0,reductionLabel:null,evaded:false,barrierRemaining:0};
  return typeof traitIncomingDamage==='function'?traitIncomingDamage(result):result;
}
function kokoroLinkDefenseMessage(result){
  if(!result)return '';
  const messages=[];
  if(result.evaded)messages.push('風渡りで攻撃を回避！');
  if(result.reduced)messages.push(`${result.reductionLabel||'リンク能力'}が${result.reduced}ダメージを軽減！`);
  if(result.absorbed)messages.push(`ココロ障壁が${result.absorbed}ダメージを防いだ！（残り${result.barrierRemaining}）`);
  return messages.join('<br>');
}
function applyPlayerKokoroLinkRegeneration(){
  if(typeof tickKokoroLinkRegeneration!=='function')return '';
  const result=tickKokoroLinkRegeneration(activeInstance,pHp,playerMaxHp());
  const before=pHp;
  pHp=result.hp;
  if(result.healed&&typeof battleHpResult==='function')battleHpResult('pVis',before,pHp,{label:'再生'});
  if(partyBattle[activePartyIdx])partyBattle[activePartyIdx].hp=pHp;
  return result.healed?`森命再生でHPを${result.healed}回復！（残り${result.remainingTurns}ターン）`:'';
}
function applyPlayerKokoroLinkLifeSteal(actualDamage){
  if(typeof consumeKokoroLinkLifeSteal!=='function')return '';
  const result=consumeKokoroLinkLifeSteal(activeInstance,actualDamage,playerMaxHp());
  if(!result.consumed)return '';
  const before=pHp;
  pHp=Math.min(playerMaxHp(),pHp+result.healing);
  if(partyBattle[activePartyIdx])partyBattle[activePartyIdx].hp=pHp;
  if(typeof battleHpResult==='function')battleHpResult('pVis',before,pHp,{label:'吸収'});
  return `闇命吸収でHPを${pHp-before}回復！`;
}
function playerKokoroLinkChance(baseChance){
  if(typeof kokoroLinkChanceFor!=='function')return {chance:baseChance,boosted:false};
  return kokoroLinkChanceFor(activeInstance,baseChance);
}
function singleEnemyKokoroLinkKey(){return 'single';}
function enemyKokoroLinkAttackMultiplier(targetKey){return typeof kokoroLinkEnemyAttackMultiplierFor==='function'?kokoroLinkEnemyAttackMultiplierFor(targetKey):1;}
function enemyKokoroLinkSpeed(monster,targetKey,level){const base=monSpd(monster,null,level)*(typeof traitEnemySpeedMultiplier==='function'?traitEnemySpeedMultiplier(targetKey):1);const multiplier=typeof kokoroLinkEnemySpeedMultiplierFor==='function'?kokoroLinkEnemySpeedMultiplierFor(targetKey):1;return Math.max(1,Math.round(base*multiplier));}
function enemyKokoroLinkMisses(targetKey,randomFn=combatRandom){const accuracy=typeof kokoroLinkEnemyAccuracyFor==='function'?kokoroLinkEnemyAccuracyFor(targetKey):1;return randomFn()>=accuracy;}
function enemyKokoroLinkStatusHtml(targetKey){
  const parts=[];const status=typeof kokoroLinkEnemyStatusText==='function'?kokoroLinkEnemyStatusText(targetKey):'';const foresight=typeof kokoroLinkForesightTextForTarget==='function'?kokoroLinkForesightTextForTarget(targetKey):'';
  if(status)parts.push(`${status}`);if(foresight)parts.push(foresight);return parts.length?` / ${parts.join('・')}`:'';
}
function applyKokoroLinkControlStatus(result,target){
  const actor=tacticalCombatant(false,target?.kind==='multi'?target.entry:null);
  const kind=result.controlStatus, turns=kind==='freeze'?BATTLE_STATUS_EFFECTS.freeze.duration:Math.max(1,Number(result.durationTurns)||1);
  if(actor.freeze>0 || (kind==='freeze'&&[actor.paralysis,actor.confusion,actor.sleep].some(value=>value>0)))return false;
  actor.paralysis=actor.confusion=actor.sleep=0;
  actor[kind]=turns;
  return true;
}
function consumeBattleFreeze(actor){
  if(actor.freeze<=0)return '';
  actor.freeze--;
  return `${actor.name}は凍って動けない！`;
}
function thawBattleFreeze(actor,move,landed){
  if(!landed||actor.freeze<=0||!moveTypes(move).includes('fire'))return '';
  actor.freeze=0;
  return `<br>${actor.name}の氷が溶けた！`;
}
function playerLinkDefenseMultiplier(defenderIsPlayer){
  return defenderIsPlayer&&typeof kokoroLinkDefenseMultiplierFor==='function'?kokoroLinkDefenseMultiplierFor(activeInstance):1;
}
function applyKokoroLinkStatusAbilityForBattle(link,targetId=null,randomFn=combatRandom){
  if(!link?.statusAbility||typeof attemptKokoroLinkStatusAbility!=='function')return '';
  const multiEntry=multiBattle?.active?multiEnemy(targetId):null;
  const targetMon=multiEntry?.mon||enemy;
  const targetKey=multiEntry?.id||singleEnemyKokoroLinkKey();
  if(!targetMon)return '追加能力の対象が見つからなかった。';
  const result=attemptKokoroLinkStatusAbility(link,{targetKey,bossClass:targetMon.bossClass,immune:targetMon.kokoroLinkStatusImmune===true},randomFn);
  const rate=Math.round((result.successRate||0)*100);
  if(!result.resolved)return '追加能力はすでに判定済みです。';
  if(!result.succeeded)return result.immune?`${targetMon.name}には「${result.label}」が効かなかった！`:`「${result.label}」は不発だった！（成功率${rate}%）`;
  const strongerPoisonActive=result.abilityId==='poison'&&(multiEntry?multiEntry.status==='poison'&&multiEntry.poisonTurns>0:eStatus==='poison'&&ePoisonTurns>0);
  if(result.components?.length&&!strongerPoisonActive)applyKokoroLinkEnemyEffectComponents(targetKey,result.components);
  if(strongerPoisonActive){if(multiEntry)multiEntry.poisonTurns=Math.max(multiEntry.poisonTurns,result.components?.[0]?.durationTurns||2);else ePoisonTurns=Math.max(ePoisonTurns,result.components?.[0]?.durationTurns||2);}
  if(result.controlStatus){
    const applied=applyKokoroLinkControlStatus(result,multiEntry?{kind:'multi',entry:multiEntry}:{kind:'single'});
    if(!applied)return `${targetMon.name}にはすでに行動を止める状態異常がかかっている！`;
    if(result.controlStatus==='freeze')return `${targetMon.name}は凍りついた！（成功率${rate}%）`;
  }
  return `${targetMon.name}に「${result.label}」が発動！（成功率${rate}%）<br>${result.summary}`;
}
function clearPlayerKokoroLinkStatuses(){
  const cleared=[];
  if(pStatus==='poison'||pPoisonTurns>0)cleared.push('毒');if(pParalysisTurns>0)cleared.push('麻痺');if(pConfusionTurns>0)cleared.push('こんらん');if(pSleepTurns>0)cleared.push('ねむり');if(pFreezeTurns>0)cleared.push('凍結');
  pStatus=null;pPoisonTurns=0;pParalysisTurns=0;pConfusionTurns=0;pSleepTurns=0;pFreezeTurns=0;
  return [...new Set(cleared)];
}
function healPlayerByKokoroLink(rate){
  const before=pHp,requested=Math.max(1,Math.floor(playerMaxHp()*(Number(rate)||0))),healing=typeof adjustedBattleHealing==='function'?adjustedBattleHealing(requested):requested;
  pHp=Math.min(playerMaxHp(),pHp+healing);if(partyBattle[activePartyIdx])partyBattle[activePartyIdx].hp=pHp;return pHp-before;
}
function dispelEnemyKokoroLinkBoosts(targetId=null){
  const entry=multiBattle?.active?multiEnemy(targetId):null;const removed=[];
  if(entry){if(entry.attack>1){entry.attack=1;removed.push('攻撃強化');}if(entry.guard){entry.guard=false;removed.push('防御');}if(entry.flareCharge){entry.flareCharge=false;removed.push('フレアチャージ');}if(entry.aquaShield){entry.aquaShield=false;removed.push('水の盾');}}
  else{if(eAtk>1){eAtk=1;removed.push('攻撃強化');}if(eGuard){eGuard=false;removed.push('防御');}if(eFlareCharge){eFlareCharge=false;removed.push('フレアチャージ');}if(eAquaShield){eAquaShield=false;removed.push('水の盾');}}
  return removed;
}
function applyKokoroLinkTacticsAbilityForBattle(link,targetId=null,randomFn=combatRandom){
  const ability=link?.tacticsAbility;if(!ability)return '';
  if(ability.deferred)return `★3リンク能力「${ability.label}」は、戦闘内コスト実装まで保留中です。`;
  if(ability.id==='time_stop'){
    const timedTraits=typeof traitPlayerTimedBuffExtensions==='function'?traitPlayerTimedBuffExtensions(partyBattle):[];
    const result=resolveKokoroLinkTimeStop(link,partyBattle,timedTraits);
    if(!result)return '';
    return result.extended?`「時止め」で味方の強化${result.extended}件を1ターン延長！`:'「時止め」で次に味方にかかる強化を1ターン延長する！';
  }
  if(ability.id==='origin_choice')return `★3リンク能力「${ability.label}」：効果を選択してください。`;
  if(ability.id==='instant_heal'){const healed=healPlayerByKokoroLink(ability.maxHpRate);markKokoroLinkTacticsResolved(link);return `「${ability.label}」でHPを${healed}回復！`;}
  if(ability.id==='cleanse'){const cleared=clearPlayerKokoroLinkStatuses();markKokoroLinkTacticsResolved(link);return cleared.length?`「${ability.label}」で${cleared.join('・')}を解除！`:`「${ability.label}」が発動したが、解除する状態異常はなかった。`;}
  if(ability.id==='dispel'){
    const target=multiBattle?.active?multiEnemy(targetId):null,targetMon=target?.mon||enemy;if(!targetMon)return '強化解除の対象が見つからなかった。';
    const removed=dispelEnemyKokoroLinkBoosts(targetId);markKokoroLinkTacticsResolved(link,{targetKey:target?.id||singleEnemyKokoroLinkKey()});return removed.length?`「${ability.label}」で${targetMon.name}の${removed.join('・')}を解除！`:`「${ability.label}」が発動したが、${targetMon.name}に解除可能な強化はなかった。`;
  }
  if(ability.id==='foresight'){
    const target=multiBattle?.active?multiEnemy(targetId):null,targetMon=target?.mon||enemy,targetKey=target?.id||singleEnemyKokoroLinkKey(),moves=skill110EnemyMoves(targetMon,target?.level||activeHuntRequest?.enemyLevel||1);
    if(!moves.length)return '予知する行動が見つからなかった。';const move=moves[Math.floor(randomFn()*moves.length)]||moves[0];setKokoroLinkForesight(link,targetKey,move);return `「${ability.label}」で${targetMon.name}の次の行動「${move[0]}」を予知！`;
  }
  markKokoroLinkTacticsResolved(link);return `★3リンク能力「${ability.label}」が待機状態になった！<br>${ability.summary}`;
}
function applyKokoroLinkOriginChoiceForBattle(optionId){
  const result=typeof resolveKokoroLinkTacticsChoice==='function'?resolveKokoroLinkTacticsChoice(activeInstance,optionId):{resolved:false};if(!result.resolved)return '原初選択を実行できませんでした。';
  if(optionId==='small_heal'){const healed=healPlayerByKokoroLink(.10);return `原初選択「小回復」でHPを${healed}回復！`;}
  const cleared=clearPlayerKokoroLinkStatuses();return cleared.length?`原初選択「浄化」で${cleared.join('・')}を解除！`:'原初選択「浄化」が発動したが、解除する状態異常はなかった。';
}
const skill110AiHistory=new WeakMap();
function skill110EnemyMoves(monster,level){
  if(monster?.mapStoryFixedMoves)return monster.moves;
  if(!(monster?.moves||[]).some(isSkill110Move))return monster?.moves||[];
  const ids=defaultSkillIdsForMonster(monster,{level:level||1});
  return ids.filter(id=>SKILL_BY_ID[id]?.cost<25).map(skillToMove);
}
function nextEnemyMoveWithKokoroLinkForesight(targetKey,monster,randomFn=combatRandom){
  const entry=typeof multiBattle!=='undefined'&&multiBattle?.active?multiBattle.enemies.find(e=>e.id===targetKey):null;
  const level=entry?.level||activeHuntRequest?.enemyLevel||monster?.level||1;
  const moves=skill110EnemyMoves(monster,level);
  const foretold=typeof consumeKokoroLinkForesightMove==='function'?consumeKokoroLinkForesightMove(targetKey):null;
  if(foretold&&(!moves.some(isSkill110Move)||moves.some(m=>m[8]===foretold[8])))return {move:foretold,foretold:true};
  if(!moves.some(isSkill110Move))return {move:moves[Math.floor(randomFn()*moves.length)]||moves[0]||['通常攻撃',24,'normal'],foretold:false};
  const actor=tacticalCombatant(false,entry),history=skill110AiHistory.get(monster)||{support:0,lastSupport:false};
  const attacks=moves.filter(m=>m[1]>0);
  const useful=moves.filter(m=>{
    if(m[1]>0)return false;
    const c=tacticalSkillProfile(m)||{};
    return c.heal&&actor.hp<actor.maxHp*.55||c.cleanse?.some(k=>actor[k]>0)||c.restoreAttack&&actor.attack<1||c.buff&&actor.attack<1.6||c.charge&&skillChargeMultiplier(actor.charge)<c.charge||c.guard&&skillGuardReduction(actor.guard)<c.guard||c.debuff&&pAtk>.65||c.dispel&&(pAtk>1||c.dispel!=='attack'&&(pGuard||pAquaShield||pFlareCharge));
  });
  // A finite support budget plus no consecutive support turns prevents an AI
  // heal/guard loop. After four support choices it must keep attacking.
  const support=history.support<4&&!history.lastSupport&&useful.length&&randomFn()<.6;
  const pool=support?useful:attacks;
  const move=pool[Math.floor(randomFn()*pool.length)]||skillToMove('s110_001');
  history.lastSupport=move[1]<=0;if(history.lastSupport)history.support++;skill110AiHistory.set(monster,history);
  return {move,foretold:false};
}
function kokoroLinkPenetratedMultiplier(multiplier,rate){return Number(multiplier)<1?Math.min(1,Number(multiplier)+(Number(rate)||0)):Number(multiplier);}
function tickSingleEnemyKokoroLinkEffects(){
  if(typeof tickKokoroLinkEnemyEffects!=='function'||eHp<=0)return '';
  const result=tickKokoroLinkEnemyEffects(singleEnemyKokoroLinkKey(),eHp,enemyMaxHp());eHp=result.hp;
  const messages=[];if(result.damage)messages.push(`${enemy.name}はリンク状態異常で${result.damage}ダメージ！`);if(result.expiredLabels.length&&eHp>0)messages.push(`${[...new Set(result.expiredLabels)].join('・')}の効果が切れた！`);return messages.join('<br>');
}
function applySleepToTarget(targetIsPlayer) {
  if(tacticalCombatant(targetIsPlayer).freeze>0)return '';
  if(targetIsPlayer&&typeof traitReceiveStatus==='function'){let message='';traitReceiveStatus('sleep',()=>{message=applySleepToTargetBase(true);});return message;}
  return applySleepToTargetBase(targetIsPlayer);
}
function applySleepToTargetBase(targetIsPlayer) {
  const actor = targetIsPlayer ? player : enemy;
  if(tacticalCombatant(targetIsPlayer).freeze>0)return '';
  const current = targetIsPlayer ? pSleepTurns : eSleepTurns;
  if (current > 0) return `<br>${actor.name}はすでに眠っている！`;
  if (targetIsPlayer) pSleepTurns = 2; else eSleepTurns = 2;
  return `<br>${actor.name}はねむり状態になった！`;
}
function trySleepAction(isPlayer) {
  let turns = isPlayer ? pSleepTurns : eSleepTurns;
  if (turns <= 0) return {canAct:true, message:''};
  const actor = isPlayer ? player : enemy;
  turns--;
  if (isPlayer) pSleepTurns = turns; else eSleepTurns = turns;
  let message = `${actor.name}は眠っていて動けない！`;
  if (turns === 0) message += `<br>${actor.name}は目を覚ました！`;
  update();
  return {canAct:false, message};
}
function applyParalysisToTarget(targetIsPlayer) {
  if(tacticalCombatant(targetIsPlayer).freeze>0)return '';
  if(targetIsPlayer&&typeof traitReceiveStatus==='function'){let message='';traitReceiveStatus('paralysis',()=>{message=applyParalysisToTargetBase(true);});return message;}
  return applyParalysisToTargetBase(targetIsPlayer);
}
function applyParalysisToTargetBase(targetIsPlayer) {
  if(tacticalCombatant(targetIsPlayer).freeze>0)return '';
  if (targetIsPlayer) {
    pParalysisTurns = 3;
    return `<br>${player.name}は麻痺状態になった！`;
  }
  eParalysisTurns = 3;
  return `<br>${enemy.name}は麻痺状態になった！`;
}
function tryParalysisAction(isPlayer) {
  let turns = isPlayer ? pParalysisTurns : eParalysisTurns;
  if (turns <= 0) return {canAct:true, message:''};
  const actor = isPlayer ? player : enemy;
  const stopped = combatRandom() < 0.30;
  turns--;
  if (isPlayer) pParalysisTurns = turns; else eParalysisTurns = turns;
  let message = stopped ? `${actor.name}は体がしびれて動けない！` : '';
  if (turns === 0) message += `${message ? '<br>' : ''}${actor.name}の麻痺が治った！`;
  update();
  return {canAct:!stopped, message};
}
function applyConfusionToTarget(targetIsPlayer) {
  if(tacticalCombatant(targetIsPlayer).freeze>0)return '';
  if(targetIsPlayer&&typeof traitReceiveStatus==='function'){let message='';traitReceiveStatus('confusion',()=>{message=applyConfusionToTargetBase(true);});return message;}
  return applyConfusionToTargetBase(targetIsPlayer);
}
function applyConfusionToTargetBase(targetIsPlayer) {
  if(tacticalCombatant(targetIsPlayer).freeze>0)return '';
  const actor = targetIsPlayer ? player : enemy;
  const current = targetIsPlayer ? pConfusionTurns : eConfusionTurns;
  if (current > 0) return `<br>${actor.name}はすでにこんらんしている！`;
  const turns = 2 + Math.floor(combatRandom() * 2);
  if (targetIsPlayer) pConfusionTurns = turns; else eConfusionTurns = turns;
  return `<br>${actor.name}はこんらんした！（${turns}ターン）`;
}
function tryConfusionAction(isPlayer) {
  let turns = isPlayer ? pConfusionTurns : eConfusionTurns;
  if (turns <= 0) return {canAct:true, selfHit:false, message:''};
  const actor = isPlayer ? player : enemy;
  const roll = combatRandom();
  turns--;
  if (isPlayer) pConfusionTurns = turns; else eConfusionTurns = turns;
  let result;
  if (roll < 0.50) {
    result = {canAct:true, selfHit:false, message:`${actor.name}はこんらんしているが、うまく行動した！`};
  } else if (roll < 0.75) {
    result = {canAct:false, selfHit:false, message:`${actor.name}はこんらんして動けない！`};
  } else {
    const atkMultiplier = isPlayer ? pAtk * playerAttackInstanceMultiplier() : eAtk * enemyDifficultyAttackMultiplier() * enemyKokoroLinkAttackMultiplier(singleEnemyKokoroLinkKey());
    const level = isPlayer ? activeInstance?.level : activeHuntRequest?.enemyLevel;
    const rawDamage = confusionSelfDamage(actor, level, atkMultiplier,playerLinkDefenseMultiplier(isPlayer));
    const barrier = isPlayer ? resolvePlayerIncomingDamage(rawDamage) : {hpDamage:rawDamage,absorbed:0};
    const damage = barrier.hpDamage;
    const before=isPlayer?pHp:eHp;
    if (isPlayer) {
      pHp = Math.max(0, pHp - damage);
      if (partyBattle[activePartyIdx]) partyBattle[activePartyIdx].hp = pHp;
    } else {
      eHp = Math.max(0, eHp - damage);
    }
    if(damage>0&&typeof battleHpResult==='function')battleHpResult(isPlayer?'pVis':'eVis',before,isPlayer?pHp:eHp,{label:BATTLE_STATUS_CHIP_NAMES.confusion});
    result = {canAct:false, selfHit:true, message:`${actor.name}はこんらんして自分を攻撃した！ <b>${damage}</b>ダメージ！${barrier.absorbed?`<br>ココロ障壁が${barrier.absorbed}ダメージを防いだ！`:''}`};
  }
  if (turns === 0) result.message += `<br>${actor.name}のこんらんが治った！`;
  update();
  return result;
}
async function performAction(attacker, defender, move, isPlayer) {
  const scene=typeof battleTempo!=='undefined'&&battleTempo.begin(isPlayer?'ally':'enemy');
  const result=await resolveBattleAction(attacker,defender,move,isPlayer);
  if(scene)await battleTempo.finish(scene);
  return result;
}
async function resolveBattleAction(attacker,defender,move,isPlayer){
  const storyToken=typeof mapStoryBattleToken==='function'?mapStoryBattleToken():null;
  if(typeof beginBattleAction==='function')beginBattleAction(attacker,move,isPlayer);
  const logEl = document.getElementById('log');
  const frozen=consumeBattleFreeze(tacticalCombatant(isPlayer));
  if(frozen){logEl.innerHTML=frozen;if(typeof captureBattleLog==='function')captureBattleLog();update();return {acted:false,animated:false};}
  const sleep = trySleepAction(isPlayer);
  if (!sleep.canAct) {
    logEl.innerHTML = sleep.message;if(typeof captureBattleLog==='function')captureBattleLog();
    return {acted:false,animated:false};
  }
  const paralysis = tryParalysisAction(isPlayer);
  if (!paralysis.canAct) {
    logEl.innerHTML = paralysis.message;if(typeof captureBattleLog==='function')captureBattleLog();
    return {acted:false,animated:false};
  }
  const confusion = tryConfusionAction(isPlayer);
  if (!confusion.canAct) {
    logEl.innerHTML = confusion.message;if(typeof captureBattleLog==='function')captureBattleLog();
    return {acted:false,animated:false};
  }
  const result=await doAttack(attacker, defender, move, isPlayer);
  if(typeof mapStoryTokenValid==='function'&&!mapStoryTokenValid(storyToken))return {acted:false,animated:false};
  const extra = [paralysis.message, confusion.message].filter(Boolean).join('<br>');
  if (extra) logEl.innerHTML += `<br>${extra}`;if(typeof captureBattleLog==='function')captureBattleLog();
  return {acted:true,animated:!!result?.animated};
}
function applyPoisonToTarget(targetIsPlayer) {
  if(targetIsPlayer&&typeof traitReceiveStatus==='function'){let message='';traitReceiveStatus('poison',()=>{message=applyPoisonToTargetBase(true);});return message;}
  return applyPoisonToTargetBase(targetIsPlayer);
}
function applyPoisonToTargetBase(targetIsPlayer) {
  const poison = BATTLE_STATUS_EFFECTS.poison;
  const actor = targetIsPlayer ? player : enemy;
  const wasPoisoned = targetIsPlayer ? pPoisonTurns > 0 : ePoisonTurns > 0;
  if (targetIsPlayer) {
    pStatus = 'poison';
    pPoisonTurns = poison.duration;
  } else {
    if(typeof removeKokoroLinkEnemyEffectCategory==='function')removeKokoroLinkEnemyEffectCategory(singleEnemyKokoroLinkKey(),'poison');
    eStatus = 'poison';
    ePoisonTurns = poison.duration;
  }
  return `<br>${actor.name}の毒は${wasPoisoned ? '更新され' : '付与され'}、残り${poison.duration}ターンになった！`;
}
function applyPoisonEndTurn(skipPlayerEffects=false) {
  const poison = BATTLE_STATUS_EFFECTS.poison;
  const msgs = [];
  if (!skipPlayerEffects && pStatus === 'poison' && pPoisonTurns > 0 && pHp > 0) {
    const dmg = Math.max(1, Math.floor(playerMaxHp() * poison.maxHpDamageRate));
    const before=pHp;
    pHp = Math.max(0, pHp - dmg);
    if(typeof battleHpResult==='function')battleHpResult('pVis',before,pHp,{label:'毒',damage:dmg});
    pPoisonTurns--;
    if (partyBattle[activePartyIdx]) partyBattle[activePartyIdx].hp = pHp;
    msgs.push(`${player.name}は毒で${dmg}ダメージ！ 残り${pPoisonTurns}ターン${pHp <= 0 ? '<br>'+player.name+'は毒で戦闘不能になった！' : ''}`);
    if(pPoisonTurns <= 0){ pStatus = null; if(pHp > 0) msgs.push(`${player.name}の毒が治った！`); }
  }
  if (eStatus === 'poison' && ePoisonTurns > 0 && eHp > 0) {
    const dmg = Math.max(1, Math.floor(enemyMaxHp() * poison.maxHpDamageRate));
    const before=eHp;
    eHp = Math.max(0, eHp - dmg);
    if(typeof battleHpResult==='function')battleHpResult('eVis',before,eHp,{label:'毒',damage:dmg});
    ePoisonTurns--;
    msgs.push(`${enemy.name}は毒で${dmg}ダメージ！ 残り${ePoisonTurns}ターン${eHp <= 0 ? '<br>'+enemy.name+'は毒で戦闘不能になった！' : ''}`);
    if(ePoisonTurns <= 0){ eStatus = null; if(eHp > 0) msgs.push(`${enemy.name}の毒が治った！`); }
  }
  update();
  return msgs.join('<br>');
}
async function finishTurnWithPoison({skipPlayerEffects=false}={}) {
  const scene=typeof battleTempo!=='undefined'&&battleTempo.beginTicks();
  const logEl = document.getElementById('log');
  completeBattleTurn();
  const poisonMsg = applyPoisonEndTurn(skipPlayerEffects);
  if (poisonMsg) logEl.innerHTML += `<br>${poisonMsg}`;if(typeof captureBattleLog==='function')captureBattleLog();
  const linkStatusMsg=tickSingleEnemyKokoroLinkEffects();if(linkStatusMsg)logEl.innerHTML+=`<br>${linkStatusMsg}`;if(typeof captureBattleLog==='function')captureBattleLog();
  if(typeof traitEndTurn==='function')traitEndTurn({skipPlayerEffects});
  if(scene&&!await battleTempo.finish(scene))return;
  if (eHp <= 0) { win(); return; }
  if(!skipPlayerEffects&&pHp>0){const regenMsg=applyPlayerKokoroLinkRegeneration();if(regenMsg)logEl.innerHTML+=`<br>${regenMsg}`;if(typeof captureBattleLog==='function')captureBattleLog();}
  if (pHp <= 0) {
    if (!switchPartyMember()) return;
  }
  if (triggerInvasionIfDue()) return;
  update();
  busy = false;if(typeof renderBattleInputState==='function')renderBattleInputState();
}
async function turn(i) {
  const storyToken=typeof mapStoryBattleToken==='function'?mapStoryBattleToken():null;
  if (busy) return;
  const tutorialAction=i===-1?'normal_attack':'skill';
  const playerMove = i===-1?['通常攻撃',24,'normal',null,null,0]:getEquippedMovesForInstance(activeInstance)[i] || ['通常攻撃',24,'normal'];
  if (typeof closeBattleSkillPanel === 'function') closeBattleSkillPanel();
  if (multiBattle?.active) { chooseMultiBattleTarget(i); return; }
  busy = true;if(typeof renderBattleInputState==='function')renderBattleInputState();
  startBattleTurn();
  if(typeof handleTutorialBattleAction==='function')handleTutorialBattleAction(tutorialAction,{move:playerMove,actor:activeInstance,target:enemy});
  else if(tutorialAction==='skill'&&typeof handleTutorialFirstSkillUsed==='function')handleTutorialFirstSkillUsed();

  const enemyAction=nextEnemyMoveWithKokoroLinkForesight(singleEnemyKokoroLinkKey(),enemy);
  const enemyMove = enemyAction.move;
  const prioritized=typeof consumeKokoroLinkActionPriority==='function'&&consumeKokoroLinkActionPriority(activeInstance);
  const pSpeed = prioritized?Infinity:(typeof traitPlayerSpeed==='function'?traitPlayerSpeed(monSpd(player, activeInstance)):monSpd(player, activeInstance));
  const delayed=typeof consumeKokoroLinkEnemyActionDelay==='function'&&consumeKokoroLinkEnemyActionDelay(singleEnemyKokoroLinkKey());
  const eSpeed = delayed?-Infinity:enemyKokoroLinkSpeed(enemy,singleEnemyKokoroLinkKey(),activeHuntRequest?.enemyLevel);
  const playerFirst = pSpeed === eSpeed ? combatRandom() < 0.5 : pSpeed > eSpeed;

  if (playerFirst) {
    await performAction(player, enemy, playerMove, true);
    if(typeof mapStoryTokenValid==='function'&&!mapStoryTokenValid(storyToken))return;
    if (eHp <= 0) { win(); return; }
    if (pHp <= 0 && !switchPartyMember()) return;
    await performAction(enemy, player, enemyMove, false);
    if(typeof mapStoryTokenValid==='function'&&!mapStoryTokenValid(storyToken))return;
    if (eHp <= 0) { win(); return; }
    if (pHp <= 0) {
      if (!switchPartyMember()) return;
      // Enemy-side effects still expire once; the incoming reserve did not
      // take this turn and must not inherit the defeated front's end effects.
      return finishTurnWithPoison({skipPlayerEffects:true});
    }
    return finishTurnWithPoison();
  } else {
    await performAction(enemy, player, enemyMove, false);
    if(typeof mapStoryTokenValid==='function'&&!mapStoryTokenValid(storyToken))return;
    if (eHp <= 0) { win(); return; }
    if (pHp <= 0) {
      if (!switchPartyMember()) return;
      // Enemy-side effects still expire once; the incoming reserve did not
      // take this turn and must not inherit the defeated front's end effects.
      return finishTurnWithPoison({skipPlayerEffects:true});
    }
    await performAction(player, enemy, playerMove, true);
    if(typeof mapStoryTokenValid==='function'&&!mapStoryTokenValid(storyToken))return;
    if (eHp <= 0) { win(); return; }
    if (pHp <= 0 && !switchPartyMember()) return;
    return finishTurnWithPoison();
  }
}
// The same accessors and effect resolver serve single battles and every three-way
// direction. Tactical skills use existing battle state; nothing is added to saves.
function tacticalCombatant(isPlayer, entry=null){
  return {
    isPlayer, entry,
    get mon(){ return isPlayer ? player : entry?.mon || enemy; },
    get name(){ return this.mon.name; },
    get visualId(){ return isPlayer ? 'pVis' : entry ? `${entry.id}Vis` : 'eVis'; },
    get maxHp(){ return isPlayer ? playerMaxHp() : entry ? entry.maxHp : enemyMaxHp(); },
    get level(){ return isPlayer ? activeInstance?.level || 1 : entry?.level || activeHuntRequest?.enemyLevel || entry?.mon?.level || enemy?.level || 1; },
    get hp(){ return isPlayer ? pHp : entry ? entry.hp : eHp; },
    set hp(value){
      const hp=Math.max(0,Math.min(this.maxHp,value));
      if(isPlayer){pHp=hp;if(partyBattle[activePartyIdx])partyBattle[activePartyIdx].hp=hp;}
      else if(entry)entry.hp=hp;else eHp=hp;
    },
    get attack(){return isPlayer?pAtk:entry?entry.attack:eAtk;},
    set attack(value){const v=Math.max(.65,Math.min(1.6,Number(value)||1));if(isPlayer)pAtk=v;else if(entry)entry.attack=v;else eAtk=v;},
    get guard(){return isPlayer?pGuard:entry?entry.guard:eGuard;},
    set guard(v){if(isPlayer)pGuard=v;else if(entry)entry.guard=v;else eGuard=v;},
    get shield(){return isPlayer?pAquaShield:entry?entry.aquaShield:eAquaShield;},
    set shield(v){if(isPlayer)pAquaShield=v;else if(entry)entry.aquaShield=v;else eAquaShield=v;},
    get charge(){return isPlayer?pFlareCharge:entry?entry.flareCharge:eFlareCharge;},
    set charge(v){if(isPlayer)pFlareCharge=v;else if(entry)entry.flareCharge=v;else eFlareCharge=v;},
    get status(){return isPlayer?pStatus:entry?entry.status:eStatus;},
    set status(v){if(isPlayer)pStatus=v;else if(entry)entry.status=v;else eStatus=v;},
    get poison(){return isPlayer?pPoisonTurns:entry?entry.poisonTurns:ePoisonTurns;},
    set poison(v){if(isPlayer)pPoisonTurns=v;else if(entry)entry.poisonTurns=v;else ePoisonTurns=v;},
    get paralysis(){return isPlayer?pParalysisTurns:entry?entry.paralysisTurns:eParalysisTurns;},
    set paralysis(v){if(isPlayer)pParalysisTurns=v;else if(entry)entry.paralysisTurns=v;else eParalysisTurns=v;},
    get confusion(){return isPlayer?pConfusionTurns:entry?entry.confusionTurns:eConfusionTurns;},
    set confusion(v){if(isPlayer)pConfusionTurns=v;else if(entry)entry.confusionTurns=v;else eConfusionTurns=v;},
    get sleep(){return isPlayer?pSleepTurns:entry?entry.sleepTurns:eSleepTurns;},
    set sleep(v){if(isPlayer)pSleepTurns=v;else if(entry)entry.sleepTurns=v;else eSleepTurns=v;},
    get freeze(){
      if(isPlayer)return typeof pFreezeTurns==='number'?pFreezeTurns:0;
      return entry?entry.freezeTurns||0:(typeof eFreezeTurns==='number'?eFreezeTurns:0);
    },
    set freeze(v){if(isPlayer)pFreezeTurns=v;else if(entry)entry.freezeTurns=v;else eFreezeTurns=v;}
  };
}
function tacticalCombatants(actorIsPlayer,actorEntry=null,targetEntry=null){
  return {
    actor:tacticalCombatant(actorIsPlayer,actorIsPlayer?null:actorEntry),
    target:tacticalCombatant(targetEntry?targetEntry.kind==='player':!actorIsPlayer,
      targetEntry?.kind==='player'?null:targetEntry)
  };
}
function tacticalSkillBonusMultiplier(move,actorIsPlayer,actorEntry=null,targetEntry=null){
  const bonus=tacticalSkillProfile(move)?.bonus;
  if(!bonus||Number(move?.[1])<=0)return 1;
  const {actor,target}=tacticalCombatants(actorIsPlayer,actorEntry,targetEntry);
  const threshold=Number.isFinite(bonus.threshold)?bonus.threshold:.5;
  const linkedPoison=!target.isPlayer&&typeof kokoroLinkEnemyEffectsFor==='function'&&
    kokoroLinkEnemyEffectsFor(target.entry?.id||singleEnemyKokoroLinkKey()).some(effect=>effect.category==='poison'&&effect.remainingTurns>0);
  const matches=bonus.condition==='target_hurt'?target.hp<=target.maxHp*threshold:
    bonus.condition==='self_hurt'?actor.hp<=actor.maxHp*threshold:
    bonus.condition==='target_poisoned'?(target.status==='poison'&&target.poison>0)||linkedPoison:
    bonus.condition==='target_guarded'?target.guard||target.shield:false;
  return matches?bonus.multiplier:1;
}
function tacticalSkillPower(move,actorIsPlayer,actorEntry=null,targetEntry=null){
  return Math.floor((Number(move?.[1])||0)*tacticalSkillBonusMultiplier(move,actorIsPlayer,actorEntry,targetEntry));
}
function resolveTacticalSkillEffects(move,actorIsPlayer,actorEntry=null,targetEntry=null,actualDamage=0){
  const config=tacticalSkillProfile(move);
  if(!config)return '';
  const {actor,target}=tacticalCombatants(actorIsPlayer,actorEntry,targetEntry),messages=[];
  const heal=(amount,label)=>{
    const before=actor.hp;
    actor.hp+=adjustedBattleHealing(Math.max(0,Math.floor(typeof traitHealing==='function'?traitHealing(amount,actorIsPlayer):amount)));
    if(typeof battleHpResult==='function')battleHpResult(actor.visualId,before,actor.hp,{label});
    messages.push(`${actor.name}はHPを${actor.hp-before}${label}した！`);
  };
  if(config.heal){
    const legacyAmount = config.heal.flat + actor.level * config.heal.perLevel;
    heal(healingAtNewMaxHp(legacyAmount, actor.mon, actor.level, actor.maxHp),'回復');
  }
  if(config.drain&&actualDamage>0)heal(actualDamage*config.drain,'吸収');
  if(config.cleanse?.length){
    const labels={poison:'毒',paralysis:'麻痺',confusion:'こんらん',sleep:'ねむり'},cleared=[];
    for(const status of config.cleanse){
      if(actor[status]>0||(status==='poison'&&actor.status==='poison'))cleared.push(labels[status]);
      actor[status]=0;
      if(status==='poison'){
        if(actor.status==='poison')actor.status=null;
        if(actor.entry)actor.entry.poisonSourceIsPlayer=false;
        if(!actorIsPlayer&&typeof removeKokoroLinkEnemyEffectCategory==='function')
          removeKokoroLinkEnemyEffectCategory(actor.entry?.id||singleEnemyKokoroLinkKey(),'poison');
      }
    }
    if(cleared.length)messages.push(`${actor.name}の${cleared.join('・')}を解除！`);
  }
  if(config.buff){actor.attack=Math.min(1.6,actor.attack+config.buff);messages.push(`${actor.name}の攻撃力が上がった！`);}
  if(config.restoreAttack&&actor.attack<1)actor.attack=1;
  if(config.guard){actor.guard=typeof config.guard==='number'?Math.max(skillGuardReduction(actor.guard),config.guard):true;messages.push(`${actor.name}は次の攻撃に備えた！`);}
  if(config.charge&&typeof gameAudioPlay==='function')gameAudioPlay('charge',move[1]>0 ? 0.11 : 0,actor.visualId);
  if(config.charge){actor.charge=typeof config.charge==='number'?Math.max(skillChargeMultiplier(actor.charge),config.charge):true;messages.push(`${actor.name}の次の攻撃は威力${Math.round((skillChargeMultiplier(actor.charge)-1)*100)}%アップ！`);}
  if(target.hp>0){
    if(config.dispel){
      if(target.attack>1)target.attack=1;
      if(config.dispel!=='attack'){
        target.guard=false;target.shield=false;target.charge=false;
        if(target.isPlayer&&typeof kokoroLinkEffectForInstance==='function'){const link=kokoroLinkEffectForInstance(activeInstance);if(link){link.barrierRemaining=0;if(link.powerAbility?.id==='first_hit_guard')link.powerAbility.charges=0;if(link.tacticsAbility?.id==='water_mirror_guard')link.tacticsAbility.charges=0;}}
      }
      messages.push(`${target.name}の${config.dispel==='attack'?'攻撃強化':'攻撃強化・防御・水の盾・障壁・集中'}を解除！`);
    }
    if(config.debuff){target.attack=Math.max(.65,target.attack-config.debuff);messages.push(`${target.name}の攻撃力が下がった！`);}
    if(config.status){
      const {kind,chance:baseChance}=config.status;
      const chance=actorIsPlayer?playerKokoroLinkChance(baseChance):{chance:baseChance,boosted:false};
      if(chance.boosted)messages.push('星運上昇で成功率アップ！');
      if(combatRandom()<chance.chance&&(kind==='poison'||target.freeze<=0)){
        const applyStatus=()=>{
        if(kind==='poison'){
          target.status='poison';target.poison=BATTLE_STATUS_EFFECTS.poison.duration;
          if(target.entry)target.entry.poisonSourceIsPlayer=actorIsPlayer;
          if(!target.isPlayer&&typeof removeKokoroLinkEnemyEffectCategory==='function')
            removeKokoroLinkEnemyEffectCategory(target.entry?.id||singleEnemyKokoroLinkKey(),'poison');
          messages.push(`${target.name}は毒状態になった！`);
        }else if(kind==='paralysis'){target.paralysis=3;messages.push(`${target.name}は麻痺状態になった！`);}
        else if(kind==='confusion'){target.confusion=isSkill110Move(move)?2+Math.floor(combatRandom()*2):2;messages.push(`${target.name}はこんらんした！`);}
        };
        if(target.isPlayer&&typeof traitReceiveStatus==='function')traitReceiveStatus(kind,applyStatus,actorEntry);else applyStatus();
      }
    }
  }
  if(config.recoil){
    const guarded=!isSkill110Move(move)&&actorIsPlayer&&typeof consumeKokoroLinkRecoilGuard==='function'&&consumeKokoroLinkRecoilGuard(activeInstance);
    if(guarded)messages.push('炎身不動が反動ダメージを無効化！');
    else{
      const damage=Math.max(1,Math.floor(actor.maxHp*config.recoil)),before=actor.hp;
      actor.hp-=damage;
      if(typeof battleHpResult==='function')battleHpResult(actor.visualId,before,actor.hp,{label:'反動',damage});
      messages.push(`${actor.name}は反動で${damage}ダメージ！`);
    }
  }
  return messages.join('<br>');
}
function normalBattleHealing(maxHp) {
  return adjustedBattleHealing(Math.floor(maxHp * 0.22));
}
function normalRecoilDamage(maxHp) {
  return Math.max(1, Math.floor(maxHp * 0.04));
}
function confusionSelfDamage(mon, level, attackMultiplier,defenseMultiplier=1) {
  return Math.max(1, Math.floor(12 * attackMultiplier * battleStatDamageMultiplier(mon, level, mon, level,defenseMultiplier)));
}
// Numeric state shares the existing ephemeral guard/charge slots. Legacy booleans
// retain their old 45% reduction / 1.20 multiplier when read by the new resolver.
function isSkill110Move(move){return String(move?.[8]||'').startsWith('s110_');}
function skill110BattleMove(move){
  if(isSkill110Move(move))return move;
  // The free basic-attack command is outside the collectible catalog, but must
  // obey the same numeric focus/defense rules. This copy is never persisted.
  if(typeof SKILL110_CATALOG!=='undefined'&&!move?.[8]&&!move?.[3]&&Number(move?.[1])>0){const basic=[...move];basic[8]='s110_001';basic[9]={};return basic;}
  return null;
}
function skillGuardReduction(value){return value===true?.45:Math.max(0,Math.min(1,Number(value)||0));}
function skillChargeMultiplier(value){return value===true?1.2:Math.max(1,Number(value)||1);}
// Optional state keeps one defense/evasion decision for every hit of a legacy
// attack. The normal 110 resolver calls this once for its whole damage budget.
function skill110IncomingDamage(damage,ignoreDefense,guardReduction=0,attackState={}){
  const incoming=Math.max(1,Math.floor(damage));
  const link=typeof kokoroLinkEffectForInstance==='function'?kokoroLinkEffectForInstance(activeInstance):null;
  if(!attackState.initialized){
    attackState.initialized=true;
    attackState.reduction=ignoreDefense?0:(typeof traitGuardReduction==='function'?traitGuardReduction(guardReduction):guardReduction);
    attackState.reductionLabel=guardReduction?'防御':null;
    const ability=link?.powerAbility;
    if(ability?.id==='evasion'&&ability.charges>0){
      ability.charges--;
      attackState.evaded=combatRandom()<(Number(ability.chance)||0);
    }
    if(!ignoreDefense&&!attackState.evaded){
      for(const candidate of [ability,link?.tacticsAbility]){
        if(['first_hit_guard','water_mirror_guard'].includes(candidate?.id)&&candidate.charges>0){
          candidate.charges--;
          if((Number(candidate.reductionRate)||0)>attackState.reduction){attackState.reduction=Number(candidate.reductionRate);attackState.reductionLabel=candidate.label;}
        }
      }
    }
  }
  if(attackState.evaded)return {incoming,afterReduction:0,hpDamage:0,absorbed:0,reduced:0,evaded:true,barrierRemaining:link?.barrierRemaining||0};
  // Strongest percentage defense first; finite HP barrier afterward, per hit.
  const afterReduction=Math.max(1,Math.floor(damage*(1-attackState.reduction))),reduced=Math.max(0,incoming-afterReduction);
  const absorbed=!ignoreDefense&&link?Math.min(afterReduction,Math.max(0,link.barrierRemaining||0)):0;
  if(absorbed)link.barrierRemaining-=absorbed;
  const result={incoming,afterReduction,hpDamage:afterReduction-absorbed,absorbed,reduced,reductionLabel:attackState.reductionLabel,evaded:false,barrierRemaining:link?.barrierRemaining||0};
  return typeof traitIncomingDamage==='function'?traitIncomingDamage(result):result;
}
function legacyAttackDefense(damage,defenderIsPlayer,guard,shield,penetration=0,attackState={}){
  const multiplier=kokoroLinkPenetratedMultiplier(1-Math.max(skillGuardReduction(guard),shield?.5:0),penetration);
  if(defenderIsPlayer)return skill110IncomingDamage(damage,false,1-multiplier,attackState);
  return {hpDamage:Math.max(1,Math.floor(damage*multiplier)),absorbed:0,barrierRemaining:0};
}
async function performSkill110Attack(move,actorIsPlayer,actorEntry=null,targetEntry=null){
  return typeof runTraitAttack==='function'?runTraitAttack(m=>performSkill110AttackBase(m,actorIsPlayer,actorEntry,targetEntry),move,actorIsPlayer,actorEntry,targetEntry):performSkill110AttackBase(move,actorIsPlayer,actorEntry,targetEntry);
}
async function performSkill110AttackBase(move,actorIsPlayer,actorEntry=null,targetEntry=null){
  const storyToken=typeof mapStoryBattleToken==='function'?mapStoryBattleToken():null;
  const {actor,target}=tacticalCombatants(actorIsPlayer,actorEntry,targetEntry);
  actor.attack=actor.attack;target.attack=target.attack;
  const config=tacticalSkillProfile(move)||{},power=Number(move[1])||0;
  const sourceId=actor.visualId,targetId=power>0||config.debuff||config.dispel?target.visualId:sourceId;
  const animated=typeof playBattleSkillMotion==='function'?await playBattleSkillMotion(sourceId,targetId,move,{untilImpact:true}):false;
  if(typeof mapStoryTokenValid==='function'&&!mapStoryTokenValid(storyToken))return {animated:false};
  let message=`${actor.name}の「${move[0]}」！`,actualDamage=0;
  if(power>0){
    const charge=skillChargeMultiplier(actor.charge);
    actor.charge=false; // One attack attempt consumes focus, including a miss.
    const actorKey=actorEntry?.id||singleEnemyKokoroLinkKey();
    if(!actorIsPlayer&&enemyKokoroLinkMisses(actorKey)){
      if(typeof gameAudioPlay==='function')gameAudioPlay('miss');
      message+='<br>目くらましで攻撃は外れた！';
      if(config.recoil){const recoilMove=[...move];recoilMove[9]={recoil:config.recoil};message+=`<br>${resolveTacticalSkillEffects(recoilMove,actorIsPlayer,actorEntry,targetEntry)}`;}
    }else{
      const defender=target.mon;
      const r=typeEff(moveTypes(move),defender.types);
      // Resolve the acting species and the defender's *pre-hit* HP once per attack.
      // Do not mutate a shared move, consume another roll, or persist a buff.
      const named=matchesNamedSkillScope(move[8],actor.mon)?SKILL_NAMED_BONUSES[move[8]].effect:null;
      const resolvedPower=named?.powerMultiplier?Math.round(power*named.powerMultiplier):power;
      let conditional=tacticalSkillBonusMultiplier(move,actorIsPlayer,actorEntry,targetEntry);
      if(named?.damageMultiplier)conditional*=named.damageMultiplier;
      if(named?.targetHpBonus)conditional*=1+named.targetHpBonus*Math.min(1,Math.max(0,target.hp/target.maxHp));
      const boost=actorIsPlayer&&typeof kokoroLinkMovePowerMultiplierFor==='function'?kokoroLinkMovePowerMultiplierFor(activeInstance,resolvedPower):{multiplier:1};
      const penetration=actorIsPlayer&&typeof consumeKokoroLinkPenetration==='function'?consumeKokoroLinkPenetration(activeInstance,power):{rate:0};
      const attack=actor.attack*(actorIsPlayer?playerAttackInstanceMultiplier():enemyKokoroLinkAttackMultiplier(actorKey));
      const difficulty=actorIsPlayer?1:(actorEntry?.attackMultiplier??enemyDifficultyAttackMultiplier());
      const reduction=Math.max(skillGuardReduction(target.guard),target.shield?.5:0);
      const defense=config.ignoreDefense?1:kokoroLinkPenetratedMultiplier(1-reduction,penetration.rate);
      const typeMultiplier=kokoroLinkPenetratedMultiplier(r,penetration.rate);
      // Power is total power, so multiple hits never multiply the move's budget
      // or the random bonus. Guard/focus are snapshotted once for the entire move.
      const statMultiplier=battleStatDamageMultiplier(actor.mon,actor.level,defender,target.level,config.ignoreDefense?1:playerLinkDefenseMultiplier(target.isPlayer))*(typeof traitDamageMultiplier==='function'?traitDamageMultiplier(actorIsPlayer,move,actorEntry,targetEntry):1);
      const rawTotal=(resolvedPower*boost.multiplier*attack*typeMultiplier+combatRandom()*9)*charge*conditional*difficulty*huntMapAttackMultiplier(moveTypes(move))*statMultiplier;
      const total=Math.max(1,Math.floor(rawTotal*defense));
      const hits=Math.max(1,Math.floor(named?.hits||config.hits||1));
      const wholeBarrier=target.isPlayer?skill110IncomingDamage(rawTotal,config.ignoreDefense,1-defense):{hpDamage:total,absorbed:0};
      if(named&&!wholeBarrier.evaded)message+=`<br>${actor.name}の名が、技の力を引き出した！`;
      for(let hit=0;hit<hits&&target.hp>0;hit++){
        const hitDamage=Math.floor(wholeBarrier.hpDamage/hits)+(hit<wholeBarrier.hpDamage%hits?1:0);
        const barrier={...wholeBarrier,hpDamage:hitDamage,absorbed:hit===0?wholeBarrier.absorbed:0,reduced:hit===0?wholeBarrier.reduced:0};
        const before=target.hp;target.hp-=barrier.hpDamage;actualDamage+=before-target.hp;
        // One sound group for the whole move, even when its HP loss is split.
        if(hit===0&&typeof gameAudioMoveImpact==='function')gameAudioMoveImpact(move,before-Math.max(0,target.hp),r,{
          sourceId,hits,charged:charge>1,guarded:target.guard&&!config.ignoreDefense,evaded:barrier.evaded
        });
        if(typeof battleHpResult==='function')battleHpResult(target.visualId,before,target.hp,{label:hits>1?`${hit+1}撃目`:'被弾',damage:barrier.hpDamage,barrier:barrier.absorbed,reduced:barrier.reduced,effectiveness:r,types:moveTypes(move),power,impact:true});
        message+=`<br>${target.name}に<b>${barrier.hpDamage}</b>ダメージ！`;
        const defenseMessage=kokoroLinkDefenseMessage(barrier);if(defenseMessage)message+=`<br>${defenseMessage}`;
      }
      if(!wholeBarrier.evaded&&(moveTypes(move).includes('ice')||defender.types.includes('ice'))){
        if(r>1)message+='<br>効果は抜群だ！';
        if(r<1)message+='<br>いまひとつのようだ…';
      }
      message+=thawBattleFreeze(target,move,!wholeBarrier.evaded);
      target.guard=false;target.shield=false;
      if(actorIsPlayer){const drain=applyPlayerKokoroLinkLifeSteal(actualDamage);if(drain)message+=`<br>${drain}`;}
      const effects=resolveTacticalSkillEffects(move,actorIsPlayer,actorEntry,targetEntry,actualDamage);if(effects)message+=`<br>${effects}`;
    }
  }else{
    const effects=resolveTacticalSkillEffects(move,actorIsPlayer,actorEntry,targetEntry);if(effects)message+=`<br>${effects}`;
  }
  if(target.entry&&target.hp<=0){target.entry.alive=false;target.entry.defeatedByPlayer=actorIsPlayer;}
  if(actor.entry&&actor.hp<=0){actor.entry.alive=false;actor.entry.defeatedByPlayer=false;}
  if(actorEntry||targetEntry){appendMultiLog(message);updateMultiBattleView();}
  else{document.getElementById('log').innerHTML=message;if(typeof captureBattleLog==='function')captureBattleLog();update();}
  if(typeof finishBattleSkillMotion==='function')await finishBattleSkillMotion(animated);
  return {animated,actualDamage};
}
async function doAttack(attacker, defender, mv, isPlayer) {
  return typeof runTraitAttack==='function'?runTraitAttack(m=>doAttackBase(attacker,defender,m,isPlayer),mv,isPlayer):doAttackBase(attacker,defender,mv,isPlayer);
}
async function doAttackBase(attacker, defender, mv, isPlayer) {
  const storyToken=typeof mapStoryBattleToken==='function'?mapStoryBattleToken():null;
  const adoptedMove=skill110BattleMove(mv);
  if(adoptedMove)return performSkill110Attack(adoptedMove,isPlayer);
  const [name, power, type, effect, effectChance] = mv;
  const logEl = document.getElementById('log');
  const sourceId=isPlayer?'pVis':'eVis',targetId=isPlayer?'eVis':'pVis';
  const tactical=tacticalSkillProfile(mv);
  const supportTargetId=['sleep','debuff'].includes(effect)||(effect==='tactical'&&(tactical?.debuff||tactical?.dispel))?targetId:sourceId;
  const supportAnimated=power<=0&&typeof playBattleSkillMotion==='function'?await playBattleSkillMotion(sourceId,supportTargetId,mv,{untilImpact:true}):false;
  if(typeof mapStoryTokenValid==='function'&&!mapStoryTokenValid(storyToken))return {animated:false};
  if(effect==='tactical'&&power<=0){
    logEl.innerHTML=`${attacker.name}の「${name}」！<br>${resolveTacticalSkillEffects(mv,isPlayer)}`;
    if(typeof captureBattleLog==='function')captureBattleLog();update();
    return typeof finishBattleSkillMotion==='function'?await finishBattleSkillMotion(supportAnimated):{animated:supportAnimated};
  }
  // 補助技
  if (effect === 'guard') {
    isPlayer ? pGuard=true : eGuard=true;
    logEl.innerHTML = `${attacker.name}は身を守った！`;if(typeof captureBattleLog==='function')captureBattleLog(); update(); return typeof finishBattleSkillMotion==='function'?await finishBattleSkillMotion(supportAnimated):{animated:supportAnimated};
  }
  if (effect === 'heal') {
    const baseHealing=normalBattleHealing(isPlayer ? playerMaxHp() : enemyMaxHp());
    const healing=typeof traitHealing==='function'?traitHealing(baseHealing,isPlayer):baseHealing;
    const before = isPlayer ? pHp : eHp;
    if (isPlayer) pHp = Math.min(playerMaxHp(), pHp+healing);
    else eHp = Math.min(enemyMaxHp(), eHp+healing);
    const healed = (isPlayer ? pHp : eHp) - before;
    if(typeof battleHpResult==='function')battleHpResult(sourceId,before,isPlayer?pHp:eHp,{label:effect==='drain'?'吸収':'回復'});
    logEl.innerHTML = `${attacker.name}はHPを${healed}回復した！`;if(typeof captureBattleLog==='function')captureBattleLog(); update(); return typeof finishBattleSkillMotion==='function'?await finishBattleSkillMotion(supportAnimated):{animated:supportAnimated};
  }
  if (effect === 'buff' && power <= 0) {
    isPlayer ? pAtk=Math.min(1.6,pAtk+.25) : eAtk=Math.min(1.6,eAtk+.25);
    logEl.innerHTML = `${attacker.name}の攻撃力が上がった！`;if(typeof captureBattleLog==='function')captureBattleLog(); update(); return typeof finishBattleSkillMotion==='function'?await finishBattleSkillMotion(supportAnimated):{animated:supportAnimated};
  }
  if (effect === 'debuff' && power <= 0) {
    isPlayer ? eAtk=Math.max(.65,eAtk-.2) : pAtk=Math.max(.65,pAtk-.2);
    logEl.innerHTML = `${defender.name}の攻撃力が下がった！`;if(typeof captureBattleLog==='function')captureBattleLog(); update(); return typeof finishBattleSkillMotion==='function'?await finishBattleSkillMotion(supportAnimated):{animated:supportAnimated};
  }
  if (effect === 'aqua_shield') {
    if (isPlayer) pAquaShield = true; else eAquaShield = true;
    logEl.innerHTML = `${attacker.name}は水の盾を展開した！ 次に受ける攻撃ダメージを半減する！`;if(typeof captureBattleLog==='function')captureBattleLog();
    update();
    return typeof finishBattleSkillMotion==='function'?await finishBattleSkillMotion(supportAnimated):{animated:supportAnimated};
  }
  if (effect === 'sleep') {
    let msg = `${attacker.name}の「${name}」！`;
    const chance=isPlayer?playerKokoroLinkChance(Number.isFinite(effectChance)?effectChance:0.70):{chance:Number.isFinite(effectChance)?effectChance:0.70,boosted:false};
    if(chance.boosted)msg+='<br>星運上昇で成功率アップ！';
    if (combatRandom() < chance.chance) {
      msg += applySleepToTarget(!isPlayer);
    } else {
      msg += `<br>しかし、${defender.name}には効かなかった！`;
    }
    logEl.innerHTML = msg;if(typeof captureBattleLog==='function')captureBattleLog();
    update();
    return typeof finishBattleSkillMotion==='function'?await finishBattleSkillMotion(supportAnimated):{animated:supportAnimated};
  }
  const animated=power>0&&typeof playBattleSkillMotion==='function'?await playBattleSkillMotion(sourceId,targetId,mv,{untilImpact:true}):false;
  if(typeof mapStoryTokenValid==='function'&&!mapStoryTokenValid(storyToken))return {animated:false};
  if(!isPlayer&&power>0&&enemyKokoroLinkMisses(singleEnemyKokoroLinkKey())){
    if(typeof gameAudioPlay==='function')gameAudioPlay('miss');
    logEl.innerHTML=`${attacker.name}の「${name}」！<br>目くらましで攻撃は外れた！`;if(typeof captureBattleLog==='function')captureBattleLog();update();return typeof finishBattleSkillMotion==='function'?await finishBattleSkillMotion(animated):{animated};}
  // ダメージ計算
  const r = typeEff(type, defender.types);
  const hasFlareCharge = effect !== 'flare_charge' && power > 0 && (isPlayer ? pFlareCharge : eFlareCharge);
  const baseAtk = isPlayer ? pAtk * playerAttackInstanceMultiplier() : eAtk*enemyKokoroLinkAttackMultiplier(singleEnemyKokoroLinkKey());
  const atk = baseAtk * (hasFlareCharge ? 1.20 : 1);
  const difficultyAttackMultiplier = isPlayer ? 1 : enemyDifficultyAttackMultiplier();
  const mapAttackMultiplier = power > 0 ? huntMapAttackMultiplier(moveTypes(mv)) : 1;
  const resolvedPower=tacticalSkillPower(mv,isPlayer);
  const powerBoost=isPlayer&&typeof kokoroLinkMovePowerMultiplierFor==='function'?kokoroLinkMovePowerMultiplierFor(activeInstance,resolvedPower):{multiplier:1,boosted:false};
  const penetration=isPlayer&&typeof consumeKokoroLinkPenetration==='function'?consumeKokoroLinkPenetration(activeInstance,power):{rate:0,penetrated:false};
  const effectivePower=resolvedPower*powerBoost.multiplier;
  const g = isPlayer ? eGuard : pGuard;
  const shield = isPlayer ? eAquaShield : pAquaShield;
  const effectiveType=kokoroLinkPenetratedMultiplier(r,penetration.rate),attackDefense={};
  const playerLevel = activeInstance?.level;
  const enemyLevel = activeHuntRequest?.enemyLevel;
  const statMultiplier = battleStatDamageMultiplier(attacker, isPlayer ? playerLevel : enemyLevel, defender, isPlayer ? enemyLevel : playerLevel,playerLinkDefenseMultiplier(!isPlayer))*(typeof traitDamageMultiplier==='function'?traitDamageMultiplier(isPlayer,mv):1);
  const rawDmg = (effectivePower * atk * effectiveType + combatRandom()*9) * difficultyAttackMultiplier * mapAttackMultiplier * statMultiplier;
  const linkBarrier = legacyAttackDefense(rawDmg,!isPlayer,g,shield,penetration.rate,attackDefense);
  const dmg = linkBarrier.hpDamage;
  const defenderHpBefore = isPlayer ? eHp : pHp;
  if (isPlayer) {
    eHp = Math.max(0, eHp - dmg);
    eGuard = false;
    if (shield) eAquaShield = false;
  } else {
    pHp = Math.max(0, pHp - dmg);
    pGuard = false;
    if (shield) pAquaShield = false;
  }
  const actualDamage = Math.min(dmg, Math.max(0, defenderHpBefore));
  if(typeof gameAudioMoveImpact==='function')gameAudioMoveImpact(mv,actualDamage,r,{sourceId,guarded:g,charged:hasFlareCharge,evaded:linkBarrier.evaded});
  if(typeof battleHpResult==='function')battleHpResult(targetId,defenderHpBefore,isPlayer?eHp:pHp,{label:linkBarrier.evaded?'回避':`被弾${g?'・防御':''}${shield?'・水の盾':''}`,damage:dmg,barrier:linkBarrier.absorbed,reduced:linkBarrier.reduced,effectiveness:r,types:moveTypes(mv),power,impact:true});

  let msg = `${attacker.name}の「${name}」！ <b>${dmg}</b>ダメージ！`;
  msg+=thawBattleFreeze(tacticalCombatant(!isPlayer),mv,!linkBarrier.evaded);
  const defenseMsg=kokoroLinkDefenseMessage(linkBarrier);if(defenseMsg)msg+=`<br>${defenseMsg}`;
  if(powerBoost.boosted)msg+='<br>竜威増幅で技威力アップ！';
  if(penetration.penetrated)msg+='<br>竜牙貫通で耐性・軽減を20%分貫通！';
  if (mapAttackMultiplier > 1) msg += `<br>マップ属性強化！（×1.2）`;
  if (shield) msg += `<br>${defender.name}のアクアシールドがダメージを半減し、消えた！`;
  if (hasFlareCharge) {
    if (isPlayer) pFlareCharge = false; else eFlareCharge = false;
    msg += `<br>${attacker.name}はフレアチャージの力を解放した！`;
  }
  if (effect === 'flare_charge') {
    if (isPlayer) pFlareCharge = true; else eFlareCharge = true;
    if(typeof gameAudioPlay==='function')gameAudioPlay('charge',.11,sourceId);
    msg += `<br>${attacker.name}は力をためた！ 次の攻撃力が20%上がる！`;
  }
  if (r > 1) msg += `<br>効果はバツグン！（属性倍率×${Number(r.toFixed(2))}）`;
  if (r < 1) msg += `<br>効果はいまひとつ……（属性倍率×${Number(r.toFixed(2))}）`;
  if (effect === 'drain') {
    const healing = adjustedBattleHealing(typeof traitHealing==='function'?traitHealing(Math.floor(dmg/2),isPlayer):Math.floor(dmg/2));
    const before = isPlayer ? pHp : eHp;
    if (isPlayer) pHp = Math.min(playerMaxHp(), pHp+healing);
    else eHp = Math.min(enemyMaxHp(), eHp+healing);
    const healed = (isPlayer ? pHp : eHp) - before;
    if(typeof battleHpResult==='function')battleHpResult(sourceId,before,isPlayer?pHp:eHp,{label:effect==='drain'?'吸収':'回復'});
    msg += `<br>HPを${healed}吸収した！`;
  }
  if(isPlayer){const linkHeal=applyPlayerKokoroLinkLifeSteal(actualDamage);if(linkHeal)msg+=`<br>${linkHeal}`;}
  if(effect==='tactical'){
    const tacticalMessage=resolveTacticalSkillEffects(mv,isPlayer,null,null,actualDamage);
    if(tacticalMessage)msg+=`<br>${tacticalMessage}`;
  }
  // Powered legacy buffs/debuffs resolve after damage, like tactical attacks.
  // They remain unconditional on a resolved hit (no new chance or HP gate).
  if (effect === 'buff') {
    isPlayer ? pAtk=Math.min(1.6,pAtk+.25) : eAtk=Math.min(1.6,eAtk+.25);
    msg += `<br>${attacker.name}の攻撃力が上がった！`;
  }
  if (effect === 'debuff') {
    isPlayer ? eAtk=Math.max(.65,eAtk-.2) : pAtk=Math.max(.65,pAtk-.2);
    msg += `<br>${defender.name}の攻撃力が下がった！`;
  }
  if (effect === 'recoil') {
    const guarded=isPlayer&&typeof consumeKokoroLinkRecoilGuard==='function'&&consumeKokoroLinkRecoilGuard(activeInstance);
    if(guarded)msg+='<br>炎身不動が反動ダメージを無効化！';
    else{
      const before=isPlayer?pHp:eHp;
      const recoil=normalRecoilDamage(isPlayer?playerMaxHp():enemyMaxHp());
      if(isPlayer)pHp=Math.max(0,pHp-recoil);else eHp=Math.max(0,eHp-recoil);
      if(typeof battleHpResult==='function')battleHpResult(sourceId,before,isPlayer?pHp:eHp,{label:'反動',damage:recoil});
      msg+=`<br>${attacker.name}は反動で${recoil}ダメージ！`;
    }
  }
  if (effect === 'alchemy_recoil') {
    const recoilDamage = alchemyRecoilDamage(actualDamage);
    const guarded=isPlayer&&typeof consumeKokoroLinkRecoilGuard==='function'&&consumeKokoroLinkRecoilGuard(activeInstance);
    if(guarded)msg+='<br>炎身不動が反動ダメージを無効化！';else{const before=isPlayer?pHp:eHp;if (isPlayer) pHp = Math.max(0, pHp - recoilDamage); else eHp = Math.max(0, eHp - recoilDamage);if(typeof battleHpResult==='function')battleHpResult(sourceId,before,isPlayer?pHp:eHp,{label:'反動',damage:recoilDamage});msg += `<br>${attacker.name}は反動で${recoilDamage}ダメージ！`;}
  }
  if (effect === 'poison' && (isPlayer ? eHp > 0 : pHp > 0)) {
    const chance=isPlayer?playerKokoroLinkChance(Number.isFinite(effectChance)?effectChance:0.5):{chance:Number.isFinite(effectChance)?effectChance:0.5,boosted:false};
    if(chance.boosted)msg+='<br>星運上昇で成功率アップ！';
    if(combatRandom()<chance.chance)
    msg += applyPoisonToTarget(!isPlayer);
  }
  if (effect === 'paralysis' && (isPlayer ? eHp > 0 : pHp > 0)) {
    const chance=isPlayer?playerKokoroLinkChance(Number.isFinite(effectChance)?effectChance:0.30):{chance:Number.isFinite(effectChance)?effectChance:0.30,boosted:false};
    if(chance.boosted)msg+='<br>星運上昇で成功率アップ！';
    if(combatRandom()<chance.chance)
    msg += applyParalysisToTarget(!isPlayer);
  }
  if (effect === 'sleep' && (isPlayer ? eHp > 0 : pHp > 0)) {
    const chance=isPlayer?playerKokoroLinkChance(Number.isFinite(effectChance)?effectChance:0.70):{chance:Number.isFinite(effectChance)?effectChance:0.70,boosted:false};
    if(chance.boosted)msg+='<br>星運上昇で成功率アップ！';
    if(combatRandom()<chance.chance)
    msg += applySleepToTarget(!isPlayer);
  }
  if (effect === 'confusion' && (isPlayer ? eHp > 0 : pHp > 0)) {
    const chance=isPlayer?playerKokoroLinkChance(Number.isFinite(effectChance)?effectChance:0.60):{chance:Number.isFinite(effectChance)?effectChance:0.60,boosted:false};
    if(chance.boosted)msg+='<br>星運上昇で成功率アップ！';
    if(combatRandom()<chance.chance)
    msg += applyConfusionToTarget(!isPlayer);
  }
  if (effect === 'repeat_attack' && (isPlayer ? eHp > 0 : pHp > 0)) {
    const chance=isPlayer?playerKokoroLinkChance(Number.isFinite(effectChance)?effectChance:0.30):{chance:Number.isFinite(effectChance)?effectChance:0.30,boosted:false};
    if(chance.boosted)msg+='<br>星運上昇で成功率アップ！';
    if(combatRandom()<chance.chance){
    if(typeof finishBattleSkillMotion==='function')await finishBattleSkillMotion(animated);
    if(typeof playBattleSkillMotion==='function')await playBattleSkillMotion(sourceId,targetId,mv,{untilImpact:true});
  if(typeof mapStoryTokenValid==='function'&&!mapStoryTokenValid(storyToken))return {animated:false};
    // Additional hit shares the attack-wide defense snapshot; no second charge consumption.
    const rawSecondDmg = (effectivePower * atk * effectiveType + combatRandom()*9) * difficultyAttackMultiplier * mapAttackMultiplier * statMultiplier;
    const secondBarrier = legacyAttackDefense(rawSecondDmg,!isPlayer,g,shield,penetration.rate,attackDefense);
    const secondDmg = secondBarrier.hpDamage;
    const secondHpBefore=isPlayer?eHp:pHp;
    if (isPlayer) eHp = Math.max(0, eHp - secondDmg); else pHp = Math.max(0, pHp - secondDmg);
    if(!secondBarrier.evaded&&typeof gameAudioMoveImpact==='function')gameAudioMoveImpact(mv,secondHpBefore-(isPlayer?eHp:pHp),r,{sourceId,guarded:g});
    if(typeof battleHpResult==='function')battleHpResult(targetId,secondHpBefore,isPlayer?eHp:pHp,{label:'追加攻撃',damage:secondDmg,barrier:secondBarrier.absorbed,reduced:secondBarrier.reduced,effectiveness:r,types:moveTypes(mv),power,impact:true});
    msg += `<br>電撃が連鎖した！ ライトニングチェインの追加攻撃！ <b>${secondDmg}</b>ダメージ！`;
    const secondDefenseMsg=kokoroLinkDefenseMessage(secondBarrier);if(secondDefenseMsg)msg+=`<br>${secondDefenseMsg}`;
    }
  }
  logEl.innerHTML = msg;if(typeof captureBattleLog==='function')captureBattleLog();
  // ヒットアニメとダメージ表示
  if (typeof battleHpResult === 'function') { /* Impacts were presented per hit above. */ }
  else if (typeof playBattleImpact === 'function') playBattleImpact(targetId, dmg, r, moveTypes(mv), power);
  else {
    const el = document.getElementById(targetId);
    el.classList.remove('hit-anim'); void el.offsetWidth; el.classList.add('hit-anim');
    setTimeout(() => el.classList.remove('hit-anim'), 300);
  }
  if (partyBattle[activePartyIdx] && !isPlayer) partyBattle[activePartyIdx].hp = Math.max(0, pHp);
  update();
  if(typeof finishBattleSkillMotion==='function')await finishBattleSkillMotion(animated);
  return {animated};
}
