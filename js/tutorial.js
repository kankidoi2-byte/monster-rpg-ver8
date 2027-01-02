const TUTORIAL_MAIN_FLOW_ID='prologue';
const TUTORIAL_HELP_FLOW_ID='tutorial_help';
const TUTORIAL_THREE_WAY_FLOW_ID='guide_three_way';
const TUTORIAL_INVASION_FLOW_ID='guide_invasion';
const TUTORIAL_KOKORO_LINK_FLOW_ID='guide_kokoro_link';
const TUTORIAL_ALCHEMY_FLOW_ID='guide_alchemy';
const TUTORIAL_EXPEDITION_FLOW_ID='guide_expedition';
const TUTORIAL_FUSION_FLOW_ID='guide_evolution_fusion';
const TUTORIAL_EVOLUTION_FLOW_ID='guide_evolution';
const TUTORIAL_SKILL_CARDS_FLOW_ID='guide_skill_cards';
const TUTORIAL_SKILL_GACHA_FLOW_ID='guide_skill_gacha';
const TUTORIAL_GOLDEN_LAND_FLOW_ID='guide_golden_land';
const TUTORIAL_DEX_FLOW_ID='guide_dex';
const TUTORIAL_SHOP_ITEMS_FLOW_ID='guide_shop_items';
const TUTORIAL_BATTLE_ITEMS_FLOW_ID='guide_battle_items';
const TUTORIAL_CONTRACTOR_RANK_FLOW_ID='guide_contractor_rank';
const TUTORIAL_CONTRACTOR_TITLES_FLOW_ID='guide_contractor_titles';
const TUTORIAL_STEP_MODE=Object.freeze({
  DIALOGUE:'dialogue',
  TARGET_ACTION:'target_action',
  EXTERNAL_ACTION:'external_action'
});
const TUTORIAL_STEP_MODES=new Set(Object.values(TUTORIAL_STEP_MODE));
const tutorialFlows=new Map();
const tutorialUiState={
  active:false,flowId:null,steps:[],index:0,persist:false,replay:false,
  returnScreen:null,target:null,previousFocus:null,lastFocusedStep:null,advancePendingStepId:null,saveFailed:false,retryIndex:null
};
// Presentation-only state: never serialized into a player's save.
const tutorialDialogueState={step:null,page:0,lockedUntil:0,renderToken:0};
// Presentation only: reloading conservatively restores the existing lessons.
let tutorialRankUpWaitScreen=null;
const tutorialBattleLessonState={seen:new Set(),retryKind:null};
function tutorialDefersRankUpPresentation(){
  // 物語を読んでいるあいだは出さず、ほかの画面へ移ってから見せる。
  return tutorialUiState.active||activeScreenId()==='prologueV2'||Boolean(tutorialRankUpWaitScreen&&tutorialRankUpWaitScreen===activeScreenId());
}
function recordTutorialBattleLesson(step){
  const kind=step?.id==='battle_free'?'elna_rescue':step?.id==='stella_mock_free'?'stella_mock':null;
  if(kind&&tutorialBattleSession.active&&tutorialBattleSession.kind===kind)tutorialBattleLessonState.seen.add(kind);
}
function rememberTutorialBattleRetry(outcome){
  const kind=tutorialBattleSession.kind;
  tutorialBattleLessonState.retryKind=outcome!=='victory'&&tutorialBattleLessonState.seen.has(kind)?kind:null;
}
function tutorialRetryBattleGuideStep(step,nextStepId){
  const kind=step?.transition==='start_elna_rescue'?'elna_rescue':step?.transition==='start_stella_mock_battle'?'stella_mock':null;
  if(!kind||tutorialBattleLessonState.retryKind!==kind||!tutorialBattleLessonState.seen.has(kind))return nextStepId;
  tutorialBattleLessonState.retryKind=null;
  return kind==='elna_rescue'?'battle_free':'stella_mock_free';
}
const TUTORIAL_FIRST_HUNT=Object.freeze({mapId:'grassland',enemyId:'slime',difficultyId:'d1'});
const TUTORIAL_FIRST_HUNT_DIFFICULTY_LABEL=typeof HUNT_DIFFICULTIES==='undefined'?'難易度Ⅰ':HUNT_DIFFICULTIES.d1.label;
const TUTORIAL_STARTER_CONTRACT_IDS=Object.freeze(['freigal','aquaron']);
const TUTORIAL_ELNA_GUEST=Object.freeze({uid:'tutorial_guest_elna',id:'elna_beginner',sourceId:'elna_beginner',level:1,exp:0,locked:true,guest:true,tutorialRole:'person'});
const TUTORIAL_RESCUE_ENEMY_IDS=Object.freeze(['slime','slime']);
const TUTORIAL_ALCHEMY_SUPPLY_REWARD=Object.freeze({
  coins:250,
  materials:Object.freeze(['monster_bone','magic_crystal','unstable_alchemy_matter','raptor_feather'])
});
const TUTORIAL_STELLA_SKILL_ID='s110_041';
const TUTORIAL_STELLA_MOCK=Object.freeze({mapId:'magic_academy',enemyId:'stella_apprentice',difficultyId:'d1'});
const TUTORIAL_LUMINA_ALCHEMY=Object.freeze({
  recipeId:'galdra_standard',displayName:'ルミナの入門錬成',resultId:'galdra',
  coinOptionId:'high',coins:250,
  materials:Object.freeze(['monster_bone','magic_crystal','unstable_alchemy_matter','raptor_feather'])
});
const TUTORIAL_REQUIRED_SKIP_FLAGS=Object.freeze([
  'starterContractsGranted','elnaContractGranted','stellaSkillCardGranted',
  'alchemySuppliesGranted','alchemyLessonPrepared','alchemyLessonCompleted',
  'expeditionDispatched','prologueCompleted'
]);
const TUTORIAL_TRANSITIONS=new Set(['start_elna_rescue','grant_stella_skill_card','start_stella_mock_battle','prepare_lumina_alchemy']);
const tutorialBattleSession={active:false,kind:null,firstSkillUsed:false,advantageUsed:false,enemyQueue:[]};
function isTutorialRescueBattleActive(){return tutorialBattleSession.active&&tutorialBattleSession.kind==='elna_rescue';}
function isTutorialStellaMockBattleActive(){return tutorialBattleSession.active&&tutorialBattleSession.kind==='stella_mock';}
let tutorialTransitionBusy=false;
let tutorialElnaContractBusy=false;
let tutorialSupplyRewardBusy=false;
let tutorialStellaCardBusy=false;

function inferTutorialStepMode(step){
  if(TUTORIAL_STEP_MODES.has(step?.mode))return step.mode;
  if(step?.advanceOnTarget===true)return TUTORIAL_STEP_MODE.TARGET_ACTION;
  if(step?.externalAdvance===true)return TUTORIAL_STEP_MODE.EXTERNAL_ACTION;
  return TUTORIAL_STEP_MODE.DIALOGUE;
}
function tutorialStepMode(step){return inferTutorialStepMode(step);}
function tutorialStepRequiresAction(step){return tutorialStepMode(step)!==TUTORIAL_STEP_MODE.DIALOGUE;}
function tutorialStepAcceptsTargetAction(step){
  return tutorialStepMode(step)===TUTORIAL_STEP_MODE.TARGET_ACTION&&Boolean(step?.target);
}
function normalizeTutorialDialogue(step){
  if(step.dialogue===undefined)return step.choices===undefined?{dialogue:null,choices:null}:null;
  // Keep side effects and real-screen operations in separate steps. A page
  // turn must never execute a contract, grant a reward or complete an action.
  if(tutorialStepRequiresAction(step)||step.target||step.input||step.transition||step.waitForEvent||step.continueAt)return null;
  if(!Array.isArray(step.dialogue)||!step.dialogue.length)return null;
  const dialogue=[];
  let inherited={speaker:step.speaker||null,portrait:step.portrait||null,scene:step.scene||null};
  for(const entry of step.dialogue){
    if(!entry||typeof entry!=='object'||typeof entry.text!=='string'||!entry.text.trim())return null;
    if(Object.keys(entry).some(key=>!['text','speaker','portrait','scene','face','storyEffect','storyMotion'].includes(key)))return null;
    const page={text:entry.text};
    for(const key of ['speaker','portrait','scene']){
      if(entry[key]!==undefined&&entry[key]!==null&&typeof entry[key]!=='string')return null;
      page[key]=entry[key]===undefined?inherited[key]:entry[key]||null;
    }
    if(entry.storyEffect!==undefined&&entry.storyEffect!==null&&typeof entry.storyEffect!=='string')return null;
    if(entry.storyMotion!==undefined&&!['appear','fly','bite'].includes(entry.storyMotion))return null;
    if(typeof entry.face==='string')page.face=entry.face;
    page.storyEffect=entry.storyEffect||null;
    page.storyMotion=entry.storyMotion||null;
    inherited=page;
    dialogue.push(Object.freeze(page));
  }
  let choices=null;
  if(step.choices!==undefined){
    if(!Array.isArray(step.choices)||step.choices.length<2||step.choices.length>4)return null;
    const ids=new Set();choices=[];
    for(const choice of step.choices){
      if(!choice||typeof choice.id!=='string'||!choice.id.trim()||ids.has(choice.id)
        ||typeof choice.label!=='string'||!choice.label.trim()||choice.nextStepId!==undefined)return null;
      ids.add(choice.id);choices.push(Object.freeze({id:choice.id,label:choice.label}));
    }
    choices=Object.freeze(choices);
  }
  return {dialogue:Object.freeze(dialogue),choices};
}
function normalizeTutorialStep(step,index){
  if(!step||typeof step!=='object'||(step.advanceOnTarget===true&&step.externalAdvance===true))return null;
  const id=typeof step.id==='string'&&step.id?step.id:`step_${index+1}`;
  const mode=inferTutorialStepMode(step);
  const target=typeof step.target==='string'&&step.target?step.target:null;
  if(mode===TUTORIAL_STEP_MODE.TARGET_ACTION&&!target)return null;
  const dialogue=normalizeTutorialDialogue(step);
  if(!dialogue)return null;
  return Object.freeze({
    id,
    mode,
    ...dialogue,
    previousStepId:typeof step.previousStepId==='string'&&step.previousStepId?step.previousStepId:null,
    speaker:typeof step.speaker==='string'&&step.speaker?step.speaker:null,
    portrait:typeof step.portrait==='string'&&step.portrait?step.portrait:null,
    face:typeof step.face==='string'?step.face:null,
    scene:typeof step.scene==='string'&&step.scene?step.scene:null,
    storyEffect:typeof step.storyEffect==='string'&&step.storyEffect?step.storyEffect:null,
    storyMotion:['appear','fly','bite'].includes(step.storyMotion)?step.storyMotion:null,
    input:['player_name','elna_contract'].includes(step.input)?step.input:null,
    transition:TUTORIAL_TRANSITIONS.has(step.transition)?step.transition:null,
    title:typeof step.title==='string'&&step.title?step.title:'操作ガイド',
    text:typeof step.text==='string'?step.text:'',
    screenId:typeof step.screenId==='string'&&step.screenId?step.screenId:null,
    target,
    keepVisible:typeof step.keepVisible==='string'?step.keepVisible:null,
    advanceOnTarget:mode===TUTORIAL_STEP_MODE.TARGET_ACTION,
    nextStepId:typeof step.nextStepId==='string'&&step.nextStepId?step.nextStepId:null,
    replayNextStepId:typeof step.replayNextStepId==='string'&&step.replayNextStepId?step.replayNextStepId:null,
    persistAs:typeof step.persistAs==='string'&&step.persistAs?step.persistAs:null,
    waitForEvent:typeof step.waitForEvent==='string'&&step.waitForEvent?step.waitForEvent:null,
    externalAdvance:mode===TUTORIAL_STEP_MODE.EXTERNAL_ACTION,
    chapterBreak:step.chapterBreak===true,
    disableBack:step.disableBack===true,
    requiredPartyMin:Math.max(0,Math.floor(Number(step.requiredPartyMin)||0)),
    requiredPartyMax:Math.max(0,Math.floor(Number(step.requiredPartyMax)||0)),
    continueAt:typeof step.continueAt==='string'&&step.continueAt?step.continueAt:null,
    progressLabel:typeof step.progressLabel==='string'&&step.progressLabel?step.progressLabel:'TUTORIAL',
    nextLabel:typeof step.nextLabel==='string'&&step.nextLabel?step.nextLabel:null
  });
}
function registerTutorialFlow(flowId,steps){
  if(typeof flowId!=='string'||!flowId||!Array.isArray(steps))return false;
  const normalized=steps.map(normalizeTutorialStep);
  if(!normalized.length||normalized.some(step=>!step))return false;
  tutorialFlows.set(flowId,Object.freeze(normalized));
  return true;
}
function tutorialFlowSteps(flowId){return tutorialFlows.get(flowId)||[];}
function startTutorialFeatureGuide(guideId,flowId){
  const steps=tutorialFlowSteps(flowId);
  if(!steps.length||tutorialUiState.active||typeof currentTutorialState!=='function')return false;
  const tutorial=currentTutorialState();
  if(tutorial.guides?.[guideId])return false;
  if(typeof markTutorialGuideSeen!=='function'||!markTutorialGuideSeen(guideId))return false;
  if(typeof saveGame==='function'&&!saveGame()){
    const current=currentTutorialState();
    if(current.guides)current.guides[guideId]=false;
    return false;
  }
  return startTutorialFlow(flowId,{persist:false});
}
function activeScreenId(){return document.querySelector('.screen.active')?.id||null;}
const TUTORIAL_REMOVED_STEP_REDIRECTS=Object.freeze({
  // Older versions persisted the STEP id when persistAs was absent.
  prologue_complete:'prologue_epilogue',
  party_review:'party_save',dex_elna_detail:'dex_character_back',dex_aquaron:'home_growth_open',
  growth_elna:'growth_elna_details',growth_skill_current:'growth_return',growth_skill_cards:'growth_return',
  request_board:'request_accept',request_reward_preview:'request_reward_claim',
  stella_card_offer:'stella_card_receive',stella_card_received:'stella_skill_open',
  stella_skill_current:'stella_skill_unequip',stella_skill_card_detail:'stella_skill_equip',
  stella_type_special:'stella_mock_battle',stella_mock_actor:'stella_mock_skill_open',
  lumina_recipe_offer:'lumina_alchemy',lumina_recipe:'lumina_alchemy',lumina_coin:'lumina_alchemy',lumina_rate:'lumina_alchemy',
  lumina_materials:'lumina_alchemy',lumina_confirm:'lumina_alchemy',
  battle_ally:'battle_actor_open',battle_hp:'battle_actor_open',battle_type:'battle_actor_open',battle_turn:'battle_actor_open',
  battle_skill_cost:'battle_choose_skill',first_hunt:'elna_rescue_start',tutorial_hunt_request:'elna_rescue_start',battle_retry:'elna_rescue_start',
  victory_exp:'elna_contract_intro',victory_coin:'elna_contract_intro',victory_material:'elna_contract_intro',victory_rank:'elna_contract_intro',
  first_contract:'elna_contract_intro',contract_confirm:'elna_contract_intro',contract_success:'home_party',contract_card:'home_party',
  contract_type:'home_party',contract_skills:'home_party',contract_list:'home_party',contract_future:'home_party',
  growth_open:'home_party',growth_overview:'home_party',party_edit_open:'home_party',party_edit_contract:'home_party',
  home_finish:'home_party',tutorial_complete:'home_party'
});
function tutorialStepIndex(steps,stepId){
  if(!stepId)return 0;
  const resolvedId=TUTORIAL_REMOVED_STEP_REDIRECTS[stepId]||stepId;
  const index=steps.findIndex(step=>step.id===resolvedId);
  return index;
}
function persistedTutorialStepId(step){return step?.persistAs||step?.id||null;}

function calculateTutorialStoryPlacement(bubbleSize,viewport){
  const margin=10;
  const width=Math.min(Number(bubbleSize?.width)||360,Math.max(0,viewport.width-margin*2));
  const height=Math.min(Number(bubbleSize?.height)||260,Math.max(0,viewport.height-margin*2));
  if(viewport.width>=720){
    return {left:viewport.width-width-24,top:Math.max(margin,(viewport.height-height)/2),maxHeight:viewport.height-margin*2,side:'story'};
  }
  const maxHeight=Math.max(0,viewport.height-margin*2);
  return {left:margin,top:viewport.height-height-margin,maxHeight,side:'story'};
}
function calculateTutorialPlacement(targetRect,bubbleSize,viewport,options={}){
  const margin=Math.max(0,Number(options.margin)||10);
  const gap=Math.max(0,Number(options.gap)||16);
  const width=Math.min(Number(bubbleSize?.width)||360,Math.max(0,viewport.width-margin*2));
  const height=Math.min(Number(bubbleSize?.height)||240,Math.max(0,viewport.height-margin*2));
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  if(!targetRect){
    return {left:clamp((viewport.width-width)/2,margin,viewport.width-width-margin),top:clamp((viewport.height-height)/2,margin,viewport.height-height-margin),maxHeight:viewport.height-margin*2,side:'center'};
  }
  const below=Math.max(0,viewport.height-targetRect.bottom-gap-margin);
  const above=Math.max(0,targetRect.top-gap-margin);
  // Short landscape viewports can leave no vertical space beside a map pin.
  // Use horizontal room before allowing the guide to cover its action target.
  if(Math.max(above,below)<height){
    const right=viewport.width-targetRect.right-gap-margin;
    const left=targetRect.left-gap-margin;
    if(Math.max(right,left)>=width){
      const side=right>=left?'right':'left';
      return {left:side==='right'?targetRect.right+gap:targetRect.left-gap-width,
        top:clamp(targetRect.top+(targetRect.height-height)/2,margin,viewport.height-height-margin),
        maxHeight:viewport.height-margin*2,side};
    }
  }
  const side=below>=Math.min(height,180)||below>=above?'below':'above';
  const available=side==='below'?below:above;
  // A large highlighted card can leave almost no room above or below it. In that
  // case shrinking the guide to the old 96px minimum hid its text and controls
  // behind an undiscoverable inner scroll area. Keep the guide at its natural
  // height (up to the visual viewport) and allow it to overlap a non-interactive
  // part of the spotlight when there is not enough adjacent space.
  // A required button must remain tappable. With a usable adjacent area,
  // retain the scrollable guide there instead of covering that button.
  const keepActionClear=options.avoidTarget===true&&available>=128;
  const maxHeight=Math.min(Math.max(0,viewport.height-margin*2),keepActionClear?available:Math.max(available,height));
  const fittedHeight=Math.min(height,maxHeight);
  const top=side==='below'?targetRect.bottom+gap:targetRect.top-gap-fittedHeight;
  const centered=targetRect.left+(targetRect.width-width)/2;
  return {left:clamp(centered,margin,viewport.width-width-margin),top:clamp(top,margin,viewport.height-fittedHeight-margin),maxHeight,side};
}

function setTutorialShadeRect(element,top,left,width,height){
  if(!element)return;
  element.style.top=`${Math.max(0,top)}px`;
  element.style.left=`${Math.max(0,left)}px`;
  element.style.width=`${Math.max(0,width)}px`;
  element.style.height=`${Math.max(0,height)}px`;
}
function clearTutorialTarget(){
  tutorialUiState.target?.classList.remove('tutorial-target-active');
  tutorialUiState.target=null;
}
// Fixed app chrome can occlude a target even while it is inside the viewport.
// Include the battle button that protrudes above the bottom navigation.
function tutorialVisibleBounds(target,includeSkillSummary=true){
  const height=window.innerHeight||document.documentElement.clientHeight;
  const visibleRect=element=>{
    const rect=element?.getBoundingClientRect?.();
    if(!rect||rect.width<=0||rect.height<=0)return null;
    if(typeof getComputedStyle==='function'){
      const style=getComputedStyle(element);
      if(style.visibility==='hidden'||style.display==='none')return null;
    }
    return rect;
  };
  const nav=document.querySelector('.app-bottom-nav');
  const header=document.querySelector('.app-topbar');
  const inChrome=Boolean(target&&(nav?.contains?.(target)||header?.contains?.(target)));
  if(inChrome)return {top:8,bottom:height-8,inChrome};
  const headerRect=visibleRect(header),navRect=visibleRect(nav);
  const battleRect=navRect?visibleRect(nav?.querySelector?.('.app-battle-nav')):null;
  let top=Math.max(8,(headerRect?.bottom||0)+8);
  const bottom=Math.min(height-8,navRect?Math.min(navRect.top,battleRect?.top??navRect.top)-8:height-8);
  const skillSummary=document.querySelector('#skillEdit.active #skillEditTarget');
  if(includeSkillSummary&&skillSummary&&target?.closest?.('#skillEdit'))top=Math.max(top,skillSummary.getBoundingClientRect().bottom+8);
  const status=target?.closest?.('#expedition')?document.querySelector('#expedition .expedition-status'):null;
  const statusRect=visibleRect(status);
  if(statusRect&&!status.contains?.(target)&&typeof getComputedStyle==='function'){
    const style=getComputedStyle(status);
    if(style.position==='sticky'&&statusRect.top<=parseFloat(style.top)+1)top=Math.max(top,statusRect.bottom+8);
  }
  return {top,bottom,inChrome};
}
function tutorialTargetGuideClearance(targetHeight,safeHeight,bubbleHeight){
  // A tall card must leave enough room for the guide. A fixed 48px clearance
  // can be just too large with a different font, making two positions alternate.
  return targetHeight>safeHeight/2?Math.min(48,Math.max(8,safeHeight-bubbleHeight-24)):targetHeight/2;
}
function scrollTutorialTargetBy(target,delta){
  if(Math.abs(delta)<=1)return;
  let scroller=target.parentElement;
  while(scroller&&scroller!==document.body){
    const style=typeof getComputedStyle==='function'?getComputedStyle(scroller):null;
    if(style&&/(auto|scroll)/.test(style.overflowY)&&scroller.scrollHeight>scroller.clientHeight)break;
    scroller=scroller.parentElement;
  }
  if(scroller&&scroller!==document.body)scroller.scrollBy({top:delta,behavior:'instant'});
  else window.scrollBy?.({top:delta,behavior:'instant'});
}
function ensureTutorialTargetVisible(target){
  const rect=target?.getBoundingClientRect?.();
  if(!rect||rect.width<=0||rect.height<=0)return;
  const viewportHeight=window.innerHeight||document.documentElement.clientHeight;
  const viewportWidth=window.innerWidth||document.documentElement.clientWidth;
  if(tutorialCurrentStepId()==='expedition_party_save'&&typeof window.scrollBy==='function'){
    const safeTop=Math.max(0,document.querySelector('.app-topbar')?.getBoundingClientRect().bottom||0)+24;
    window.scrollBy({top:rect.top-safeTop,behavior:'instant'});
    return;
  }
  const skillSummary=document.querySelector('#skillEdit.active #skillEditTarget');
  const skillTop=skillSummary?Math.max(0,document.querySelector('.app-topbar')?.getBoundingClientRect().bottom||0)+skillSummary.getBoundingClientRect().height+12:8;
  if(skillSummary && target.closest?.('#skillEdit') && typeof window.scrollBy==='function'){
    window.scrollBy({top:rect.top-skillTop,behavior:'instant'});
    return;
  }
  const bounds=tutorialVisibleBounds(target);
  if(bounds.inChrome)return;
  const center=rect.top+rect.height/2;
  const oversized=rect.height>(bounds.bottom-bounds.top)/2;
  if((oversized?(center<bounds.top||center>bounds.bottom):(rect.top<bounds.top||rect.bottom>bounds.bottom))||rect.left<4||rect.right>viewportWidth-4){
    if(viewportWidth>viewportHeight&&rect.height<viewportHeight/2&&target.style){
      const previousMargin=target.style.scrollMarginTop;
      target.style.scrollMarginTop=`${bounds.top+4}px`;
      target.scrollIntoView?.({block:'start',inline:'nearest'});
      target.style.scrollMarginTop=previousMargin;
    }else target.scrollIntoView?.({block:'center',inline:'nearest'});
    // scrollIntoView uses the whole viewport. Correct for fixed chrome, using
    // the nearest scrolling sheet/list when the target is inside one.
    const moved=target.getBoundingClientRect();
    const delta=moved.top+moved.height/2-(bounds.top+bounds.bottom)/2;
    scrollTutorialTargetBy(target,delta);
  }
}
function tutorialProtectedRect(target,companion){
  const a=target.getBoundingClientRect(),b=companion.getBoundingClientRect();
  return DOMRect.fromRect({x:Math.min(a.left,b.left),y:Math.min(a.top,b.top),
    width:Math.max(a.right,b.right)-Math.min(a.left,b.left),
    height:Math.max(a.bottom,b.bottom)-Math.min(a.top,b.top)});
}
function placeProtectedGuide(target,companion,bubble,overlay){
  const tools=overlay.querySelector('.tutorial-tools');
  tools.style.top='';
  const bounds=tutorialVisibleBounds(target,false);
  const top=Math.max(bounds.top,tools.getBoundingClientRect().bottom+8);
  const bottom=bounds.bottom;
  const box=bubble.getBoundingClientRect(),name=bubble.querySelector('.story-scene-nameplate');
  const rise=name&&!name.hidden?Math.max(0,box.top-name.getBoundingClientRect().top):0;
  const gap=12;
  let rect=tutorialProtectedRect(target,companion);
  const needed=box.height+rise+gap;
  if(rect.top<top||rect.bottom>bottom||
     (rect.top-top<needed&&bottom-rect.bottom<needed)){
    scrollTutorialTargetBy(target,rect.top-top);
    rect=tutorialProtectedRect(target,companion);
  }
  const above=rect.top-top,below=bottom-rect.bottom;
  const useAbove=above>=needed||(below<needed&&above>below);
  return {rect,top:useAbove?Math.max(top+rise,rect.top-gap-box.height):rect.bottom+gap+rise,
    side:useAbove?'above':'below',maxHeight:Math.max(0,(useAbove?above:below)-gap-rise)};
}
function positionTutorialUi(){
  if(!tutorialUiState.active)return;
  if(tutorialUiState.target?.isConnected===false){
    const step=tutorialUiState.steps[tutorialUiState.index];
    const partyGuide=step?.id==='expedition_party_save'?tutorialExpeditionPartyGuide():null;
    clearTutorialTarget();
    tutorialUiState.target=resolveTutorialTarget(step,partyGuide);
    tutorialUiState.target?.classList.add('tutorial-target-active');
  }
  const bubble=document.getElementById('tutorialBubble');
  const overlay=document.getElementById('tutorialOverlay');
  if(!bubble)return;
  const step=tutorialUiState.steps[tutorialUiState.index];
  // The single enemy's image and HUD are two views of the same target.
  const companionSelector=step?.id==='battle_target'?'#singleEnemyBox':step?.keepVisible;
  const companion=companionSelector&&document.querySelector(companionSelector);
  if(!companion)ensureTutorialTargetVisible(tutorialUiState.target);
  const viewport={width:window.innerWidth,height:window.innerHeight};
  bubble.style.visibility='hidden';
  bubble.style.maxHeight='calc(100svh - 20px)';
  const naturalBubbleHeight=bubble.getBoundingClientRect().height;
  let rect=tutorialUiState.target?.getBoundingClientRect?.()||null;
  const protectedGuide=companion&&rect&&placeProtectedGuide(tutorialUiState.target,companion,bubble,overlay);
  if(protectedGuide)rect=protectedGuide.rect;
  else if(rect&&rect.width>0&&rect.height>0){
    rect=makeRoomForTutorialGuide(rect,bubble,viewport,naturalBubbleHeight);
  }

  const hole=updateTutorialSpotlight(rect,viewport);
  const allyRing=document.getElementById('tutorialAllySpotlight');
  const ally=step?.id==='battle_enemy'&&document.getElementById('singlePlayerBox');
  allyRing?.classList.toggle('is-empty',!ally);
  if(ally&&allyRing){
    const a=ally.getBoundingClientRect();
    setTutorialShadeRect(allyRing,a.top-6,a.left-6,a.width+12,a.height+12);
    // Punch a second opening in the shade below the enemy, without intercepting taps.
    if(hole&&a.top>hole.bottom){
      const shade=document.querySelector('.tutorial-shade-bottom');
      const left=a.left-6,right=a.right+6,top=a.top-6-hole.bottom,bottom=a.bottom+6-hole.bottom;
      shade.style.clipPath=`polygon(0 0,100% 0,100% 100%,0 100%,0 ${top}px,${left}px ${top}px,${left}px ${bottom}px,${right}px ${bottom}px,${right}px ${top}px,0 ${top}px)`;
    }
  }
  const placement=tutorialBubblePlacement(hole,bubble,viewport,overlay);
  if(protectedGuide)Object.assign(placement,protectedGuide);
  else{
    if(rect)keepTutorialTargetClear(placement,rect,bubble);
    if(overlay?.classList.contains('is-ui-guide-step')){
      reserveTutorialToolbar(placement,rect,bubble,overlay,viewport);
    }
  }
  if(overlay?.classList.contains('is-ui-guide-step')&&viewport.width<=viewport.height){
    placement.left=0;
    if(ally&&hole){
      const top=ally.getBoundingClientRect().bottom+22;
      placement.maxHeight=Math.max(0,viewport.height-top);
      placement.top=Math.max(top,viewport.height-naturalBubbleHeight);
      const tools=overlay.querySelector('.tutorial-tools');
      const enemyArt=document.getElementById('eVis')?.getBoundingClientRect();
      const below=Math.max(hole.bottom,enemyArt?.bottom||0)+10;
      tools.style.top=Math.min(below,top-tools.offsetHeight-40)+'px';
    }
  }
  applyTutorialPlacement(placement,hole,bubble,viewport);
}

