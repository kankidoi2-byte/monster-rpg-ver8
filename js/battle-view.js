function setupBattle() {
  if(typeof clearBattleSwitchSheet==='function')clearBattleSwitchSheet();
  if(typeof disposeBattleIdleMedia==='function')disposeBattleIdleMedia();
  clearBattleVisuals();
  pendingKokoroLinkStatusSourceUid=null;
  pendingKokoroLinkTacticsMode=null;
  const targetSelect = document.getElementById('multiTargetSelect');
  if (targetSelect) {
    targetSelect.classList.add('hidden');
    targetSelect.innerHTML = '';
  }
  const contractPanel = document.getElementById('multiContractPanel');
  if (contractPanel) {
    contractPanel.classList.add('hidden');
    contractPanel.innerHTML = '';
  }
  if (selectedMap && document.getElementById('battleMapBanner')) {
    const request = activeHuntRequest || createHuntRequest(selectedMap, enemy, 'd2',[],{allowOvertier:false});
    const mapImage = battleMapImage(selectedMap);
    const battleScreen = document.getElementById('battle');
    if(battleScreen){
      // A custom property used in a stylesheet resolves relative URLs against
      // that stylesheet. Resolve against the document once before assigning it.
      const imageUrl=new URL(mapImage,document.baseURI).href;
      const background=`url("${imageUrl}")`;
      battleScreen.style.setProperty('--battle-map-image',background);
      const arena=battleScreen.querySelector('.battle-arena');
      if(arena)arena.style.backgroundImage=background;
    }
    document.getElementById('battleMapBanner').innerHTML =
      `<div class="panel"><img class="map-img" src="${mapImage}" alt="${selectedMap.name}"><h2>${selectedMap.name}</h2>
        <div class="battle-hunt-summary"><span class="hunt-difficulty difficulty-${request.difficultyId}">${request.difficultyLabel}</span>
        <span>敵Lv.${request.enemyLevel}</span><span>報酬 ×${request.rewardText}</span></div>
        <details class="battle-hunt-conditions"><summary>条件</summary>${huntConditionsHtml(request, true)}</details></div>`;
  }
  document.getElementById('pName').textContent = player.name;
  document.getElementById('pVis').innerHTML = battleFieldVisual(player);
  document.getElementById('singleEnemyBox')?.classList.remove('hidden');
  document.getElementById('multiEnemyGrid')?.classList.add('hidden');
  document.getElementById('eName').textContent = (battleOvertierLabel()?`【${battleOvertierLabel()}】`:'')+enemy.name;
  document.getElementById('eVis').innerHTML =
    `<div class="visual-wrap">${battleFieldVisual(enemy)}</div>`;
  // 技ボタン
  renderSkillButtons();
  closeBattleSkillPanel();
  renderKokoroLinkPanel();
  renderBattleSwitchButton();
  renderBattleItemButton();
  updateItemText();
  update();
}
function closeBattleSkillPanel(){
  const commands=document.getElementById('commands');
  const button=document.getElementById('battleSkillButton');
  const title=document.getElementById('battleCommandTitle');
  commands?.classList.add('hidden');
  button?.setAttribute('aria-expanded','false');
  if(button)button.innerHTML='<strong>技</strong><small>決定</small>';
  if(title)title.textContent='コマンドを選ぶ';
}
function toggleBattleSkillPanel(){
  if(busy||(typeof battleUiCanAct==='function'&&!battleUiCanAct()))return;
  if(typeof battleUiRemember==='function')battleUiRemember('battleSkillButton');
  if(pendingKokoroLinkStatusSourceUid)cancelKokoroLinkStatusTarget();
  if(pendingKokoroLinkTacticsMode)cancelKokoroLinkTacticsPicker();
  if(multiBattle?.pendingMoveIndex!==null&&multiBattle?.pendingMoveIndex!==undefined)cancelMultiBattleTarget();
  document.getElementById('kokoroLinkPanel')?.classList.add('hidden');
  const commands=document.getElementById('commands');
  const button=document.getElementById('battleSkillButton');
  const title=document.getElementById('battleCommandTitle');
  if(!commands||!button)return;
  const opening=commands.classList.contains('hidden');
  commands.classList.toggle('hidden',!opening);
  button.setAttribute('aria-expanded',String(opening));
  button.innerHTML=opening?'<strong>閉じる</strong><small>戻る</small>':'<strong>技</strong><small>決定</small>';
  if(title)title.textContent=opening?'技を選ぶ':'コマンドを選ぶ';
  if(typeof renderBattleInputState==='function')renderBattleInputState();
  if(opening&&typeof handleTutorialBattleAction==='function')handleTutorialBattleAction('skill_panel_opened');
}
function renderBattleSwitchButton(){
  const button=document.getElementById('battleSwitchButton');
  if(!button)return;
  const count=typeof livingPartySwitchCandidates==='function'?livingPartySwitchCandidates().length:0;
  button.disabled=count===0;
  button.title=count===0?'交代できる仲間がいません':'仲間と交代（1行動）';
  button.innerHTML='<strong>交代</strong>'+(count===0?'<small>交代できる仲間なし</small>':'');
}
function renderBattleItemButton(){
  const button=document.getElementById('battleItemButton');
  if(!button)return;
  if(!document.getElementById('battleItemBadge'))button.innerHTML='<strong>道具</strong><small id="battleItemBadge" class="battle-command-badge hidden"></small>';
}
function openBattleSwitchPicker(){
  if(!battleSwitchCanAct()||!livingPartySwitchCandidates().length)return;
  if(typeof battleUiRemember==='function')battleUiRemember('battleSwitchButton');
  closeBattleSkillPanel();
  document.getElementById('kokoroLinkPanel')?.classList.add('hidden');
  if(pendingKokoroLinkStatusSourceUid)cancelKokoroLinkStatusTarget();
  if(pendingKokoroLinkTacticsMode)cancelKokoroLinkTacticsPicker();
  if(multiBattle?.pendingMoveIndex!==null&&multiBattle?.pendingMoveIndex!==undefined)cancelMultiBattleTarget();
  if(!showBattleSwitchSheet('manual'))return;
  if(typeof handleTutorialBattleAction==='function')handleTutorialBattleAction('actor_picker_opened');
}
function cancelBattleSwitchPicker(){
  // The faint pick has no way back: the battle waits until someone is chosen.
  if(!battleSwitchMode||battleSwitchMode==='faint')return;
  if(typeof battleUiBack==='function')battleUiBack();
}
function selectBattleSwitchTarget(nextIndex){
  if(!battleSwitchCanSelect('manual',nextIndex))return false;
  clearBattleSwitchSheet();
  battleUi.awaitingReturn=true;
  const switched=performManualPartySwitch(nextIndex);
  if(switched&&typeof handleTutorialBattleAction==='function')handleTutorialBattleAction('actor_selected');
  return switched;
}
function battleImpactType(typeOrTypes) {
  const type = normalizeMoveTypes(typeOrTypes)[0] || 'normal';
  return /^[a-z_]+$/.test(type) ? type : 'normal';
}
const BATTLE_MOTION_COLORS=Object.freeze({
  fire:'#ff5a36',water:'#38bdf8',ice:'#bfefff',thunder:'#ffe34f',wind:'#62e6bd',grass:'#67d76c',
  light:'#fff2a8',dark:'#a969ef',star:'#ff8fe7',dragon:'#ff8750',normal:'#f1f5f9'
});
const BATTLE_MOTION_DURATIONS=Object.freeze({breath:430,beam:350,sword:340,claw:380,fang:400,magic:440,blade:420,charge:460,strike:400,body:440,tail:420,horn:380,fist:370,wing:400,fin:400,leg:360,beak:340,club:420,dagger:340,roar:480,wave:460,projectile:420,lightning:440,field:520,mystic:480,guard:440,heal:500,buff:460,debuff:360,shield:500,sleep:520});
const BATTLE_MELEE_FORMS=Object.freeze(['sword','claw','fang']);
const BATTLE_COLLISION_FORMS=Object.freeze(['charge','strike','body']);
const BATTLE_LUNGE_FORMS=Object.freeze(['charge','body']);
const BATTLE_SWEEP_FORMS=Object.freeze(['tail','wing','fin','leg']);
const BATTLE_PIERCE_FORMS=Object.freeze(['horn','beak','dagger']);
const BATTLE_BLUNT_FORMS=Object.freeze(['fist','club']);
const BATTLE_ANATOMY_FORMS=Object.freeze([...BATTLE_SWEEP_FORMS,...BATTLE_PIERCE_FORMS,...BATTLE_BLUNT_FORMS]);
const BATTLE_ARCANE_FORMS=Object.freeze(['lightning','field','mystic']);
const BATTLE_SUPPORT_FORMS=Object.freeze(['guard','heal','buff','debuff','shield','sleep']);
function battleAnatomyFamily(form){
  if(BATTLE_SWEEP_FORMS.includes(form))return 'sweep';
  if(BATTLE_PIERCE_FORMS.includes(form))return 'pierce';
  return BATTLE_BLUNT_FORMS.includes(form)?'blunt':'';
}
function battleMotionDelay(ms){
  if(typeof autoFastForward==='function'&&autoFastForward())return Promise.resolve();
  return new Promise(resolve => setTimeout(resolve,typeof autoSpeed==='function'?ms/autoSpeed():ms));
}
// Fractions are the arrival/contact keyframes in ui-redesign.css, not effect endings.
const BATTLE_MOTION_CONTACT=Object.freeze({breath:.32,beam:.24,sword:.24,claw:.28,fang:.42,magic:.78,blade:.82,charge:.64,strike:.38,body:.64,tail:.34,horn:.38,fist:.58,wing:.34,fin:.34,leg:.34,beak:.38,club:.58,dagger:.38,roar:.78,wave:.80,projectile:.82,lightning:.44,field:.48,mystic:.55,guard:.48,heal:.45,buff:.48,debuff:.48,shield:.52,sleep:.42});
const battleVisuals=new Set();
const battleMotionTails=new Set();
function clearBattleVisuals(){
  for(const cleanup of [...battleVisuals])cleanup();
}
async function finishBattleSkillMotion(animated){
  await Promise.all([...battleMotionTails]);
  if(typeof battleTempo!=='undefined')await battleTempo.settleMotion();
  return {animated};
}
function battleMotionTiming(motion){
  const duration=motion.skillId?BATTLE_MOTION_DURATIONS[motion.form]||350:motion.form==='strike'?240:BATTLE_MOTION_DURATIONS[motion.form]||350;
  return {duration,contact:Math.round(duration*(BATTLE_MOTION_CONTACT[motion.form]||.5))};
}
// The effect controller is presentation-only; the caller still applies battle
// results after contact. Keep a legacy visual fallback for unavailable canvas.
let activeBattleSkillEffect=null;
function battleSkillEffectsSuppressed(){
  return (typeof autoFastForward==='function'&&autoFastForward())
    ||(typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches);
}
async function playBattleSkillMotion(sourceId,targetId,mv,{untilImpact=false}={}){
  if(typeof autoFastForward==='function'&&autoFastForward())return false;
  if(typeof battleTempo!=='undefined'&&battleTempo.holding(sourceId)&&!await battleTempo.prepare(sourceId,mv))return false;
  if(typeof showBattleStageAction==='function')showBattleStageAction(sourceId,targetId);
  else if(typeof showSingleBattleActionTarget==='function')showSingleBattleActionTarget(targetId);
  if(battleSkillEffectsSuppressed())return false;
  const source=document.getElementById(sourceId),target=document.getElementById(targetId);
  const stage=document.querySelector('#battle .battle-arena');
  if(source&&target&&stage&&typeof startBattleSkillEffect==='function'){
    const profile=battleSkillEffectProfile(mv);
    const isAuto=typeof autoRun!=='undefined'&&autoRun?.phase==='fight'&&!autoRun.manual;
    const short=Boolean(isAuto&&profile.special);
    const rate=(typeof autoSpeed==='function'?autoSpeed():1)*(short?1.6:1);
    const controller=startBattleSkillEffect({stage,source,target,profile,rate,short,cleanupRegistry:battleVisuals});
    if(controller){
      const effect={controller,stage,source,target,profile,rate};
      activeBattleSkillEffect=effect;
      const tail=controller.tail.finally(()=>{
        battleMotionTails.delete(tail);
        if(activeBattleSkillEffect===effect)activeBattleSkillEffect=null;
      });
      battleMotionTails.add(tail);
      if(untilImpact)return await controller.contact;
      await tail;
      return true;
    }
  }
  return playLegacyBattleSkillMotion(sourceId,targetId,mv,{untilImpact});
}
async function playLegacyBattleSkillMotion(sourceId,targetId,mv,{untilImpact=false}={}){
  if(typeof autoFastForward==='function'&&autoFastForward())return false;
  const motion=typeof skillBattleMotionForMove==='function'?skillBattleMotionForMove(mv):null;
  if(!motion?.animated)return false;
  const reduced=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduced)return false;
  const source=document.getElementById(sourceId),target=document.getElementById(targetId),stage=document.querySelector('#battle .battle-arena');
  if(!source||!target||!stage)return false;
  const sourceRect=source.getBoundingClientRect(),targetRect=target.getBoundingClientRect(),stageRect=stage.getBoundingClientRect();
  const sourceCenter={x:sourceRect.left-stageRect.left+sourceRect.width/2,y:sourceRect.top-stageRect.top+sourceRect.height/2};
  const targetCenter={x:targetRect.left-stageRect.left+targetRect.width/2,y:targetRect.top-stageRect.top+targetRect.height/2};
  const rawDx=targetCenter.x-sourceCenter.x,rawDy=targetCenter.y-sourceCenter.y,rawDistance=Math.hypot(rawDx,rawDy);
  const support=BATTLE_SUPPORT_FORMS.includes(motion.form);
  const ux=rawDistance<8?0:rawDx/rawDistance,uy=rawDistance<8?0:rawDy/rawDistance;
  const sourceInset=Math.min(sourceRect.width,sourceRect.height)*.24,targetInset=Math.min(targetRect.width,targetRect.height)*.18;
  const start={x:sourceCenter.x+ux*sourceInset,y:sourceCenter.y+uy*sourceInset};
  const end={x:targetCenter.x-ux*targetInset,y:targetCenter.y-uy*targetInset};
  const dx=end.x-start.x,dy=end.y-start.y,distance=Math.max(12,Math.hypot(dx,dy));
  const timing=battleMotionTiming(motion);
  const duration=timing.duration/(typeof autoSpeed==='function'?autoSpeed():1),contact=timing.contact;
  const types=normalizeMoveTypes(motion.types),primary=types[0]||'normal',secondary=types[1]||primary;
  const effect=document.createElement('i'),melee=BATTLE_MELEE_FORMS.includes(motion.form),collision=BATTLE_COLLISION_FORMS.includes(motion.form),anatomy=BATTLE_ANATOMY_FORMS.includes(motion.form),arcane=BATTLE_ARCANE_FORMS.includes(motion.form);
  const targetLocal=melee||collision||anatomy||arcane||support,anatomyFamily=anatomy?battleAnatomyFamily(motion.form):'';
  effect.className=`${melee?'battle-melee-motion':collision?'battle-impact-motion':anatomy?'battle-anatomy-motion':arcane?'battle-arcane-motion':support?'battle-support-motion':'battle-skill-motion'} is-${motion.form}${anatomyFamily?` is-${anatomyFamily}`:''} is-${battleImpactType(primary)}`;
  effect.setAttribute('aria-hidden','true');
  effect.style.setProperty('--skill-duration',`${duration}ms`);
  if(targetLocal){
    const size=Math.max(58,Math.min(104,Math.min(targetRect.width,targetRect.height)*.72));
    effect.style.left=`${targetCenter.x}px`;
    effect.style.top=`${targetCenter.y}px`;
    effect.style.width=`${size}px`;
    effect.style.height=`${size}px`;
    effect.style.setProperty('--skill-angle',`${Math.atan2(rawDy,rawDx)}rad`);
  }else{
    effect.style.left=`${start.x}px`;
    effect.style.top=`${start.y}px`;
    effect.style.width=`${distance}px`;
    effect.style.transform=`rotate(${Math.atan2(dy,dx)}rad)`;
  }
  effect.style.setProperty('--skill-color',BATTLE_MOTION_COLORS[primary]||BATTLE_MOTION_COLORS.normal);
  effect.style.setProperty('--skill-color-secondary',BATTLE_MOTION_COLORS[secondary]||BATTLE_MOTION_COLORS[primary]||BATTLE_MOTION_COLORS.normal);
  const lunge=BATTLE_LUNGE_FORMS.includes(motion.form);
  const castClass=lunge?'battle-charge-cast':'battle-skill-cast';
  source.classList.remove('battle-skill-cast','battle-charge-cast');
  if(lunge){
    const stageLimit=document.getElementById('battle')?.classList.contains('is-battle-stage')?8:42;
    const travel=Math.min(stageLimit,rawDistance*.18);
    source.style.setProperty('--battle-lunge-x',`${ux*travel}px`);
    source.style.setProperty('--battle-lunge-y',`${uy*travel}px`);
    source.style.setProperty('--battle-recoil-x',`${ux*travel*-.18}px`);
    source.style.setProperty('--battle-recoil-y',`${uy*travel*-.18}px`);
  }
  void source.offsetWidth;
  source.style.setProperty('--skill-duration',`${duration}ms`);
  source.classList.add(castClass);
  stage.appendChild(effect);
  // Force the CSS animation onto the same timeline as the contact timer.
  void effect.offsetWidth;
  let timer,settle;
  const tail=new Promise(resolve=>{settle=resolve;});
  const cleanup=()=>{
    clearTimeout(timer);
    source.classList.remove(castClass);
    for(const property of ['--skill-duration','--battle-lunge-x','--battle-lunge-y','--battle-recoil-x','--battle-recoil-y'])source.style.removeProperty(property);
    effect.remove();battleVisuals.delete(cleanup);battleMotionTails.delete(tail);settle();
  };
  battleVisuals.add(cleanup);battleMotionTails.add(tail);
  timer=setTimeout(cleanup,duration);
  if(untilImpact)await battleMotionDelay(contact);else await tail;
  return true;
}

