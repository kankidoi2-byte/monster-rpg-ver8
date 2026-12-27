/* Sound presentation only. Game state, turn timing and save data are untouched. */
let gameAudioBattleStarted=false;
let gameAudioBattleBlocked=null;
function gameAudioResetBattle(){gameAudioBattleStarted=false;gameAudioBattleBlocked=null;}
function gameAudioPlay(key,delay,sourceId){if(typeof GameAudio!=='undefined')GameAudio.playSe(key,delay,sourceId);}
function gameAudioBattleInput(processing,finished){
  if(!gameAudioBattleStarted)return;
  if(gameAudioBattleBlocked!==false&&!processing&&!finished)gameAudioPlay('turn');
  gameAudioBattleBlocked=processing;
}
const GAME_AUDIO_EVENT_TRACKS=new Map([
  ['hikari','battle:goddess'],
  ['doom_nemesion','battle:doom_nemesion']
]);
function gameAudioScreenChanged(id){
  if(typeof GameAudio==='undefined')return;
  if(id==='battle'){
    if(gameAudioBattleStarted||(typeof battleFeedback!=='undefined'&&battleFeedback.finished))return;
    gameAudioBattleStarted=true;
    // Story/tutorial encounters intentionally keep their existing (silent) score.
    const ordinary=typeof activeHuntRequest!=='undefined'&&activeHuntRequest&&!['map_story','prologue_part2','tutorial'].includes(activeHuntRequest.source)&&!(typeof tutorialBattleSession!=='undefined'&&tutorialBattleSession.active);
    const eventTrack=ordinary&&GAME_AUDIO_EVENT_TRACKS.get(activeHuntRequest.worldMapEventMonsterId);
    const tier=ordinary&&activeHuntRequest.overtier;
    const special=tier==='nushi'?'battle:nushi':tier==='stronger'?'battle:strong':null;
    const map=typeof selectedMap==='undefined'?null:selectedMap?.id;
    const hasTrack=['grassland','volcano','lake','forest','snow_mountain','seikai_irie','kaiyu_kaiiki','deep_sea_end','light_plain','starry_plain','starsea'].includes(map);
    const track=ordinary?(eventTrack||special||(hasTrack?'battle:'+map:'otherBattle')):'otherBattle';
    GameAudio.beginBattle(track);
    if(ordinary)gameAudioPlay(eventTrack||special?'encounterStrong':'encounter');
  }else if(id==='home'||id==='battleChoices')GameAudio.setScene(id==='home'?'home':'mapSelect');
  if(id==='audioSettings')renderGameAudioSettings();
}
function gameAudioAttackChanged(before,after,attacking=false){
  if(after===before)return;
  gameAudioPlay(after>before?'buff':'debuff',attacking?0.33:0);
}
const GAME_AUDIO_ELEMENTS=new Set(['fire','water','grass','thunder','ice','wind','dark','light']);
function gameAudioMoveKeys(move,{hits,charged=false}={}){
  if(!(Number(move?.[1])>0))return [];
  const motion=typeof skillBattleMotionForMove==='function'?skillBattleMotionForMove(move):null;
  const form=motion?.form,name=String(move?.[0]||'');
  const types=motion?.types||(typeof moveTypes==='function'?moveTypes(move):[]);
  const element=types.find(type=>GAME_AUDIO_ELEMENTS.has(type));
  const keys=[];
  if(charged)keys.push('special');
  else if(form==='fang')keys.push('bite');
  else if(form==='tail')keys.push('swing');
  else if(form==='claw')keys.push('claw');
  else if(['sword','blade','dagger'].includes(form)){
    if((hits??move[9]?.hits)>1)keys.push('slashDouble');
    else if(element==='water')keys.push('slashWater');
    else if(element==='fire')keys.push('slashFlame');
    else keys.push(/大剣|重斬|重い斬|渾身斬り|呪鉄斬/.test(name)?'slashHeavy':'slashLight');
  }
  if(element&&!keys.includes('slashWater'))keys.push(element);
  else if(types.length===1&&types[0]==='normal'&&/岩|石造|大地/.test(name))keys.push('earth');
  return keys;
}
function gameAudioMoveImpact(move,actualLoss,effectiveness,options={}){
  if(typeof GameAudio==='undefined')return;
  const {evaded,guarded,charged,sourceId}=options;
  if(evaded){GameAudio.playSe('miss');return;}
  if(!(actualLoss>0))return;
  if(effectiveness>1){
    GameAudio.playImpactGroup(charged?['special','weakHit']:['weakHit'],true,sourceId);
    return;
  }
  const keys=gameAudioMoveKeys(move,options);
  // Keep ordinary hit as the fallback. Match the strong impact in battle-view.js.
  if(guarded)keys.push('guard');
  else if(Number(move?.[1])>=50)keys.push('hitHeavy');
  else if(!keys.length)keys.push('hit');
  GameAudio.playImpactGroup(keys,false,sourceId);
}
function renderGameAudioSettings(){
  if(typeof GameAudio==='undefined')return;
  const settings=GameAudio.getSettings();
  for(const kind of ['bgm','se']){
    const slider=document.getElementById(`audio-${kind}-volume`),value=document.getElementById(`audio-${kind}-value`),mute=document.getElementById(`audio-${kind}-mute`);
    if(slider)slider.value=Math.round(settings[`${kind}Volume`]*100);
    if(value)value.textContent=`${Math.round(settings[`${kind}Volume`]*100)}%`;
    if(mute)mute.checked=settings[`${kind}Muted`];
  }
}
function gameAudioVolume(kind,value){GameAudio.setVolume(kind,Number(value)/100);renderGameAudioSettings();}
function gameAudioMute(kind,value){GameAudio.setMuted(kind,value);renderGameAudioSettings();}
function gameAudioUiKey(element){
  if(!element)return null;
  if(element.disabled||element.getAttribute('aria-disabled')==='true')return element.matches('#battleSwitchButton,[data-item],[data-item-target],[data-switch-index],[data-move-index]')?'error':null;
  if(element.dataset.sound)return element.dataset.sound==='none'?null:element.dataset.sound;
  const action=element.getAttribute('onclick')||'',text=(element.getAttribute('aria-label')||element.textContent||'').trim();
  if(element.matches('[role="tab"]')||/selectTab|openGachaTab/.test(action))return 'tab';
  if(/^(次へ|前へ|次のページ|前のページ|[◀▶])$/.test(text)||/(?:next|prev)Page/i.test(action))return 'page';
  if(/showNotices\(|performManualPartySwitch\(|selectBattleSwitchTarget\(|selectKokoroLinkFreeSwitch\(/.test(action))return null; // Dedicated successful action hook.
  if(/閉じる|close|Close/.test(text+' '+action))return 'menuClose';
  if(/戻る|やめる|キャンセル|あとで|‹|^×$/.test(text)||/Back\(|cancel|Cancel/.test(action))return 'cancel';
  if(/show\(['"]moreMenu|Open|open|Preview|showModal|toggle.*Panel|showTypeChart/.test(action)||/メニュー/.test(text))return 'menuOpen';
  if(element.matches('input,select,[role="tab"],[role="switch"]')||/Filter|filter|SelectTarget|selectTab|set.*Sort/.test(action))return 'tap';
  return 'confirm';
}
(function installGameAudioUi(){
  if(typeof document==='undefined'||typeof GameAudio==='undefined')return;
  let lastUiSoundAt=0;
  const playUi=key=>{if(key){lastUiSoundAt=Date.now();GameAudio.playSe(key);}};
  document.addEventListener('click',event=>{
    if(!event.isTrusted)return;
    const control=event.target.closest?.('button,a,[role="button"],[role="tab"],input,select,summary');
    if(control?.id==='titleScreen')return; // The title handles its own first gesture.
    GameAudio.unlock();
    if(control?.tagName==='SUMMARY')return;
    // Native disabled buttons do not dispatch a trusted click on all browsers.
    if(control?.disabled)return;
    playUi(gameAudioUiKey(control));
  },true);
  document.addEventListener('pointerdown',event=>{
    if(!event.isTrusted)return;
    const control=event.target.closest?.('button[disabled]');
    if(gameAudioUiKey(control)==='error')playUi('error');
  },true);
  document.addEventListener('keydown',event=>{
    if(event.isTrusted && !event.target.closest?.('#titleScreen') && (event.key==='Enter'||event.key===' '))GameAudio.unlock();
  },true);
  // Native dialog dismissal (Escape / Android back) also gets its adopted sound.
  document.addEventListener('close',event=>{if(event.target?.tagName==='DIALOG'&&Date.now()-lastUiSoundAt>50)playUi('menuClose');},true);
  document.addEventListener('toggle',event=>{if(event.target?.tagName==='DETAILS')playUi(event.target.open?'menuOpen':'menuClose');},true);
  GameAudio.setScene('title');
})();