function makeRoomForTutorialGuide(rect,bubble,viewport,naturalBubbleHeight){
  const bounds=tutorialVisibleBounds(tutorialUiState.target,false);
  const {x:centerX,y:center}=tutorialTargetCenter(rect);
  const above=center-bounds.top-16,below=bounds.bottom-center-16;
  const guideSize=bubble.getBoundingClientRect();
  const paddedTarget={
    top:rect.top-8,bottom:rect.bottom+8,left:rect.left-8,right:rect.right+8,
    width:rect.width+16,height:rect.height+16
  };
  const avoidTarget=tutorialStepRequiresAction(tutorialUiState.steps[tutorialUiState.index]);
  const proposed=calculateTutorialPlacement(paddedTarget,guideSize,viewport,{avoidTarget});
  const wouldCoverCenter=centerX>=proposed.left&&centerX<=proposed.left+guideSize.width
    &&center>=proposed.top&&center<=proposed.top+Math.min(naturalBubbleHeight,proposed.maxHeight);
  // Scrolling can engage/disengage a sticky header. Keep an already clear,
  // readable placement instead of chasing a different safe rectangle forever.
  const needsRoom=wouldCoverCenter||proposed.maxHeight<naturalBubbleHeight-1;
  if(!bounds.inChrome&&needsRoom&&Math.max(above,below)<naturalBubbleHeight){
    // Move the target toward an edge before shortening the guide. This
    // leaves room for both the target center and the guide's Next button.
    const clearance=tutorialTargetGuideClearance(rect.height,bounds.bottom-bounds.top,naturalBubbleHeight);
    const desired=above>=below?bounds.bottom-clearance:bounds.top+clearance;
    const desiredDelta=center-desired;
    scrollTutorialTargetBy(tutorialUiState.target,desiredDelta);
    rect=tutorialUiState.target.getBoundingClientRect();
    const movedCenter=rect.top+rect.height/2;
    const movedRoom=Math.max(movedCenter-bounds.top-16,bounds.bottom-movedCenter-16);
    if(Math.abs(desiredDelta)>1&&movedRoom<naturalBubbleHeight&&movedRoom<=Math.max(above,below)+1){
      // At the start/end of a page or a sheet, scrolling in one direction
      // can be clamped. Try the other edge rather than clipping Next.
      const opposite=above>=below?bounds.top+clearance:bounds.bottom-clearance;
      scrollTutorialTargetBy(tutorialUiState.target,movedCenter-opposite);
      rect=tutorialUiState.target.getBoundingClientRect();
    }
  }
  return rect;
}

function updateTutorialSpotlight(rect,viewport){
  const spotlight=document.getElementById('tutorialSpotlight');
  const topShade=document.querySelector('.tutorial-shade-top');
  const leftShade=document.querySelector('.tutorial-shade-left');
  const rightShade=document.querySelector('.tutorial-shade-right');
  const bottomShade=document.querySelector('.tutorial-shade-bottom');
  if(bottomShade)bottomShade.style.clipPath='';
  let hole=null;
  if(rect&&rect.width>0&&rect.height>0){
    const pad=8;
    hole={
      top:Math.max(4,rect.top-pad),left:Math.max(4,rect.left-pad),
      right:Math.min(viewport.width-4,rect.right+pad),bottom:Math.min(viewport.height-4,rect.bottom+pad)
    };
    hole.width=Math.max(0,hole.right-hole.left);hole.height=Math.max(0,hole.bottom-hole.top);
    setTutorialShadeRect(topShade,0,0,viewport.width,hole.top);
    setTutorialShadeRect(leftShade,hole.top,0,hole.left,hole.height);
    setTutorialShadeRect(rightShade,hole.top,hole.right,viewport.width-hole.right,hole.height);
    setTutorialShadeRect(bottomShade,hole.bottom,0,viewport.width,viewport.height-hole.bottom);
    spotlight?.classList.remove('is-empty');
    if(spotlight){setTutorialShadeRect(spotlight,hole.top,hole.left,hole.width,hole.height);}
  }else{
    setTutorialShadeRect(topShade,0,0,viewport.width,viewport.height);
    [leftShade,rightShade,bottomShade].forEach(element=>setTutorialShadeRect(element,0,0,0,0));
    spotlight?.classList.add('is-empty');
  }
  return hole;
}

// Coordinates inside a reserved vertical band are relative to its top edge.
function tutorialPlacementInBand(hole,bubble,viewport,safeTop,safeBottom,avoidTarget){
  const safeHole=hole?{...hole,top:hole.top-safeTop,bottom:hole.bottom-safeTop}:null;
  const bounds={width:viewport.width,height:Math.max(0,safeBottom-safeTop)};
  const placement=calculateTutorialPlacement(safeHole,bubble.getBoundingClientRect(),bounds,{avoidTarget});
  placement.top+=safeTop;
  return placement;
}

function tutorialBubblePlacement(hole,bubble,viewport,overlay){
  const avoidTarget=tutorialStepRequiresAction(tutorialUiState.steps[tutorialUiState.index]);
  if(tutorialCurrentStepId()==='expedition_party_save'){
    const safeTop=Math.max(0,document.querySelector('.app-topbar')?.getBoundingClientRect().bottom||0)+8;
    const safeBottom=Math.min(viewport.height,document.querySelector('.app-bottom-nav')?.getBoundingClientRect().top||viewport.height)-8;
    return tutorialPlacementInBand(hole,bubble,viewport,safeTop,safeBottom,true);
  }
  // Reserve the loadout summary and bottom navigation only on the skill screen.
  const skillSummary=document.querySelector('#skillEdit.active #skillEditTarget');
  if(skillSummary){
    const safeTop=Math.max(document.querySelector('.app-topbar')?.getBoundingClientRect().bottom||0,skillSummary.getBoundingClientRect().bottom)+8;
    const safeBottom=Math.min(viewport.height,document.querySelector('.app-bottom-nav')?.getBoundingClientRect().top||viewport.height);
    return tutorialPlacementInBand(hole,bubble,viewport,safeTop,safeBottom,avoidTarget);
  }
  const size=bubble.getBoundingClientRect();
  return overlay?.classList.contains('is-story-step')&&!hole
    ?calculateTutorialStoryPlacement(size,viewport)
    :calculateTutorialPlacement(hole,size,viewport,{avoidTarget});
}

function tutorialTargetCenter(rect){
  return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};
}

function keepTutorialTargetClear(placement,rect,bubble){
  const center=tutorialTargetCenter(rect);
  const {width,height}=bubble.getBoundingClientRect();
  if(center.x<placement.left||center.x>placement.left+width||center.y<placement.top||center.y>placement.top+height)return;
  // Keep the guide controls readable too. When a tall card leaves too
  // little room beside the loadout summary, the guide may cover that
  // summary but must leave the highlighted card's center clear.
  const bounds=tutorialVisibleBounds(tutorialUiState.target,false);
  const above=Math.max(0,center.y-16-bounds.top),below=Math.max(0,bounds.bottom-center.y-16);
  const useBelow=below>=above;
  placement.maxHeight=Math.max(0,useBelow?below:above);
  placement.top=useBelow?center.y+16:center.y-16-Math.min(height,above);
  placement.side=useBelow?'below':'above';
}

function reserveTutorialToolbar(placement,rect,bubble,overlay,viewport){
  // Reserve the guide toolbar before applying the final bubble geometry. Its
  // right-top buttons are real controls, not empty overlay space: neither the
  // nameplate nor text may be placed under them. Narrative layout is unchanged.
  const tools=overlay.querySelector('.tutorial-tools');
  if(!tools)return;
  tools.style.top='';
  tools.style.right='';
  if(document.querySelector('#home.active')){
    const rank=document.querySelector('.app-topbar .contractor-rank')?.getBoundingClientRect();
    const wallet=document.querySelector('.app-resource-group')?.getBoundingClientRect();
    if(rank&&wallet&&wallet.left-rank.right>=tools.offsetWidth+12){
      tools.style.top=Math.max(8,rank.top)+'px';
      tools.style.right=(viewport.width-wallet.left+6)+'px';
    }else{
      const banner=document.getElementById('homeBanner')?.getBoundingClientRect();
      if(banner&&banner.bottom>0&&banner.bottom<viewport.height*.3){
        tools.style.top=(banner.bottom+8)+'px';
        const shortcuts=document.getElementById('homeSideLinks')?.getBoundingClientRect();
        if(shortcuts?.width&&shortcuts.left>tools.offsetWidth+16)tools.style.right=(viewport.width-shortcuts.left+8)+'px';
      }
    }
  }
  let toolRect=tools.getBoundingClientRect();
  const center=rect?tutorialTargetCenter(rect):null;
  // A guide can point to a tall card. Preserve its actionable center even
  // when the card extends underneath the reserved top band.
  if(center&&center.x>=toolRect.left-8&&center.x<=toolRect.right+8&&center.y>=toolRect.top-8&&center.y<=toolRect.bottom+8){
    tools.style.top=`${center.y+16}px`;
    toolRect=tools.getBoundingClientRect();
  }
  const nav=document.querySelector('.app-bottom-nav');
  const navRect=nav?.getBoundingClientRect();
  const navVisible=navRect&&navRect.height>0&&getComputedStyle(nav).visibility!=='hidden';
  const safeBottom=navVisible?Math.min(viewport.height-10,navRect.top-8):viewport.height-10;
  const bubbleRect=bubble.getBoundingClientRect();
  const nameplate=bubble.querySelector('.story-scene-nameplate');
  const nameRect=nameplate&&!nameplate.hidden?nameplate.getBoundingClientRect():null;
  // Font wrapping and zoom change the raised label's real height. Include
  // that overhang in both toolbar reservation and target clearance.
  const nameRise=nameRect?Math.max(0,bubbleRect.top-nameRect.top):0;
  const targetGap=16+nameRise;
  const safeTop=toolRect.bottom+nameRise+8;
  const height=bubbleRect.height;
  const coversTarget=center&&center.x>=placement.left&&center.x<=placement.left+bubbleRect.width
    &&center.y>=placement.top-nameRise-8&&center.y<=placement.top+Math.min(height,placement.maxHeight)+8;
  if(placement.top<safeTop||placement.top+Math.min(height,placement.maxHeight)>safeBottom||coversTarget){
    const above=center?Math.max(0,center.y-16-safeTop):0;
    const below=center?Math.max(0,safeBottom-Math.max(safeTop,center.y+targetGap)):safeBottom-safeTop;
    const useBelow=!center||below>=above;
    const room=Math.max(0,useBelow?below:above);
    placement.maxHeight=room;
    placement.top=useBelow?Math.max(safeTop,center?center.y+targetGap:safeTop):center.y-16-Math.min(height,room);
    placement.side=useBelow?'below':'above';
    // In short landscape screens, the minimum readable text can overflow
    // the space above a button. Put the guide beside the whole target.
    if(rect&&viewport.width>viewport.height&&room<height){
      const left=rect.left-24,right=viewport.width-rect.right-24;
      if(Math.max(left,right)>=bubbleRect.width){
        placement.side=left>=right?'left':'right';
        placement.left=left>=right?rect.left-12-bubbleRect.width:rect.right+12;
        placement.top=safeTop;
        placement.maxHeight=Math.max(0,safeBottom-safeTop);
      }
    }
  }
}

function applyTutorialPlacement(placement,hole,bubble,viewport){
  const arrow=document.getElementById('tutorialArrow');
  bubble.style.left=`${placement.left}px`;
  bubble.style.top=`${placement.top}px`;
  bubble.style.maxHeight=`${placement.maxHeight}px`;
  bubble.style.visibility='visible';
  const verticalArrow=placement.side==='above'||placement.side==='below';
  arrow?.classList.toggle('is-empty',!hole||!verticalArrow);
  if(arrow&&hole&&verticalArrow){
    arrow.className=`tutorial-arrow is-${placement.side==='below'?'up':'down'}`;
    arrow.style.left=`${Math.max(12,Math.min(viewport.width-34,hole.left+hole.width/2-11))}px`;
    arrow.style.top=`${placement.side==='below'?hole.bottom+1:hole.top-16}px`;
  }
}
function scheduleTutorialPosition(){requestAnimationFrame(()=>requestAnimationFrame(()=>{positionTutorialUi();if(typeof tutorialPresentationPosition==='function')tutorialPresentationPosition();}));}
function tutorialResolvedText(step){
  const playerName=typeof currentTutorialState==='function'?currentTutorialState().playerName:null;
  return String(step?.text||'').replaceAll('{{playerName}}',playerName||'契約者');
}
function tutorialDialogueView(step){
  if(tutorialDialogueState.step!==step){
    tutorialDialogueState.step=step;tutorialDialogueState.page=0;
    tutorialDialogueState.renderToken+=1;
  }
  tutorialFaceBookmark(step);
  const page=step?.dialogue?.[tutorialDialogueState.page];
  const view=page?{...step,...page}:step;
  const portrait=dialoguePortraitUrl(view?.portrait);
  return portrait===view?.portrait?view:{...view,portrait};
}
function tutorialDialogueHasMore(step){
  return Boolean(step?.dialogue&&tutorialDialogueState.page<step.dialogue.length-1);
}
function tutorialDialogueNeedsChoice(step){return Boolean(step?.choices&&!tutorialDialogueHasMore(step));}
function renderTutorialDialogueChoices(step){
  const root=document.getElementById('tutorialDialogueChoices');
  const token=++tutorialDialogueState.renderToken;
  if(!root?.replaceChildren)return;
  root.replaceChildren();root.hidden=!tutorialDialogueNeedsChoice(step);
  if(root.hidden)return;
  for(const choice of step.choices){
    const button=document.createElement('button');
    button.type='button';button.textContent=tutorialResolvedText({text:choice.label});
    button.addEventListener('click',()=>{
      if(token!==tutorialDialogueState.renderToken||tutorialUiState.steps[tutorialUiState.index]!==step)return;
      tutorialNext(false,choice.id);
    });
    root.appendChild(button);
  }
}
const compactDialoguePortraits = new Map([
  'gnosis-dialogue-transparent-final', 'elna_beginner', 'stella_apprentice', 'lumina_apprentice'
].map(name => {
  const base = 'images/tutorial/characters/' + name;
  return [base + '.png', base + '.compact.png'];
}));
function dialoguePortraitUrl(source) {
  return compactDialoguePortraits.get(source) || source;
}

function renderTutorialStoryStep(step){
  const overlay=document.getElementById('tutorialOverlay');
  const backdrop=document.getElementById('tutorialStoryBackdrop');
  const story=Boolean(step?.scene||step?.portrait);
  document.body.classList.toggle('tutorial-growth-skill-open',step?.id==='growth_skill_open');
  document.querySelector('#rosterSheetHost .roster-sheet-close')?.toggleAttribute('disabled',step?.id==='growth_skill_open');
  overlay?.classList.toggle('is-story-step',story);
  overlay?.classList.toggle('is-dialogue-pages',Boolean(step?.dialogue));
  // Full-body portraits support narrative dialogue, but they obscure the game
  // screen when the current step is explaining or highlighting a real UI target.
  // In UI-guide steps the speaker name remains in the bubble and the target wins.
  overlay?.classList.toggle('is-ui-guide-step',Boolean(step?.target));
  if(backdrop){
    backdrop.hidden=!step?.scene;
    backdrop.dataset.scene=step?.scene||'';
  }
}
function confirmTutorialPlayerName(event){
  event?.preventDefault?.();
  if(!tutorialUiState.active)return false;
  const step=tutorialUiState.steps[tutorialUiState.index];
  if(step?.input!=='player_name')return false;
  const input=document.getElementById('tutorialPlayerNameInput');
  const value=input?.value||'';
  const snapshot=JSON.stringify(save);
  if(typeof setTutorialPlayerName!=='function'||!setTutorialPlayerName(value)){
    input?.setCustomValidity?.('1文字以上の名前を入力してください。');
    input?.reportValidity?.();input?.focus?.();return false;
  }
  input?.setCustomValidity?.('');
  if(typeof saveGame==='function'&&!saveGame()){
    save=JSON.parse(snapshot);
    if(typeof showUiNotice==='function')showUiNotice('名前を保存できませんでした。もう一度お試しください。','warning');
    return false;
  }
  tutorialNext(true);
  return false;
}

function tutorialOwnedStarterInstance(rootId){
  if(!Array.isArray(save?.instances))return null;
  const matches=save.instances.filter(instance=>tutorialMonsterInLineage(instance?.id,rootId));
  return matches.find(instance=>instance.tutorialContract===true)
    ||matches.find(instance=>instance.id===rootId)
    ||matches[0]
    ||null;
}
function tutorialMonsterInLineage(monsterId,rootId){
  if(!monsterId||!rootId)return false;
  const pending=[rootId],visited=new Set();
  while(pending.length){
    const id=pending.shift();
    if(!id||visited.has(id))continue;
    if(id===monsterId)return true;
    visited.add(id);
    const monster=typeof by==='function'?by(id):null;
    if(monster?.evolution)pending.push(monster.evolution);
    for(const evolution of monster?.evolutions||[])pending.push(evolution?.to);
    // Special evolutions preserve the same companion, too.
    if(typeof FUSIONS!=='undefined')for(const fusion of FUSIONS){
      if(fusion.from===id)pending.push(fusion.to);
    }
  }
  return false;
}
// 新しい序章では、3体目の仲間はスライム。剣の技は使えないので、だれでも使える「強打」を渡す。
function tutorialThirdMemberRoot(){return typeof prologueV2Active==='function'&&prologueV2Active()?'slime':'elna_beginner';}
function tutorialThirdMemberName(){return tutorialThirdMemberRoot()==='slime'?'スライム':'エルナ';}
function tutorialLessonSkillId(){return tutorialThirdMemberRoot()==='slime'?'s110_002':TUTORIAL_STELLA_SKILL_ID;}
function tutorialInitialPartyReady(party=typeof getPartyInstances==='function'?getPartyInstances():[]){
  const members=party||[];
  return members.length===3
    &&TUTORIAL_STARTER_CONTRACT_IDS.every(rootId=>members.some(instance=>tutorialMonsterInLineage(instance?.id,rootId)))
    &&members.some(instance=>tutorialMonsterInLineage(instance?.id,tutorialThirdMemberRoot()));
}
function canConfirmTutorialParty(party){
  const stepId=tutorialCurrentStepId();
  if(!['party_save','expedition_party_save'].includes(stepId))return true;
  const tutorial=typeof currentTutorialState==='function'?currentTutorialState():null;
  if(tutorial?.replaying)return true;
  const ready=stepId==='party_save'?tutorialInitialPartyReady(party):tutorialExpeditionPartyReady(party);
  if(ready)return true;
  if(typeof showUiNotice==='function')showUiNotice(stepId==='party_save'
    ?`フレイガル系統、アクアロン系統、${tutorialThirdMemberName()}の3体を編成してください。`
    :`ガルドラ、アクアロン、${tutorialThirdMemberName()}の3体を編成し、フレイガルを控えにしてください。`,'warning');
  return false;
}
function handleTutorialPartySaved(){
  if(!tutorialUiState.active||!['party_save','expedition_party_save'].includes(tutorialCurrentStepId()))return false;
  tutorialNext(true);
  return true;
}

// Derive the next operation from the saved party. The existing STEP and all
// mutations remain owned by the normal party buttons/save transaction.
function tutorialExpeditionPartyGuide(){
  const party=getPartyInstances();
  const roots=['galdra','aquaron',tutorialThirdMemberRoot()];
  const matched=new Set();
  const extra=party.find(instance=>{
    const root=roots.find(id=>tutorialMonsterInLineage(instance.id,id));
    if(!root||matched.has(root))return true;
    matched.add(root);return false;
  });
  if(extra){
    const name=by(extra.id)?.name||'この仲間';
    return {uid:extra.uid,title:`${name}を控えにしよう`,text:`黄色い枠の「パーティーから外す」を押そう。案内は閉じずに操作できます。`};
  }
  const missing=roots.find(root=>!party.some(instance=>tutorialMonsterInLineage(instance.id,root)));
  if(missing){
    const candidates=(save.instances||[]).filter(instance=>instance.guest!==true&&tutorialMonsterInLineage(instance.id,missing));
    const candidate=candidates.find(instance=>typeof isInstanceOnExpedition!=='function'||!isInstanceOnExpedition(instance.uid));
    if(candidate){
      const name=by(candidate.id)?.name||'この仲間';
      return {uid:candidate.uid,title:`${name}を編成しよう`,text:`黄色い枠の「パーティーに入れる」を押そう。編成がそろったら、保存ボタンを案内します。`};
    }
    return {blocked:true,title:'編成する仲間を確認しよう',text:candidates.length?'必要な仲間が遠征中です。帰還後、この案内を再開して編成してください。':`必要な仲間が見つかりません。ガルドラ・アクアロン系統・${tutorialThirdMemberName()}系統の所持状況を確認してください。`};
  }
  if(!tutorialExpeditionPartyReady(party))return {blocked:true,title:'控えの仲間を確認しよう',text:'遠征へ送るフレイガル系統の仲間が必要です。所持状況を確認してください。'};
  return {title:'3体を確認して保存しよう',text:`ガルドラ・アクアロン系統・${tutorialThirdMemberName()}系統がそろいました。「決定」を押すと、遠征の案内へ進みます。`};
}
function refreshTutorialPartyGuide(){
  if(tutorialCurrentStepId()==='expedition_party_save'&&activeScreenId()==='partySet')renderTutorialStep();
}

