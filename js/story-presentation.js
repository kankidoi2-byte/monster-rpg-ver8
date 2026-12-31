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
  if(!characters.length||globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)timer=setTimeout(finish,0);else timer=setTimeout(tick,30);
  return {finish,cancel(){cancelled=true;clearTimeout(timer);},isComplete:()=>complete};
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
function showStoryFace(img, person, face, previous) {
  const portrait=person.facePortrait;
  face = face || 'normal';
  if (!person.faces.includes(face)) { img.src = portrait; return; }
  const target = person.facePrefix + face + '.webp';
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
  container.replaceChildren();
  for(const slot of slots){
    const id=card.stage[slot];
    if(!id)continue;
    const person=characters[id],image=document.createElement('img');
    const speaking=card.kind==='dialogue'&&(card.speakers?card.speakers.includes(id):person.name===card.speaker);
    const useFace=card.faceArt===id;
    image.alt=speaking&&card.speaker==='？？？'?card.speaker:person.name;
    image.dataset.actor=id;
    if(person.monster)image.dataset.monster="true";
    if(card.motion?.character===id)image.dataset.motion=card.motion.name;
    image.className='map-story-speaker story-scene-portrait'+(speaking?' is-speaking':'');
    image.dataset.slot=slot;
    image.style.setProperty('--portrait-scale',card.portraitScales?.[id]??person.scale);
    image.style.setProperty('--portrait-lift',person.lift+'%');
    container.append(image);
    if(useFace)showStoryFace(image,person,speaking?card.face:card.listenerFace||'normal',previous.get(person.name));
    else image.src=person.portrait;
  }
}

// Scene contents are rebuilt on every line. Keep the last drawn point on the
// persistent reader, including when a tap interrupts a change of speaker.
const storyOrbitPositions=new WeakMap();
function storyOrbit(panel,x,reader=panel,rift=0){
  let arc=panel.querySelector('.story-orbit');
  if(!arc){
    arc=document.createElement('div');
    arc.className='story-orbit';
    arc.setAttribute('aria-hidden','true');
    arc.append(document.createElement('i'));
    panel.prepend(arc);
  }
  arc.dataset.rift=String(rift);
  const star=arc.firstElementChild;
  const previous=storyOrbitPositions.get(reader);
  if(previous?.frame)cancelAnimationFrame(previous.frame);
  star.hidden=x==null;
  if(star.hidden){storyOrbitPositions.delete(reader);return;}
  const start=previous?.x??x,point={x:start};
  storyOrbitPositions.set(reader,point);
  // Both strokes are the upper edge of a 140% wide ellipse, radius 64px.
  // Use the same geometry for static and moving stars on every WebView.
  const draw=value=>{
    point.x=value;
    const dx=(value-50)/70;
    star.style.left=value+'%';
    star.style.top=(64-63*Math.sqrt(Math.max(0,1-dx*dx)))+'px';
  };
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  if(start===x||motion.matches){draw(x);return;}
  draw(start);
  const then=performance.now();
  const move=now=>{
    if(!star.isConnected)return;
    const t=motion.matches?1:Math.min(1,Math.max(0,(now-then)/500));
    draw(start+(x-start)*t*t*(3-2*t));
    if(t<1)point.frame=requestAnimationFrame(move);
  };
  point.frame=requestAnimationFrame(move);
}

function storyRiftLevel(card){
  if(card.effect==='closeRift')return 0;
  if(card.scene==='fracture'||card.effect==='fracture')return 2;
  if(/^pb_18_pre_/.test(card.id))return card.id<'pb_18_pre_06'?2:1;
  if(/^pb_20_pre_/.test(card.id))return card.id<'pb_20_pre_07'?1:2;
  return 0;
}

function storySpeakerOrbit(host,card){
  const panel=host.querySelector('.story-scene-panel');
  if(!panel||panel.hidden)return;
  const reader=panel.closest('#mapStoryContent,#prologuePart2Content,#tutorialOverlay')||panel;
  const actor=host.querySelector('.story-scene-portrait.is-speaking');
  // A resumed tutorial can still be hidden until the current render returns.
  let x=null;
  if(actor){
    const slots=actor.dataset.actor==='gnosis'?[18,50,82]:[21,50,79];
    x=slots[['left','center','right'].indexOf(actor.dataset.slot)];
    if(actor.offsetParent&&panel.offsetWidth){
      const origin=actor.offsetParent.getBoundingClientRect().left-panel.getBoundingClientRect().left;
      x=100*(actor.offsetLeft+origin)/panel.offsetWidth;
    }
  }
  storyOrbit(panel,x,reader,storyRiftLevel(card));
}

// Shared by main story cards, battle interruptions and the optional reader.
// Callers own progression and choose whether text is typed or shown immediately.
function presentStoryCard(host,card,characters,text,previous){
  renderStoryStage(host.querySelector('.map-story-character-stage'),card,characters,previous);
  const name=host.querySelector('.story-scene-nameplate');
  const label=card.nameplate??(card.kind==='dialogue'?card.speaker||'':'');
  name.textContent=storySpeakerLabel(label,card.playerName);
  name.hidden=!name.textContent;
  name.classList.toggle('is-player',label==='contractor'||label==='契約者');
  storySpeakerOrbit(host,card);
  const body=host.querySelector('.story-scene-text');
  body.classList.toggle('is-narration',card.kind!=='dialogue');
  body.textContent=text;
  return body;
}

// The opening belongs to this view only. Repainting a view must not restart
// its clock, and a detached title must never reopen an abandoned conversation.
function presentEpisodeTitle(host,owner,{label,title,background,replay},onClose){
  if(owner.titleScene?.isConnected)return;
  const scene=document.createElement('div');
  scene.className='map-story-scene story-episode-title';
  if(background){
    const image=document.createElement('img');
    image.className='story-scene-bg';image.alt='';image.src=background;
    scene.append(image);
  }
  const block=document.createElement('div');
  block.className='story-episode-copy';
  const number=document.createElement('span'),heading=document.createElement('strong');
  number.textContent=label;heading.textContent=title;
  block.append(number,heading);
  if(replay){
    const note=document.createElement('small');
    note.textContent='読み返し';block.append(note);
  }
  const skip=document.createElement('button');
  skip.type='button';skip.setAttribute('aria-label','タイトルを飛ばして会話へ');
  storyOrbit(scene,50);
  scene.append(block,skip);
  host.replaceChildren(scene);
  owner.titleScene=scene;
  const close=()=>{
    clearTimeout(timer);
    if(owner.titleScene!==scene||!scene.isConnected)return;
    scene.remove();owner.titleScene=null;
    onClose();
    const reader=host.closest('#tutorialOverlay')||host;
    const panel=reader.querySelector('.story-scene-panel');
    if(panel&&!panel.hidden){
      panel.classList.add('orbit-enter');
      setTimeout(()=>panel.classList.remove('orbit-enter'),700);
    }
  };
  const timer=setTimeout(close,2500);
  skip.onclick=event=>{event.stopPropagation();close();};
  skip.focus({preventScroll:true});
}
