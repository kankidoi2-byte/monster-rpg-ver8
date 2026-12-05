/* Isolated prologue operations. Loan cards never enter the private inventory. */
const ProloguePart2Events=(()=>{
  const LOANS=Object.freeze(['s110_001','s110_002','s110_008']);
  const SYNTHESIS_RESULT='s110_061';
  let shopSession=null,selection=new Set(),selectionOwner=null,operationBusy=false;
  const identity=()=>typeof saveTransactionIdentity==='function'?saveTransactionIdentity():'';
  const episode=id=>prologuePart2EpisodeState(id)||{};
  function grants(id){const state=prologuePart2WritableEpisode(id);if(!state.grants||typeof state.grants!=='object')state.grants={};return state.grants;}
  function notice(text){if(typeof showUiNotice==='function')showUiNotice(text,'error');else if(typeof alert==='function')alert(text);}
  function replay(){return typeof prologuePart2Ui!=='undefined'&&prologuePart2Ui?.replay===true;}
  function contextMatches(eventId){return typeof prologuePart2Step==='function'&&prologuePart2Step()?.id===eventId;}
  function resetSelection(){if(selectionOwner!==save){selectionOwner=save;selection=new Set();}}
  function shopActive(){return Boolean(shopSession&&shopSession.owner===save&&shopSession.identity===identity()&&contextMatches(shopSession.eventId));}
  function openShop(eventId='pb_08_shop'){
    if(!contextMatches(eventId))return false;
    // Replay can revisit the ordinary shop, but cannot rewrite the original branch.
    shopSession={eventId,owner:save,identity:identity(),replay:replay()};
    showShop();return true;
  }
  function recordShopPurchase(){
    // Called INSIDE buyItem's existing atomic consumption/acquisition transaction.
    if(shopActive()&&!shopSession.replay)prologuePart2WritableEpisode('pb_08').shopPurchased=true;
  }
  function shopReturnMarkup(){return shopActive()?'<button type="button" data-prologue-shop-return onclick="ProloguePart2Events.finishShop()">物語に戻る</button>':'';}
  function finishShop(){
    if(!shopActive())return false;
    const session=shopSession;
    const ok=prologuePart2AdvanceEvent(session.eventId,{mutate:()=>{prologuePart2WritableEpisode('pb_08').shopVisited=true;},onSaved:()=>{shopSession=null;prologuePart2Return();}});
    if(ok)shopSession=null;return ok;
  }
  function shopPurchased(){return episode('pb_08').shopPurchased===true;}
  function trainingModel(){
    resetSelection();
    return {materials:LOANS.map(id=>({id,name:SKILL_BY_ID[id]?.name||id,count:1,selected:selection.has(id)})),selected:[...selection],ready:LOANS.every(id=>selection.has(id)),receipt:episode('pb_11').grants?.skillSynthesis||null};
  }
  const screens={synthesis:'skillSynthesis',equipment:'skillEdit',freeCharacterGacha:'characterGacha'};
  function practice(action){
    const session=prologuePart2Ui?.practice;
    return session&&contextMatches(session.eventId)&&prologuePart2Ui.identity===identity()&&(!action||session.action===action)?session:null;
  }
  function openPractice(step){
    const screen=screens[step.action];
    if(!screen||step.kind!=='event'||!contextMatches(step.id))return false;
    selection=new Set();
    prologuePart2Ui.auto=false;
    prologuePart2Ui.practice={action:step.action,eventId:step.id,screen,replay:replay()};
    if(step.action==='equipment'){
      const first=equipmentCandidates()[0]||save.instances[0];
      editingSkillUid=first?.uid||null;
    }
    show(screen);
    if(step.action==='freeCharacterGacha'&&characterReceipt())showCharacterResult();
    window.scrollTo(0,0);
    return true;
  }
  function finishPractice(){
    const session=practice();
    if(!session||operationBusy)return false;
    if(!session.replay&&(session.action==='synthesis'&&!trainingModel().receipt||
       session.action==='freeCharacterGacha'&&!characterReceipt()))return false;
    return prologuePart2AdvanceEvent(session.eventId,{onSaved:prologuePart2Return});
  }
  function toggleSynthesisMaterial(id){
    if(operationBusy||replay()||!LOANS.includes(id)||trainingModel().receipt)return false;
    if(selection.has(id))selection.delete(id);else selection.add(id);
    return true;
  }
  function grantSynthesis(selectedIds){
    if(!Array.isArray(selectedIds)||selectedIds.length!==3||new Set(selectedIds).size!==3||!LOANS.every(id=>selectedIds.includes(id)))throw Error('実習用の3枚を選んでください。');
    const receipts=grants('pb_11');
    if(receipts.skillSynthesis)return receipts.skillSynthesis;
    grantSkillCards(SYNTHESIS_RESULT,1);
    const receipt={id:'pb_11_skill_synthesis_v1',resultId:SYNTHESIS_RESULT,count:1,materials:LOANS.slice()};
    receipts.skillSynthesis=receipt;prologuePart2WritableEpisode('pb_11').trainingSeen=true;
    return receipt;
  }
  function synthesize(eventId){
    if(operationBusy||replay()||!contextMatches(eventId))return false;
    const model=trainingModel();
    if(!model.ready||model.receipt)return false;
    operationBusy=true;
    try{
      return commitSaveMutation(()=>grantSynthesis(model.selected),{requireReadable:true});
    }finally{operationBusy=false;}
  }
  function equipmentCandidates(){
    const card=SKILL_BY_ID[SYNTHESIS_RESULT];
    if(!card||typeof isSkillAllowedForMonster!=='function')return [];
    return (save.instances||[]).filter(ins=>{
      const mon=by(ins.id);if(!mon||!isSkillAllowedForMonster(card.id,mon))return false;
      const ids=getEquippedSkillIds(ins);
      return !ids.includes(card.id)&&ids.length<3&&equippedSkillCost(ins)+card.cost<=skillCostLimitFor(mon,ins)&&availableSkillCount(card.id)>0;
    });
  }
  function characterReceipt(){return episode('pb_ep').grants?.freeCharacter||null;}
  function receiptResult(receipt=characterReceipt()){
    if(!receipt||typeof receipt.unitId!=='string'||typeof receipt.instanceUid!=='string')return null;
    const unit=M.find(candidate=>candidate.id===receipt.unitId);if(!unit||!isCharacterUnit(unit))return null;
    return {ok:true,count:1,cost:0,receiptId:receipt.id,entries:[{unit,instance:{uid:receipt.instanceUid,id:unit.id,level:1,exp:0,locked:receipt.locked===true},isNew:receipt.isNew===true}]};
  }
  function showCharacterResult(){
    const result=receiptResult();
    if(practice('freeCharacterGacha')&&result)showGachaResult('character',result,result.entries,{story:true});
  }
  function grantCharacter(randomFn=Math.random){
    const receipts=grants('pb_ep');if(receipts.freeCharacter)return receipts.freeCharacter;
    const unit=pickCharacterGachaUnit(randomFn);if(!unit)throw Error('排出できるキャラクターがありません。');
    const isNew=!caughtHas(unit.id),instance=addInstance(unit.id,1);
    // Same acquisition helper and weighted pool as the ordinary character draw.
    // This permanent receipt is also the story's draw history; ordinary receipts
    // and their recovery journal remain unchanged, including pending paid draws.
    const receipt={id:`pb_ep_character:${instance.uid}`,unitId:unit.id,instanceUid:instance.uid,isNew,locked:instance.locked===true,cost:0,count:1};
    receipts.freeCharacter=receipt;return receipt;
  }
  function drawCharacterCommitted(eventId,randomFn){
    if(!contextMatches(eventId))return {ok:false,busy:true};
    if(typeof isCharacterGachaPresenting==='function'&&isCharacterGachaPresenting())return {ok:false,busy:true};
    if(typeof inspectCharacterGachaRecovery==='function'&&inspectCharacterGachaRecovery().blocked){notice('契約の保存記録を先に確認してください。');return {ok:false,recovery:true};}
    const already=characterReceipt(),isReplay=replay();
    if(!already&&!isReplay&&!commitSaveMutation(()=>grantCharacter(randomFn),{requireReadable:true}))return {ok:false};
    const result=receiptResult();
    if(!result)return {ok:false,replay:isReplay};
    if(!already&&!isReplay&&typeof playSoulContractPresentation==='function'){
      try{playSoulContractPresentation(result,showCharacterResult);}
      catch(error){console.warn('Saved story contract presentation failed',error);showCharacterResult();}
    }else showCharacterResult();
    return {...result,recovered:Boolean(already),replay:isReplay};
  }
  function drawCharacter(eventId='pb_ep_gacha_draw',randomFn=Math.random){
    if(operationBusy||!contextMatches(eventId))return {ok:false,busy:true};
    const context=prologuePart2Ui,session=practice(),owner=save,profile=identity();
    const action=()=>{
      if(prologuePart2Ui!==context||practice()!==session||save!==owner||identity()!==profile||!contextMatches(eventId))return {ok:false,cancelled:true};
      if(typeof MonsterProfiles!=='undefined'&&!MonsterProfiles.beforeSave())return {ok:false,conflict:true};
      return drawCharacterCommitted(eventId,randomFn);
    };
    if(typeof navigator!=='undefined'&&(!navigator.locks||typeof navigator.locks.request!=='function')){notice('このブラウザでは契約を開始できません。最新のブラウザで開き直してください。');return {ok:false,unsupported:true};}
    operationBusy=true;
    if(typeof navigator==='undefined'){try{return action();}finally{operationBusy=false;}}
    try{return navigator.locks.request(`monster-rpg:character-gacha:${characterGachaStorageKey()}`,{mode:'exclusive'},action)
      .catch(error=>{notice('安全な保存の準備に失敗しました。');return {ok:false,error:String(error)};}).finally(()=>{operationBusy=false;});}
    catch(error){operationBusy=false;notice('安全な保存の準備に失敗しました。');return {ok:false,error:String(error)};}
  }
  return Object.freeze({openShop,shopActive,recordShopPurchase,shopReturnMarkup,finishShop,shopPurchased,
    practice,openPractice,finishPractice,trainingModel,toggleSynthesisMaterial,synthesize,
    characterReceipt,receiptResult,drawCharacter});
})();