function tutorialElnaContractInstance(){
  if(!Array.isArray(save?.instances))return null;
  const matches=save.instances.filter(instance=>tutorialMonsterInLineage(instance?.id,tutorialThirdMemberRoot())&&instance?.guest!==true);
  return matches.find(instance=>instance.tutorialRole==='contract_body')
    ||matches.find(instance=>instance.tutorialContract===true)
    ||matches[matches.length-1]
    ||null;
}
function commitTutorialElnaContract(){
  if(typeof currentTutorialState!=='function'||typeof addInstance!=='function')return null;
  const tutorial=currentTutorialState();
  if(tutorial.replaying)return {instance:tutorialElnaContractInstance(),replay:true};
  const snapshot=JSON.stringify(save);
  try{
    const starters=TUTORIAL_STARTER_CONTRACT_IDS.map(tutorialOwnedStarterInstance);
    if(starters.some(instance=>!instance))throw new Error('elna_contract_starters_missing');
    let instance=tutorialElnaContractInstance();
    if(!instance)instance=addInstance('elna_beginner',1,0,{tutorialContract:true,tutorialRole:'contract_body'});
    if(!instance)throw new Error('elna_contract_body_missing');
    instance.tutorialContract=true;
    instance.tutorialRole='contract_body';
    if(!tutorial.elnaContractGranted&&typeof markTutorialElnaContractGranted==='function'&&!markTutorialElnaContractGranted()){
      throw new Error('elna_contract_flag');
    }
    if(typeof setTutorialElnaGuestActive==='function')setTutorialElnaGuestActive(false);
    save.party=[...new Set([...starters.map(entry=>entry.uid),instance.uid])].slice(0,3);
    if(save.party.length!==3)throw new Error('elna_contract_party');
    if(typeof setTutorialStep==='function')setTutorialStep('elna_contract_departure');
    if(typeof saveGame==='function'&&!saveGame())throw new Error('elna_contract_save');
    try{
      if(typeof updateParty==='function')updateParty();
      if(typeof renderParty==='function')renderParty();
      if(typeof renderDex==='function')renderDex();
    }catch(error){console.error('エルナ契約後の画面更新に失敗しました。',error);}
    return {instance,replay:false};
  }catch(error){
    save=JSON.parse(snapshot);
    console.error('エルナのアニマを保存できませんでした。',error);
    if(typeof showUiNotice==='function')showUiNotice('契約状態を保存できませんでした。もう一度お試しください。','warning');
    return null;
  }
}
async function confirmTutorialElnaContract(){
  if(tutorialElnaContractBusy||!tutorialUiState.active)return false;
  const step=tutorialUiState.steps[tutorialUiState.index];
  if(step?.input!=='elna_contract')return false;
  if(typeof playContractAnimation!=='function'){
    if(typeof showUiNotice==='function')showUiNotice('契約演出を開始できませんでした。もう一度お試しください。','warning');
    return false;
  }
  tutorialElnaContractBusy=true;
  renderTutorialStep();
  const committed=commitTutorialElnaContract();
  if(!committed){
    tutorialElnaContractBusy=false;
    renderTutorialStep();
    return false;
  }
  try{
    await playContractAnimation({monsterName:'エルナのアニマ',stage:3});
  }catch(error){
    console.error('エルナの契約演出を完了できませんでした。',error);
    if(typeof showUiNotice==='function')showUiNotice('契約は保存されています。続きから再開できます。','warning');
  }finally{
    tutorialElnaContractBusy=false;
  }
  if(tutorialUiState.active&&tutorialUiState.steps[tutorialUiState.index]?.id===step.id)tutorialNext(true,null,committed.replay?null:'elna_contract_departure');
  else updateTutorialMenuSummary();
  return true;
}

function resolveTutorialTarget(step,partyGuide){
  return partyGuide?.uid
    ?[...document.querySelectorAll('#partySelectList [data-party-uid]')].find(button=>button.dataset.partyUid===partyGuide.uid)||null
    :partyGuide?.blocked?null:step?.target?document.querySelector(step.target):null;
}
function renderTutorialStep(){
  if(!tutorialUiState.active)return;
  const step=tutorialUiState.steps[tutorialUiState.index];
  if(step?.id==='skill_gacha_rates'&&typeof openGachaRates==='function'&&typeof gachaTab!=='undefined'&&gachaTab==='skill'){openGachaRates();const guide=document.getElementById('tutorialOverlay');if(guide)guide.inert=false;}
  if(!step){finishTutorialFlow();return;}
  if(typeof prologueV2InterceptStep==='function'&&prologueV2InterceptStep(step.id))return;
  recordTutorialBattleLesson(step);
  prepareTutorialStep(step);
  if(step.screenId&&activeScreenId()!==step.screenId&&!(typeof GACHA_ROUTES!=='undefined'&&GACHA_ROUTES[step.screenId]===gachaTab&&activeScreenId()==='gachaHub')){
    // A fresh page has not rendered the expedition cards yet.
    if(step.id==='expedition_active'&&typeof showExpedition==='function')showExpedition();
    else show(step.screenId);
    setTimeout(renderTutorialStep,0);
    return;
  }
  const overlay=document.getElementById('tutorialOverlay');
  const bubble=document.getElementById('tutorialBubble');
  if(!overlay||!bubble)return;
  const partyGuide=step.id==='expedition_party_save'?tutorialExpeditionPartyGuide():null;
  const baseView=partyGuide?{...tutorialDialogueView(step),...partyGuide}:tutorialDialogueView(step);
  const view=!partyGuide&&typeof prologueV2GuideView==='function'?prologueV2GuideView(step,baseView):baseView;
  if(typeof tutorialEpisodeOpening==='function'&&tutorialEpisodeOpening(step,view,overlay))return;
  renderTutorialStoryStep(view);
  bubble.scrollTop=0;
  clearTutorialTarget();
  tutorialUiState.target=resolveTutorialTarget(step,partyGuide);
  tutorialUiState.target?.classList.add('tutorial-target-active');
  if(!step.keepVisible&&step.id!=='battle_target')ensureTutorialTargetVisible(tutorialUiState.target);
  document.getElementById('tutorialProgressLabel').textContent=step.progressLabel;
  document.getElementById('tutorialProgressBar').style.width=`${(tutorialUiState.index+1)/tutorialUiState.steps.length*100}%`;
  document.getElementById('tutorialTitle').textContent=tutorialResolvedText({text:view.speaker||partyGuide?.title||view.title||step.title});
  document.getElementById('tutorialText').textContent=tutorialResolvedText(view);
  renderTutorialDialogueChoices(step);
  const nameForm=document.getElementById('tutorialNameForm');
  const nameInput=document.getElementById('tutorialPlayerNameInput');
  if(nameForm)nameForm.hidden=step.input!=='player_name';
  if(step.input==='player_name'&&nameInput){
    const savedName=typeof currentTutorialState==='function'?currentTutorialState().playerName:'';
    nameInput.value=savedName||'';
  }
  const back=document.getElementById('tutorialBackButton');
  const dialogueSkip=document.getElementById('tutorialDialogueSkipButton');
  const skip=document.getElementById('tutorialSkipButton');
  const next=document.getElementById('tutorialNextButton');
  const actions=next?.closest('.tutorial-actions');
  const requiresAction=tutorialStepRequiresAction(step);
  back.disabled=tutorialElnaContractBusy||(tutorialUiState.index===0&&tutorialDialogueState.page===0)||step.disableBack;
  if(dialogueSkip){
    dialogueSkip.hidden=tutorialDialogueSkipTargetIndex()<0;
    dialogueSkip.disabled=tutorialElnaContractBusy;
  }
  skip.disabled=tutorialElnaContractBusy;
  document.querySelector('.tutorial-pause')?.toggleAttribute('disabled',tutorialElnaContractBusy);
  skip.textContent=tutorialUiState.persist?'全体スキップ':'閉じる';
  next.textContent=tutorialDialogueHasMore(step)?'次へ':view.nextLabel||step.nextLabel||(tutorialUiState.index===tutorialUiState.steps.length-1?'完了':'次へ');
  next.hidden=requiresAction||tutorialDialogueNeedsChoice(step);
  next.disabled=requiresAction||tutorialElnaContractBusy||tutorialDialogueNeedsChoice(step);
  actions?.classList.toggle('is-target-action',requiresAction);
  actions?.classList.toggle('is-name-entry',step.input==='player_name');
  if(typeof tutorialPresentationRender==='function')tutorialPresentationRender(step,view);
  overlay.classList.remove('hidden');
  overlay.setAttribute('aria-hidden','false');
  scheduleTutorialPosition();
  if(tutorialUiState.lastFocusedStep!==step.id){
    tutorialUiState.lastFocusedStep=step.id;
    setTimeout(()=>step.input==='player_name'?nameInput?.focus({preventScroll:true}):bubble.focus({preventScroll:true}),0);
  }
}
// UI steps can share a durable checkpoint (e.g. the battle lessons).
// Keep the current overlay, page and focus until the primary write commits.
function persistTutorialStep(stepId,{chapterGate,existingExpedition=false}={}){
  return commitSaveMutation(()=>{
    if(existingExpedition&&!markTutorialExistingExpeditionGuided())throw new Error('tutorial_expedition_checkpoint');
    setTutorialStep(stepId);
    if(chapterGate!==undefined)currentTutorialState().chapterGate=chapterGate;
  });
}
function moveTutorialStep(index,{actionCompleted=false,committedStepId=null}={}){
  const step=tutorialUiState.steps[index];
  const retryButton=document.getElementById('tutorialSaveRetry');
  const checkpoint=persistedTutorialStepId(step);
  if(tutorialUiState.persist&&committedStepId!==checkpoint&&!persistTutorialStep(checkpoint,{existingExpedition:step.id==='expedition_replay'})){
    tutorialUiState.saveFailed=true;
    // A reward or dispatch can have already committed the exact destination.
    // If its later resume alias cannot be written, that step is still durable.
    if(committedStepId!==step.id){
      if(actionCompleted){
        tutorialUiState.retryIndex=index;
        if(retryButton)retryButton.hidden=false;
      }
      return false;
    }
  }
  const from=tutorialUiState.steps[tutorialUiState.index];
  if(tutorialUiState.saveFailed||(!actionCompleted&&!from.target&&!step.target))tutorialDialogueState.lockedUntil=Date.now()+250;
  tutorialUiState.saveFailed=false;tutorialUiState.retryIndex=null;
  if(retryButton)retryButton.hidden=true;
  tutorialUiState.index=index;tutorialUiState.lastFocusedStep=null;
  renderTutorialStep();updateTutorialMenuSummary();
  return true;
}
function retryTutorialStepSave(){
  if(!tutorialUiState.active||tutorialUiState.retryIndex==null)return false;
  return moveTutorialStep(tutorialUiState.retryIndex,{actionCompleted:true});
}
function startTutorialFlow(flowId,{stepId=null,persist=false,returnScreen=null,checkpointSaved=false,resumeSavedId=null,lessonReady=false}={}){
  const steps=tutorialFlowSteps(flowId);
  if(!steps.length)return false;
  // Old saves may contain an in-between lesson STEP. Re-enter through
  // the saved workbench checkpoint so its ephemeral fixed recipe is restored.
  if(!lessonReady&&['lumina_start','lumina_execute','lumina_wait'].includes(stepId)&&flowId===TUTORIAL_MAIN_FLOW_ID)stepId='lumina_alchemy';
  const resolvedStepId=resolveTutorialStellaSkillResumeStep(resolveTutorialExpeditionResumeStep(flowId,stepId,false));
  const index=tutorialStepIndex(steps,resolvedStepId);
  if(index<0)return false;
  const restoreFace=persist&&stepId&&currentTutorialState().stepId===steps[index].id;
  const checkpoint=persistedTutorialStepId(steps[index]);
  if(persist&&!checkpointSaved&&checkpoint!==resumeSavedId&&!persistTutorialStep(checkpoint,{chapterGate:false,existingExpedition:steps[index].id==='expedition_replay'}))return false;
  clearTutorialUi();
  tutorialUiState.active=true;tutorialUiState.flowId=flowId;tutorialUiState.steps=steps;
  tutorialUiState.index=index;tutorialUiState.persist=persist;
  tutorialUiState.replay=false;tutorialUiState.returnScreen=returnScreen;
  tutorialUiState.previousFocus=document.activeElement;tutorialUiState.lastFocusedStep=null;
  if(restoreFace)tutorialFaceBookmark(steps[index],true);
  renderTutorialStep();
  updateTutorialMenuSummary();
  return true;
}
// A presentation bookmark for multipage conversations. Only an already saved
// checkpoint can use it. Never move the progression cursor or replay an action.
function tutorialFaceBookmark(step, restore=false){
  if(!tutorialUiState.persist || typeof saveTransactionIdentity!=='function' || !step?.dialogue?.some(page=>page.face) ||
      currentTutorialState().stepId!==step.id)return;
  const key='story-face-page:'+saveTransactionIdentity();
  try{
    if(restore){
      const mark=JSON.parse(localStorage.getItem(key));
      if(mark?.id===step.id && Number.isInteger(mark.page) && step.dialogue[mark.page]){
        tutorialDialogueState.step=step;tutorialDialogueState.page=mark.page;
      }
    }else{
      localStorage.setItem(key,JSON.stringify({id:step.id,page:tutorialDialogueState.page}));
    }
  }catch(_error){/* A blocked storage area leaves the normal checkpoint usable. */}
}
function tutorialPrevious(){
  if(tutorialElnaContractBusy||!tutorialUiState.active||Date.now()<tutorialDialogueState.lockedUntil)return;
  if(tutorialUiState.steps[tutorialUiState.index]?.disableBack)return;
  if(tutorialDialogueState.page>0){
    tutorialDialogueState.page-=1;tutorialDialogueState.lockedUntil=Date.now()+250;
    tutorialUiState.lastFocusedStep=null;renderTutorialStep();return;
  }
  if(tutorialUiState.index<=0)return;
  const previousId=tutorialUiState.steps[tutorialUiState.index]?.previousStepId;
  const previousIndex=previousId?tutorialStepIndex(tutorialUiState.steps,previousId):tutorialUiState.index-1;
  if(previousIndex<0)return;
  return moveTutorialStep(previousIndex);
}
function tutorialLinkedStepIndex(index){
  const step=tutorialUiState.steps[index];
  if(!step)return -1;
  const linkedId=tutorialUiState.replay&&step.replayNextStepId?step.replayNextStepId:step.nextStepId;
  if(linkedId)return tutorialStepIndex(tutorialUiState.steps,linkedId);
  return index<tutorialUiState.steps.length-1?index+1:-1;
}
function tutorialDialogueSkipTargetIndex(){
  if(!tutorialUiState.active)return -1;
  const current=tutorialUiState.steps[tutorialUiState.index];
  if(!current||current.choices||tutorialStepRequiresAction(current)||current.transition||current.input||current.waitForEvent||current.continueAt)return -1;
  let index=tutorialUiState.index;
  const visited=new Set([index]);
  while(visited.size<=tutorialUiState.steps.length){
    const nextIndex=tutorialLinkedStepIndex(index);
    if(nextIndex<0||visited.has(nextIndex))return -1;
    visited.add(nextIndex);
    const next=tutorialUiState.steps[nextIndex];
    if(next.choices||tutorialStepRequiresAction(next)||next.transition||next.input||next.waitForEvent||next.continueAt||nextIndex===tutorialUiState.steps.length-1)return nextIndex;
    index=nextIndex;
  }
  return -1;
}
function skipTutorialDialogue(){
  if(tutorialElnaContractBusy||!tutorialUiState.active||Date.now()<tutorialDialogueState.lockedUntil)return false;
  const nextIndex=tutorialDialogueSkipTargetIndex();
  if(nextIndex<0)return false;
  if(typeof tutorialStopAuto==='function')tutorialStopAuto();
  return moveTutorialStep(nextIndex);
}
function tutorialStepCanAdvance(step){
  if(!step?.requiredPartyMin&&!step?.requiredPartyMax)return true;
  const count=typeof getPartyInstances==='function'?getPartyInstances().length:0;
  const below=step.requiredPartyMin&&count<step.requiredPartyMin;
  const above=step.requiredPartyMax&&count>step.requiredPartyMax;
  if(!below&&!above)return true;
  if(typeof showUiNotice==='function')showUiNotice(`パーティーを${step.requiredPartyMin||1}〜${step.requiredPartyMax||3}体で編成してください。`,'warning');
  return false;
}
function checkpointTutorialFlow(step){
  const returnScreen=tutorialUiState.returnScreen;
  if(tutorialUiState.persist&&step?.continueAt&&!persistTutorialStep(step.continueAt))return false;
  clearTutorialUi();restoreTutorialReturnScreen(returnScreen);updateTutorialMenuSummary();
  return true;
}
function checkpointTutorialChapter(nextStepId){
  if(!tutorialUiState.persist||!nextStepId)return false;
  if(!persistTutorialStep(nextStepId,{chapterGate:true}))return false;
  if(typeof prologueV2InterceptStep==='function'&&prologueV2InterceptStep(nextStepId))return true;
  clearTutorialUi();
  if(typeof show==='function')show('storyMode');
  updateTutorialMenuSummary();
  return true;
}
function queueTutorialActionAdvance(stepId=tutorialCurrentStepId()){
  if(!tutorialUiState.active||tutorialUiState.retryIndex!=null||!stepId||tutorialCurrentStepId()!==stepId||tutorialUiState.advancePendingStepId===stepId)return false;
  tutorialUiState.advancePendingStepId=stepId;
  setTimeout(()=>{
    if(tutorialUiState.advancePendingStepId===stepId)tutorialUiState.advancePendingStepId=null;
    if(tutorialUiState.active&&tutorialCurrentStepId()===stepId)tutorialNext(true);
  },0);
  return true;
}
function tutorialShouldUseReplayNextStep(step){
  if(tutorialUiState.replay)return true;
  if(step?.transition==='prepare_lumina_alchemy'
    &&typeof currentTutorialState==='function'
    &&currentTutorialState()?.alchemyLessonCompleted===true)return true;
  return step?.id==='expedition_intro'&&tutorialShouldUseExistingExpeditionPath(step.id);
}
function tutorialNext(actionCompleted=false,choiceId=null,committedStepId=null){
  if(tutorialUiState.retryIndex!=null)return retryTutorialStepSave();
  if(actionCompleted!==true&&choiceId===null&&typeof tutorialPresentationFinishTyping==='function'&&tutorialPresentationFinishTyping())return;
  if(!tutorialUiState.active||tutorialElnaContractBusy&&actionCompleted!==true)return;
  if(actionCompleted!==true&&Date.now()<tutorialDialogueState.lockedUntil)return;
  const step=tutorialUiState.steps[tutorialUiState.index];
  if(step?.dialogue){
    tutorialDialogueView(step);
    if(Date.now()<tutorialDialogueState.lockedUntil)return;
    if(tutorialDialogueHasMore(step)){
      if(choiceId!==null)return;
      tutorialDialogueState.page+=1;tutorialDialogueState.lockedUntil=Date.now()+250;
      tutorialUiState.lastFocusedStep=null;renderTutorialStep();return;
    }
    if(step.choices&&!step.choices.some(choice=>choice.id===choiceId))return;
  }
  if(step?.input==='elna_contract'&&actionCompleted!==true){void confirmTutorialElnaContract();return;}
  if(tutorialStepRequiresAction(step)&&actionCompleted!==true)return;
  if(!tutorialStepCanAdvance(step))return;
  if(step?.transition){
    if(!runTutorialTransition(step.transition))return false;
    if(tutorialUiState.persist)committedStepId=currentTutorialState().stepId;
  }
  if(step?.waitForEvent){
    const waitScreen=activeScreenId();
    if(tutorialUiState.persist&&!persistTutorialStep(persistedTutorialStepId(step)))return false;
    clearTutorialUi();tutorialRankUpWaitScreen=waitScreen;updateTutorialMenuSummary();return;
  }
  let nextStepId=tutorialShouldUseReplayNextStep(step)&&step?.replayNextStepId?step.replayNextStepId:step?.nextStepId;
  if(step?.id==='expedition_suitability'&&tutorialHasActivePrologueExpedition())nextStepId='expedition_active';
  nextStepId=tutorialRetryBattleGuideStep(step,nextStepId);
  if(step?.chapterBreak&&nextStepId)return checkpointTutorialChapter(nextStepId);
  if(!nextStepId&&tutorialUiState.index>=tutorialUiState.steps.length-1){
    if(step?.continueAt)return checkpointTutorialFlow(step);
    finishTutorialFlow();return;
  }
  const nextIndex=nextStepId?tutorialStepIndex(tutorialUiState.steps,nextStepId):tutorialUiState.index+1;
  if(nextIndex<0)return false;
  const moved=moveTutorialStep(nextIndex,{actionCompleted,committedStepId});
  if(moved&&(step.dialogue||step.transition))tutorialDialogueState.lockedUntil=Date.now()+250;
  return moved;
}
function restoreTutorialReturnScreen(returnScreen){
  if(returnScreen&&activeScreenId()!==returnScreen&&document.getElementById(returnScreen))show(returnScreen);
}
function finishTutorialFlow(){
  if(!tutorialUiState.active)return;
  const persist=tutorialUiState.persist;
  const returnScreen=tutorialUiState.returnScreen;
  const flowId=tutorialUiState.flowId;
  if(persist&&flowId===TUTORIAL_MAIN_FLOW_ID&&typeof prologueV2InterceptStep==='function'&&prologueV2InterceptStep('prologue_epilogue'))return;
  const enterPart2=persist&&flowId===TUTORIAL_MAIN_FLOW_ID&&!currentTutorialState().replaying;
  if(persist){
    if(flowId===TUTORIAL_MAIN_FLOW_ID){if(!commitTutorialPrologueCompletion())return;}
    else if(!commitSaveMutation(()=>completeTutorial()))return;
  }
  clearTutorialUi();
  if(flowId===TUTORIAL_MAIN_FLOW_ID&&typeof show==='function'){
    if(!enterPart2||typeof openProloguePart2!=='function'||!openProloguePart2('pb_07'))show('home');
  }
  else restoreTutorialReturnScreen(returnScreen);
  updateTutorialMenuSummary();
}
function pauseTutorial(){
  if(tutorialElnaContractBusy||!tutorialUiState.active)return;
  const returnScreen=tutorialUiState.returnScreen;
  clearTutorialUi();restoreTutorialReturnScreen(returnScreen);updateTutorialMenuSummary();
  if(typeof scheduleContractorRankUpPresentation==='function')scheduleContractorRankUpPresentation();
}
function tutorialSkipRewardInstance(id,extraFields=null){
  const existing=Array.isArray(save?.instances)?save.instances.find(instance=>tutorialMonsterInLineage(instance?.id,id)&&instance?.guest!==true):null;
  return existing||(typeof addInstance==='function'?addInstance(id,1,0,extraFields):null);
}
function commitTutorialFullSkip(){
  if(typeof currentTutorialState!=='function'||typeof save==='undefined')return false;
  const snapshot=JSON.stringify(save);
  try{
    currentTutorialState();
    const starters=TUTORIAL_STARTER_CONTRACT_IDS.map(id=>tutorialSkipRewardInstance(id,{tutorialContract:true}));
    const elna=tutorialSkipRewardInstance(tutorialThirdMemberRoot(),{tutorialContract:true,tutorialRole:'contract_body'});
    const alchemyPartner=tutorialSkipRewardInstance(TUTORIAL_LUMINA_ALCHEMY.resultId,{tutorialAlchemyLesson:true});
    if(starters.some(instance=>!instance)||!elna||!alchemyPartner)throw new Error('tutorial_skip_contract_reward');
    elna.tutorialContract=true;elna.tutorialRole='contract_body';alchemyPartner.tutorialAlchemyLesson=true;

    const cardWasGranted=currentTutorialState().stellaSkillCardGranted===true;
    const lessonSkillId=tutorialLessonSkillId();
    if(typeof SKILL_BY_ID!=='object'||!SKILL_BY_ID[lessonSkillId])throw new Error('tutorial_skip_skill_missing');
    if(!save.skillCards||typeof save.skillCards!=='object')save.skillCards={};
    if(!cardWasGranted){
      save.skillCards[lessonSkillId]=Math.max(0,Math.floor(Number(save.skillCards[lessonSkillId])||0))+1;
    }else save.skillCards[lessonSkillId]=Math.max(1,Math.floor(Number(save.skillCards[lessonSkillId])||0));
    for(const flag of TUTORIAL_REQUIRED_SKIP_FLAGS){
      if(currentTutorialState()[flag]===true)continue;
      if(typeof markTutorialOnce!=='function'||!markTutorialOnce(flag))throw new Error(`tutorial_skip_flag_${flag}`);
    }
    if(typeof setTutorialElnaGuestActive==='function')setTutorialElnaGuestActive(false);
    const aquaron=starters.find(instance=>tutorialMonsterInLineage(instance.id,'aquaron'));
    if(!aquaron)throw new Error('tutorial_skip_party_reward');
    save.party=[alchemyPartner.uid,aquaron.uid,elna.uid];
    save.progress.storyFlags={...(save.progress.storyFlags||{}),prologueCompleted:true};
    skipTutorial();
    if(typeof saveGame!=='function'||!saveGame())throw new Error('tutorial_skip_save');
    tutorialBattleSession.active=false;tutorialBattleSession.kind=null;tutorialBattleSession.enemyQueue=[];
    if(typeof deactivateTutorialAlchemyLesson==='function')deactivateTutorialAlchemyLesson();
    try{
      if(typeof updateParty==='function')updateParty();
      if(typeof renderParty==='function')renderParty();
      if(typeof renderDex==='function')renderDex();
      if(typeof updateItems==='function')updateItems();
      if(typeof updateAppResourceBar==='function')updateAppResourceBar();
    }catch(error){console.error('序章スキップ後の画面更新に失敗しました。',error);}
    return true;
  }catch(error){
    save=JSON.parse(snapshot);
    console.error('序章のスキップ状態を保存できませんでした。',error);
    if(typeof showUiNotice==='function')showUiNotice('序章のスキップ状態を保存できませんでした。もう一度お試しください。','warning');
    return false;
  }
}
let tutorialSkipConfirmBusy=false;
async function requestTutorialSkip(){
  if(tutorialSkipConfirmBusy||tutorialElnaContractBusy||!tutorialUiState.active)return;
  if(!tutorialUiState.persist){pauseTutorial();return;}
  const owner=save, steps=tutorialUiState.steps, index=tutorialUiState.index;
  const checkpoint=save.progress?.tutorial?.stepId;
  tutorialSkipConfirmBusy=true;
  try{
    if(!await gameConfirm({title:'チュートリアルをスキップ',body:'必須チュートリアルを全体スキップしますか？ 必須報酬を受け取り、自由行動へ移ります。',okLabel:'全体スキップする'}))return;
    if(save!==owner||tutorialElnaContractBusy||!tutorialUiState.active||!tutorialUiState.persist||tutorialUiState.steps!==steps||tutorialUiState.index!==index||save.progress?.tutorial?.stepId!==checkpoint)return;
    if(!commitTutorialFullSkip())return;
    clearTutorialUi();
    if(typeof show==='function')show('home');
    updateTutorialMenuSummary();
  }finally{tutorialSkipConfirmBusy=false;}
}
function clearTutorialUi(){
  if(typeof tutorialPresentationStop==='function')tutorialPresentationStop();
  tutorialRankUpWaitScreen=null;
  tutorialUiState.saveFailed=false;tutorialUiState.retryIndex=null;
  const retryButton=document.getElementById('tutorialSaveRetry');
  if(retryButton)retryButton.hidden=true;
  if(typeof closeGachaRates==='function')closeGachaRates();
  const overlay=document.getElementById('tutorialOverlay');
  clearTutorialTarget();
  overlay?.classList.add('hidden');overlay?.setAttribute('aria-hidden','true');
  renderTutorialStoryStep(null);
  const previousFocus=tutorialUiState.previousFocus;
  tutorialUiState.active=false;tutorialUiState.flowId=null;tutorialUiState.steps=[];
  tutorialUiState.index=0;tutorialUiState.persist=false;tutorialUiState.replay=false;
  tutorialUiState.returnScreen=null;tutorialUiState.previousFocus=null;tutorialUiState.lastFocusedStep=null;tutorialUiState.advancePendingStepId=null;
  tutorialDialogueState.step=null;tutorialDialogueState.page=0;tutorialDialogueState.lockedUntil=0;tutorialDialogueState.renderToken+=1;
  const choices=document.getElementById('tutorialDialogueChoices');
  if(choices){choices.hidden=true;choices.replaceChildren?.();}
  previousFocus?.focus?.({preventScroll:true});
}

