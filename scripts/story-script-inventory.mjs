// Read compiled runtime data in the browser or a clean VM. No progression is executed.
export function storySequences(){
  const sequences=[],steps=tutorialFlowSteps(TUTORIAL_MAIN_FLOW_ID);
  for(const [i,ep] of PROLOGUE_STORY_EPISODES.entries()){
    const start=steps.findIndex(step=>step.id===ep.startStepId);
    const next=PROLOGUE_STORY_EPISODES[i+1];
    const end=next?steps.findIndex(step=>step.id===next.startStepId):steps.length;
    const live=[];
    for(const step of steps.slice(start,end)){
      (step.dialogue||[step]).forEach((page,i)=>{
        if(step.target||!(page.scene||page.portrait))return;
        live.push({...earlyPrologueStoryCard(step.id,i+1,page),id:step.id+':'+(i+1),sourceId:step.id,
          page:i,scene:page.scene||step.scene,text:page.text});
      });
    }
    sequences.push({group:'early',id:ep.id,title:ep.title,startStepId:ep.startStepId,rows:live});
    sequences.push({group:'reader',id:ep.id,title:ep.title,rows:storyPrologueReplayEpisode(ep.id).steps});
  }
  for(const ep of PROLOGUE_PART2_DATA.episodes)
    sequences.push({group:'late',id:ep.id,title:ep.title,rows:ep.steps});
  for(const route of PROLOGUE_PART2_DATA.optionalRoutes){
    const rows=route.cardIds.map(id=>PROLOGUE_PART2_DATA.optionalCards.find(card=>card.id===id));
    sequences.push({group:'optional',id:route.id,title:PROLOGUE_PART2_OPTION_LABELS[route.id]||route.speaker||route.id,rows});
  }
  const optionalIds=new Set(PROLOGUE_PART2_DATA.optionalRoutes.flatMap(route=>route.cardIds));
  const unlisted=PROLOGUE_PART2_DATA.optionalCards.filter(card=>!optionalIds.has(card.id));
  if(unlisted.length)sequences.push({group:'optional',id:'unlisted',title:'非表示の任意会話',rows:unlisted});
  for(const [id,battle] of Object.entries(PROLOGUE_PART2_DATA.battles))
    if(battle.interruptCards)sequences.push({group:'interrupt',id,title:'第14話・戦闘割り込み',rows:battle.interruptCards});
  for(const story of MAP_STORIES)for(const ep of story.episodes)for(const phase of ['pre','post']){
    const rows=ep[phase+'Nodes'].map(row=>({...row,speakerId:row.speaker,speaker:storySpeakerName(row.speaker)}));
    sequences.push({group:'map',map:story.id,id:ep.id,phase,title:ep.title,rows});
  }
  return sequences;
}
