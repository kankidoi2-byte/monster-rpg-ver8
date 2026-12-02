// Expand authored directions once. Any line can then be opened directly on resume.
function compileStoryScene(scene){
  const slots=['left','center','right'];
  const fail=(id,message)=>{throw new Error(scene.id+'/'+id+': '+message);};
  if(!scene.stage||!scene.background||!scene.lines?.length)fail('scene','expected stage, background and lines');
  function checkStage(id,stage){
    const people=Object.values(stage);
    if(Object.keys(stage).some(key=>!slots.includes(key))||people.some(actor=>!Object.hasOwn(STORY_CHARACTERS,actor)))
      fail(id,'unknown slot or character');
    if(new Set(people).size!==people.length)fail(id,'duplicate character');
  }
  let stage={...scene.stage};
  checkStage('scene',stage);
  const steps=scene.lines.map(line=>{
    if(!['dialogue','narration','system','production'].includes(line.kind))fail(line.id,'unknown line kind');
    if(line.kind==='production'&&!['skip','picture','narration'].includes(line.presentation))fail(line.id,'missing production mode');
    if((line.kind!=='production'||line.presentation==='narration')&&!line.text?.trim())fail(line.id,'missing visible text');
    const next={...stage};
    const exits=line.exit||[],moves=line.move||{},destinations=Object.entries(moves);
    for(const actor of [...exits,...Object.keys(moves)]){
      const slot=slots.find(key=>next[key]===actor);
      if(!slot)fail(line.id,'cannot remove or move absent '+actor);
      delete next[slot];
    }
    const arrivals=[...destinations.map(([actor,slot])=>[slot,actor]),...Object.entries(line.enter||{})];
    for(const [slot,actor] of arrivals){
      if(next[slot])fail(line.id,'occupied '+slot);
      next[slot]=actor;
    }
    if(line.stage)fail(line.id,'use scene.stage, then enter, exit or move');
    checkStage(line.id,next);
    stage=next;
    const actor=STORY_CHARACTERS[line.speakerId];
    const speaker=storySpeakerName(line.speakerId);
    return {...line,stage,scene:scene.id,background:scene.background,speaker,
      speakers:actor?[line.speakerId]:undefined,faceArt:line.faceArt??(line.face?line.speakerId:undefined)};
  });
  return {id:scene.id,title:scene.title,background:scene.background,steps};
}

const STORY_SCENES=new Map();
function registerStoryScene(source){
  if(!source.id||STORY_SCENES.has(source.id))throw new Error('Missing or duplicate scene ID: '+source.id);
  STORY_SCENES.set(source.id,compileStoryScene(source));
}