function updateTutorialMenuSummary(){
  const button=document.getElementById('tutorialMenuButton');
  const summary=document.getElementById('tutorialMenuSummary');
  if(!button||!summary||typeof currentTutorialState!=='function')return;
  const tutorial=currentTutorialState();
  button.hidden=tutorial.status!=='in_progress';
  summary.textContent=tutorial.chapterGate?'次の話を始める':'中断したところから再開';
}
function openTutorialFromMenu(){
  const returnScreen=activeScreenId()||'moreMenu';
  const mainSteps=tutorialFlowSteps(TUTORIAL_MAIN_FLOW_ID);
  if(mainSteps.length&&typeof currentTutorialState==='function'){
    const tutorial=currentTutorialState();
    if(tutorial.status!=='in_progress')return false;
    if(typeof prologueV2Active==='function'&&prologueV2Active())return openPrologueV2();
    return startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{
      stepId:tutorial.stepId||mainSteps[0].id,persist:true,returnScreen
    });
  }
  return false;
}
function resumeTutorialIfNeeded(){
  if(document.body.classList.contains('title-mode')||typeof currentTutorialState!=='function')return false;
  if(typeof prologueV2Active==='function'&&prologueV2Active())return prologueV2AutoResume();
  const tutorial=currentTutorialState();
  if(tutorialShouldAutoStart())return startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{persist:true});
  if(tutorial.status!=='in_progress')return false;
  if(tutorial.chapterGate){if(typeof show==='function')show('storyMode');return true;}
  return startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{stepId:tutorial.stepId,persist:true,resumeSavedId:tutorial.stepId});
}
function resumeTutorialMainFlowAfterEvent(stepId,_replaying=false,{checkpointSaved=false}={}){
  if(!stepId)return false;
  const resume=()=>{
    const tutorial=typeof currentTutorialState==='function'?currentTutorialState():null;
    if(!tutorial||tutorial.status!=='in_progress')return false;
    return startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{stepId,persist:true,checkpointSaved});
  };
  // External renderers (battle result, contract animation and alchemy result)
  // finish their own DOM update in the current call stack. Reopen the guide on
  // the next task so that their final paint cannot hide or replace it.
  if(typeof setTimeout==='function'){setTimeout(resume,0);return true;}
  return resume();
}
function tutorialFeatureGuideForScreen(screenId){
  return ({
    alchemy:['alchemy',TUTORIAL_ALCHEMY_FLOW_ID],
    expedition:['expedition',TUTORIAL_EXPEDITION_FLOW_ID],
    fusion:['evolutionFusion',TUTORIAL_FUSION_FLOW_ID],
    evolution:['evolution',TUTORIAL_EVOLUTION_FLOW_ID],
    skillEdit:['skillCards',TUTORIAL_SKILL_CARDS_FLOW_ID],
    skillGacha:['skillGacha',TUTORIAL_SKILL_GACHA_FLOW_ID],
    dexHub:['dex',TUTORIAL_DEX_FLOW_ID],
    shop:['shopItems',TUTORIAL_SHOP_ITEMS_FLOW_ID],
    battleItemSelect:['battleItems',TUTORIAL_BATTLE_ITEMS_FLOW_ID],
    contractorRank:['contractorRank',TUTORIAL_CONTRACTOR_RANK_FLOW_ID],
    contractorTitles:['contractorTitles',TUTORIAL_CONTRACTOR_TITLES_FLOW_ID]
  })[screenId]||null;
}
function handleTutorialScreenChange(screenId){
  updateTutorialMenuSummary();
  if(tutorialUiState.active){setTimeout(renderTutorialStep,0);return;}
  const guide=tutorialFeatureGuideForScreen(screenId);
  if(guide)setTimeout(()=>startTutorialFeatureGuide(guide[0],guide[1]),0);
}
function offerGoldenLandTutorialGuide(){
  return startTutorialFeatureGuide('goldenLand',TUTORIAL_GOLDEN_LAND_FLOW_ID);
}

function ensureTutorialStarterContracts(checkpoint=null){
  if(typeof currentTutorialState!=='function'||typeof addInstance!=='function')return false;
  const tutorial=currentTutorialState();
  // A replay can start from an old completed save that never received the
  // current prologue party, or after one of those bodies is no longer owned.
  // The battle layer supplies temporary replay-only instances in that case;
  // never grant or save rewards merely to make a replay work.
  if(tutorial.replaying)return TUTORIAL_STARTER_CONTRACT_IDS.every(id=>typeof by==='function'&&by(id));
  const snapshot=JSON.stringify(save);
  try{
    const starters=TUTORIAL_STARTER_CONTRACT_IDS.map(id=>tutorialOwnedStarterInstance(id)||addInstance(id,1,0,{tutorialContract:true}));
    if(starters.some(instance=>!instance))throw new Error('starter_contract_missing');
    if(!tutorial.starterContractsGranted&&typeof markTutorialStarterContractsGranted==='function'&&!markTutorialStarterContractsGranted())throw new Error('starter_contract_flag');
    save.party=starters.map(instance=>instance.uid);
    if(typeof setTutorialElnaGuestActive==='function')setTutorialElnaGuestActive(true);
    if(checkpoint)setTutorialStep(checkpoint);
    if(typeof saveGame==='function'&&!saveGame())throw new Error('starter_contract_save');
    if(typeof updateParty==='function')updateParty();
    return true;
  }catch(error){
    save=JSON.parse(snapshot);
    console.error('序章のアニマを準備できませんでした。',error);
    if(typeof showUiNotice==='function')showUiNotice('アニマを準備できませんでした。もう一度お試しください。','warning');
    return false;
  }
}
function tutorialElnaGuestInstance(){
  return {...TUTORIAL_ELNA_GUEST,equippedSkills:[]};
}
function tutorialReplayContractInstance(id,index=0){
  return {
    uid:`tutorial_replay_${id}_${index}`,id,sourceId:id,level:1,exp:0,
    locked:true,guest:true,tutorialRole:'replay_contract',equippedSkills:[]
  };
}
function tutorialBattlePartyInstances(defaultParty=[]){
  if(!tutorialBattleSession.active)return defaultParty;
  const replaying=typeof currentTutorialState==='function'&&currentTutorialState()?.replaying===true;
  const starters=TUTORIAL_STARTER_CONTRACT_IDS.map((id,index)=>
    tutorialOwnedStarterInstance(id)||(replaying?tutorialReplayContractInstance(id,index):null)
  ).filter(Boolean);
  if(starters.length!==TUTORIAL_STARTER_CONTRACT_IDS.length)return defaultParty;
  if(tutorialBattleSession.kind==='stella_mock'){
    const elna=tutorialElnaContractInstance()||(replaying?tutorialReplayContractInstance(tutorialThirdMemberRoot(),2):null);
    return elna?[...starters,elna]:starters;
  }
  if(tutorialBattleSession.kind!=='elna_rescue')return defaultParty;
  return [...starters,tutorialElnaGuestInstance()];
}
function tutorialRescueRequest(){
  const map=MAPS.find(entry=>entry.id===TUTORIAL_FIRST_HUNT.mapId);
  const slime=by(TUTORIAL_FIRST_HUNT.enemyId);
  if(!map||!slime)return null;
  const request=createHuntRequest(map,slime,TUTORIAL_FIRST_HUNT.difficultyId,[],{allowOvertier:false,enemyLevel:1,hpMultiplier:.85,attackMultiplier:.85});
  request.battleMode='single';request.secondEnemyId=null;request.invasionEnemyId=null;request.invasionTurn=null;
  request.tutorialRescue=true;request.enemyIds=[...TUTORIAL_RESCUE_ENEMY_IDS];
  return registerHuntRequest(request);
}
function startTutorialRescueBattle(){
  if(tutorialTransitionBusy||!ensureTutorialStarterContracts(tutorialUiState.persist?'elna_rescue_start':null))return false;
  tutorialTransitionBusy=true;
  tutorialBattleSession.active=true;tutorialBattleSession.kind='elna_rescue';
  tutorialBattleSession.firstSkillUsed=false;tutorialBattleSession.enemyQueue=TUTORIAL_RESCUE_ENEMY_IDS.slice(1);
  try{
    const request=tutorialRescueRequest();
    if(!request)throw new Error('rescue_request_missing');
    partyBattle=[];
    startChosenBattle(TUTORIAL_FIRST_HUNT.mapId,TUTORIAL_FIRST_HUNT.enemyId,TUTORIAL_FIRST_HUNT.difficultyId,request.requestId);
    const guestReady=partyBattle.length===3&&partyBattle.some(entry=>entry.inst?.guest===true&&entry.inst?.sourceId==='elna_beginner');
    const ready=activeScreenId()==='battle'&&player?.id&&enemy?.id==='slime'&&guestReady;
    if(!ready)throw new Error('rescue_battle_not_ready');
    return true;
  }catch(error){
    console.error('エルナ救援戦を開始できませんでした。',error);
    tutorialBattleSession.active=false;tutorialBattleSession.kind=null;tutorialBattleSession.enemyQueue=[];
    partyBattle=[];
    if(typeof showUiNotice==='function')showUiNotice('救援戦を開始できませんでした。もう一度お試しください。','warning');
    return false;
  }finally{
    tutorialTransitionBusy=false;
  }
}
function failTutorialRescueBattle(reason){
  if(typeof resetBattleTransientEffects==='function')resetBattleTransientEffects();
  console.error('エルナ救援戦の敵を準備できませんでした。',reason);
  tutorialBattleSession.enemyQueue=[];
  if(typeof showBattleOutcome==='function')showBattleOutcome({kind:'retreat',title:'救援戦を再準備',note:'スライムを準備できませんでした。進行を保持して再挑戦できます。'});
  handleTutorialBattleOutcome('error');
  busy=true;if(typeof renderBattleInputState==='function')renderBattleInputState();
  return true;
}
function continueTutorialRescueWave(){
  if(!isTutorialRescueBattleActive()||!tutorialBattleSession.enemyQueue.length)return false;
  const nextId=tutorialBattleSession.enemyQueue[0];
  const nextEnemy=by(nextId);
  if(!nextEnemy)return failTutorialRescueBattle('rescue_enemy_missing');
  busy=true;if(typeof renderBattleInputState==='function')renderBattleInputState();
  try{
    enemy=structuredClone(nextEnemy);eHp=enemyMaxHp();eAtk=1;eGuard=false;eStatus=null;
    ePoisonTurns=0;eParalysisTurns=0;eConfusionTurns=0;eSleepTurns=0;eFreezeTurns=0;eFlareCharge=false;eAquaShield=false;
    battleRewardGranted=false;
    if(typeof forgetBattleEnemyFeedback==='function')forgetBattleEnemyFeedback();
    setupBattle();
    if(enemy?.id!==nextId||eHp<=0)throw new Error('rescue_enemy_not_ready');
    tutorialBattleSession.enemyQueue.shift();
    const log=document.getElementById('log');
    if(log)log.innerHTML='<b>もう1体のスライム</b>が飛び出した！ エルナを守りながら戦おう！';if(typeof captureBattleLog==='function')captureBattleLog();
    busy=false;if(typeof renderBattleInputState==='function')renderBattleInputState();
    return true;
  }catch(error){
    return failTutorialRescueBattle(error);
  }
}
function tutorialStellaMockRequest(){
  const map=MAPS.find(entry=>entry.id===TUTORIAL_STELLA_MOCK.mapId);
  const target=by(TUTORIAL_STELLA_MOCK.enemyId);
  if(!map||!target)return null;
  const request=createHuntRequest(map,target,TUTORIAL_STELLA_MOCK.difficultyId,[],{allowOvertier:false,enemyLevel:1,hpMultiplier:.85,attackMultiplier:.85});
  request.battleMode='single';request.secondEnemyId=null;request.invasionEnemyId=null;request.invasionTurn=null;
  request.tutorialStellaMock=true;
  return registerHuntRequest(request);
}
function startTutorialStellaMockBattle(){
  if(tutorialTransitionBusy)return false;
  tutorialTransitionBusy=true;
  tutorialBattleSession.active=true;tutorialBattleSession.kind='stella_mock';
  tutorialBattleSession.firstSkillUsed=false;tutorialBattleSession.advantageUsed=false;tutorialBattleSession.enemyQueue=[];
  try{
    const request=tutorialStellaMockRequest();
    if(!request)throw new Error('stella_mock_request_missing');
    partyBattle=[];
    startChosenBattle(TUTORIAL_STELLA_MOCK.mapId,TUTORIAL_STELLA_MOCK.enemyId,TUTORIAL_STELLA_MOCK.difficultyId,request.requestId);
    const ready=activeScreenId()==='battle'&&player?.id&&partyBattle.length>0&&enemy?.id===TUTORIAL_STELLA_MOCK.enemyId;
    if(!ready)throw new Error('stella_mock_battle_not_ready');
    const log=document.getElementById('log');
    if(log)log.textContent='王都でステラとの戦闘が始まった！';
    return true;
  }catch(error){
    console.error('ステラとの戦闘を開始できませんでした。',error);
    tutorialBattleSession.active=false;tutorialBattleSession.kind=null;tutorialBattleSession.advantageUsed=false;
    partyBattle=[];
    if(typeof showUiNotice==='function')showUiNotice('ステラとの戦闘を開始できませんでした。もう一度お試しください。','warning');
    return false;
  }finally{
    tutorialTransitionBusy=false;
  }
}
// Historical hook/DOM names remain compatible; every selectable move is valid.
function isTutorialStellaMockAdvantageMove(move,actor=typeof activeInstance!=='undefined'?activeInstance:null,target=typeof enemy!=='undefined'?enemy:null){
  return isTutorialStellaMockBattleActive()&&Array.isArray(move)&&Boolean(actor?.id)&&target?.id===TUTORIAL_STELLA_MOCK.enemyId;
}
function completeTutorialStellaMockVictory(){
  if(!isTutorialStellaMockBattleActive())return false;
  battleRewardGranted=true;
  if(typeof resetKokoroLinkBattleState==='function')resetKokoroLinkBattleState();
  if(typeof completeBattleTurn==='function')completeBattleTurn();
  eHp=0;pStatus=null;eStatus=null;pPoisonTurns=0;ePoisonTurns=0;
  const log=document.getElementById('log');
  if(log)log.innerHTML='<b>ステラに勝利した！</b>';if(typeof captureBattleLog==='function')captureBattleLog();
  handleTutorialBattleOutcome('victory',{kind:'victory',title:'ステラに勝利',note:'この戦闘では通常の討伐報酬・契約判定は発生しません。'});
  busy=true;if(typeof renderBattleInputState==='function')renderBattleInputState();
  return true;
}
function runTutorialTransition(transition){
  if(transition==='start_elna_rescue')return startTutorialRescueBattle();
  if(transition==='grant_stella_skill_card')return Boolean(commitTutorialStellaSkillCard());
  if(transition==='start_stella_mock_battle'){
    if(tutorialUiState.persist&&!persistTutorialStep('stella_mock_battle'))return false;
    return startTutorialStellaMockBattle();
  }
  if(transition==='prepare_lumina_alchemy')return prepareTutorialLuminaAlchemy();
  return false;
}

function tutorialSupplyRewardMaterialEntries(){
  return TUTORIAL_ALCHEMY_SUPPLY_REWARD.materials.map(itemId=>({itemId,item:ITEM_BY_ID[itemId]}));
}
function tutorialSupplyRequestIsPending(){
  if(typeof currentTutorialState!=='function')return false;
  const tutorial=currentTutorialState();
  return (tutorial.status==='in_progress'||tutorial.replaying)&&[
    'home_requests','request_board','request_accept'
  ].includes(tutorial.stepId);
}
function shouldOfferTutorialSupplyRequest(){
  return tutorialSupplyRequestIsPending()||[
    'home_requests','request_board','request_accept'
  ].includes(tutorialCurrentStepId());
}
function renderTutorialSupplyRequest(list){
  if(!list||!shouldOfferTutorialSupplyRequest())return false;
  const current=tutorialCurrentStepId();
  const canOpen=current==='request_accept';
  const materials=tutorialSupplyRewardMaterialEntries();
  if(materials.some(entry=>!entry.item?.alchemyMaterial))return false;
  list.innerHTML=`<article class="enemy-choice-card difficulty-card-easy tutorial-request-card" data-tutorial-request-report>
    <div class="hunt-card-body">
      <div class="hunt-card-badges"><span class="hunt-recommended">序章依頼</span></div>
      <div class="tutorial-request-summary"><small>救援報告</small><h2>エルナ救援の報告</h2><p>草原での救援を依頼所へ報告しよう。</p></div>
      <div class="hunt-primary-rewards"><span><small>COIN</small><strong>250</strong></span><span><small>MATERIAL</small><strong>4種</strong></span></div>
      <p class="hunt-danger">受け取った素材とコインは、後の錬成で使います。</p>
      <button type="button" class="hunt-accept-button" data-tutorial-request-open onclick="openTutorialSupplyRequest()" ${canOpen?'':'disabled'}>報告して報酬を確認 ›</button>
    </div></article>`;
  return true;
}
function openTutorialSupplyRequest(){
  if(tutorialCurrentStepId()!=='request_accept')return false;
  tutorialNext(true);
  return true;
}
function renderTutorialSupplyReward(){
  const list=document.getElementById('tutorialRequestRewardList');
  const status=document.getElementById('tutorialRequestRewardStatus');
  const button=document.getElementById('tutorialRequestClaimButton');
  if(!list||!status||!button)return false;
  const tutorial=typeof currentTutorialState==='function'?currentTutorialState():null;
  const alreadyGranted=tutorial?.alchemySuppliesGranted===true;
  list.innerHTML=`<span><small>COIN</small><strong>250枚</strong></span>${tutorialSupplyRewardMaterialEntries().map(({item})=>
    `<span><small>${item?.icon||'📦'} MATERIAL</small><strong>${item?.name||'錬成素材'} ×1</strong></span>`
  ).join('')}`;
  status.textContent=alreadyGranted&&!tutorial?.replaying
    ?'報酬は受取済みです。素材とコインは保持されています。'
    :'この報酬は一度だけ受け取れます。途中で再開しても二重には増えません。';
  const canClaim=tutorialCurrentStepId()==='request_reward_claim'&&!tutorialSupplyRewardBusy;
  button.disabled=!canClaim;
  button.textContent=tutorialSupplyRewardBusy?'保存中…':alreadyGranted&&!tutorial?.replaying?'受取済みを確認':'報酬を受け取る';
  return true;
}
function commitTutorialAlchemySupplyReward(){
  if(typeof currentTutorialState!=='function'||typeof save==='undefined')return null;
  const tutorial=currentTutorialState();
  if(tutorial.replaying)return {granted:false,replay:true};
  const snapshot=JSON.stringify(save);
  try{
    const alreadyGranted=tutorial.alchemySuppliesGranted===true;
    if(!alreadyGranted){
      if(typeof ensureContractScrollItem==='function')ensureContractScrollItem();
      const materials=tutorialSupplyRewardMaterialEntries();
      if(materials.some(entry=>!entry.item?.alchemyMaterial))throw new Error('tutorial_alchemy_material_missing');
      save.coins=Math.max(0,Number(save.coins)||0)+TUTORIAL_ALCHEMY_SUPPLY_REWARD.coins;
      materials.forEach(({itemId})=>{
        save.items[itemId]=Math.max(0,Number(save.items[itemId])||0)+1;
        if(typeof registerItemDex==='function')registerItemDex(itemId);
      });
      if(typeof markTutorialAlchemySuppliesGranted!=='function'||!markTutorialAlchemySuppliesGranted()){
        throw new Error('tutorial_alchemy_reward_flag');
      }
    }
    if(typeof setTutorialStep==='function')setTutorialStep('request_reward_received');
    if(typeof saveGame!=='function'||!saveGame())throw new Error('tutorial_alchemy_reward_save');
    if(typeof updateItems==='function')updateItems();
    if(typeof updateAppResourceBar==='function')updateAppResourceBar();
    return {granted:!alreadyGranted,replay:false};
  }catch(error){
    save=JSON.parse(snapshot);
    console.error('序章依頼の報酬を保存できませんでした。',error);
    if(typeof showUiNotice==='function')showUiNotice('報酬を保存できませんでした。もう一度お試しください。','warning');
    return null;
  }
}
function claimTutorialAlchemySupplyReward(){
  if(tutorialSupplyRewardBusy||tutorialCurrentStepId()!=='request_reward_claim')return false;
  tutorialSupplyRewardBusy=true;
  renderTutorialSupplyReward();
  const result=commitTutorialAlchemySupplyReward();
  tutorialSupplyRewardBusy=false;
  renderTutorialSupplyReward();
  if(!result)return false;
  if(tutorialUiState.active&&tutorialCurrentStepId()==='request_reward_claim')tutorialNext(true,null,result.replay?null:'request_reward_received');
  else updateTutorialMenuSummary();
  return true;
}

