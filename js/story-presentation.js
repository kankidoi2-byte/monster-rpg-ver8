/* Presentation-only helpers. No progress, rewards or save state lives here. */
function createStoryTypewriter(element,text,onComplete){
  const characters=Array.from(String(text??''));
  let cursor=0,timer=null,complete=false,cancelled=false;
  element.textContent='';element.setAttribute('aria-label',characters.join(''));
  const finish=()=>{
    if(cancelled||complete)return;
    clearTimeout(timer);element.textContent=characters.join('');complete=true;
    if(onComplete)onComplete();
  };
  const tick=()=>{
    if(cancelled||!element.isConnected)return;
    element.textContent=characters.slice(0,++cursor).join('');
    if(cursor%4===1&&characters.length>1&&typeof gameAudioPlay==='function')gameAudioPlay('text');
    if(cursor>=characters.length)finish();else timer=setTimeout(tick,30);
  };
  if(!characters.length)timer=setTimeout(finish,0);else timer=setTimeout(tick,30);
  return {finish,cancel(){cancelled=true;clearTimeout(timer);},isComplete:()=>complete};
}

// Face metadata belongs to dialogue pages. Reconstruct it from the cursor so
// reopening a checkpoint or reading backwards never depends on visit order.
const STORY_FACE_SETS = new Map([
  ['エルナ', {
    portrait: /\/elna_beginner(?:\.compact)?\.png(?:\?.*)?$/,
    prefix: 'images/story/faces/elna/erna_',
    faces: new Set(['normal','smile','laugh','shy','wry','surprise','panic','angry','pout','sleepy'])
  }]
]);
function storyFaceSet(name, portrait) {
  const set = STORY_FACE_SETS.get(name);
  return set?.portrait.test(portrait) ? set : null;
}
function storyFaceScene(pages, index, sceneOf) {
  const scene = sceneOf(pages[index]);
  let start = index, end = index + 1;
  while (start > 0 && sceneOf(pages[start - 1]) === scene) start--;
  while (end < pages.length && sceneOf(pages[end]) === scene) end++;
  const faces = new Map(), cast = new Map();
  let hasFaceArtwork = false;
  for (let i = start; i < end; i++) {
    const page = pages[i];
    if (!page.portrait) continue;
    const set = storyFaceSet(page.speaker, page.portrait);
    if (set) {
      hasFaceArtwork = true;
      const face = page.face || 'normal';
      if (set.faces.has(face)) loadStoryFace(set.prefix + face + '.webp');
      if (i <= index && page.face) faces.set(page.speaker, page.face);
    }
    if (i <= index) {
      cast.set(dialoguePortraitUrl(page.portrait), page.speaker);
      if (cast.size > 2) cast.delete(cast.keys().next().value);
    }
  }
  return {faces, cast, hasFaceArtwork};
}
const storyFaceImages = new Map();
function loadStoryFace(src) {
  if (!storyFaceImages.has(src)) {
    const img = new Image();
    img.src = src;
    const ready = img.decode().then(() => true, () => {
      storyFaceImages.delete(src);
      return false;
    });
    storyFaceImages.set(src, ready);
  }
  return storyFaceImages.get(src);
}
const storyFaceMotion = {
  surprise: [380, [{offset:.3,translate:'0 -5%'},{offset:.6,translate:'0 0'},{offset:.75,translate:'0 -1.2%'}]],
  panic: [320, [{offset:.2,translate:'-2.2% 0'},{offset:.4,translate:'2.2% 0'},{offset:.6,translate:'-1.4% 0'},{offset:.8,translate:'1% 0'}]],
  laugh: [500, [{offset:.25,translate:'0 -2.4%'},{offset:.5,translate:'0 0'},{offset:.7,translate:'0 -1.4%'}]],
  sleepy: [1100, [{offset:.5,translate:'0 1.2%',rotate:'-1deg'}]]
};
// Keep the last displayed image on screen until decoding succeeds. A detached
// target is a stale page (fast advance, skip, or close) and cannot swap later.
function showStoryFace(img, portrait, face, previous) {
  const set = storyFaceSet(img.alt, portrait);
  if (!set) { img.src = portrait; return; }
  face = face || 'normal';
  if (!set.faces.has(face)) { img.src = portrait; return; }
  const target = set.prefix + face + '.webp';
  const old = previous?.getAttribute('src');
  img.src = old || target;
  if (old === target) return;
  img.storyFaceReady = loadStoryFace(target).then(ready => {
    if (!img.isConnected) return;
    if (!ready) { img.src = portrait; return; }
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (previous && !reduced && img.complete && img.naturalWidth) {
      const under = img.cloneNode(false);
      under.dataset.faceUnderlay = '';
      under.alt = '';
      under.setAttribute('aria-hidden','true');
      img.before(under);
      const fade = under.animate([{opacity:1},{opacity:0}],180);
      fade.onfinish = () => under.remove();
      img.animate([{opacity:0},{opacity:1}],180);
    }
    img.src = target;
    const motion = storyFaceMotion[face === 'angry' ? 'panic' : face];
    if (motion && !reduced) {
      const rest = {translate:'0 0',rotate:'0deg'};
      img.animate([rest,...motion[1],rest],{duration:motion[0],easing:face === 'sleepy' ? 'ease-in-out' : 'ease-out'});
    }
  });
}

// Each card describes its complete stage, including silent listeners. Rendering at
// a restored cursor must have exactly the same result as playing from page one.
function renderStoryStage(container,card,characters,previous=new Map()){
  const slots=['left','center','right'];
  container.classList.add('story-authored-stage');
  container.dataset.count=Object.keys(card.stage).length;
  container.replaceChildren();
  for(const slot of slots){
    const id=card.stage[slot];
    if(!id)continue;
    const person=characters[id],image=document.createElement('img');
    const speaking=card.kind==='dialogue'&&person.name===card.speaker;
    const useFace=card.faceArt===id;
    image.alt=person.name;
    image.className='map-story-speaker story-scene-portrait'+(speaking?' is-speaking':'');
    image.dataset.slot=slot;
    image.style.setProperty('--portrait-scale',person.scale);
    image.style.setProperty('--portrait-lift',person.lift+'%');
    container.append(image);
    if(useFace)showStoryFace(image,person.facePortrait,speaking?card.face:'normal',previous.get(person.name));
    else image.src=person.portrait;
  }
}

// Shared by main story cards, battle interruptions and the optional reader.
// Callers own progression and choose whether text is typed or shown immediately.
function presentStoryCard(host,card,characters,text,previous){
  renderStoryStage(host.querySelector('.map-story-character-stage'),card,characters,previous);
  const name=host.querySelector('.story-scene-nameplate');
  name.hidden=card.kind!=='dialogue'||!card.speaker;
  name.textContent=name.hidden?'':card.speaker;
  const body=host.querySelector('.story-scene-text');
  body.classList.toggle('is-narration',card.kind!=='dialogue');
  body.textContent=text;
  return body;
}
