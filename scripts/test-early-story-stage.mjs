import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';

const context=vm.createContext({
  document:{addEventListener(){},getElementById(){return null;}},window:{addEventListener(){}}
});
for(const name of ['tutorial','story','story-characters']){
  vm.runInContext(fs.readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8'),context);
}
const result=vm.runInContext(`(()=>{
  const steps=tutorialFlowSteps(TUTORIAL_MAIN_FLOW_ID);
  const live=[],readers=PROLOGUE_STORY_EPISODES.map(ep=>storyPrologueReplayEpisode(ep.id).steps);
  for(const step of steps){
    for(const [index,page] of (step.dialogue||[step]).entries()){
      if((page.scene||page.portrait)&&!step.target)
        live.push({id:step.id,page:index+1,scene:page.scene,...earlyPrologueStoryCard(step.id,index+1,page)});
    }
  }
  return {steps,live,readers,characters:STORY_CHARACTERS};
})()`,context);
const {steps,live,readers,characters}=JSON.parse(JSON.stringify(result));
// The approved tutorial includes the text, page boundaries, target selectors,
// choices, progression IDs and reward routes. Replays retain their original excerpts.
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
// Protopia changes only the titles and prompts of nine map and expedition steps.
assert.equal(digest(steps),'0ab6faa896254a5354eef9603aa91637cfb3baac24a101a0391e2de577d4b9ae');
assert.equal(digest(readers.map(rows=>rows.map(s=>[s.id,s.sourceId,s.kind,s.speaker,s.text,s.background]))),
  '7e139a7a601b4cba236d37e7d4bb76c28ff2d4ac526f21054ebe144fbce8a131');
const byPage=new Map(live.map(card=>[card.id+':'+card.page,card]));
for(const card of [...live,...readers.flat()]){
  const actors=Object.values(card.stage);
  assert.equal(new Set(actors).size,actors.length,card.id);
  for(const actor of actors)assert(characters[actor]&&fs.existsSync(characters[actor].portrait),actor);
  if(card.speakers)for(const actor of card.speakers)assert(actors.includes(actor),card.id);
  else if(card.kind==='dialogue')assert(actors.some(actor=>characters[actor].name===card.speaker),card.id);
  if(card.motion)assert(actors.includes(card.motion.character),card.id);
  if(card.face)assert(actors.includes(card.faceArt),card.id);
  if(card.sourceId){
    const original=byPage.get(card.id.includes(':')?card.id:card.id+':1');
    if(original)for(const field of ['stage','face','speakers','motion','listenerFace'])
      assert.deepEqual(card[field],original[field],card.id+' '+field);
  }
}
for(const sequence of [live,...readers]){
  for(let i=1;i<sequence.length;i++){
    const current=sequence[i],previous=sequence[i-1];
    if(current.scene!==previous.scene||current.background!==previous.background)continue;
    for(const [slot,id] of Object.entries(previous.stage)){
      if(Object.values(current.stage).includes(id))assert.equal(current.stage[current.move?.[id]||slot],id,current.id);
    }
  }
}
assert.deepEqual(byPage.get('elna_contract_departure:4').stage,{left:'gnosis'});
assert.deepEqual(byPage.get('lumina_intro:4').stage,{left:'gnosis'});
assert.deepEqual(byPage.get('lumina_encounter:5').speakers,['stella','lumina']);
assert.equal(byPage.get('stella_road_response:5').speaker,'？？？');
assert.equal(live.length,90); // Includes the already-completed alchemy detour.
assert.equal(readers.flat().filter(card=>card.kind!=='complete').length,88);
console.log('PASS early prologue: intact original steps and replay excerpts, stage coverage, assets, exits, duet, masked speakers and motions.');