function tutorialLuminaAlchemyResourceEntries(){
  return TUTORIAL_LUMINA_ALCHEMY.materials.map(itemId=>({itemId,item:ITEM_BY_ID[itemId]}));
}
function tutorialLuminaAlchemyHasResources(){
  return Number(save?.coins||0)>=TUTORIAL_LUMINA_ALCHEMY.coins
    &&tutorialLuminaAlchemyResourceEntries().every(({itemId,item})=>item?.alchemyMaterial&&Number(save?.items?.[itemId]||0)>=1);
}
function prepareTutorialLuminaAlchemy(){
  if(typeof currentTutorialState!=='function'||typeof save==='undefined')return false;
  const tutorial=currentTutorialState();
  if(tutorial.replaying||tutorial.alchemyLessonCompleted===true){
    if(typeof deactivateTutorialAlchemyLesson==='function')deactivateTutorialAlchemyLesson();
    if(typeof showAlchemy==='function')showAlchemy();
    return true;
  }
  const snapshot=JSON.stringify(save);
  try{
    if(tutorial.alchemyLessonPrepared!==true){
      const resources=tutorialLuminaAlchemyResourceEntries();
      if(resources.some(({item})=>!item?.alchemyMaterial))throw new Error('tutorial_lumina_material_missing');
      save.coins=Math.max(Number(save.coins)||0,TUTORIAL_LUMINA_ALCHEMY.coins);
      resources.forEach(({itemId})=>{
        save.items[itemId]=Math.max(Number(save.items?.[itemId])||0,1);
        if(typeof registerItemDex==='function')registerItemDex(itemId);
      });
      if(typeof markTutorialAlchemyLessonPrepared!=='function'||!markTutorialAlchemyLessonPrepared())throw new Error('tutorial_lumina_prepare_flag');
    }
    if(!tutorialLuminaAlchemyHasResources())throw new Error('tutorial_lumina_resources_spent');
    if(typeof setTutorialStep==='function')setTutorialStep('lumina_alchemy');
    if(typeof saveGame!=='function'||!saveGame())throw new Error('tutorial_lumina_prepare_save');
    if(typeof activateTutorialAlchemyLesson!=='function'||!activateTutorialAlchemyLesson(TUTORIAL_LUMINA_ALCHEMY))throw new Error('tutorial_lumina_activate');
    return true;
  }catch(error){
    save=JSON.parse(snapshot);
    console.error('ルミナの入門錬成を準備できませんでした。',error);
    if(typeof showUiNotice==='function')showUiNotice(error?.message==='tutorial_lumina_resources_spent'?'入門錬成用の素材かコインが不足しています。':'入門錬成を準備できませんでした。もう一度お試しください。','warning');
    return false;
  }
}
function commitTutorialLuminaAlchemySuccess(){
  if(typeof currentTutorialState!=='function')return false;
  const tutorial=currentTutorialState();
  if(tutorial.replaying)return true;
  if(tutorial.alchemyLessonCompleted===true)return false;
  if(typeof markTutorialAlchemyLessonCompleted!=='function'||!markTutorialAlchemyLessonCompleted())return false;
  if(typeof setTutorialStep==='function')setTutorialStep('lumina_alchemy_result');
  return true;
}
function handleTutorialAlchemyConfirmationOpened(){
  if(tutorialCurrentStepId()!=='lumina_start')return false;
  tutorialNext(true);
  return true;
}
function handleTutorialAlchemyReturnedToWorkbench(){
  if(!['lumina_execute','lumina_wait'].includes(tutorialCurrentStepId()))return false;
  const index=tutorialStepIndex(tutorialUiState.steps,'lumina_start');
  if(index<0)return false;
  // Both screens persist as lumina_alchemy. Returning only changes the guide,
  // with no extra save, resource grant, or execution.
  tutorialUiState.index=index;
  tutorialUiState.lastFocusedStep=null;
  renderTutorialStep();
  return true;
}
function handleTutorialAlchemyExecutionStarted(){
  return tutorialCurrentStepId()==='lumina_execute'&&queueTutorialActionAdvance('lumina_execute');
}
function handleTutorialLuminaAlchemyCompleted(){
  const replay=typeof currentTutorialState==='function'&&currentTutorialState().replaying===true;
  return resumeTutorialMainFlowAfterEvent('lumina_alchemy_result',replay);
}
const TUTORIAL_EXPEDITION_OPERATION_STEPS=Object.freeze([
  'expedition_intro','expedition_party_plan','expedition_party_open','expedition_party_save',
  'expedition_home_open','expedition_battle_open','expedition_destination','expedition_distance',
  'expedition_member','expedition_suitability','expedition_dispatch','expedition_active'
]);
function tutorialHasExistingExpeditionActivity(){
  const expeditions=save?.expeditions;
  return Array.isArray(expeditions?.active)&&expeditions.active.length>0
    ||Math.max(0,Math.floor(Number(expeditions?.completedCount)||0))>0;
}
function tutorialHasActivePrologueExpedition(){
  return Array.isArray(save?.expeditions?.active)
    &&save.expeditions.active.some(entry=>entry?.tutorialPrologue===true);
}
function tutorialShouldUseExistingExpeditionPath(stepId=tutorialCurrentStepId()){
  if(!TUTORIAL_EXPEDITION_OPERATION_STEPS.includes(stepId))return false;
  const tutorial=typeof currentTutorialState==='function'?currentTutorialState():null;
  if(!tutorial)return false;
  if(stepId==='expedition_active'&&tutorialHasActivePrologueExpedition())return false;
  return tutorial.replaying===true||tutorial.expeditionDispatched===true||tutorialHasExistingExpeditionActivity();
}
function markTutorialExistingExpeditionGuided(){
  const tutorial=typeof currentTutorialState==='function'?currentTutorialState():null;
  if(!tutorial)return false;
  if(tutorial.replaying===true||tutorial.expeditionDispatched===true)return true;
  if(!tutorialHasExistingExpeditionActivity())return false;
  return typeof markTutorialExpeditionDispatched==='function'&&markTutorialExpeditionDispatched();
}
function resolveTutorialExpeditionResumeStep(flowId,stepId,replay=false){
  if(flowId!==TUTORIAL_MAIN_FLOW_ID||!stepId)return stepId;
  const tutorial=typeof currentTutorialState==='function'?currentTutorialState():null;
  // Older builds saved all of the on-screen dispatch steps as expedition_home_open.
  if(!replay&&tutorial?.status==='in_progress'&&!tutorial.replaying&&!tutorial.expeditionDispatched
      &&['expedition_home_open','expedition_suitability','expedition_dispatch'].includes(stepId)){
    const entry=save.expeditions?.active?.find(candidate=>candidate?.status==='active'&&tutorialMatchesExpeditionDispatch(candidate));
    if(entry){
      return commitSaveMutation(()=>{
        if(!recordTutorialExpeditionDispatch(entry))throw new Error('tutorial_expedition_recovery');
      },{requireReadable:true})?'expedition_active':stepId;
    }
  }
  if(!tutorialShouldUseExistingExpeditionPath(stepId))return stepId;
  return 'expedition_replay';
}
function tutorialExpeditionPartyReady(party=typeof getPartyInstances==='function'?getPartyInstances():[]){
  const members=party||[],ids=members.map(instance=>instance?.id).filter(Boolean);
  const partyUids=new Set(members.map(instance=>instance?.uid).filter(Boolean));
  return ids.length===3&&['galdra','aquaron',tutorialThirdMemberRoot()].every(rootId=>ids.some(id=>tutorialMonsterInLineage(id,rootId)))
    &&Array.isArray(save?.instances)&&save.instances.some(instance=>tutorialMonsterInLineage(instance?.id,'freigal')&&!partyUids.has(instance.uid));
}
function tutorialExpeditionCandidateInstance(){
  const candidates=typeof expeditionAvailableInstances==='function'?expeditionAvailableInstances():[];
  return candidates.find(instance=>tutorialMonsterInLineage(instance.id,'freigal'))||null;
}
function shouldMarkTutorialExpeditionMember(uid){
  // Distance selection renders the expedition screen before the tutorial engine
  // advances to expedition_member. Mark the candidate during both steps so the
  // next render can immediately find, scroll to, and spotlight the real button.
  return ['expedition_distance','expedition_member'].includes(tutorialCurrentStepId())&&uid===tutorialExpeditionCandidateInstance()?.uid;
}
function handleTutorialExpeditionDestinationSelected(mapId){
  if(tutorialCurrentStepId()!=='expedition_destination'||mapId!=='grassland')return false;
  tutorialNext(true);return true;
}
function handleTutorialExpeditionDistanceSelected(distanceId){
  if(tutorialCurrentStepId()!=='expedition_distance'||distanceId!=='short')return false;
  tutorialNext(true);return true;
}
function handleTutorialExpeditionMemberSelected(uid,selected){
  if(tutorialCurrentStepId()!=='expedition_member'||selected!==true||uid!==tutorialExpeditionCandidateInstance()?.uid)return false;
  tutorialNext(true);return true;
}
function tutorialIsExpeditionDispatchStep(stepId=tutorialCurrentStepId()){
  return stepId==='expedition_suitability'||stepId==='expedition_dispatch';
}
function tutorialMatchesExpeditionDispatch(entry){
  if(entry?.mapId!=='grassland'||entry.distanceId!=='short'||!Array.isArray(entry.memberUids)||entry.memberUids.length!==1)return false;
  const uid=entry.memberUids[0];
  const member=typeof getInstance==='function'?getInstance(uid):null;
  return tutorialMonsterInLineage(member?.id,'freigal')&&!save.party?.includes(uid);
}
function recordTutorialExpeditionDispatch(entry){
  if(typeof markTutorialExpeditionDispatched!=='function'||!markTutorialExpeditionDispatched())return false;
  entry.tutorialPrologue=true;
  setTutorialStep('expedition_active');
  return true;
}
function commitTutorialExpeditionDispatch(entry){
  if(!tutorialIsExpeditionDispatchStep())return true;
  if(typeof currentTutorialState!=='function'||!tutorialMatchesExpeditionDispatch(entry)||!tutorialExpeditionPartyReady())return false;
  const tutorial=currentTutorialState();
  if(tutorial.replaying||tutorial.expeditionDispatched===true)return false;
  return recordTutorialExpeditionDispatch(entry);
}
function handleTutorialExpeditionStarted(entry){
  if(!entry?.tutorialPrologue||!tutorialIsExpeditionDispatchStep())return false;
  tutorialNext(true,null,'expedition_active');return true;
}
function commitTutorialPrologueCompletion(){
  if(typeof currentTutorialState!=='function'||typeof save==='undefined')return false;
  const snapshot=JSON.stringify(save);
  try{
    const tutorial=currentTutorialState();
    if(tutorial.replaying){
      completeTutorial();
    }else{
      if(tutorial.expeditionDispatched!==true)throw new Error('tutorial_expedition_required');
      if(tutorial.prologueCompleted!==true&&(typeof markTutorialPrologueCompleted!=='function'||!markTutorialPrologueCompleted()))throw new Error('tutorial_prologue_flag');
      save.progress.storyFlags={...(save.progress.storyFlags||{}),prologueCompleted:true};
      completeTutorial();
    }
    if(typeof saveGame!=='function'||!saveGame())throw new Error('tutorial_prologue_save');
    return true;
  }catch(error){
    save=JSON.parse(snapshot);
    console.error('序章の完了状態を保存できませんでした。',error);
    if(typeof showUiNotice==='function')showUiNotice('序章の完了状態を保存できませんでした。もう一度お試しください。','warning');
    return false;
  }
}

function tutorialStellaSkillCard(){return typeof SKILL_BY_ID==='object'?SKILL_BY_ID[tutorialLessonSkillId()]||null:null;}
function tutorialStellaSkillTargetInstance(){return tutorialElnaContractInstance();}
function tutorialStellaSkillIsEquipped(){
  const instance=tutorialStellaSkillTargetInstance();
  return Boolean(instance&&(save?.equippedSkills?.[instance.uid]||[]).includes(tutorialLessonSkillId()));
}
function resolveTutorialStellaSkillResumeStep(stepId){
  if(['stella_skill_equip','stella_skill_card_detail'].includes(stepId)&&tutorialStellaSkillTargetInstance()
    &&!tutorialStellaSkillIsEquipped()&&!tutorialStellaSkillCanEquip())return 'stella_skill_unequip';
  return stepId;
}
function tutorialStellaSkillCanEquip(){
  const instance=tutorialStellaSkillTargetInstance();
  const skill=tutorialStellaSkillCard();
  if(!instance||!skill)return false;
  const unit=by(instance.id);
  const equipped=save?.equippedSkills?.[instance.uid]||[];
  return equipped.length<3&&equippedSkillCost(instance)+skill.cost<=skillCostLimitFor(unit,instance)
    &&isSkillAllowedForMonster(skill.id,unit)&&availableSkillCount(skill.id)>0;
}
function renderTutorialStellaSkillCard(){
  const card=tutorialStellaSkillCard();
  const visual=document.getElementById('tutorialStellaSkillCardVisual');
  const status=document.getElementById('tutorialStellaSkillCardStatus');
  const button=document.getElementById('tutorialStellaSkillEditButton');
  if(!card||!visual||!status||!button)return false;
  visual.className=`tutorial-stella-skill-card ${skillCardClass(skillTypes(card))}`;
  visual.innerHTML=`${skillCardHeader(card)}${skillCardStats(card)}${skillCardEffect(skillToMove(card.id))}<small>${tutorialThirdMemberName()}のアニマが装備できます。</small>`;
  const tutorial=typeof currentTutorialState==='function'?currentTutorialState():null;
  status.textContent=tutorialStellaSkillIsEquipped()?`${card.name}は装備済みです。`:tutorial?.stellaSkillCardGranted?'技カードを受け取りました。':'ステラから受け取る技カードです。';
  button.disabled=tutorialCurrentStepId()!=='stella_skill_open'||tutorialStellaCardBusy;
  button.textContent=tutorialStellaCardBusy?'準備中…':`${tutorialThirdMemberName()}の技編集を開く`;
  return true;
}
function commitTutorialStellaSkillCard(){
  if(tutorialStellaCardBusy||typeof currentTutorialState!=='function'||typeof save==='undefined')return null;
  const tutorial=currentTutorialState();
  if(tutorial.replaying)return {granted:false,replay:true};
  const snapshot=JSON.stringify(save);
  tutorialStellaCardBusy=true;
  try{
    const card=tutorialStellaSkillCard();
    const instance=tutorialStellaSkillTargetInstance();
    if(!card||card.deprecated||!instance||!isSkillAllowedForMonster(card.id,by(instance.id)))throw new Error('tutorial_stella_skill_invalid');
    // 前の序章で別のカードを受け取った人にも、練習に使うカードは渡す。
    const alreadyGranted=tutorial.stellaSkillCardGranted===true&&(Number(save.skillCards?.[card.id])>0||tutorialStellaSkillIsEquipped());
    if(!alreadyGranted){
      if(!save.skillCards||typeof save.skillCards!=='object')save.skillCards={};
      save.skillCards[card.id]=Math.max(0,Math.floor(Number(save.skillCards[card.id])||0))+1;
      if(!tutorial.stellaSkillCardGranted&&(typeof markTutorialStellaSkillCardGranted!=='function'||!markTutorialStellaSkillCardGranted()))throw new Error('tutorial_stella_skill_flag');
    }
    if(typeof setTutorialStep==='function')setTutorialStep('stella_skill_open');
    if(typeof saveGame!=='function'||!saveGame())throw new Error('tutorial_stella_skill_save');
    return {granted:!alreadyGranted,replay:false};
  }catch(error){
    save=JSON.parse(snapshot);
    console.error('ステラの技カードを保存できませんでした。',error);
    if(typeof showUiNotice==='function')showUiNotice('技カードを保存できませんでした。もう一度お試しください。','warning');
    return null;
  }finally{
    tutorialStellaCardBusy=false;
    renderTutorialStellaSkillCard();
  }
}
function openTutorialStellaSkillEdit(){
  if(tutorialStellaCardBusy||tutorialCurrentStepId()!=='stella_skill_open')return false;
  const instance=tutorialStellaSkillTargetInstance();
  if(!instance||typeof openSkillEdit!=='function')return false;
  tutorialStellaCardBusy=true;
  try{
    openSkillEdit(instance.uid);
    if(typeof resetSkillFilters==='function')resetSkillFilters();
    tutorialNext(true);
    return true;
  }finally{
    tutorialStellaCardBusy=false;
  }
}
function shouldMarkTutorialStellaUnequip(uid){
  return tutorialCurrentStepId()==='stella_skill_unequip'&&uid===tutorialStellaSkillTargetInstance()?.uid;
}
function shouldMarkTutorialStellaSkillCard(skillId,uid){
  return ['stella_skill_equip','stella_attribute_intro'].includes(tutorialCurrentStepId())
    &&skillId===tutorialLessonSkillId()&&uid===tutorialStellaSkillTargetInstance()?.uid;
}
function handleTutorialStellaSkillUnequipped(uid){
  if(tutorialCurrentStepId()!=='stella_skill_unequip'||uid!==tutorialStellaSkillTargetInstance()?.uid)return false;
  if(!tutorialStellaSkillCanEquip()){
    // Unequipping rebuilt the card DOM; point the still-active step at its new button.
    renderTutorialStep();
    return false;
  }
  tutorialNext(true);
  return true;
}
function handleTutorialStellaSkillEquipped(skillId,uid){
  if(tutorialCurrentStepId()!=='stella_skill_equip'||skillId!==tutorialLessonSkillId()||uid!==tutorialStellaSkillTargetInstance()?.uid)return false;
  tutorialNext(true);
  return true;
}

function prepareTutorialRescueWorldMapStep(stepId){
  if(activeScreenId()!=='battleChoices')return false;
  if(stepId==='rescue_world_map_grassland'){
    if(typeof showWorldMapOverview!=='function')return false;
    return showWorldMapOverview()!==false;
  }
  if(stepId==='rescue_world_map_depart'){
    if(typeof showWorldMapOverview==='function')showWorldMapOverview();
    if(typeof showWorldMapLocation!=='function')return false;
    return showWorldMapLocation(TUTORIAL_FIRST_HUNT.mapId)!==false;
  }
  return false;
}
function handleTutorialWorldMapLocationSelection(mapId,eventKey=null){
  const stepId=tutorialCurrentStepId();
  if(stepId==='rescue_world_map_grassland'){
    if(mapId===TUTORIAL_FIRST_HUNT.mapId&&eventKey==null)return false;
    if(typeof showUiNotice==='function')showUiNotice('今は地図中央の「フィオラ草原」を選んで、エルナのもとへ向かおう。','warning');
    if(typeof showWorldMapOverview==='function')showWorldMapOverview();
    return true;
  }
  if(TUTORIAL_WORLD_MAP_FACILITY_SELECTION_STEPS.has(stepId)){
    if(mapId==='magic_academy'&&eventKey==null)return false;
    if(typeof showUiNotice==='function')showUiNotice('今は王都プリミアの「王立魔導学園アルカナ」を選ぼう。','warning');
    if(typeof showWorldMapOverview==='function')showWorldMapOverview();
    return true;
  }
  return false;
}
function handleTutorialWorldMapDeparture(mapId,difficultyId,eventKey=null){
  const stepId=tutorialCurrentStepId();
  if(stepId==='rescue_world_map_grassland'){
    if(typeof showUiNotice==='function')showUiNotice('まずは世界地図で「フィオラ草原」を選ぼう。','warning');
    if(typeof showWorldMapOverview==='function')showWorldMapOverview();
    return true;
  }
  if(stepId==='rescue_world_map_depart'){
    const expected=mapId===TUTORIAL_FIRST_HUNT.mapId
      &&difficultyId===TUTORIAL_FIRST_HUNT.difficultyId
      &&eventKey==null;
    if(!expected){
      if(typeof showUiNotice==='function')showUiNotice(`最初はフィオラ草原の${TUTORIAL_FIRST_HUNT_DIFFICULTY_LABEL}を選んで、エルナを助けに行こう。`,'warning');
      return true;
    }
    tutorialNext(true);
    return true;
  }
  if(TUTORIAL_WORLD_MAP_FACILITY_SELECTION_STEPS.has(stepId)||TUTORIAL_WORLD_MAP_FACILITY_VISITS[stepId]){
    if(typeof showUiNotice==='function')showUiNotice('今はアニマ探索ではなく、案内されている施設へ入ろう。','warning');
    return true;
  }
  return false;
}

const TUTORIAL_WORLD_MAP_FACILITY_VISITS=Object.freeze({
  stella_world_map_visit:Object.freeze({
    mapId:'magic_academy',label:'魔導学園へ入る',description:'ステラが待つ王立魔導学園アルカナへ入ります。'
  }),
  lumina_world_map_visit:Object.freeze({
    mapId:'magic_academy',label:'錬成工房へ入る',description:'王立魔導学園アルカナの錬成工房へ向かいます。'
  })
});
const TUTORIAL_WORLD_MAP_FACILITY_SELECTION_STEPS=Object.freeze(new Set([
  'stella_world_map_city','lumina_world_map_city','stella_world_map_academy','lumina_world_map_academy'
]));
function tutorialWorldMapFacilityVisitFor(mapId){
  const visit=TUTORIAL_WORLD_MAP_FACILITY_VISITS[tutorialCurrentStepId()]||null;
  return visit?.mapId===mapId?visit:null;
}
function handleTutorialWorldMapFacilityVisit(mapId){
  const visit=TUTORIAL_WORLD_MAP_FACILITY_VISITS[tutorialCurrentStepId()]||null;
  if(!visit)return false;
  if(visit.mapId!==mapId){
    if(typeof showUiNotice==='function')showUiNotice('案内されている王都プリミアの施設を選ぼう。','warning');
    return true;
  }
  tutorialNext(true);
  return true;
}
function prepareTutorialWorldMapFacilityStep(stepId){
  if(activeScreenId()!=='battleChoices')return false;
  if(TUTORIAL_WORLD_MAP_FACILITY_SELECTION_STEPS.has(stepId)){
    if(typeof showWorldMapOverview!=='function')return false;
    showWorldMapOverview();
    if(stepId.endsWith('_academy')&&typeof showWorldMapCity==='function')return showWorldMapCity()!==false;
    return true;
  }
  const visit=TUTORIAL_WORLD_MAP_FACILITY_VISITS[stepId]||null;
  if(!visit||typeof showWorldMapLocation!=='function')return false;
  if(typeof showWorldMapOverview==='function')showWorldMapOverview();
  return showWorldMapLocation(visit.mapId)!==false;
}

