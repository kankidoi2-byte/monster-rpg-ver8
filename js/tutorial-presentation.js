// Ephemeral display state only. The tutorial engine remains the sole owner of progress.
const tutorialPresentation={writer:null,auto:false,timer:null,episode:null,scene:null,log:[],seen:new Set(),key:null};
function tutorialPresentationStop(){
  tutorialPresentation.titleScene?.remove();tutorialPresentation.titleScene=null;
  tutorialPresentation.openedEpisode=null;
  tutorialPresentation.writer?.cancel();clearTimeout(tutorialPresentation.timer);
  tutorialPresentation.writer=null;tutorialPresentation.key=null;tutorialPresentation.auto=false;
  tutorialPresentation.episode=null;tutorialPresentation.scene=null;tutorialPresentation.log=[];
  tutorialPresentation.seen.clear();document.getElementById('tutorialCast')?.replaceChildren?.();
  document.getElementById('tutorialAutoButton')?.setAttribute('aria-pressed','false');
  for(const id of ['tutorialLog','tutorialSkipMenu','tutorialSceneTransition','tutorialEpisodeCaption']){const el=document.getElementById(id);if(el)el.hidden=true;}
}
function tutorialPresentationFinishTyping(){
  if(tutorialPresentation.writer&&!tutorialPresentation.writer.isComplete()){tutorialPresentation.writer.finish();return true;}return false;
}
function tutorialPresentationTap(event){
  if(event.target.closest('button,input,form,[data-no-advance]'))return;
  if(tutorialPresentationFinishTyping())return;
  const step=tutorialUiState.steps[tutorialUiState.index];
  if(!step||step.input||tutorialDialogueNeedsChoice(step)||tutorialStepRequiresAction(step))return;
  tutorialNext();
}
function tutorialPresentationAuto(){
  const step=tutorialUiState.steps[tutorialUiState.index];
  if(!step||step.input||step.choices||step.target||tutorialStepRequiresAction(step))return;
  tutorialPresentation.auto=!tutorialPresentation.auto;
  document.getElementById('tutorialAutoButton').setAttribute('aria-pressed',String(tutorialPresentation.auto));
  clearTimeout(tutorialPresentation.timer);
  if(tutorialPresentation.auto&&tutorialPresentation.writer?.isComplete())tutorialPresentationScheduleAuto();
}
function tutorialPresentationScheduleAuto(){
  const step=tutorialUiState.steps[tutorialUiState.index];
  if(!tutorialPresentation.auto||!step||step.input||step.choices||step.target||tutorialStepRequiresAction(step))return;
  const key=tutorialPresentation.key;
  tutorialPresentation.timer=setTimeout(()=>{if(key===tutorialPresentation.key&&tutorialUiState.active&&tutorialPresentation.auto)tutorialNext();},1100+55*tutorialResolvedText(tutorialDialogueView(step)).length);
}
function tutorialPresentationLog(){
  tutorialPresentation.auto=false;clearTimeout(tutorialPresentation.timer);
  document.getElementById('tutorialAutoButton').setAttribute('aria-pressed','false');
  const root=document.getElementById('tutorialLog'),list=document.getElementById('tutorialLogLines');
  list.replaceChildren();
  for(const entry of tutorialPresentation.log){const row=document.createElement('p'),name=document.createElement('strong');name.textContent=storySpeakerLabel(entry.speaker);row.append(name,document.createTextNode(entry.text));list.append(row);}
  root.hidden=!root.hidden;
}
function tutorialPresentationSkipMenu(){
  clearTimeout(tutorialPresentation.timer);tutorialPresentation.auto=false;
  document.getElementById('tutorialAutoButton').setAttribute('aria-pressed','false');
  document.getElementById('tutorialSceneTransition').hidden=true;
  document.getElementById('tutorialOverlay').classList.remove('is-descent');
  const root=document.getElementById('tutorialSkipMenu');root.hidden=!root.hidden;
}
function tutorialPresentationControls(step){
  const action=tutorialStepRequiresAction(step);
  const next=Boolean(!action&&!tutorialDialogueNeedsChoice(step)&&
    ((step.nextLabel&&!tutorialDialogueHasMore(step))||(step.target&&!step.input)));
  const targetTap=Boolean(action&&tutorialUiState.target);
  return {next,targetTap,hint:!step.input&&!tutorialDialogueNeedsChoice(step)&&!next&&(!action||targetTap)};
}
const TUTORIAL_FACILITY_HEADINGS=Object.freeze({
  shop:'ショップの使い方',evolution:'進化の使い方',fusion:'合成の使い方',
  alchemy:'錬成の使い方',expedition:'遠征の使い方',skillEdit:'技カードの使い方',
  skillGacha:'技ガチャの使い方',dexHub:'図鑑の使い方',battleItemSelect:'戦闘アイテムの使い方',
  contractorRank:'契約者ランクの見方',contractorTitles:'称号の使い方'
});
function tutorialPresentationContext(step){
  const storyFlow=tutorialUiState.flowId===TUTORIAL_MAIN_FLOW_ID;
  const episodeIndex=storyFlow&&typeof storyEpisodeIndexForStep==='function'
    ?storyEpisodeIndexForStep(step.id,{fallback:-1}):-1;
  const episode=episodeIndex>=0&&typeof PROLOGUE_STORY_EPISODES!=='undefined'?PROLOGUE_STORY_EPISODES[episodeIndex]:null;
  const label=episode?`序章 第${episode.number}話　${episode.title}`
    :(!storyFlow&&TUTORIAL_FACILITY_HEADINGS[step.screenId])||step.progressLabel;
  return {episode,label};
}
function tutorialEpisodeOpening(step,view,overlay){
  const state=tutorialPresentation,{episode}=tutorialPresentationContext(step);
  if(!episode||state.openedEpisode===episode.id)return false;
  if(episode.startStepId!==step.id||tutorialDialogueState.page!==0){
    // Resuming inside an episode also suppresses its title when paging back.
    state.openedEpisode=episode.id;
    return false;
  }
  if(state.titleScene?.isConnected)return true;
  state.writer?.cancel();state.writer=null;clearTimeout(state.timer);
  clearTutorialTarget();
  const host=document.getElementById('tutorialEpisodeCaption');
  host.hidden=false;overlay.classList.remove('hidden');overlay.setAttribute('aria-hidden','false');
  // The party guide opens directly over Home. A void scene deliberately has no image.
  const background=Object.hasOwn(PROLOGUE_REPLAY_BACKGROUNDS,view.scene)
    ?PROLOGUE_REPLAY_BACKGROUNDS[view.scene]
    :step.screenId==='home'?'images/maps/home_water_mirror_v1.webp':episode.image;
  presentEpisodeTitle(host,state,{label:'序章 第'+episode.number+'話',title:episode.title,background},()=>{
    host.hidden=true;
    if(!tutorialUiState.active||tutorialUiState.steps[tutorialUiState.index]!==step)return;
    state.openedEpisode=episode.id;
    renderTutorialStep();
  });
  return true;
}
function tutorialPresentationRender(step,view){
  const overlay=document.getElementById('tutorialOverlay');if(!overlay||typeof createStoryTypewriter!=='function')return;
  const state=tutorialPresentation,story=Boolean((view.scene||view.portrait)&&!step.target);
  const {episode,label}=tutorialPresentationContext(step);
  const episodeKey=tutorialUiState.flowId+':'+(episode?.id||'guide');
  if(state.episode!==episodeKey){state.episode=episodeKey;state.log=[];state.seen.clear();state.scene=null;}
  const key=episodeKey+':'+step.id+':'+tutorialDialogueState.page;
  if(state.key!==key&&episode?.startStepId===step.id&&tutorialDialogueState.page===0){
    const transition=document.getElementById('tutorialSceneTransition');
    const descent=episode.number===2;transition.hidden=!descent;
    transition.classList.remove('is-descent');overlay.classList.remove('is-descent');
    if(descent){void transition.offsetWidth;transition.classList.add('is-descent');overlay.classList.add('is-descent');}
  }
  const text=tutorialResolvedText(view),speaker=tutorialResolvedText({text:view.speaker||''});
  if(!state.seen.has(key)){state.seen.add(key);state.log.push({speaker,text});}
  overlay.classList.toggle('story-authored-scene',story);overlay.classList.toggle('is-story-step',story);overlay.classList.toggle('is-ui-guide-step',!story);
  document.getElementById('tutorialSceneLabel').textContent=label;
  const title=document.getElementById('tutorialTitle'),guideTitle=document.getElementById('tutorialGuideTitle');
  title.textContent=story?speaker:'グノーシス';title.hidden=story&&!speaker;
  guideTitle.textContent=view.title||step.title;guideTitle.hidden=story;
  document.getElementById('tutorialText').classList.toggle('is-narration',story&&!speaker);
  const bubble=document.getElementById('tutorialBubble'),back=document.getElementById('tutorialBackButton');
  if(story){bubble.style.left='0';bubble.style.top='auto';bubble.style.bottom='0';bubble.style.maxHeight='55svh';}
  (story?document.getElementById('tutorialLogBack'):document.getElementById('tutorialGuideBack')).append(back);
  back.textContent=story?'1つ戻る':'戻る';back.hidden=!story&&back.disabled;
  const next=document.getElementById('tutorialNextButton');
  const controls=tutorialPresentationControls(step);
  next.hidden=next.hidden||!controls.next;
  const hint=document.getElementById('tutorialAdvanceHint');
  hint.textContent=controls.targetTap?'光っている場所をタップ':'';hint.classList.toggle('is-advance-arrow',!controls.targetTap);hint.hidden=!controls.hint;
  const form=document.getElementById('tutorialNameForm'),choices=document.getElementById('tutorialDialogueChoices');
  overlay.append(form,choices);
  document.getElementById('tutorialSkipMenu').append(document.getElementById('tutorialDialogueSkipButton'),document.getElementById('tutorialSkipButton'));
  document.getElementById('tutorialDialogueSkipButton').textContent='この会話をスキップ';
  document.getElementById('tutorialSkipButton').textContent=tutorialUiState.persist?'チュートリアル全体をスキップ':'閉じる';
  document.getElementById('tutorialSkipMenu').hidden=true;
  const backdrop=document.getElementById('tutorialStoryBackdrop');backdrop.hidden=!story||!view.scene;
  if(state.scene!==view.scene){state.scene=view.scene;backdrop.classList.remove('scene-enter');void backdrop.offsetWidth;backdrop.classList.add('scene-enter');}
  const cast=document.getElementById('tutorialCast');
  cast.hidden=!story;
  if(story){
    const previous=new Map([...cast.querySelectorAll('img:not([data-face-underlay])')].map(img=>[img.alt,img]));
    const card=earlyPrologueStoryCard(step.id,tutorialDialogueState.page+1,view);
    presentStoryCard(overlay,{...card,speaker},STORY_CHARACTERS,text,previous);
  }else cast.replaceChildren();
  const guidePortrait=document.getElementById('tutorialGuidePortrait');guidePortrait.hidden=story;
  const autoBlocked=Boolean(step.input||step.choices||!story||tutorialStepRequiresAction(step));
  document.getElementById('tutorialAutoButton').disabled=autoBlocked;
  if(autoBlocked){state.auto=false;clearTimeout(state.timer);document.getElementById('tutorialAutoButton').setAttribute('aria-pressed','false');}
  if(key===state.key&&state.writer&&!state.writer.isComplete())state.writer.finish();
  if(key!==state.key){
    state.writer?.cancel();clearTimeout(state.timer);state.key=key;
    document.getElementById('tutorialLog').hidden=true;
    if(step.input)form.hidden=true;if(tutorialDialogueNeedsChoice(step))choices.hidden=true;
    hint.classList.add('is-typing');
    state.writer=createStoryTypewriter(document.getElementById('tutorialText'),text,()=>{
      if(key!==state.key)return;
      hint.classList.remove('is-typing');form.hidden=step.input!=='player_name';choices.hidden=!tutorialDialogueNeedsChoice(step);
      if(!form.hidden)document.getElementById('tutorialPlayerNameInput').focus({preventScroll:true});
      tutorialPresentationScheduleAuto();scheduleTutorialPosition();
    });
  }
  bubble.onclick=tutorialPresentationTap;backdrop.onclick=tutorialPresentationTap;overlay.onclick=event=>{if(event.target===overlay)tutorialPresentationTap(event);};
}
function tutorialPresentationPosition(){
  const overlay=document.getElementById('tutorialOverlay'),bubble=document.getElementById('tutorialBubble');if(!overlay||!bubble)return;
  if(overlay.classList.contains('is-story-step')){overlay.querySelector('.tutorial-tools').style.top='';document.getElementById('tutorialText').style.maxHeight='';bubble.style.left='0';bubble.style.top='auto';bubble.style.bottom='0';bubble.style.maxHeight='55svh';return;}
  bubble.style.bottom='auto';
  // The placement engine may shorten a guide to keep its real target usable.
  // Constrain the scrollable text too; overflow:visible is needed for the nameplate.
  const text=document.getElementById('tutorialText'),room=parseFloat(bubble.style.maxHeight);
  if(text&&Number.isFinite(room)){
    const overhead=Math.max(0,bubble.scrollHeight-text.clientHeight);
    text.style.maxHeight=Math.max(40,Math.min(innerHeight*.45,room-overhead))+'px';
  }
  const portrait=document.getElementById('tutorialGuidePortrait');if(!portrait)return;
  const b=bubble.getBoundingClientRect(),action=tutorialUiState.target;
  const step=tutorialUiState.steps[tutorialUiState.index];
  const companion=step?.keepVisible&&document.querySelector(step.keepVisible);
  const target=action&&companion?tutorialProtectedRect(action,companion):action?.getBoundingClientRect();
  const height=Math.min(innerWidth*.30,160),width=height*.75;
  let x=b.right-width-12,y=b.top-height+10;
  const overlaps=(x,y)=>target&&x<target.right+8&&x+width>target.left-8&&y<target.bottom+8&&y+height>target.top-8;
  if(y<55||overlaps(x,y)){x=b.left+12;y=b.bottom-10;}
  portrait.hidden=y<55||y+height>innerHeight||overlaps(x,y);
  portrait.style.left=x+'px';portrait.style.top=y+'px';portrait.style.height=height+'px';
}
