import assert from 'node:assert/strict';

// Exercise real DOM, image decoding and both saved cursor formats, including
// direction-only cursors that old versions could leave a player on.
export async function readDialoguePortraits(page) {
  return page.evaluate(async () => {
    const characters=STORY_CHARACTERS,rows=[];
    for(const episode of prologuePart2Episodes()){
      const state=prologuePart2WritableEpisode(episode.id);
      prologuePart2Ui={id:episode.id,identity:saveTransactionIdentity(),seen:[],captionShown:true};
      for(const [index,source] of episode.steps.entries()){
        if(!['dialogue','narration','system','production'].includes(source.kind))continue;
        Object.assign(state,source.when,{cursor:source.id});
        const step=prologuePart2Step();
        state.cursor=index;
        if(prologuePart2Step()!==step)throw Error('Numeric cursor mismatch '+source.id);
        const before=JSON.stringify(save);
        renderProloguePart2();
        const scene=document.querySelector('#prologuePart2.active [data-card]');
        if(scene?.dataset.card!==step.id||JSON.stringify(save)!==before)throw Error('Resume changed '+source.id);
        const images=[...scene.querySelectorAll('.map-story-character-stage img:not([data-face-underlay])')];
        await Promise.all(images.map(i=>i.storyFaceReady));
        await Promise.all(images.map(i=>i.decode()));
        const stage=scene.querySelector('.map-story-character-stage').getBoundingClientRect();
        const actual=images.map(img=>{
          const rect=img.getBoundingClientRect(),person=characters[step.stage[img.dataset.slot]];
          const expected=(step.faceArt && characters[step.faceArt]===person)
            ? 'images/story/faces/elna/erna_'+(step.speaker===person.name&&step.face||'normal')+'.webp'
            : person?.portrait;
          if(!img.checkVisibility()||!img.naturalWidth||rect.bottom>stage.bottom+1||
             rect.right<=0||rect.left>=innerWidth||img.currentSrc!==new URL(expected,document.baseURI).href)
            throw Error('Incorrect portrait '+step.id+' '+img.alt);
          return [img.dataset.slot,img.alt];
        });
        const panel=scene.querySelector('.map-story-dialogue');
        if(panel.hidden!==(step.presentation==='picture'))throw Error('Wrong panel '+source.id);
        prologuePart2Typewriter?.finish();
        if(!panel.hidden&&['dialogue','narration','system','production'].includes(step.kind)&&!panel.querySelector('.story-scene-text').textContent)throw Error('Blank page '+step.id);
        rows.push({id:source.id,actual,expected:Object.entries(step.stage).map(([slot,id])=>[slot,characters[id].name]),
          active:images.filter(i=>i.classList.contains('is-speaking')).map(i=>i.alt),
          speaker:step.kind==='dialogue'&&Object.values(characters).some(p=>p.name===step.speaker)?step.speaker:null});
      }
    }
    return rows;
  });
}
export function checkDialoguePortraits(rows) {
  for(const row of rows){
    assert.deepEqual(row.actual,row.expected,row.id);
    assert.deepEqual(row.active,row.speaker?[row.speaker]:[],row.id);
  }
  for(const id of ['pb_08_pre_06','pb_08_pre_06a'])
    assert.deepEqual(rows.find(row=>row.id===id).actual,[['left','グノーシス'],['right','ボルド']],id);
}