function tutorialFirstHuntIsPending(){
  if(typeof currentTutorialState!=='function')return false;
  const tutorial=currentTutorialState();
  return (tutorial.status==='in_progress'||tutorial.replaying)&&tutorial.stepId==='first_hunt';
}
function tutorialDiagnosticsWaitingMode(step){
  if(!step)return 'none';
  if(step.input)return 'input';
  if(step.waitForEvent)return 'event';
  const mode=tutorialStepMode(step);
  if(mode===TUTORIAL_STEP_MODE.TARGET_ACTION)return 'target_action';
  if(mode===TUTORIAL_STEP_MODE.EXTERNAL_ACTION)return 'external_action';
  if(step.continueAt)return 'continue';
  return 'dialogue';
}
function tutorialDiagnosticsSnapshot(){
  const tutorial=typeof currentTutorialState==='function'?currentTutorialState():null;
  const active=tutorialUiState.active===true;
  const mainSteps=tutorialFlowSteps(TUTORIAL_MAIN_FLOW_ID);
  const persistedStepId=typeof tutorial?.stepId==='string'?tutorial.stepId:'';
  const persistedIndex=persistedStepId?tutorialStepIndex(mainSteps,persistedStepId):-1;
  const activeStep=active?tutorialUiState.steps[tutorialUiState.index]||null:null;
  const persistedStep=persistedIndex>=0?mainSteps[persistedIndex]||null:null;
  const step=activeStep||persistedStep;
  const steps=active?tutorialUiState.steps:mainSteps;
  const stepIndex=active?tutorialUiState.index:persistedIndex;
  const targetRequired=active&&Boolean(step?.target);
  let targetPresent=false;
  let screen='';
  try{
    targetPresent=targetRequired&&Boolean(document.querySelector(step.target));
    screen=active?activeScreenId()||'':'';
  }catch(_error){
    targetPresent=false;
    screen='';
  }
  return {
    status:tutorial?.status,
    completed:tutorial?.completed===true,
    skipped:tutorial?.skipped===true,
    replaying:tutorial?.replaying===true,
    active,
    paused:!active&&(tutorial?.status==='in_progress'||tutorial?.replaying===true),
    persistedStepId,
    flowId:active?tutorialUiState.flowId:(persistedStep?TUTORIAL_MAIN_FLOW_ID:''),
    stepId:step?.id||'',
    stepIndex:Number.isInteger(stepIndex)&&stepIndex>=0?stepIndex:null,
    stepCount:Array.isArray(steps)?steps.length:0,
    waitingMode:tutorialDiagnosticsWaitingMode(step),
    waitForEvent:step?.waitForEvent||'',
    input:step?.input||'',
    continueAt:step?.continueAt||'',
    targetRequired,
    targetPresent,
    transitionPending:active&&tutorialUiState.advancePendingStepId===step?.id,
    expectedScreen:active?step?.screenId||'':'',
    activeScreen:screen
  };
}
function tutorialCurrentStepId(){return tutorialUiState.active?tutorialUiState.steps[tutorialUiState.index]?.id:null;}
function shouldOfferTutorialHunt(){
  return tutorialFirstHuntIsPending()||['first_hunt','tutorial_hunt_request','battle_retry'].includes(tutorialCurrentStepId());
}
function renderTutorialHuntChoice(list){
  if(renderTutorialSupplyRequest(list))return true;
  if(!list||!shouldOfferTutorialHunt())return false;
  const map=MAPS.find(entry=>entry.id===TUTORIAL_FIRST_HUNT.mapId);
  const mon=by(TUTORIAL_FIRST_HUNT.enemyId);
  if(!map||!mon)return false;
  const difficulty=huntDifficulty(TUTORIAL_FIRST_HUNT.difficultyId);
  const request=registerHuntRequest(createHuntRequest(map,mon,difficulty.id,[],{allowOvertier:false,enemyLevel:1,hpMultiplier:.85,attackMultiplier:.85}));
  if(typeof registerMapDex==='function'&&registerMapDex(map.id)&&typeof saveGame==='function')/* save-result-allow: tutorial-hunt-map-dex */saveGame();
  list.innerHTML=`<article class="enemy-choice-card difficulty-card-${difficulty.id}" data-tutorial-hunt="grassland-slime">
    <div class="hunt-card-visual"><img class="map-img" src="${mapPortraitImage(map)}" alt="${map.name}"><div class="hunt-card-shade"></div>${vis(mon)}
      <div class="hunt-card-badges"><span class="hunt-recommended">最初の依頼</span><span class="hunt-difficulty difficulty-${difficulty.id}">${difficulty.label}</span></div>
      <div class="hunt-card-title"><small>${map.name}</small><h2>${mon.name}</h2><p>${mon.rarity} ${typesHtml(mon.types)}</p></div>
    </div>
    <div class="hunt-card-body"><div class="hunt-primary-rewards"><span><small>ENEMY</small><strong>Lv.${request.enemyLevel}</strong></span><span><small>REWARD</small><strong>×${request.rewardText}</strong></span></div>
      <p class="hunt-danger">${difficulty.danger}</p>
      <button class="hunt-accept-button" data-tutorial-hunt-start onclick="startTutorialHunt('${request.requestId}')">この依頼へ出発 ›</button>
    </div></article>`;
  return true;
}
function preparedTutorialHuntRequest(requestId){
  const existing=preparedHuntRequest(requestId,TUTORIAL_FIRST_HUNT.mapId,TUTORIAL_FIRST_HUNT.enemyId,TUTORIAL_FIRST_HUNT.difficultyId);
  if(existing)return existing;
  const map=MAPS.find(entry=>entry.id===TUTORIAL_FIRST_HUNT.mapId);
  const mon=by(TUTORIAL_FIRST_HUNT.enemyId);
  if(!map||!mon)return null;
  return registerHuntRequest(createHuntRequest(map,mon,TUTORIAL_FIRST_HUNT.difficultyId,[],{allowOvertier:false,enemyLevel:1,hpMultiplier:.85,attackMultiplier:.85}));
}
function startTutorialHunt(requestId){
  const request=preparedTutorialHuntRequest(requestId);
  if(!request){showBattleChoices();return false;}
  tutorialBattleSession.active=true;tutorialBattleSession.firstSkillUsed=false;
  try{
    startChosenBattle(TUTORIAL_FIRST_HUNT.mapId,TUTORIAL_FIRST_HUNT.enemyId,TUTORIAL_FIRST_HUNT.difficultyId,request.requestId);
  }catch(error){
    console.error('チュートリアル戦闘を開始できませんでした。',error);
  }
  const ready=activeScreenId()==='battle'&&player?.id&&enemy?.id;
  if(!ready){tutorialBattleSession.active=false;showBattleChoices();return false;}
  const step=tutorialUiState.active?tutorialUiState.steps[tutorialUiState.index]:null;
  if(step?.id==='tutorial_hunt_request')tutorialNext(true);
  return true;
}
function handleTutorialBattleAction(action,details={}){
  if(isTutorialStellaMockBattleActive()){
    const currentStep=tutorialCurrentStepId();
    if(action==='skill_panel_opened'&&currentStep==='stella_mock_skill_open')return queueTutorialActionAdvance(currentStep);
    if(['skill','normal_attack'].includes(action)&&currentStep==='stella_mock_advantage'&&isTutorialStellaMockAdvantageMove(details.move,details.actor,details.target)){
      tutorialBattleSession.advantageUsed=true;
      return queueTutorialActionAdvance(currentStep);
    }
    return false;
  }
  if(!isTutorialRescueBattleActive())return false;
  if(action==='skill')tutorialBattleSession.firstSkillUsed=true;
  const currentStep=tutorialCurrentStepId();
  const expectedStep=action==='actor_picker_opened'?'battle_actor_open'
    :action==='skill_panel_opened'&&['battle_attack_open','battle_skill'].includes(currentStep)?currentStep
    :({actor_selected:'battle_actor_select',normal_attack:'battle_normal_attack',skill:'battle_choose_skill'}[action]||null);
  if(!expectedStep||currentStep!==expectedStep)return false;
  return queueTutorialActionAdvance(currentStep);
}
function handleTutorialFirstSkillUsed(){
  if(!isTutorialRescueBattleActive()||tutorialBattleSession.firstSkillUsed)return false;
  tutorialBattleSession.firstSkillUsed=true;
  return handleTutorialBattleAction('skill')||true;
}
function prepareTutorialBattleVictoryCheckpoint(){
  const tutorial=currentTutorialState();
  if(!tutorialBattleSession.active||(tutorial.status!=='in_progress'&&!tutorial.replaying)||tutorialBattleSession.kind==='stella_mock')return;
  const nextStep=tutorialBattleSession.kind==='elna_rescue'?'elna_rescue_complete':'victory_exp';
  const step=tutorialFlowSteps(TUTORIAL_MAIN_FLOW_ID).find(step=>step.id===nextStep);
  setTutorialStep(persistedTutorialStepId(step)||nextStep);
  currentTutorialState().chapterGate=false;
}
function handleTutorialBattleOutcome(kind,rewards={}, {victorySaved=false}={}){
  if(!tutorialBattleSession.active)return false;
  const tutorial=typeof currentTutorialState==='function'?currentTutorialState():null;
  if(!tutorial||(tutorial.status!=='in_progress'&&!tutorial.replaying)){tutorialBattleSession.active=false;tutorialBattleSession.kind=null;return false;}
  if(typeof rememberTutorialBattleRetry==='function')rememberTutorialBattleRetry(kind);
  const rescue=tutorialBattleSession.kind==='elna_rescue';
  const stellaMock=tutorialBattleSession.kind==='stella_mock';
  const afterResult=resume=>{
    if(kind!=='victory'||rewards.kind!=='victory')return resume();
    clearTutorialUi();
    showStoryVictory(rewards,resume);
  };
  if(stellaMock){
    const cleared=kind==='victory';
    tutorialBattleSession.active=false;tutorialBattleSession.kind=null;tutorialBattleSession.advantageUsed=false;tutorialBattleSession.enemyQueue=[];
    const resume=()=>{
      if(typeof endPartyRecovery==='function')endPartyRecovery();
      resumeTutorialMainFlowAfterEvent(cleared?'stella_mock_victory':'stella_mock_retry',tutorial.replaying,{checkpointSaved:cleared});
    };
    if(cleared){
      const identity=saveTransactionIdentity(),request=activeHuntRequest;
      let committed=false;
      const commit=()=>{
        if(committed||identity!==saveTransactionIdentity()||request!==activeHuntRequest)return;
        if(!persistTutorialStep('stella_mock_victory',{chapterGate:false})){
          clearTutorialUi();
          showNormalVictoryRetry(false,commit);
          return;
        }
        committed=true;
        afterResult(resume);
      };
      commit();
    }else{
      setTutorialStep('stella_mock_battle');
      if(typeof saveGame==='function')/* save-result-allow: tutorial-mock-outcome */saveGame();
      resume();
    }
    return true;
  }
  if(kind==='victory'){
    const nextStep=rescue?'elna_rescue_complete':'victory_exp';
    tutorialBattleSession.active=false;tutorialBattleSession.kind=null;tutorialBattleSession.enemyQueue=[];
    if(!victorySaved){
      setTutorialStep(rescue?'elna_rescue_complete':'first_contract');
      if(typeof saveGame==='function')/* save-result-allow: tutorial-victory-outcome */saveGame();
    }
    afterResult(()=>resumeTutorialMainFlowAfterEvent(nextStep,tutorial.replaying,{checkpointSaved:victorySaved}));
    return true;
  }
  tutorialBattleSession.active=false;tutorialBattleSession.kind=null;tutorialBattleSession.enemyQueue=[];
  resumeTutorialMainFlowAfterEvent(rescue?'elna_rescue_retry':'battle_retry',tutorial.replaying);
  return true;
}

function tutorialFirstContractMode(){
  if(typeof currentTutorialState!=='function')return null;
  const tutorial=currentTutorialState();
  if(tutorial.replaying)return 'replay';
  if(tutorial.status!=='in_progress'||tutorial.completed||tutorial.skipped)return null;
  if(!['first_contract','contract_confirm'].includes(tutorial.stepId))return null;
  if(Array.isArray(save?.saveMeta?.migrations)&&save.saveMeta.migrations.includes('v3_to_v4_tutorial_state'))return null;
  if(tutorial.firstContractGuaranteeUsed||tutorial.starterContractScrollGranted)return null;
  return 'required';
}
function tutorialContractTargetIsValid(target=typeof enemy!=='undefined'?enemy:null,map=typeof selectedMap!=='undefined'?selectedMap:null){
  return target?.id===TUTORIAL_FIRST_HUNT.enemyId&&map?.id===TUTORIAL_FIRST_HUNT.mapId;
}
function shouldGuaranteeTutorialContract(target=typeof enemy!=='undefined'?enemy:null,itemId='contract_scroll'){
  return tutorialFirstContractMode()==='required'&&tutorialContractTargetIsValid(target)&&itemId==='contract_scroll';
}
function setTutorialContractContext(){
  const target=by(TUTORIAL_FIRST_HUNT.enemyId);
  const map=MAPS.find(entry=>entry.id===TUTORIAL_FIRST_HUNT.mapId);
  if(!target||!map)return false;
  enemy=structuredClone(target);selectedMap=map;activeHuntRequest=createHuntRequest(map,target,TUTORIAL_FIRST_HUNT.difficultyId,[],{allowOvertier:false,enemyLevel:1,hpMultiplier:.85,attackMultiplier:.85});
  battleRewardGranted=true;singleBattleContractAttempted=false;pendingContractItemId='contract_scroll';
  return true;
}
function renderTutorialContractCheckpoint(){
  if(!setTutorialContractContext())return false;
  const mode=tutorialFirstContractMode();
  const battle=document.getElementById('battle');
  const outcome=document.getElementById('battleOutcome');
  const actions=document.getElementById('battleOutcomeActions');
  if(!battle||!outcome||!actions)return false;
  battle.classList.add('is-finished');outcome.className='battle-outcome is-victory';
  document.getElementById('battleOutcomeIcon').textContent='';
  document.getElementById('battleOutcomeEyebrow').textContent='CONTRACT CHANCE';
  document.getElementById('battleOutcomeTitle').textContent='草原のスライムと契約';
  document.getElementById('battleOutcomeRewards').innerHTML='<span><small>対象</small><strong>スライム</strong></span><span><small>契約書</small><strong>通常 ×1</strong></span>';
  document.getElementById('battleOutcomeNote').textContent=mode==='replay'?'再閲覧では契約書の支給と成功保証は行いません。':'確認すると通常契約書を1枚支給し、そのまま1枚消費します。';
  actions.innerHTML=mode==='required'
    ? '<div class="multi-contract-panel" id="tutorialContractPanel"><h3>最初の契約</h3><p class="small">このスライムへの最初の契約だけ、必ず成功します。</p><button data-tutorial-contract-start onclick="askUseContractScroll(\'contract_scroll\')">通常契約書で契約する</button></div>'
    : '<div class="multi-contract-panel" id="tutorialContractPanel"><h3>契約の再閲覧</h3><p class="small">実際の契約や報酬なしで、加入後の案内を見直します。</p><button data-tutorial-contract-start>加入後の案内へ</button></div>';
  document.getElementById('next')?.classList.add('hidden');
  return true;
}
function commitTutorialFirstContract(itemId='contract_scroll',target=typeof enemy!=='undefined'?enemy:null){
  if(!shouldGuaranteeTutorialContract(target,itemId))return null;
  const snapshot=JSON.stringify(save);
  ensureContractScrollItem();
  save.items.contract_scroll=(save.items.contract_scroll||0)+1;
  if(!markTutorialStarterContractScrollGranted()){save=JSON.parse(snapshot);return null;}
  save.items.contract_scroll--;
  const instance=addInstance(TUTORIAL_FIRST_HUNT.enemyId);
  if(!instance||!markTutorialFirstContractGuaranteeUsed()){save=JSON.parse(snapshot);return null;}
  if(typeof grantContractorContractSuccess==='function')grantContractorContractSuccess(TUTORIAL_FIRST_HUNT.enemyId);
  setTutorialStep('contract_success');
  if(!saveGame()){save=JSON.parse(snapshot);return null;}
  return instance;
}
function handleTutorialContractCommitted(){
  if(tutorialUiState.active)clearTutorialUi();
  updateTutorialMenuSummary();
}
function handleTutorialContractAnimationComplete(){
  const tutorial=typeof currentTutorialState==='function'?currentTutorialState():null;
  if(!tutorial||tutorial.stepId!=='contract_success'||tutorial.status!=='in_progress')return false;
  return resumeTutorialMainFlowAfterEvent('contract_success');
}
function tutorialContractInstance(){
  if(!Array.isArray(save?.instances))return null;
  const matches=save.instances.filter(instance=>instance.id===TUTORIAL_FIRST_HUNT.enemyId);
  return matches[matches.length-1]||null;
}
function tutorialContractInstanceUid(){return tutorialContractInstance()?.uid||null;}
function prepareTutorialStep(step){
  if(step?.id==='starter_contracts_received'&&!ensureTutorialStarterContracts())return false;
  if(['rescue_world_map_grassland','rescue_world_map_depart'].includes(step?.id))prepareTutorialRescueWorldMapStep(step.id);
  if(TUTORIAL_WORLD_MAP_FACILITY_SELECTION_STEPS.has(step?.id)||TUTORIAL_WORLD_MAP_FACILITY_VISITS[step?.id])prepareTutorialWorldMapFacilityStep(step.id);
  if(step?.id==='request_accept')renderTutorialSupplyRequest(document.getElementById('battleChoiceList'));
  if(['request_reward_claim','request_reward_received'].includes(step?.id))renderTutorialSupplyReward();
  if(step?.id==='stella_skill_open')renderTutorialStellaSkillCard();
  if(['stella_skill_unequip','stella_skill_equip','stella_attribute_intro'].includes(step?.id)&&typeof renderSkillEdit==='function'){
    const instance=tutorialStellaSkillTargetInstance();
    if(instance)editingSkillUid=instance.uid;
    renderSkillEdit();
    if(step.id==='stella_skill_unequip'&&tutorialStellaSkillCanEquip())queueTutorialActionAdvance(step.id);
    if(step.id==='stella_skill_equip'&&tutorialStellaSkillIsEquipped())queueTutorialActionAdvance(step.id);
  }
  if(['growth_elna_details','growth_skill_open'].includes(step?.id)&&typeof renderParty==='function'){
    if(typeof ensureRosterState==='function')ensureRosterState();
    if(typeof rosterUi!=='undefined'){Object.assign(rosterUi,animaFilterValues());rosterUi.filter='all';rosterUi.selecting=false;rosterUi.selected.clear();rosterUi.detailUid=null;rosterUi.confirmation=null;}
    renderParty();
    if(step.id==='growth_skill_open'&&typeof openRosterDetail==='function')openRosterDetail(tutorialElnaContractInstance()?.uid);
  }
  if(['first_contract','contract_confirm'].includes(step?.id)){
    setTutorialContractContext();
    if(step.id==='first_contract')renderTutorialContractCheckpoint();
  }
  if(['contract_success','contract_card','contract_type','contract_skills','contract_list','contract_future'].includes(step?.id)){
    if(activeScreenId()==='party'&&typeof renderParty==='function')renderParty();
    if(step.id==='contract_skills')document.querySelector('[data-tutorial-contract-instance] details')?.setAttribute('open','');
  }
}