const battleImpactOwners=new WeakMap();
function playBattleImpact(targetId,damage,effectiveness=1,typeOrTypes='normal',power=0){
  if(battleSkillEffectsSuppressed())return false;
  const effect=activeBattleSkillEffect;
  const target=document.getElementById(targetId);
  const stage=effect?.stage||document.querySelector('#battle .battle-arena');
  if(target&&stage&&typeof renderBattleSkillImpact==='function'){
    const own=effect?.target===target?effect:null;
    return renderBattleSkillImpact({stage,target,source:own?.source,damage,effectiveness,power,
      profile:own?.profile,rate:own?.rate??(typeof autoSpeed==='function'?autoSpeed():1),
      cleanupRegistry:battleVisuals});
  }
  playLegacyBattleImpact(targetId,damage,effectiveness,typeOrTypes,power);
  return false;
}
function playLegacyBattleImpact(targetId, damage, effectiveness=1, typeOrTypes='normal', power=0) {
  const target = document.getElementById(targetId);
  const stage = document.querySelector('#battle .battle-arena');
  if (!target || !stage) return;
  battleImpactOwners.get(target)?.();
  const impactType = battleImpactType(typeOrTypes);
  const isStrong = Number(power) >= 50;
  target.classList.remove('battle-hit-impact');
  stage.classList.remove('battle-impact-stop');
  stage.classList.remove('battle-impact-strong');
  void target.offsetWidth;
  target.classList.add('battle-hit-impact');
  stage.classList.add('battle-impact-stop');
  if (isStrong) stage.classList.add('battle-impact-strong');
  const burst = document.createElement('strong');
  burst.className = `battle-damage-burst is-${impactType}${effectiveness > 1 ? ' is-critical' : ''}${isStrong ? ' is-strong' : ''}`;
  burst.textContent = `-${damage}`;
  const targetRect = target.getBoundingClientRect();
  const stageRect = stage.getBoundingClientRect();
  burst.style.left = `${targetRect.left - stageRect.left + targetRect.width * .62}px`;
  burst.style.top = `${targetRect.top - stageRect.top + targetRect.height * .28}px`;
  stage.appendChild(burst);
  const flash = document.createElement('i');
  flash.className = `battle-element-flash is-${impactType}${isStrong ? ' is-strong' : ''}`;
  flash.setAttribute('aria-hidden', 'true');
  stage.appendChild(flash);
  let stopTimer,removeTimer;
  const cleanup=()=>{
    clearTimeout(stopTimer);clearTimeout(removeTimer);
    target.classList.remove('battle-hit-impact');burst.remove();flash.remove();
    battleImpactOwners.delete(target);battleVisuals.delete(cleanup);
    if(!stage.querySelector?.('.battle-element-flash'))stage.classList.remove('battle-impact-stop','battle-impact-strong');
  };
  battleImpactOwners.set(target,cleanup);battleVisuals.add(cleanup);
  stopTimer=setTimeout(()=>stage.classList.remove('battle-impact-stop','battle-impact-strong'),isStrong?190:130);
  removeTimer=setTimeout(cleanup,isStrong?820:650);
}
// Presentation only. The caller has already committed the outcome and next story cursor.
let storyVictoryTimer=null,outcomeRevealTimer=null,storyVictoryEpoch=0;
function cancelBattleOutcomeTimers(){
  storyVictoryEpoch++;
  clearTimeout(storyVictoryTimer);
  clearTimeout(outcomeRevealTimer);
  storyVictoryTimer=outcomeRevealTimer=null;
}
function showStoryVictory(result,resume){
  hideBattleOutcome();
  const request=activeHuntRequest,identity=saveTransactionIdentity(),epoch=storyVictoryEpoch;
  const current=()=>epoch===storyVictoryEpoch&&request===activeHuntRequest&&identity===saveTransactionIdentity()
    &&document.getElementById('battle').classList.contains('active');
  busy=true;
  renderBattleInputState();
  storyVictoryTimer=setTimeout(()=>{
    storyVictoryTimer=null;
    if(!current())return;
    // This timer runs outside the original commit. A failed renderer must
    // leave a way to continue, without replaying the reward or the sound.
    try{
      showBattleOutcome({...result,kind:'victory'});
    }catch(error){
      console.error('Committed story result display failed:',error);
      document.getElementById('battle').classList.add('is-finished');
      document.getElementById('battleOutcome').className='battle-outcome is-victory';
      document.getElementById('battleOutcomeTitle').textContent='勝利を保存しました';
      for(const id of ['battleOutcomeIcon','battleOutcomeEyebrow','battleOutcomeRewards','battleOutcomeNote','renewalResultMeta','renewalResultExp']){
        document.getElementById(id)?.replaceChildren();
      }
    }
    // The ordinary outcome also supplies the sound, result animation and battle summary.
    document.getElementById('next').classList.add('hidden');
    document.getElementById('renewalResultButtons')?.replaceChildren();
    if(!result.exp)document.getElementById('battleRewardExp')?.remove();
    if(!result.coins)document.getElementById('battleRewardCoins')?.remove();
    if(!result.materials?.length)document.getElementById('battleRewardMaterials')?.remove();
    if(!result.contractorExp)document.getElementById('battleRewardContractorExp')?.remove();
    const button=document.createElement('button');
    button.type='button';button.className='battle-next-button';button.textContent='物語へ進む';
    button.addEventListener('click',()=>{
      if(!current()||!button.isConnected)return;
      hideBattleOutcome();
      resume();
    },{once:true});
    document.getElementById('battleOutcomeActions').replaceChildren(button);
  },900);
}
function hideBattleOutcome() {
  cancelBattleOutcomeTimers();
  if(typeof battleFeedback!=='undefined')battleFeedback.finished=false;
  const battle = document.getElementById('battle');
  const outcome = document.getElementById('battleOutcome');
  battle?.classList.remove('is-finished');
  if (outcome) {
    outcome.className = 'battle-outcome hidden';
    document.getElementById('battleOutcomeActions').innerHTML = '';
  }
  document.getElementById('next')?.classList.add('hidden');
}
function showBattleOutcome(options){return renderBattleOutcome(options);}
function renderBattleOutcome({kind='victory', title, exp=0, coins=0, materials=null, itemRewards=null, contractorExp=null, note='', bless=null, restored=false, materialQuestReward=null}) {
  const battle = document.getElementById('battle');
  const outcome = document.getElementById('battleOutcome');
  if (!battle || !outcome) return;
  if(!restored&&typeof GameAudio!=='undefined')GameAudio.endBattle(kind);
  if(typeof captureBattleLog==='function')captureBattleLog();
  if(typeof battleFeedback!=='undefined'){battleFeedback.finished=true;refreshBattleFeedback();}
  const victory = kind === 'victory';
  const labels = {
    victory:'BATTLE CLEAR', defeat:'BATTLE LOST', retreat:'RETREAT'
  };
  const eyebrow = labels[kind] || labels.victory;
  battle.classList.add('is-finished');
  outcome.className = `battle-outcome is-${kind} is-revealing`;
  document.getElementById('battleOutcomeIcon').textContent = '';
  document.getElementById('battleOutcomeEyebrow').textContent = eyebrow;
  document.getElementById('battleOutcomeTitle').textContent = title;
  document.getElementById('battleOutcomeRewards').innerHTML = restored ? '' : victory
    ? `<span id="battleRewardExp"><small>EXP</small><strong>+${exp}</strong></span><span id="battleRewardCoins"><small>COIN</small><strong>+${coins}</strong></span>${Array.isArray(materials)?`<span id="battleRewardMaterials"><small>素材</small><strong>${materials.length?materials.join('・'):'獲得なし'}</strong></span>`:''}${contractorExp!==null?`<span id="battleRewardContractorExp"><small>契約者EXP</small><strong>+${Math.max(0,Number(contractorExp)||0)}</strong></span>`:''}`
    : '<span class="battle-outcome-empty">報酬なし</span>';
  if(!restored&&victory&&Array.isArray(itemRewards)&&itemRewards.length){
    const row=document.createElement('span');
    row.id='battleRewardItems';
    row.style.gridColumn='1 / -1';
    const label=document.createElement('small'), amount=document.createElement('strong');
    label.textContent='道具';amount.textContent=huntVictoryItemsLine(itemRewards);
    row.append(label,amount);
    document.getElementById('battleOutcomeRewards').appendChild(row);
  }
  if(victory&&bless){
    document.getElementById('battleOutcomeEyebrow').innerHTML=`${eyebrow} <span class="gb-result-tag">G-BLESS</span>`;
    document.getElementById('battleRewardExp').innerHTML=`<small>EXP ×${G_BLESS_RULES.exp}</small><strong><s>${bless.baseExp}</s> → ${exp}</strong>`;
    document.getElementById('battleRewardCoins').innerHTML=`<small>COIN ×${G_BLESS_RULES.coins}${bless.fixedCoins?'＋固定報酬':''}</small><strong><s>${bless.baseCoins}</s> → ${coins}</strong>`;
  }
  document.getElementById('battleOutcomeNote').textContent = bless?`加護 残り ${bless.remaining}　${note}`:note;
  const next = document.getElementById('next');
  next.classList.remove('hidden');
  next.textContent = typeof activeHuntRequest !== 'undefined' && activeHuntRequest?.worldMapExploration
    ? '探索先へ戻る ›'
    : victory ? '次の討伐依頼へ ›' : '依頼を選び直す ›';
  if(!victory&&typeof worldMapBattleSavePending==='function'&&worldMapBattleSavePending()){
    document.getElementById('battleOutcomeNote').textContent='世界地図を保存できませんでした。';
    next.textContent='保存を再試行して探索先へ戻る ›';
  }
  if(!victory&&typeof autoLost==='function')autoLost(kind);
  clearTimeout(outcomeRevealTimer);
  outcomeRevealTimer=setTimeout(() => outcome.classList.remove('is-revealing'), 850);
  if (typeof updateAppResourceBar === 'function') updateAppResourceBar();
  if(typeof renewalOutcome==='function')renewalOutcome({kind,exp,coins});
  if(typeof activeHuntRequest!=='undefined'&&activeHuntRequest?.source==='material_quest'&&(typeof autoRun==='undefined'||!autoRun))materialQuestRenderResult({kind,reward:materialQuestReward,tierId:activeHuntRequest.difficultyId});
}
function huntConditionsHtml(request, inBattle=false) {
  const conditions = Array.isArray(request?.conditions) ? request.conditions : [];
  if (!conditions.length) return '<p class="hunt-no-conditions">特殊条件なし</p>';
  return `<ul class="hunt-condition-list">${conditions.map(condition => {
    const turnStatus = inBattle && condition.id === 'swift_clear'
      ? ` <strong id="huntTurnRemaining">残り${huntTurnRemaining()}ターン</strong>`
      : '';
    return `<li><b>${condition.name}</b><span>${condition.effectText}${turnStatus}</span></li>`;
  }).join('')}</ul>`;
}
function updateHuntTurnDisplay() {
  const el = document.getElementById('huntTurnRemaining');
  if (!el) return;
  el.textContent = battleTurnCount > 8 ? '残り0ターン（制限超過）' : `残り${huntTurnRemaining()}ターン`;
}
const BATTLE_STATUS_CHIP_NAMES=Object.freeze({poison:'毒',sleep:'ねむり',paralysis:'麻痺',confusion:'こんらん',freeze:'凍結',burn:'火傷'});
function statusChip(kind,turns){
  if(!Object.hasOwn(BATTLE_STATUS_CHIP_NAMES,kind))return '';
  return `<span class="status-chip status-chip--${kind}">${BATTLE_STATUS_CHIP_NAMES[kind]}${Number.isInteger(turns)&&turns>0?' '+turns:''}</span>`;
}
function battleEffectChip(text,kind='buff'){
  if(!text)return '';
  const tone=['buff','debuff','guard','link'].includes(kind)?kind:'buff';
  return `<span class="status-chip status-chip--${tone}">${escapeGameHtml(text)}</span>`;
}
function statusHtml(status, poisonTurns=0, paralysisTurns=0, confusionTurns=0, sleepTurns=0, flareCharge=false, aquaShield=false, freezeTurns=0) {
  return [
    status==='poison'&&poisonTurns>0?statusChip('poison',poisonTurns):'',
    sleepTurns>0?statusChip('sleep',sleepTurns):'',
    paralysisTurns>0?statusChip('paralysis',paralysisTurns):'',
    confusionTurns>0?statusChip('confusion',confusionTurns):'',
    freezeTurns>0?statusChip('freeze',freezeTurns):'',
    flareCharge?battleEffectChip('攻撃強化（次の攻撃）'):'',
    aquaShield?battleEffectChip('水の盾','guard'):''
  ].join('');
}
function kokoroLinkStatChips(barrier,attack,speed){
  return battleEffectChip('障壁 '+barrier,'guard')+battleEffectChip('攻撃+'+attack+'%')+battleEffectChip('素早さ+'+speed);
}
function kokoroLinkActorChips(){
  const link=typeof kokoroLinkEffectForInstance==='function'?kokoroLinkEffectForInstance(activeInstance):null;
  if(!link)return '';
  const barrier=Math.max(0,Number(link.barrierRemaining)||0),attack=Math.round((link.effects.attackMultiplier-1)*100);
  const ability=typeof kokoroLinkPowerAbilityStatus==='function'?kokoroLinkPowerAbilityStatus(activeInstance):'';
  const tactics=typeof kokoroLinkTacticsAbilityStatus==='function'?kokoroLinkTacticsAbilityStatus(activeInstance):'';
  return battleEffectChip('リンク中','link')+kokoroLinkStatChips(barrier,attack,link.effects.speedBonus)+
    battleEffectChip(ability,'link')+battleEffectChip(tactics,'link');
}
function kokoroLinkEnemyChips(targetKey){
  const groups=new Map();
  if(typeof kokoroLinkEnemyEffectsFor==='function'){
    for(const effect of kokoroLinkEnemyEffectsFor(targetKey))groups.set(effect.label,effect);
  }
  const effects=[...groups.values()].map(effect=>Object.hasOwn(BATTLE_STATUS_CHIP_NAMES,effect.category)
    ?statusChip(effect.category,effect.remainingTurns)
    :battleEffectChip(effect.label+' '+(effect.remainingTurns>0?effect.remainingTurns:'次行動'),'debuff')).join('');
  const foresight=typeof kokoroLinkForesightTextForTarget==='function'?kokoroLinkForesightTextForTarget(targetKey):'';
  return effects+battleEffectChip(foresight,'link');
}
function battleStateChips(unit){
  if(!unit)return '';
  if(unit.hp<=0)return battleEffectChip('戦闘不能','debuff');
  const attack=Number(unit.attack);
  const attackChange=Number.isFinite(attack)?Math.round((attack-1)*100):0;
  return statusHtml(unit.status,unit.poison,unit.paralysis,unit.confusion,unit.sleep,unit.charge,unit.shield,unit.freeze)+
    (unit.guard?battleEffectChip('防御（次の被弾）','guard'):'')+
    (attackChange?battleEffectChip('攻撃'+(attackChange>0?'+':'−')+Math.abs(attackChange)+'%',attackChange>0?'buff':'debuff'):'')+
    (unit.vis==='pVis'?kokoroLinkActorChips():kokoroLinkEnemyChips(unit.vis==='eVis'?'single':unit.key));
}
function kokoroLinkTargetStats(){
  return {maxHp:playerMaxHp(),speed:baseBattleSpeed(player,activeInstance,activeInstance?.level)};
}
let pendingKokoroLinkStatusSourceUid=null;
let pendingKokoroLinkTacticsMode=null;
const KOKORO_LINK_ANIMATION_DURATION=1000;
let kokoroLinkAnimationTimer=null;
function syncKokoroLinkAura(){
  const target=document.getElementById('singlePlayerBox');
  const active=typeof kokoroLinkEffectForInstance==='function'&&kokoroLinkEffectForInstance(activeInstance);
  target?.classList.toggle('is-kokoro-linked',!!active);
}
function playKokoroLinkActivationAnimation(source,link){
  if(typeof GameAudio!=='undefined')GameAudio.playSe('kokoroLink');
  if(typeof renewalDelayLink==='function')return true;
  const stage=document.querySelector('#battle .battle-arena');
  const target=document.getElementById('singlePlayerBox');
  if(!stage||!target||!source?.entry?.mon||!link)return false;
  stage.querySelector('.kokoro-link-activation')?.remove();
  if(kokoroLinkAnimationTimer)clearTimeout(kokoroLinkAnimationTimer);
  const primaryType=battleImpactType(source.profile?.primaryType||source.entry.mon.types);
  const effect=document.createElement('div');
  effect.className=`kokoro-link-activation is-${primaryType}`;
  effect.setAttribute('aria-hidden','true');
  const flash=document.createElement('i');
  flash.className='kokoro-link-flash';
  const title=document.createElement('strong');
  title.className='kokoro-link-activation-title';
  title.textContent='ココロリンク！';
  const visual=document.createElement('div');
  visual.className='kokoro-link-center-visual';
  visual.innerHTML=typeof vis==='function'?vis(source.entry.mon):escapeGameHtml(source.entry.mon.name);
  const targetCue=document.createElement('small');
  targetCue.className='kokoro-link-activation-target';
  targetCue.textContent=`${link.targetName}へ効果付与`;
  effect.append(flash,title,visual,targetCue);
  target.classList.remove('is-kokoro-link-receive');
  void target.offsetWidth;
  target.classList.add('is-kokoro-link-receive','is-kokoro-linked');
  stage.appendChild(effect);
  kokoroLinkAnimationTimer=setTimeout(()=>{
    effect.remove();
    target.classList.remove('is-kokoro-link-receive');
    kokoroLinkAnimationTimer=null;
  },KOKORO_LINK_ANIMATION_DURATION);
  return true;
}
function kokoroLinkStatusAbilityStateText(ability){
  if(!ability)return '';
  if(!ability.resolved)return '対象選択後に1回判定';
  return ability.succeeded?'発動成功':'不発';
}
function kokoroLinkStatusHtml(){
  const link=typeof kokoroLinkEffectForInstance==='function' ? kokoroLinkEffectForInstance(activeInstance) : null;
  if(!link)return '';
  const barrier=Math.max(0,Number(link.barrierRemaining)||0);
  const attack=Math.round((link.effects.attackMultiplier-1)*100);
  const ability=typeof kokoroLinkPowerAbilityStatus==='function'?kokoroLinkPowerAbilityStatus(activeInstance):'';
  const tactics=typeof kokoroLinkTacticsAbilityStatus==='function'?kokoroLinkTacticsAbilityStatus(activeInstance):'';
  return ` / リンク中：${link.sourceName}（攻撃ダメージ+${attack}%・素早さ+${link.effects.speedBonus}・障壁${barrier}${ability?`・${ability}`:''}${tactics?`・${tactics}`:''}）`;
}
function kokoroLinkFailureText(reason){
  return {
    'invalid-target':'現在の戦闘個体はココロリンクの対象外です。',
    'target-linked':'この戦闘個体にはすでにココロリンクが発動しています。',
    'invalid-source':'その控えは現在リンクできません。'
  }[reason] || 'ココロリンクを発動できませんでした。';
}
function renderKokoroLinkPanel(){
  const panel=document.getElementById('kokoroLinkPanel');
  const button=document.getElementById('kokoroLinkButton');
  if(!panel||!button)return;
  const current=typeof kokoroLinkEffectForInstance==='function' ? kokoroLinkEffectForInstance(activeInstance) : null;
  const sources=typeof currentKokoroLinkSources==='function' ? currentKokoroLinkSources({includeUsed:true}) : [];
  const targetEligible=typeof kokoroLinkEligibleUnit==='function'&&kokoroLinkEligibleUnit(player,activeInstance);
  const available=sources.filter(source=>source.available).length;
  button.disabled=!targetEligible||(!current&&available===0);
  button.innerHTML=current?battleEffectChip('リンク中','link'):`リンク${available?` (${available})`:''}${!targetEligible?'<small>対象外</small>':available===0?'<small>利用可能な控えなし</small>':''}`;
  syncKokoroLinkAura();
  const tacticsActionHtml=current?.tacticsAbility?.id==='origin_choice'&&!current.tacticsAbility.resolved?'<button onclick="beginKokoroLinkOriginChoice()">原初選択を決める</button>':current?.tacticsAbility?.id==='free_switch'&&current.tacticsAbility.charges>0?'<button onclick="beginKokoroLinkFreeSwitch()">無消費交代を使う</button>':'';
  const activeHtml=current
    ? `<div class="kokoro-link-active"><b>${current.sourceName} → ${current.targetName}</b><span class="battle-effect-chips">最終効果：${kokoroLinkStatChips(current.barrierRemaining,Math.round((current.effects.attackMultiplier-1)*100),current.effects.speedBonus)}</span>${current.powerAbility?`<small>★1リンク能力：${current.powerAbility.label}（${current.powerAbility.summary}）</small>`:''}${current.statusAbility?`<small>★2リンク能力：${current.statusAbility.label}（${kokoroLinkStatusAbilityStateText(current.statusAbility)}）</small>`:''}${current.tacticsAbility?`<small>★3リンク能力：${current.tacticsAbility.label}（${kokoroLinkTacticsAbilityStatus(activeInstance)}）</small>${tacticsActionHtml}`:''}</div>`
    : '';
  const message=!targetEligible
    ? '<p class="kokoro-link-empty">現在の戦闘個体はリンク対象外です。</p>'
    : current
      ? '<p class="kokoro-link-empty">この個体へのリンクは発動済みです。効果は戦闘終了まで保持されます。</p>'
      : !sources.length
        ? '<p class="kokoro-link-empty">リンクできる控えがいません。</p>'
        : '';
  const cards=sources.map(source=>{
    const preview=resolveKokoroLink(source.entry.mon,source.entry.inst,kokoroLinkTargetStats());
    if(!preview)return '';
    const effects=preview.effects;
    const disabled=source.used||!!current||!targetEligible;
    const src=unitImageSrc(source.entry.mon);
    return `<button class="kokoro-link-source${source.used?' is-used':''}" data-uid="${escapeGameHtml(source.uid)}" onclick="typeof renewalLinkPreview==='function'?renewalLinkPreview(this.dataset.uid):activateKokoroLinkFromBattle(this.dataset.uid)" ${disabled?'disabled':''}>`+
      (src?`<img src="${escapeGameHtml(src)}" alt="">`:'')+`<span>${source.entry.mon.rarity} ${source.entry.mon.name}</span>`+
      `<small>レアリティ補正 ×${source.profile.multiplier}（適用済み）</small>`+
      `<strong class="battle-effect-chips">最終効果：${kokoroLinkStatChips(effects.barrier,Math.round(effects.attackBonus*100),effects.speedBonus)}</strong>`+
      `${preview.powerAbility?`<small>★1リンク能力：${preview.powerAbility.label}（${preview.powerAbility.summary}）</small>`:''}`+
      `${preview.statusAbility?`<small>★2リンク能力：${preview.statusAbility.label}（${preview.statusAbility.summary}）</small>`:''}`+
      `${preview.tacticsAbility?`<small>★3リンク能力：${preview.tacticsAbility.label}（${preview.tacticsAbility.summary}）</small>`:''}`+
      `<small>${source.used?'使用不可：この戦闘で使用済み':current?'使用不可：前衛へのリンクは発動済み':!targetEligible?'使用不可：前衛は対象外':`対象：${player.name} / 行動を消費せず発動`}</small></button>`;
  }).join('');
  panel.innerHTML=`<div class="kokoro-link-panel-head"><div><small>KOKORO LINK</small><h3>控えの力を借りる</h3></div><button onclick="toggleKokoroLinkPanel()" aria-label="閉じる">閉じる</button></div>${activeHtml}${message}<div class="kokoro-link-source-grid">${cards}</div>`;
}
function toggleKokoroLinkPanel(){
  if(busy||(typeof battleUiCanAct==='function'&&!battleUiCanAct()))return;
  if(typeof battleUiRemember==='function')battleUiRemember('kokoroLinkButton');
  closeBattleSkillPanel();
  if(pendingKokoroLinkStatusSourceUid)cancelKokoroLinkStatusTarget();
  if(pendingKokoroLinkTacticsMode)cancelKokoroLinkTacticsPicker();
  if(multiBattle?.pendingMoveIndex!==null&&multiBattle?.pendingMoveIndex!==undefined)cancelMultiBattleTarget();
  const panel=document.getElementById('kokoroLinkPanel');
  if(!panel)return;
  renderKokoroLinkPanel();
  panel.classList.toggle('hidden');
  if(typeof syncBattleUi==='function')syncBattleUi();
  if(!panel.classList.contains('hidden')&&typeof startTutorialFeatureGuide==='function')startTutorialFeatureGuide('kokoroLink',TUTORIAL_KOKORO_LINK_FLOW_ID);
}
function beginKokoroLinkStatusTargetSelection(sourceUid){
  const picker=document.getElementById('multiTargetSelect'),living=typeof aliveMultiEnemies==='function'?aliveMultiEnemies():[];
  if(!picker||!living.length)return;
  pendingKokoroLinkStatusSourceUid=sourceUid;
  picker.innerHTML=`<p><b>リンク能力の対象を選択</b><span>敵A・敵Bの名前とHPを確認して選択</span></p>${living.map(entry=>`<button onclick="selectKokoroLinkStatusTarget('${entry.id}')">${entry.id==='enemy_a'?'敵A':'敵B'}：${entry.mon.name}（HP ${entry.hp} / ${entry.maxHp}）へ発動</button>`).join('')}<button onclick="battleUiBack()" class="secondary-button">やめる</button>`;
  picker.classList.remove('hidden');document.getElementById('kokoroLinkPanel')?.classList.add('hidden');updateMultiBattleView();
}
function cancelKokoroLinkStatusTarget(){pendingKokoroLinkStatusSourceUid=null;document.getElementById('multiTargetSelect')?.classList.add('hidden');if(multiBattle?.active)updateMultiBattleView();if(typeof syncBattleUi==='function')syncBattleUi();}
function selectKokoroLinkStatusTarget(targetId){if(busy)return;const selected=multiEnemy(targetId);if(!selected?.alive||selected.hp<=0){if(pendingKokoroLinkStatusSourceUid)beginKokoroLinkStatusTargetSelection(pendingKokoroLinkStatusSourceUid);return;}const sourceUid=pendingKokoroLinkStatusSourceUid;if(!sourceUid)return;pendingKokoroLinkStatusSourceUid=null;document.getElementById('multiTargetSelect')?.classList.add('hidden');activateKokoroLinkFromBattle(sourceUid,targetId);}
function kokoroLinkSourceNeedsEnemyTarget(source){return source?.profile?.rarity===2||source?.profile?.rarity===3&&['dark','star'].includes(source.profile.primaryType);}
function beginKokoroLinkOriginChoice(){
  const picker=document.getElementById('multiTargetSelect');if(!picker)return;pendingKokoroLinkTacticsMode='origin-choice';
  picker.innerHTML='<p><b>原初選択</b><span>発動する支援効果を選択</span></p><button onclick="selectKokoroLinkOriginChoice(\'small_heal\')">小回復：最大HP10%</button><button onclick="selectKokoroLinkOriginChoice(\'cleanse\')">浄化：状態異常を解除</button><button disabled>技コスト軽減：保留中</button><button onclick="battleUiBack()" class="secondary-button">あとで選ぶ</button>';
  picker.classList.remove('hidden');document.getElementById('kokoroLinkPanel')?.classList.add('hidden');
  if(typeof syncBattleUi==='function')syncBattleUi();
}
function selectKokoroLinkOriginChoice(optionId){
  if(busy)return;
  if(pendingKokoroLinkTacticsMode!=='origin-choice')return;const msg=applyKokoroLinkOriginChoiceForBattle(optionId),log=document.getElementById('log');if(log)log.innerHTML+=(log.innerHTML?'<br>':'')+msg;if(typeof captureBattleLog==='function')captureBattleLog();cancelKokoroLinkTacticsPicker();renderKokoroLinkPanel();update();
}
function beginKokoroLinkFreeSwitch(){
  if(!battleSwitchCanAct()||!livingPartySwitchCandidates().length)return;
  pendingKokoroLinkTacticsMode='free-switch';
  document.getElementById('kokoroLinkPanel')?.classList.add('hidden');
  battleUiRemember('kokoroLinkButton');
  showBattleSwitchSheet('free-switch');
}
function selectKokoroLinkFreeSwitch(nextIndex){
  if(pendingKokoroLinkTacticsMode!=='free-switch'||!battleSwitchCanSelect('free-switch',nextIndex)||!consumeKokoroLinkFreeSwitch(activeInstance))return false;
  const next=partyBattle[nextIndex],previous=player.name;
  clearBattleSwitchSheet();
  pendingKokoroLinkTacticsMode=null;
  changeActivePartyMember(nextIndex,{message:`風渡り交代で${previous}から<b>${next.mon.name}</b>へ交代した！`});
  renderKokoroLinkPanel();update();
  return true;
}
function cancelKokoroLinkTacticsPicker(){if(battleSwitchMode==='free-switch')clearBattleSwitchSheet();pendingKokoroLinkTacticsMode=null;const picker=document.getElementById('multiTargetSelect');picker?.classList.add('hidden');if(picker)picker.innerHTML='';if(multiBattle?.active)updateMultiBattleView();if(typeof syncBattleUi==='function')syncBattleUi();}
function activateKokoroLinkFromBattle(sourceUid,targetId=null){
  if(busy||(typeof battleUiCanAct==='function'&&!battleUiCanAct()))return;
  const source=typeof currentKokoroLinkSources==='function'?currentKokoroLinkSources({includeUsed:true}).find(candidate=>candidate.uid===sourceUid):null;
  if(!targetId&&multiBattle?.active&&kokoroLinkSourceNeedsEnemyTarget(source)){beginKokoroLinkStatusTargetSelection(sourceUid);return;}
  if(typeof renewalDelayLink==='function'&&renewalDelayLink(sourceUid,targetId,source))return;
  const result=activateCurrentKokoroLink(sourceUid,kokoroLinkTargetStats());
  const log=document.getElementById('log');
  if(!result.ok){if(log)log.innerHTML+=(log.innerHTML?'<br>':'')+`${kokoroLinkFailureText(result.reason)}`;if(typeof captureBattleLog==='function')captureBattleLog();renderKokoroLinkPanel();return;}
  const {link}=result;
  const statusMsg=link.statusAbility&&typeof applyKokoroLinkStatusAbilityForBattle==='function'?applyKokoroLinkStatusAbilityForBattle(link,targetId):'';
  const tacticsMsg=link.tacticsAbility&&typeof applyKokoroLinkTacticsAbilityForBattle==='function'?applyKokoroLinkTacticsAbilityForBattle(link,targetId):'';
  if(log)log.innerHTML+=(log.innerHTML?'<br>':'')+`<b>${link.sourceName}</b>と<b>${link.targetName}</b>のココロが繋がった！<br>最終効果：障壁${link.effects.barrier}・攻撃ダメージ+${Math.round(link.effects.attackBonus*100)}%・素早さ+${link.effects.speedBonus}${link.powerAbility?`<br>★1リンク能力「${link.powerAbility.label}」：${link.powerAbility.summary}`:''}${statusMsg?`<br>${statusMsg}`:''}${tacticsMsg?`<br>${tacticsMsg}`:''}`;if(typeof captureBattleLog==='function')captureBattleLog();
  document.getElementById('kokoroLinkPanel')?.classList.add('hidden');
  renderKokoroLinkPanel();
  update();
  playKokoroLinkActivationAnimation(source,link);
  if(link.tacticsAbility?.id==='origin_choice'&&!link.tacticsAbility.resolved)beginKokoroLinkOriginChoice();
  if(link.tacticsAbility?.id==='free_switch'&&link.tacticsAbility.charges>0)beginKokoroLinkFreeSwitch();
}
function update() {
  if(typeof syncSingleBattleStage==='function')syncSingleBattleStage();
  if(typeof refreshBattleFeedback==='function')refreshBattleFeedback();
  if (multiBattle?.active) { updateMultiBattleView(); return; }
  if (!player || !enemy) return;
  pHp = Math.max(0,pHp); eHp = Math.max(0,eHp);
  const pm = playerMaxHp(), em = enemyMaxHp();
  const lv = activeInstance?.level || 1, xp = activeInstance?.exp || 0, nd = needExp(lv);
  document.getElementById('pInfo').innerHTML = `Lv.${lv} ${typesHtml(player.types)} / 素早さ:${Math.round(typeof traitPlayerSpeed==='function'?traitPlayerSpeed(monSpd(player, activeInstance)):monSpd(player, activeInstance))}`;
  const enemyLevel = activeHuntRequest?.enemyLevel || 1;
  document.getElementById('eInfo').innerHTML = `Lv.${enemyLevel} ${typesHtml(enemy.types)} / 素早さ:${enemyKokoroLinkSpeed(enemy,singleEnemyKokoroLinkKey())}`;
  const pBar = document.getElementById('pHpBar');
  const pp = pHp/pm*100;
  pBar.style.width = pp+'%';
  document.getElementById('pHpTrail').style.width = pp+'%';
  pBar.className = 'hp'+(pp<=20?' hp-danger':pp<=50?' hp-warn':'');
  pBar.setAttribute('aria-valuemin', '0');
  pBar.setAttribute('aria-valuemax', String(pm));
  pBar.setAttribute('aria-valuenow', String(pHp));
  const eBar = document.getElementById('eHpBar');
  const ep = eHp/em*100;
  eBar.style.width = ep+'%';
  document.getElementById('eHpTrail').style.width = ep+'%';
  eBar.className = 'hp'+(ep<=20?' hp-danger':ep<=50?' hp-warn':'');
  eBar.setAttribute('aria-valuemin', '0');
  eBar.setAttribute('aria-valuemax', String(em));
  eBar.setAttribute('aria-valuenow', String(eHp));
  document.getElementById('pHpText').textContent = `${pHp} / ${pm}`;
  document.getElementById('eHpText').textContent = `${eHp} / ${em}`;
  document.getElementById('pExpBar').style.width = (isMaxLevel(lv)?100:xp/nd*100)+'%';
  document.getElementById('pExpText').textContent = isMaxLevel(lv)?'EXP MAX':`EXP ${xp} / ${nd}`;
  if(typeof battleTempo!=='undefined')battleTempo.restore();
}