registerTutorialFlow(TUTORIAL_MAIN_FLOW_ID,[
  {id:'intro_gnosis',screenId:'home',speaker:'？？？',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'void',title:'遠くから声がする',text:'ーい……',progressLabel:'PROLOGUE'},
  {id:'gnosis_call_2',screenId:'home',speaker:'？？？',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'void',title:'声が近づいてくる',text:'おーい……',progressLabel:'PROLOGUE'},
  {id:'gnosis_call_3',screenId:'home',speaker:'？？？',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'void',title:'すぐそばから聞こえる',text:'おーい！',progressLabel:'PROLOGUE'},
  {id:'gnosis_reveal',screenId:'home',speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'void',title:'グノーシス',text:'やっと起きた！ ボクはグノーシス！ この世界へようこそ！',progressLabel:'GNOSIS'},
  {id:'gnosis_name',screenId:'home',mode:'external_action',input:'player_name',speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'void',title:'名前を教えて！',text:'君の名前は？ 呼びやすい名前にしてくれ！',progressLabel:'GNOSIS'},
  {id:'gnosis_contract_power',screenId:'home',speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'void',title:'契約の力',text:'よし、{{playerName}}だな！ この世界で君にやってもらいたいことがあるんだ。あ、大丈夫！ そのための力はボクが少し貸すから！',progressLabel:'CONTRACT'},
  {id:'gnosis_descent',screenId:'home',speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'world_descent',persistAs:'elna_encounter',nextStepId:'elna_encounter',chapterBreak:true,title:'世界へ降りよう',text:'準備はいいな？ いいって顔だ！ それじゃあ、世界へ降りよう！',progressLabel:'PROLOGUE',nextLabel:'第1話を終える'},
  {id:'elna_encounter',screenId:'home',speaker:'エルナ',portrait:'images/tutorial/characters/elna_beginner.png?v=2',scene:'grassland',title:'スライムに囲まれた少女',text:'えいっ、やぁっ！ くっ……数が多い。いつの間にか囲まれちゃった……！',dialogue:[{"speaker": "グノーシス", "portrait": "images/tutorial/characters/gnosis-dialogue-transparent-final.png", "text": "よし、着いたぞ。ここが君の冒険の舞台だ！ えっと、まずは……"}, {"text": "ん？ 何か音が聞こえるな。"}, {"speaker": "エルナ", "portrait": "images/tutorial/characters/elna_beginner.png?v=2", "face": "panic", "text": "えいっ、やぁっ！ くっ……数が多い。いつの間にか囲まれちゃった……！"}],progressLabel:'ENCOUNTER'},
  {id:'gnosis_rescue_alert',screenId:'home',speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'grassland',title:'助けに入ろう！',text:'まずいぞ！ あの子、スライムに囲まれてる！ 助けに入った方がいいみたいだ！',progressLabel:'RESCUE'},
  {id:'gnosis_starter_contracts',screenId:'home',speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'grassland',title:'アニマを貸すぞ！',text:'さっそくボクの力を使って！ 大丈夫、君になら出来る！',progressLabel:'CONTRACT'},
  {id:'starter_contracts_received',screenId:'home',speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'grassland',title:'2体のアニマ',text:'よし、呼び出せた！ 炎のフレイガルと、水のアクアロンだ！ この力で彼女を助けよう！',progressLabel:'CONTRACT'},
  {id:'elna_guest_join',screenId:'home',speaker:'エルナ',portrait:'images/tutorial/characters/elna_beginner.png?v=2',scene:'grassland',title:'本人エルナが共闘',text:'誰？ もしかして助けてくれるの？ ありがとう！ 背中は任せて！',dialogue:[{"face": "surprise", "text": "誰？ もしかして助けてくれるの？ ありがとう！ 背中は任せて！"}, {"speaker": "グノーシス", "portrait": "images/tutorial/characters/gnosis-dialogue-transparent-final.png", "text": "君とボク、それにあの子の3人で行くぞ！ 呼び出したアニマの力で、彼女を助けよう！"}],progressLabel:'GUEST'},
  {id:'rescue_world_map_open',screenId:'home',target:'[data-nav="battle"]',advanceOnTarget:true,persistAs:'elna_guest_join',disableBack:true,title:'世界地図を開こう',text:'下の「バトル」でプロトピアの地図を開こう。エルナがいるフィオラ草原へ向かうぞ！',progressLabel:'WORLD MAP'},
  {id:'rescue_world_map_grassland',screenId:'battleChoices',target:'[data-wm-place="grassland"]',advanceOnTarget:true,persistAs:'elna_guest_join',disableBack:true,title:'フィオラ草原を選ぼう',text:'世界地図では行き先を選べる。中央の「フィオラ草原」を押して、出発の準備をしよう！',progressLabel:'WORLD MAP'},
  {id:'rescue_world_map_depart',screenId:'battleChoices',target:'[data-wm-depart]',externalAdvance:true,transition:'start_elna_rescue',nextStepId:'battle_enemy',persistAs:'elna_guest_join',disableBack:true,title:'フィオラ草原へ出発',text:`最初は${TUTORIAL_FIRST_HUNT_DIFFICULTY_LABEL}で進もう。「出発」を押したら、エルナの救援戦が始まるぞ！`,progressLabel:'WORLD MAP'},
  {id:'elna_rescue_start',screenId:'home',speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'grassland',transition:'start_elna_rescue',nextStepId:'battle_enemy',title:'救援戦を始めよう！',text:'君とボク、それにあの子の3人で行くぞ！ 呼び出したアニマの力で、彼女を助けよう！',progressLabel:'RESCUE',nextLabel:'助けに入る'},
  {id:'battle_enemy',screenId:'battle',target:'#singleEnemyBox',persistAs:'elna_rescue_start',title:'敵・味方・HP',text:'奥が敵、手前が味方だ。名前の横が残りHPで、緑のバーが減って0になると倒れるぞ。状態の印を押すと詳しく確認できる。技と通常の交代で1ターン進み、リンクと道具はターンを消費しない！',progressLabel:'BATTLE'},
  {id:'battle_actor_open',screenId:'battle',target:'#battleSwitchButton',externalAdvance:true,persistAs:'elna_rescue_start',title:'行動者を選ぼう',text:'ここを押すと、戦う仲間を選べるぞ！',progressLabel:'BATTLE'},
  {id:'battle_actor_select',screenId:'battle',target:'[data-tutorial-actor-select]',externalAdvance:true,persistAs:'elna_rescue_start',title:'仲間を交代',text:'交代する仲間を1人選んでみよう！',progressLabel:'BATTLE'},
  {id:'battle_target',screenId:'battle',target:'#eVis',advanceOnTarget:true,persistAs:'elna_rescue_start',title:'対象を選ぼう',text:'このスライムをタップして、相手を確認しよう！ 敵が1体の戦闘では、攻撃技はこの相手に向かうぞ。',progressLabel:'BATTLE'},
  {id:'battle_attack_open',screenId:'battle',target:'#battleSkillButton',externalAdvance:true,persistAs:'elna_rescue_start',title:'攻撃を開こう',text:'下の「技」を押すと、この操作欄に攻撃が並ぶぞ。戦場を見ながら選べる！',progressLabel:'BATTLE'},
  {id:'battle_normal_attack',screenId:'battle',target:'[data-tutorial-normal-attack]',externalAdvance:true,persistAs:'elna_rescue_start',title:'通常攻撃',text:'まずはCOST 0の通常攻撃を押してみよう！',progressLabel:'BATTLE'},
  {id:'battle_skill',screenId:'battle',target:'#battleSkillButton',externalAdvance:true,persistAs:'elna_rescue_start',title:'技を開こう',text:'もう一度「技」を押して、下の操作欄から技を選ぶぞ！',progressLabel:'BATTLE'},
  {id:'battle_choose_skill',screenId:'battle',target:'[data-tutorial-skill]',externalAdvance:true,persistAs:'elna_rescue_start',title:'技を使おう',text:'COSTは装備に必要な値だ。好きな技を1つ押して、実際に使ってみよう！ 詳しい効果は「技の効果・対象・装備コスト」から見られるぞ。',progressLabel:'BATTLE'},
  {id:'battle_free',screenId:'battle',target:'.battle-command-pad',persistAs:'elna_rescue_start',waitForEvent:'battle_outcome',title:'ここからは自由戦闘',text:'よし！ 交代や技を使って、残りのスライムを倒そう！',progressLabel:'BATTLE',nextLabel:'戦闘を続ける'},
  {id:'elna_rescue_retry',screenId:'battle',target:'#next',advanceOnTarget:true,nextStepId:'elna_rescue_start',persistAs:'elna_rescue_start',title:'エルナを助けに戻ろう',text:'進行は失われていません。「依頼を選び直す」を押して、救援戦をもう一度始めよう。',progressLabel:'RETRY'},
  {id:'elna_rescue_complete',screenId:'battle',speaker:'エルナ',portrait:'images/tutorial/characters/elna_beginner.png?v=2',scene:'grassland',persistAs:'elna_rescue_complete',nextStepId:'elna_contract_intro',disableBack:true,title:'救援成功',text:'ふぅ……。ありがとう！ あなたたちが来てくれなかったら危なかった！\n\n\nあ、そうだ。私の名前はエルナ。大きな借りが出来ちゃったね。いつか恩返ししないと。困ったことがあったら、何でも言ってね。力になるから！',dialogue:[{"face": "wry", "text": "ふぅ……。ありがとう！ あなたたちが来てくれなかったら危なかった！"}, {"face": "smile", "text": "あ、そうだ。私の名前はエルナ。大きな借りが出来ちゃったね。いつか恩返ししないと。困ったことがあったら、何でも言ってね。力になるから！"}],progressLabel:'RESCUE',nextLabel:'エルナと話す'},
  {id:'elna_contract_intro',screenId:'battle',speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'grassland',disableBack:true,title:'エルナの力を借りよう！',text:'え、だったら、契約！ {{playerName}}とエルナで契約をして！',progressLabel:'CONTRACT'},
  {id:'elna_contract_consent',screenId:'battle',speaker:'エルナ',portrait:'images/tutorial/characters/elna_beginner.png?v=2',scene:'grassland',disableBack:true,title:'契約への疑問',text:'契約？',dialogue:[{"face": "surprise", "text": "契約？"}, {"speaker": "グノーシス", "portrait": "images/tutorial/characters/gnosis-dialogue-transparent-final.png", "text": "そう！ボクの力で、契約をすれば、{{playerName}}がいつでもエルナの力を使えるようになるってわけ！"}],progressLabel:'CONTRACT'},
  {id:'elna_contract_execute',screenId:'battle',input:'elna_contract',face:'smile',speaker:'エルナ',portrait:'images/tutorial/characters/elna_beginner.png?v=2',scene:'grassland',disableBack:true,title:'契約を結ぼう！',text:'ふぅん。不思議な力を持っているのね。そんなの聞いたことがないわ。でも、いいよ！その契約っていうの、してあげる！あなた達は悪い人達でも無さそうだし！',progressLabel:'CONTRACT',nextLabel:'契約する'},
  {id:'elna_contract_departure',screenId:'battle',speaker:'エルナ',portrait:'images/tutorial/characters/elna_beginner.png?v=2',scene:'grassland',disableBack:true,title:'本人エルナとの別れ',text:'はい、これでいいのかな？そしたら、寂しいけど私とは、ここでお別れだね。あ、最後に名前を教えて。',dialogue:[{"speaker": "エルナ", "portrait": "images/tutorial/characters/elna_beginner.png?v=2", "face": "wry", "text": "はい、これでいいのかな？そしたら、寂しいけど私とは、ここでお別れだね。あ、最後に名前を教えて。"}, {"speaker": "グノーシス", "portrait": "images/tutorial/characters/gnosis-dialogue-transparent-final.png", "text": "ボクはグノーシス！こっちは相棒の{{playerName}}！"}, {"speaker": "エルナ", "portrait": "images/tutorial/characters/elna_beginner.png?v=2", "face": "smile", "text": "そっか！じゃあ、またね！グノーシス！{{playerName}}！"}, {"speaker": "グノーシス", "portrait": "images/tutorial/characters/gnosis-dialogue-transparent-final.png", "text": "行っちゃったな…。でも人助けってなんだかいいな！"}, {"text": "あ、そうだ！さっき契約したエルナの力を確認してみて！"}],progressLabel:'CONTRACT'},
  {id:'elna_contract_body',screenId:'battle',speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'grassland',persistAs:'home_party',nextStepId:'home_party',chapterBreak:true,disableBack:true,title:'エルナのアニマ',text:'これがエルナのアニマだ！ フレイガル、アクアロンと一緒に編成しておいたぞ！',progressLabel:'NEW ALLY',nextLabel:'第2話を終える'},
  {id:'home_party',screenId:'home',target:'#homePartyEditButton',advanceOnTarget:true,title:'編成を確認しよう',text:'ここを押すと、冒険へ連れていく仲間を編成できるぞ！',progressLabel:'HOME'},
  {id:'party_save',screenId:'partySet',target:'#partySetupSaveButton',externalAdvance:true,disableBack:true,title:'3体の編成を保存',text:'フレイガル、アクアロン、エルナを確認したら「決定」を押そう！ 先頭がリーダーだぞ！',progressLabel:'PARTY'},
  {id:'home_dex_open',screenId:'home',target:'[data-nav="more"]',advanceOnTarget:true,title:'メニューを開こう',text:'図鑑はメニューの中だ。まずは下の「メニュー」を押そう！',progressLabel:'DEX'},
  {id:'menu_dex_open',screenId:'moreMenu',target:'#homeDexButton',advanceOnTarget:true,title:'図鑑を開こう',text:'ここを押すと、出会った仲間の記録を確認できるぞ！',progressLabel:'DEX'},
  {id:'dex_character_open',screenId:'dexHub',target:'#dexHubAnimaButton',advanceOnTarget:true,title:'アニマ図鑑',text:'まずはアニマ図鑑を押してみよう！',progressLabel:'DEX'},
  {id:'dex_elna_open',screenId:'dex',target:'[data-tutorial-character="elna_beginner"]',advanceOnTarget:true,title:'エルナの記録',text:'No.001のエルナを押して、技や入手方法を確認しよう！',progressLabel:'ANIMA DEX'},
  {id:'dex_character_back',screenId:'dex',target:'#animaFilters',title:'アニマを探そう',text:'属性、★、タグを組み合わせて絞り込めるぞ！',progressLabel:'DEX'},
  {id:'dex_monster_open',screenId:'dex',target:'#animaFilters button',advanceOnTarget:true,title:'全員の記録',text:'「すべて」を押して、一覧に戻ろう！',progressLabel:'DEX'},
  {id:'dex_freigal',screenId:'dex',target:'[data-tutorial-monster="freigal"]',speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',title:'アニマの記録',text:'No.051はフレイガルだ。属性や入手方法を確認できるぞ！',progressLabel:'ANIMA DEX'},
  {id:'home_growth_open',screenId:'dex',target:'[data-nav="monsters"]',advanceOnTarget:true,title:'育成へ',text:'ここを押すと、仲間の育成や技を確認できるぞ！',progressLabel:'GROWTH'},
  {id:'growth_tab_open',screenId:'party',target:'[data-nav="growth"]',advanceOnTarget:true,title:'育成メニュー',text:'上の「育成」を押すと、仲間を強くする方法を選べるぞ！',progressLabel:'GROWTH'},
  {id:'home_growth_overview',screenId:'growthHub',target:'#growthMonsterButton',advanceOnTarget:true,title:'アニマ育成',text:'ここを押して、エルナのアニマを見てみよう！',progressLabel:'GROWTH'},
  {id:'growth_elna_details',screenId:'party',target:'#partyList [data-tutorial-elna-instance]',advanceOnTarget:true,title:'育成・個体情報',text:'アイコンを押すと詳細が開く。レベルと経験値、HP・攻撃・防御・速度、装備中の技を確認できるぞ！ 「ステータス」を押せば特性も見られる！',progressLabel:'GROWTH'},
  {id:'growth_skill_open',screenId:'party',target:'[data-tutorial-elna-instance] [data-tutorial-skill-edit]',advanceOnTarget:true,title:'技を変更',text:'ここを押すと、技カードを組み替えられるぞ！',progressLabel:'SKILL'},
  {id:'growth_return',screenId:'party',target:'[data-nav="growth"]',advanceOnTarget:true,title:'育成一覧へ戻ろう',text:'詳しい技編集は、このあと実際にカードを装備しながら覚えるぞ。育成を押して進化を確認しよう！',progressLabel:'GROWTH'},
  {id:'growth_evolution',screenId:'growthHub',target:'#growthEvolutionButton',speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',title:'進化',text:'レベル条件を満たすと進化できる。特殊な進化はここから条件を確認できるぞ！',progressLabel:'EVOLUTION',nextStepId:'home_requests'},
  {id:'home_requests',screenId:'home',target:'#homeAdventureButton',persistAs:'home_requests',advanceOnTarget:true,title:'救援を報告しよう',text:'エルナを助けたことを報告しに行こう！ ここを押すと、報告と報酬の受け取りへ進めるぞ！',progressLabel:'REQUEST'},
  {id:'request_accept',screenId:'battleChoices',target:'[data-tutorial-request-open]',externalAdvance:true,persistAs:'request_accept',title:'エルナ救援を報告',text:'救援が依頼として認められたぞ！ このボタンを押して、報告と報酬の確認へ進もう！',progressLabel:'REQUEST'},
  {id:'request_reward_claim',screenId:'tutorialRequestReport',target:'#tutorialRequestClaimButton',keepVisible:'#tutorialRequestRewardList',externalAdvance:true,persistAs:'request_reward_claim',disableBack:true,title:'報酬を受け取ろう',text:'内容を確かめたら、このボタンで受け取ろう！',progressLabel:'REWARD'},
  {id:'request_reward_received',screenId:'tutorialRequestReport',target:'#tutorialRequestRewardStatus',persistAs:'stella_intro',nextStepId:'stella_intro',chapterBreak:true,disableBack:true,speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',title:'報酬受領完了',text:'よし、受け取れた！ やったな！',progressLabel:'REWARD',nextLabel:'第3話を終える'},
  {id:'stella_intro',screenId:'home',persistAs:'stella_intro',nextStepId:'stella_road_response',speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'grassland',title:'王都へ',text:'準備はできたな！ そしたら、とりあえず人の多い\n｢王都｣に行こう！',dialogue:[{"text": "準備はできたな！ そしたら、とりあえず人の多い\n｢王都｣に行こう！"}, {"text": "{{playerName}}にはやってほしいことがあるんだけど…ボクを元の姿に戻してほしいんだ。…いいかな？"}],choices:[{id:"accept",label:"うん、いいよ"},{id:"reluctant",label:"しょうがないな"}],progressLabel:'PROLOGUE'},
  {id:'stella_world_map_open',screenId:'home',target:'[data-nav="battle"]',advanceOnTarget:true,persistAs:'stella_intro',disableBack:true,title:'世界地図を開こう',text:'下の「バトル」を押して世界地図を開こう。ステラは王都プリミアの学園にいるぞ！',progressLabel:'WORLD MAP'},
  {id:'stella_world_map_city',screenId:'battleChoices',target:'[data-wm-city]',advanceOnTarget:true,persistAs:'stella_intro',disableBack:true,title:'王都プリミアを選ぼう',text:'地図の「王都プリミア」を押して、施設を選ぼう。',progressLabel:'WORLD MAP'},
  {id:'stella_world_map_academy',screenId:'battleChoices',target:'[data-wm-place="magic_academy"]',advanceOnTarget:true,persistAs:'stella_intro',disableBack:true,title:'魔導学園を選ぼう',text:'「王立魔導学園アルカナ」を押そう。王都の施設も世界地図から選べるぞ！',progressLabel:'WORLD MAP'},
  {id:'stella_world_map_visit',screenId:'battleChoices',target:'[data-wm-facility-visit]',externalAdvance:true,persistAs:'stella_intro',disableBack:true,title:'魔導学園へ入ろう',text:'今回は探索ではなく、ステラに会うのが目的だ。「魔導学園へ入る」を押そう！',progressLabel:'WORLD MAP'},
  {id:'stella_road_response', previousStepId:'stella_intro', "screenId": "home", "persistAs": "stella_road_response", "nextStepId": "stella_encounter", "speaker": "グノーシス", "portrait": "images/tutorial/characters/gnosis-dialogue-transparent-final.png", "scene": "grassland", "title": "王都での出会い", "dialogue": [{"text": "いいの！？ありがとう！よかったー！"}, {"text": "あ、ていうか、あれだぞ！この姿はボクの本当の姿じゃないからな！本当のボクはもっと威厳があって、カッコいいんだからな！"}, {"text": "って、そんなこと言ってる間に｢王都｣に着いたな。ここら辺だとこの街が一番人が多いはずだぞ。", "scene": "capital"}, {"text": "ここで協力してくれる仲間を探すんだ！…って、ん？誰か走ってくるぞ？"}, {"speaker": "？？？", "portrait": "images/tutorial/characters/stella_apprentice.png", "text": "どいて、どいてー！"}, {"text": "キャッ！"}, {"speaker": "？？？", "portrait": "images/tutorial/characters/stella_apprentice.png", "text": "いったーい！どいてって言ったでしょ！なんでぶつかってくるのよ！"}, {"speaker": "グノーシス", "portrait": "images/tutorial/characters/gnosis-dialogue-transparent-final.png", "text": "いやいや、ぶつかってきたのはそっちだろ！？"}, {"speaker": "？？？", "portrait": "images/tutorial/characters/stella_apprentice.png", "text": "関係ないわ！私が魔法でコテンパンにしてあげる！退かなかったこと、後悔しなさい！"}, {"speaker": "グノーシス", "portrait": "images/tutorial/characters/gnosis-dialogue-transparent-final.png", "text": "た、大変だぞ{{playerName}}！あっちは魔法使いだ！こっちも対抗するんだ！"}], "progressLabel": "PROLOGUE"},
  {id:'stella_encounter',screenId:'home',speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'capital',title:'戦う前に技カードを準備しよう',text:'バトルの前に技カードの使い方を説明するぞ！負けられないバトルだからな！ちゃんと準備しないと！',progressLabel:'STELLA'},
  {id:'stella_card_receive',screenId:'home',transition:'grant_stella_skill_card',nextStepId:'stella_skill_open',replayNextStepId:'stella_attribute_intro',disableBack:true,speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'capital',title:'連続斬りを受け取る',text:'エルナが使える「連続斬り」をあげるぞ。カードの属性・威力・COSTを見て、実際に装備しよう！',progressLabel:'SKILL CARD',nextLabel:'受け取る'},
  {id:'stella_skill_open',screenId:'tutorialStellaCard',target:'#tutorialStellaSkillEditButton',externalAdvance:true,persistAs:'stella_skill_open',disableBack:true,title:'カードを確認して技編集へ',text:'連続斬りの内容を確認したら、ここを押してエルナの技編集を開こう！',progressLabel:'SKILL CARD'},
  {id:'stella_skill_unequip',screenId:'skillEdit',target:'[data-tutorial-stella-unequip]',externalAdvance:true,disableBack:true,title:'COST 3の空きを作ろう',text:'今の技を外して、残りCOSTを3以上にしよう。空きが足りなければ、続けて別の技も外すんだ！',progressLabel:'SKILL CARD'},
  {id:'stella_skill_equip',screenId:'skillEdit',target:'[data-tutorial-stella-skill-equip]',externalAdvance:true,disableBack:true,title:'連続斬りを装備',text:'無属性・COST 3の連続攻撃で、剣を使う仲間に合う技だ。ここを押して装備しよう！',progressLabel:'SKILL CARD'},
  {id:'stella_attribute_intro',screenId:'skillEdit',target:'[data-tutorial-stella-skill-card]',persistAs:'stella_attribute_intro',speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',title:'技の属性',text:'技には属性がある！相手に有利な属性なら、ダメージが大きくなるぞ！',progressLabel:'ATTRIBUTE'},
  {id:'stella_more_open',screenId:'skillEdit',target:'[data-nav="more"]',advanceOnTarget:true,title:'属性表を見よう',text:'ここを押すと、属性相性を確認できるメニューへ進めるぞ！',progressLabel:'ATTRIBUTE'},
  {id:'stella_type_chart_open',screenId:'moreMenu',target:'#typeChartButton',advanceOnTarget:true,title:'属性相性',text:'ここを押すと、どの属性が有利か確認できるぞ！',progressLabel:'ATTRIBUTE'},
  {id:'stella_type_basic',screenId:'typeChart',target:'#typeBasicChart',speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',title:'属性相性の見方',text:'火・氷・森・風・雷・水と、光・闇・星にはそれぞれ相性の輪がある。矢印の向きを見れば有利属性が分かるぞ！',progressLabel:'ATTRIBUTE'},
  {id:'stella_mock_battle',screenId:'typeChart',persistAs:'stella_mock_battle',transition:'start_stella_mock_battle',nextStepId:'stella_mock_enemy',disableBack:true,speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'capital',title:'あの魔法使いと戦おう',text:'装備できたな！ そしたらさっそくあの魔法使いと戦うぞ！',progressLabel:'STELLA',nextLabel:'戦闘へ'},
  {id:'stella_mock_enemy',screenId:'battle',target:'#singleEnemyBox',persistAs:'stella_mock_battle',disableBack:true,speaker:'ステラ',portrait:'images/tutorial/characters/stella_apprentice.png',title:'魔法使いとの対決',text:'準備はできた？ 私の魔法でコテンパンにしてあげる！',progressLabel:'BATTLE'},
  {id:'stella_mock_skill_open',screenId:'battle',target:'#battleSkillButton',externalAdvance:true,persistAs:'stella_mock_battle',disableBack:true,title:'仲間の技を選ぼう',text:'下の「技」を押すと、今戦っている仲間の技が操作欄に並ぶぞ！',progressLabel:'BATTLE'},
  {id:'stella_mock_advantage',screenId:'battle',target:'[data-tutorial-stella-advantage]',externalAdvance:true,persistAs:'stella_mock_battle',disableBack:true,title:'使う技を決めよう',text:'使いたい技を選んで、あの魔法使いを攻撃しよう！',progressLabel:'BATTLE'},
  {id:'stella_mock_free',screenId:'battle',target:'.battle-command-pad',persistAs:'stella_mock_battle',waitForEvent:'battle_outcome',disableBack:true,speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',title:'仲間の力で戦おう',text:'よし、その調子だ！ 仲間の交代や技を使いながら、あの魔法使いに立ち向かうぞ！',progressLabel:'BATTLE'},
  {id:'stella_mock_victory',screenId:'battle',persistAs:'stella_mock_victory',nextStepId:'lumina_intro',chapterBreak:true,disableBack:true,speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'capital',title:'魔法使いに勝利！',text:'よし、勝ったぞ！ やったな、{{playerName}}！',progressLabel:'STELLA',nextLabel:'第4話を終える'},
  {id:'stella_mock_retry',screenId:'battle',target:'#next',advanceOnTarget:true,nextStepId:'stella_mock_battle',persistAs:'stella_mock_battle',disableBack:true,title:'魔法使いに再挑戦',text:'進行は失われていないぞ！ 仲間の編成や技を確認して、もう一度あの魔法使いに挑もう！',progressLabel:'RETRY'},
  {id:'lumina_intro',screenId:'home',persistAs:'lumina_intro',nextStepId:'lumina_world_map_open',disableBack:true,speaker:'ステラ',portrait:'images/tutorial/characters/stella_apprentice.png',scene:'capital',title:'逃げた魔法使いを追おう',dialogue:[{"speaker":"ステラ","portrait":"images/tutorial/characters/stella_apprentice.png","scene":"capital","text":"いったーい！少しは手加減しなさいよ！"},{"speaker":"グノーシス","portrait":"images/tutorial/characters/gnosis-dialogue-transparent-final.png","scene":"capital","text":"ふふん！見たか！これがボク達の力だ！"},{"speaker":"ステラ","portrait":"images/tutorial/characters/stella_apprentice.png","scene":"capital","text":"ぐぬぬ…！この借りはいつか返すんだから！覚えてなさいよぉー！"},{"speaker":"グノーシス","portrait":"images/tutorial/characters/gnosis-dialogue-transparent-final.png","scene":"capital","text":"あ！待て！\n{{playerName}}！逃げたあの魔法使いを追いかけよう！"}],progressLabel:'PROLOGUE',nextLabel:'世界地図へ'},
  {id:'lumina_world_map_open',screenId:'home',target:'[data-nav="battle"]',advanceOnTarget:true,persistAs:'lumina_intro',disableBack:true,title:'もう一度、世界地図へ',text:'逃げた魔法使いを追おう。下の「バトル」を押して、世界地図を開こう！',progressLabel:'WORLD MAP'},
  {id:'lumina_world_map_city',screenId:'battleChoices',target:'[data-wm-city]',advanceOnTarget:true,persistAs:'lumina_intro',disableBack:true,title:'王都プリミアを選ぼう',text:'地図の「王都プリミア」を押して、施設を選ぼう。',progressLabel:'WORLD MAP'},
  {id:'lumina_world_map_academy',screenId:'battleChoices',target:'[data-wm-place="magic_academy"]',advanceOnTarget:true,persistAs:'lumina_intro',disableBack:true,title:'魔導学園を選ぼう',text:'魔法使いを追って、「王立魔導学園アルカナ」を押すんだ！',progressLabel:'WORLD MAP'},
  {id:'lumina_academy_arrival',screenId:'battleChoices',persistAs:'lumina_academy_arrival',disableBack:true,scene:'academy',speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',title:'魔導学園へ',text:"うわっ！広い建物だなぁー！それであの魔法使いはどこに…っていた！待てー！",progressLabel:'PROLOGUE'},
  {id:'lumina_world_map_visit',screenId:'battleChoices',target:'[data-wm-facility-visit]',externalAdvance:true,persistAs:'lumina_intro',disableBack:true,title:'錬成工房へ入ろう',text:'魔法使いは学園の地下へ行ったぞ。「錬成工房へ入る」を押して追いかけよう！',progressLabel:'WORLD MAP'},
  {id:'lumina_encounter',screenId:'home',disableBack:true,speaker:'ルミナ',portrait:'images/tutorial/characters/lumina_apprentice.png',scene:'workshop',title:'見習い錬金術師ルミナ',dialogue:[{"speaker":"ステラ","portrait":"images/tutorial/characters/stella_apprentice.png","scene":"workshop","text":"うぇーん！ルミナー！"},{"speaker":"ルミナ","portrait":"images/tutorial/characters/lumina_apprentice.png","scene":"workshop","text":"うわっ！ステラ、どうしたの？"},{"speaker":"ステラ","portrait":"images/tutorial/characters/stella_apprentice.png","scene":"workshop","text":"変な奴らにいじめられたのぉー！"},{"speaker":"グノーシス","portrait":"images/tutorial/characters/gnosis-dialogue-transparent-final.png","scene":"workshop","text":"変な奴らとはなんだ！ぶつかってきたのはそっちだろ！"},{"speaker":"ステラ・ルミナ","portrait":null,"scene":"workshop","text":"うわぁっ！"},{"speaker":"ステラ","portrait":"images/tutorial/characters/stella_apprentice.png","scene":"workshop","text":"なによ！わざわざ私をつけてきたっていうの！？さてはストーカーね、あなたたち！"},{"speaker":"グノーシス","portrait":"images/tutorial/characters/gnosis-dialogue-transparent-final.png","scene":"workshop","text":"そんなわけあるか！"},{"speaker":"ルミナ","portrait":"images/tutorial/characters/lumina_apprentice.png","scene":"workshop","text":"あ、あなた達がステラをいじめたんですか…？"},{"speaker":"グノーシス","portrait":"images/tutorial/characters/gnosis-dialogue-transparent-final.png","scene":"workshop","text":"ちっがーう！ そっちからバトルしてきたから返り討ちにしただけ！負けた途端に逃げたから文句でも言ってやろうと思ったんだ！"},{"speaker":"ステラ","portrait":"images/tutorial/characters/stella_apprentice.png","scene":"workshop","text":"別に、負けてないわ"},{"speaker":"グノーシス","portrait":"images/tutorial/characters/gnosis-dialogue-transparent-final.png","scene":"workshop","text":"どっからどう見ても負けただろ！…って、もしかしてここで｢錬成｣とかしてる？"},{"speaker":"ルミナ","portrait":"images/tutorial/characters/lumina_apprentice.png","scene":"workshop","text":"えっ！すごい！どうして分かったの！？"},{"speaker":"グノーシス","portrait":"images/tutorial/characters/gnosis-dialogue-transparent-final.png","scene":"workshop","text":"ふふん！｢錬成｣についてはそれなりに詳しいからな！でもあんまり上手くいってなさそう？"},{"speaker":"ルミナ","portrait":"images/tutorial/characters/lumina_apprentice.png","scene":"workshop","text":"うっ…。じ、実は色々試してるんだけど、まだ1回も成功したことなくて…。"},{"speaker":"ステラ","portrait":"images/tutorial/characters/stella_apprentice.png","scene":"workshop","text":"あっ、ルミナまでいじめるのね！このストーカー共！"},{"speaker":"グノーシス","portrait":"images/tutorial/characters/gnosis-dialogue-transparent-final.png","scene":"workshop","text":"だからストーカーじゃない！｢錬成｣が上手くいってないのは多分、素材が揃ってないからだね。"},{"speaker":"ルミナ","portrait":"images/tutorial/characters/lumina_apprentice.png","scene":"workshop","text":"素材…？それなら、ここにたくさんあるけど…。"},{"speaker":"グノーシス","portrait":"images/tutorial/characters/gnosis-dialogue-transparent-final.png","scene":"workshop","text":"いや、1個足りてないのがあるよ！素になるモンスターを入れないと！"},{"speaker":"ルミナ","portrait":"images/tutorial/characters/lumina_apprentice.png","scene":"workshop","text":"えぇっ！？でもモンスターを捕獲なんて、私じゃ出来ないし…。それに可哀想だよ？"},{"speaker":"グノーシス","portrait":"images/tutorial/characters/gnosis-dialogue-transparent-final.png","scene":"workshop","text":"ふふん！なら、良い方法があるよ！{{playerName}}が契約したモンスターを使うんだ！あれならボクの力でモンスターを再現しただけだから、問題なし！"},{"speaker":"ルミナ","portrait":"images/tutorial/characters/lumina_apprentice.png","scene":"workshop","text":"すごい…。それなら出来るかも…！"},{"speaker":"グノーシス","portrait":"images/tutorial/characters/gnosis-dialogue-transparent-final.png","scene":"workshop","text":"さっそくやってみよう！"},{"speaker":"ルミナ","portrait":"images/tutorial/characters/lumina_apprentice.png","scene":"workshop","text":"それじゃあ、やってみよう！ 今度こそ、うまくいくといいな…。"}],progressLabel:'LUMINA'},
  {id:'lumina_alchemy',screenId:'home',persistAs:'lumina_alchemy',transition:'prepare_lumina_alchemy',nextStepId:'lumina_start',replayNextStepId:'lumina_alchemy_replay',disableBack:true,speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'workshop',title:'錬成台を開こう！',text:'ここを押すと、素材を組み合わせて新しいアニマを生み出せるぞ！',progressLabel:'ALCHEMY',nextLabel:'錬成台へ'},
  {id:'lumina_start',screenId:'alchemy',target:'#tutorialAlchemyStartButton',externalAdvance:true,persistAs:'lumina_alchemy',nextStepId:'lumina_execute',disableBack:true,speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',title:'入門錬成の材料',text:'素材4種類を各1個とコイン250枚だ！ 初回は必ず成功して、アニマは消費しないぞ！',progressLabel:'ALCHEMY'},
  {id:'lumina_execute',screenId:'alchemyConfirm',target:'#alchemyExecuteButton',externalAdvance:true,persistAs:'lumina_alchemy',disableBack:true,title:'錬成の最終確認',text:'まだ消費していない。見直したいときは戻れるぞ！',progressLabel:'CONFIRM'},
  {id:'lumina_wait',screenId:'alchemyResult',target:'#alchemyResultContent',persistAs:'lumina_alchemy',waitForEvent:'alchemy_result',disableBack:true,speaker:'ルミナ',portrait:'images/tutorial/characters/lumina_apprentice.png',title:'錬成核を構築中',text:'あっ、素材が反応してる…！ 今までと違うよ。お願い、うまくいって…！',progressLabel:'ALCHEMY'},
  {id:'lumina_alchemy_result',screenId:'alchemyResult',persistAs:'lumina_alchemy_result',disableBack:true,speaker:'ルミナ',portrait:'images/tutorial/characters/lumina_apprentice.png',scene:'workshop',title:'入門錬成成功！',dialogue:[{text:'やった！成功だよ！ これでこれからも錬成できるね！'},{speaker:'ガルドラ',portrait:'images/tutorial/characters/galdra_story_v1.webp',storyMotion:'appear',text:'ガルル！'},{speaker:'ステラ',portrait:'images/tutorial/characters/stella_apprentice.png',text:'わっ！こいつ、動いた！'},{speaker:'ガルドラ',portrait:'images/tutorial/characters/galdra_story_v1.webp',text:'ガァ～ウ'},{speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',storyEffect:'images/tutorial/characters/galdra_story_v1.webp',storyMotion:'fly',text:'なんだ？{{playerName}}の方に飛んでいったぞ？'},{speaker:'ルミナ',portrait:'images/tutorial/characters/lumina_apprentice.png',text:'うふふ。あなたのこと、親だと思ってるのかもね！'},{speaker:'ガルドラ',portrait:'images/tutorial/characters/galdra_story_v1.webp',text:'ガル！'}],progressLabel:'LUMINA',nextStepId:'lumina_farewell'},
  {id:'lumina_farewell',screenId:'home',persistAs:'lumina_farewell',chapterBreak:true,disableBack:true,speaker:'ルミナ',portrait:'images/tutorial/characters/lumina_apprentice.png',scene:'workshop',title:'工房での別れ',dialogue:[{text:'錬成に協力してくれてありがとう！あなた達のおかげだね！'},{speaker:'ステラ',portrait:'images/tutorial/characters/stella_apprentice.png',text:'ふん、少しはやるじゃない！'},{speaker:'ルミナ',portrait:'images/tutorial/characters/lumina_apprentice.png',text:'…これからも手伝ってくれる？部屋の鍵なら開けておくから、いつでも来てね。'}],progressLabel:'LUMINA',nextStepId:'expedition_intro',nextLabel:'第5話を終える'},
  {id:'lumina_alchemy_replay',screenId:'alchemy',persistAs:'expedition_intro',chapterBreak:true,disableBack:true,speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'workshop',title:'入門錬成は完了済み',text:'入門錬成はもう完了しているぞ。通常の錬成台は自由に使えるからな！',progressLabel:'REPLAY',nextStepId:'expedition_intro',nextLabel:'第5話を終える'},
  {id:'expedition_intro',screenId:'home',persistAs:'expedition_intro',nextStepId:'expedition_party_plan',replayNextStepId:'expedition_replay',disableBack:true,speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'workshop',title:'次は遠征だ！',text:'錬成もばっちりだな！ ていうか、ソイツ、ずっと{{playerName}}に付いてきてるぞ？',dialogue:[{text:'錬成もばっちりだな！ ていうか、ソイツ、ずっと{{playerName}}に付いてきてるぞ？'},{speaker:'ガルドラ',portrait:'images/tutorial/characters/galdra_story_v1.webp',text:'ガルル！ガウッ、ガウッ！'},{speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',storyEffect:'images/tutorial/characters/galdra_story_v1.webp',storyMotion:'bite',text:'わっ！いてて！こら、噛むなって！{{playerName}}～！こいつも連れていくのか～！？'}],choices:[{id:'yes',label:'うん'},{id:'of_course',label:'もちろん'}],progressLabel:'PROLOGUE',nextLabel:'一緒に行く'},
  {id:'expedition_party_plan',screenId:'home',persistAs:'expedition_party_plan',nextStepId:'expedition_party_open',disableBack:true,speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'capital',title:'4つの契約の力',text:'ちぇ～。君がそういうなら仕方ないか。\nでもこれで、君が使える契約の力は4つになったぞ！ だけど1度のバトルで使える力は3つまで…。あ、そうだ！ ガルドラはボク達と一緒に行こう。今回はフレイガルに遠征を頼むんだ！ まずは編成でフレイガルとガルドラを入れ替えよう！',progressLabel:'PROLOGUE'},
  {id:'expedition_party_open',screenId:'home',target:'#homePartyEditButton',advanceOnTarget:true,persistAs:'expedition_party_plan',disableBack:true,title:'編成を開こう',text:'編成を開いて、フレイガルを控えにし、ガルドラを仲間へ入れよう！',progressLabel:'PARTY'},
  {id:'expedition_party_save',screenId:'partySet',target:'#partySetupSaveButton',externalAdvance:true,persistAs:'expedition_party_save',disableBack:true,title:'3体の編成を保存',text:'ガルドラ・アクアロン・エルナの3体に入れ替えたら、「決定」を押そう！',progressLabel:'PARTY'},
  {id:'expedition_home_open',screenId:'home',target:'.home-battle-button',advanceOnTarget:true,persistAs:'expedition_home_open',disableBack:true,title:'バトルを開こう',text:'フレイガルを控えにして、ガルドラ・アクアロン・エルナの編成を保存できたな！ 「バトル」を押そう！',progressLabel:'EXPEDITION'},
  {id:'expedition_battle_open',screenId:'battleChoices',target:'#battleExpeditionButton',advanceOnTarget:true,persistAs:'expedition_home_open',disableBack:true,title:'遠征を開こう',text:'ここから遠征を開こう！',progressLabel:'EXPEDITION'},
  {id:'expedition_destination',screenId:'expedition',target:'[data-tutorial-expedition-map="grassland"]',externalAdvance:true,persistAs:'expedition_home_open',disableBack:true,title:'短い遠征先を選ぼう',text:'「フィオラ草原」を押して、最初の遠征先に選ぶぞ！',progressLabel:'EXPEDITION'},
  {id:'expedition_distance',screenId:'expedition',target:'[data-tutorial-expedition-distance="short"]',externalAdvance:true,persistAs:'expedition_home_open',disableBack:true,title:'短距離を選ぼう',text:'短距離は、バトルに1回勝つと帰還する遠征だぞ！',progressLabel:'EXPEDITION'},
  {id:'expedition_member',screenId:'expedition',target:'[data-tutorial-expedition-member]',externalAdvance:true,persistAs:'expedition_home_open',disableBack:true,title:'フレイガルを選ぼう',text:'控えのフレイガルを選ぼう！ 今回の遠征はフレイガルに任せるぞ！',progressLabel:'EXPEDITION'},
  {id:'expedition_suitability',screenId:'expedition',target:'#expeditionSuitability',persistAs:'expedition_home_open',disableBack:true,speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',title:'遠征適性',text:'属性、レベル、得意な能力から適性が決まる。Sに近いほど大成功しやすいぞ！',progressLabel:'SUITABILITY'},
  {id:'expedition_dispatch',screenId:'expedition',target:'#expeditionStartButton',externalAdvance:true,persistAs:'expedition_home_open',disableBack:true,title:'フレイガルを短距離遠征へ',text:'派遣する仲間がフレイガルになっていることを確認して、出発させよう！',progressLabel:'EXPEDITION'},
  {id:'expedition_active',screenId:'expedition',target:'[data-tutorial-expedition-active]',persistAs:'prologue_epilogue',disableBack:true,speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',title:'遠征は進行中！',text:'帰還を待たなくて大丈夫！ バトルに勝つと進み、完了したらここで報酬を受け取れるぞ！',progressLabel:'EXPEDITION',nextStepId:'prologue_epilogue'},
  {id:'expedition_replay',screenId:'home',persistAs:'prologue_epilogue',disableBack:true,speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'workshop',title:'遠征は案内済みだ！',text:'派遣中または完了済みの遠征があるから、新しい遠征は増やさないぞ。遠征画面からいつでも状況を確認できる！',progressLabel:'EXPEDITION',nextStepId:'prologue_epilogue'},
  {id:'prologue_epilogue',screenId:'home',persistAs:'prologue_epilogue',disableBack:true,speaker:'グノーシス',portrait:'images/tutorial/characters/gnosis-dialogue-transparent-final.png',scene:'capital',title:'冒険の始まり',text:'これで遠征はバッチリだな！いよいよこれから冒険が始まるぞ！楽しみだな～！',progressLabel:'PROLOGUE'}
]);
registerTutorialFlow(TUTORIAL_HELP_FLOW_ID,[
  {id:'help_spotlight',screenId:'home',target:'#homeAdventureButton',title:'実際の画面を見ながら進めます',text:'案内する操作だけを明るい枠で示します。照らされたボタンは、そのままタップやキーボードで操作できます。',progressLabel:'GUIDE UI'},
  {id:'help_controls',title:'止めても、あとから続けられます',text:'「戻る」で直前の説明を確認できます。本編チュートリアルは×で閉じても現在位置を保存し、メニューの「チュートリアルを続ける」から再開できます。',progressLabel:'GUIDE UI',nextLabel:'メニューへ戻る'}
]);
registerTutorialFlow(TUTORIAL_THREE_WAY_FLOW_ID,[
  {id:'three_way_intro',screenId:'battle',target:'#multiEnemyGrid',title:'三つ巴バトル',text:'敵が2体いる特殊戦です。敵Aと敵Bは、契約者だけでなく敵同士も攻撃します。',progressLabel:'THREE-WAY'},
  {id:'three_way_target',screenId:'battle',target:'#battleSkillButton',title:'技のあとに対象を選択',text:'攻撃技を選ぶと、敵の画像とHP欄が光ります。攻撃したい敵の画像かHP欄をタップしてください。名前を覚えていなくても姿で選べます。「技に戻る」で選び直せます。倒れた敵は選べません。',progressLabel:'THREE-WAY'},
  {id:'three_way_contract',screenId:'battle',target:'#multiEnemyGrid',title:'契約候補に注意',text:'契約候補になるのは、契約者側が倒した相手だけです。もう一方の敵に倒された相手とは契約できません。',progressLabel:'THREE-WAY',nextLabel:'戦闘へ戻る'}
]);
registerTutorialFlow(TUTORIAL_INVASION_FLOW_ID,[
  {id:'invasion_intro',screenId:'battle',target:'#multiEnemyGrid',title:'乱入が発生しました',text:'通常の1対1戦では、2〜4ターン目に別の敵が乱入することがあります。発生率や登場ターンは通常ルールのままです。',progressLabel:'INVASION'},
  {id:'invasion_wait',screenId:'battle',target:'#multiEnemyGrid',title:'登場したターンは行動しません',text:'乱入した敵は周囲を警戒し、このターンは行動しません。次のターンから三つ巴と同じように戦います。',progressLabel:'INVASION',nextLabel:'戦闘へ戻る'}
]);
registerTutorialFlow(TUTORIAL_KOKORO_LINK_FLOW_ID,[
  {id:'kokoro_link_intro',screenId:'battle',target:'#kokoroLinkPanel',title:'ココロリンク',text:'控えの仲間1体の力を、戦闘中の仲間へ借りられます。発動してもターンは消費しません。',progressLabel:'KOKORO LINK'},
  {id:'kokoro_link_source',screenId:'battle',target:'#kokoroLinkPanel .kokoro-link-source-grid',title:'控えを1体選択',text:'効果は控えのレアリティや属性で変わり、戦闘終了まで続きます。同じ控えが力を貸せるのは1戦につき1回です。',progressLabel:'KOKORO LINK',nextLabel:'リンクを選ぶ'}
]);
registerTutorialFlow(TUTORIAL_ALCHEMY_FLOW_ID,[
  {id:'alchemy_materials',screenId:'alchemy',target:'.alchemy-material-board',title:'素材を4枠にセット',text:'錬成は指定された4枠の素材を消費します。上質素材や投入数、レシピとの一致で成功率が変わります。',progressLabel:'ALCHEMY'},
  {id:'alchemy_catalyst',screenId:'alchemy',target:'.alchemy-catalyst',title:'触媒アニマは1体消費',text:'遠征中とパーティー編成中を除く仲間から、触媒を1体選びます。錬成すると結果にかかわらず消費されます。',progressLabel:'ALCHEMY'},
  {id:'alchemy_rate',screenId:'alchemy',target:'.alchemy-coin-compact',title:'50・100・250コインから選択',text:'投入額で成功率と失敗時の候補が変わります。最終成功率は確認欄に表示されるので、実行前に確かめてください。',progressLabel:'ALCHEMY',nextLabel:'錬成へ戻る'}
]);
registerTutorialFlow(TUTORIAL_EXPEDITION_FLOW_ID,[
  {id:'expedition_party',screenId:'expedition',target:'.expedition-member-grid',title:'待機中の仲間を1〜3体派遣',text:'パーティーに編成していない仲間から1〜3体を選びます。遠征中の仲間は、編成や他の遠征には使えません。',progressLabel:'EXPEDITION'},
  {id:'expedition_progress',screenId:'expedition',target:'.expedition-distance-grid',title:'勝利すると遠征が進みます',text:'短距離は1勝、中距離は3勝、長距離は5勝で完了します。バトルに勝利するたびに進行します。',progressLabel:'EXPEDITION'},
  {id:'expedition_recall',screenId:'expedition',target:'.expedition-active-grid',title:'途中帰還は進捗報酬の50％',text:'完了前でも帰還できます。その場合は進んだ分の50％だけ受け取り、派遣した仲間が戻ります。',progressLabel:'EXPEDITION',nextLabel:'遠征へ戻る'}
]);
registerTutorialFlow(TUTORIAL_FUSION_FLOW_ID,[
  {id:'fusion_intro',screenId:'fusion',target:'#fusionList',title:'合成・特殊進化',text:'対象の仲間と指定アイテムをそろえると、特別な姿へ進化できます。必要条件は各カードで確認できます。',progressLabel:'EVOLUTION'},
  {id:'fusion_cost',screenId:'fusion',target:'#fusionItemText',title:'素材と対象個体を消費・変化',text:'合成すると指定アイテムを消費し、選んだ個体が進化先へ変わります。遠征中の個体は選べません。',progressLabel:'EVOLUTION',nextLabel:'合成へ戻る'}
]);
registerTutorialFlow(TUTORIAL_EVOLUTION_FLOW_ID,[
  {id:'evolution_intro',screenId:'evolution',target:'#evoVisual',title:'レベル条件を満たして進化',text:'必要レベルに達した仲間は、勝利後の契約などを終え、「次へ」で結果画面を閉じると進化を確認できます。分岐がある場合は、進化先をここで選びます。',progressLabel:'EVOLUTION'},
  {id:'evolution_choice',screenId:'evolution',target:'#evoChoices',title:'今は進化しない選択もできます',text:'進化後は姿と能力が変わり、初期技のカードを獲得します。特殊進化は育成メニューの合成から行います。',progressLabel:'EVOLUTION',nextLabel:'進化を選ぶ'}
]);
registerTutorialFlow(TUTORIAL_SKILL_CARDS_FLOW_ID,[
  {id:'skill_equipped',screenId:'skillEdit',target:'#skillEditCurrent',title:'装備中の技',text:'技は最大3つまで装備でき、仲間ごとのコスト上限内で組み替えられます。外したカードは所持品へ戻ります。',progressLabel:'SKILL CARDS'},
  {id:'skill_inventory',screenId:'skillEdit',target:'#skillCardList',title:'技カードは所持枚数ぶん使えます',text:'属性や区分などの条件を満たすカードだけ装備できます。技ガチャではコインを使って新しいカードを獲得できます。',progressLabel:'SKILL CARDS',nextLabel:'技編集へ戻る'}
]);
registerTutorialFlow(TUTORIAL_SKILL_GACHA_FLOW_ID,[
  {id:'skill_gacha_draw',screenId:'skillGacha',target:'.gacha-draw-actions',title:'コインで技カードを獲得',text:'1回は100コイン、10回は900コインです。10回では上級以上の技が少なくとも1枚出ます。',progressLabel:'SKILL GACHA'},
  {id:'skill_gacha_rates',screenId:'skillGacha',target:'#gachaRatesTitle',title:'種類と排出率を確認',text:'技タブから共通の106種類を入手できます。最強4技は合成限定です。仲間の技編集で、適性とコストに合うカードを装備しよう。',progressLabel:'SKILL GACHA',nextLabel:'ガチャへ戻る'}
]);
// Golden-land feature guide retired. Keep the flow ID so existing callers safely return false.
registerTutorialFlow(TUTORIAL_DEX_FLOW_ID,[
  {id:'dex_categories',screenId:'dexHub',target:'#dexHubGrid',title:'4つの図鑑',text:'図鑑を選ぶと、それぞれの記録が開く。',progressLabel:'DEX'},
  {id:'dex_records',screenId:'dexHub',target:'#dexHubGrid',title:'出会った情報が記録されます',text:'出会った仲間や土地、手に入れた道具が図鑑に記録される。',progressLabel:'DEX',nextLabel:'図鑑を選ぶ'}
]);
registerTutorialFlow(TUTORIAL_SHOP_ITEMS_FLOW_ID,[
  {id:'shop_buy',screenId:'shop',target:'#shopList',title:'コインでアイテムを購入',text:'コインで回復薬・強化薬・契約書を買える。',progressLabel:'SHOP & ITEMS'},
  {id:'shop_use',screenId:'shop',target:'#shopList',title:'アイテムごとに使う場所が違います',text:'回復・強化薬は戦闘中、契約書は勝利後、進化素材は合成で使います。入手した道具はアイテム図鑑にも記録されます。',progressLabel:'SHOP & ITEMS',nextLabel:'ショップへ戻る'}
]);
registerTutorialFlow(TUTORIAL_BATTLE_ITEMS_FLOW_ID,[
  {id:'battle_items_use',screenId:'battleItemSelect',target:'#battleItemList',title:'戦闘中に使うアイテム',text:'回復薬や強化薬は、使うと所持数が1個減ります。所持数と効果を確認してください。',progressLabel:'SHOP & ITEMS'},
  {id:'battle_items_shop',screenId:'battleItemSelect',target:'#battleItemList',title:'道具はショップなどで入手',text:'契約書は勝利後の契約で使う。',progressLabel:'SHOP & ITEMS',nextLabel:'道具を選ぶ'}
]);
registerTutorialFlow(TUTORIAL_CONTRACTOR_RANK_FLOW_ID,[
  {id:'rank_progress',screenId:'contractorRank',target:'#contractorRankContent',title:'契約者ランクは冒険全体の記録',text:'討伐、契約、図鑑、進化、錬成、遠征などで契約者EXPを獲得します。アニマのレベルとは別です。',progressLabel:'CONTRACTOR RANK'},
  {id:'rank_titles',screenId:'contractorRank',target:'.contractor-title-link',title:'Rankで称号や報酬を獲得',text:'達成した称号を1つ飾れる',progressLabel:'CONTRACTOR RANK',nextLabel:'Rankへ戻る'}
]);
registerTutorialFlow(TUTORIAL_CONTRACTOR_TITLES_FLOW_ID,[
  {id:'titles_equip',screenId:'contractorTitles',target:'#contractorTitleContent',title:'獲得した称号を1つ装備',text:'条件を達成した称号から、表示したいものを選べます。あとから何度でも変更できます。',progressLabel:'CONTRACTOR RANK'},
  {id:'titles_cosmetic',screenId:'contractorTitles',target:'#contractorTitleContent',title:'称号を飾る',text:'達成した称号を1つ飾れる',progressLabel:'CONTRACTOR RANK',nextLabel:'称号へ戻る'}
]);
globalThis.GameDiagnostics?.registerTutorialProvider?.(tutorialDiagnosticsSnapshot);

document.addEventListener('click',event=>{
  if(!tutorialUiState.active)return;
  const step=tutorialUiState.steps[tutorialUiState.index];
  if(tutorialStepAcceptsTargetAction(step)&&event.target.closest?.(step.target)){
    queueTutorialActionAdvance(step.id);
  }else if(step?.id==='battle_target'&&tutorialStepAcceptsTargetAction(step)&&event.target.closest?.('#singleEnemyBox')){
    // The guide consumes this tap before the HUD or its info button opens a modal.
    event.preventDefault();
    event.stopPropagation();
    queueTutorialActionAdvance(step.id);
  }
},true);
document.addEventListener('keydown',event=>{
  if(!tutorialUiState.active)return;
  if(event.key==='Escape'){event.preventDefault();pauseTutorial();return;}
  const bubble=document.getElementById('tutorialBubble');
  if(!bubble?.contains(document.activeElement))return;
  if(event.key==='ArrowLeft'){event.preventDefault();tutorialPrevious();}
  if(event.key==='ArrowRight'){event.preventDefault();tutorialNext();}
});
function handleTutorialViewportScroll(event){
  const bubble=document.getElementById('tutorialBubble');
  if(bubble&&(event.target===bubble||bubble.contains(event.target)))return;
  scheduleTutorialPosition();
}
// Screen renderers may replace a highlighted button after an operation or
// resume. Rebind its DOM node without advancing or rewriting the saved STEP.
if(typeof MutationObserver==='function')new MutationObserver(()=>{
  if(window.document?.documentElement?.isConnected&&tutorialUiState.active&&tutorialUiState.target?.isConnected===false)scheduleTutorialPosition();
}).observe(document.body,{childList:true,subtree:true});
window.addEventListener('resize',scheduleTutorialPosition);
window.addEventListener('scroll',handleTutorialViewportScroll,true);
updateTutorialMenuSummary();
