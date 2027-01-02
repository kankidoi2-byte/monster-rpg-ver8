// One presentation per action (including a skipped action) or end-of-turn tick.
// Combat owns the actual HP, turn order, random rolls and outcome.
const battleTempo=(()=>{
  let current=null,epoch=0,standalone=null;
  const banner=()=>document.getElementById('renewalBanner');
  const slot=vis=>document.getElementById(vis)?.closest('.battle-stage-slot');
  const fast=()=>autoFastForward();
  const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  const valid=scene=>scene.epoch===epoch&&mapStoryTokenValid(scene.token);
  const duration=ms=>ms/autoSpeed();

  function hide(){
    banner()?.classList.remove('on');
  }
  function show(kind,who,text){
    const el=banner();
    if(!el||fast())return;
    const actor=document.createElement('span'),message=document.createElement('b');
    actor.textContent=who;message.textContent=text;
    el.replaceChildren(actor,message);
    el.className='br-banner '+kind;
    el.style.setProperty('--enter',duration(180)+'ms');
    // Restart the entrance even between two consecutive status messages.
    void el.offsetWidth;
    el.classList.add('on');
  }
  async function messages(scene){
    while(scene.queue.length&&valid(scene)&&!fast()){
      const {kind,who,text,ms}=scene.queue.shift();
      show(kind,who,text);
      await battleMotionDelay(ms);
      if(valid(scene))hide();
    }
  }
  function notify(text,kind='status',who='',ms=700){
    if(fast())return;
    // Invasion and Link can post outside the turn loop. Finish their notices
    // before starting the next move, even if the player taps immediately.
    const scene=current||standalone||{epoch,token:mapStoryBattleToken(),queue:[]};
    if(!scene.queue.some(m=>m.text===text&&m.who===who))scene.queue.push({kind,who,text,ms});
    if(!current&&!standalone){
      standalone=scene;
      scene.done=messages(scene).finally(()=>{if(standalone===scene)standalone=null;});
    }
  }
  function begin(side){
    current={epoch,token:mapStoryBattleToken(),side,queue:[],ticks:[],hp:new Map(),
      living:new Set(battleCombatants().filter(u=>u.hp>0).map(u=>u.vis))};
    return current;
  }
  function holding(vis){return !!current?.living.has(vis);}
  async function prepare(vis,move){
    const scene=current;
    if(!scene||fast())return false;
    if(standalone)await standalone.done;
    if(!valid(scene))return;
    const ally=vis==='pVis',actor=battleCombatants().find(u=>u.vis===vis);
    show(ally?'ally':'enemy',(ally?'味方 ':'敵 ')+(actor?.name||''),move[0]);
    scene.ready=slot(vis);
    if(!reduced()&&scene.ready){
      scene.ready.style.setProperty('--ready',duration(180)+'ms');
      scene.ready.classList.add('br-ready');
    }
    await battleMotionDelay(250);
    return valid(scene);
  }
  // Reapply the intermediate presentation after update() reconciles the HUD.
  function paint(u,value,target){
    const hud=document.getElementById(u.statusId)?.closest('.battle-combatant,.multi-enemy-copy');
    if(!hud)return;
    const trail=hud.querySelector('.hp-trail'),number=hud.querySelector('.battle-hp-line span');
    if(trail)trail.style.width=value/u.max*100+'%';
    if(number)number.textContent=Math.round(value)+' / '+u.max;
    const bar=hud.querySelector('.hp'),pct=target/u.max*100;
    if(bar){
      bar.style.width=pct+'%';
      bar.className='hp'+(pct<=20?' hp-danger':pct<=50?' hp-warn':'');
    }
  }
  function restore(){
    if(!current)return;
    for(const item of current.hp.values())paint(item.unit,item.value,item.target);
  }
  function drain(scene,u,before,after,tick=false){
    const previous=scene.hp.get(u.vis);
    // Simultaneous hits share the remaining yellow segment.
    const from=previous?.value??before;
    const item={unit:u,value:from,target:after};
    scene.hp.set(u.vis,item);
    const start=performance.now(),lag=duration(tick?0:120),ms=duration(tick?600:900);
    item.done=new Promise(resolve=>{
      const step=()=>{
        if(!valid(scene)||scene.hp.get(u.vis)!==item)return resolve();
        const t=fast()?1:Math.max(0,Math.min(1,(performance.now()-start-lag)/ms));
        item.value=after+(from-after)*(1-t)**2;
        paint(u,item.value,after);
        if(t<1)requestAnimationFrame(step);
        else{scene.hp.delete(u.vis);resolve();}
      };
      step();
    });
    return item.done;
  }
  function hit(u,before,after,label,display){
    if(!current||fast()||before<=after){display();return;}
    if(current.side==='end'){
      const name=label==='毒'?label:current.dotNames.get(u.vis)||'継続';
      current.ticks.push({u,before,after,name,display});
      if(!current.hp.has(u.vis))current.hp.set(u.vis,{unit:u,value:before,target:before});
      restore();
    }else{
      display();
      drain(current,u,before,after);
    }
  }
  function beginTicks(){
    const scene=begin('end');
    scene.dotNames=new Map();
    for(const u of battleCombatants().slice(1)){
      const key=u.vis==='eVis'?'single':u.key;
      const names=kokoroLinkEnemyEffectsFor(key).filter(e=>e.remainingTurns>0&&['burn','poison'].includes(e.category))
        .map(e=>e.category==='burn'?'やけど':'毒');
      if(names.length)scene.dotNames.set(u.vis,[...new Set(names)].join('・'));
    }
    return scene;
  }
  async function settleMotion(){
    const scene=current;
    if(!scene)return;
    scene.ready?.classList.remove('br-ready');
    await Promise.all([...scene.hp.values()].map(item=>item.done));
    if(valid(scene))hide();
  }
  function sparks(el){
    const arena=el.closest('.battle-arena'),a=arena.getBoundingClientRect(),r=el.getBoundingClientRect();
    const group=document.createElement('div');
    group.className='br-sparks';
    group.style.left=r.left+r.width/2-a.left+'px';
    group.style.top=r.top+r.height/2-a.top+'px';
    for(let i=0;i<26;i++){
      const dot=document.createElement('i'),angle=i*2.4,radius=26+i%7*9;
      dot.style.setProperty('--dx',Math.cos(angle)*radius+'px');
      dot.style.setProperty('--dy',Math.sin(angle)*radius-34+'px');
      dot.style.animationDuration=duration(600+i%6*95)+'ms';
      group.append(dot);
    }
    arena.append(group);
    setTimeout(()=>group.remove(),duration(1100));
  }
  async function fall(scene,u){
    const el=slot(u.vis);
    if(!el)return;
    const nextWave=u.vis==='eVis'&&isTutorialRescueBattleActive()&&tutorialBattleSession.enemyQueue.length>0;
    if(nextWave)show('status','Wave 1/2 完了','次のスライムが現れる！');
    await battleMotionDelay(nextWave?60:180);
    if(!valid(scene))return;
    if(!reduced()&&!fast()){
      sparks(el);
      el.style.setProperty('--flash',duration(nextWave?140:360)+'ms');
      el.style.setProperty('--sink',duration(nextWave?260:620)+'ms');
      el.classList.add('br-falling');
    }
    await battleMotionDelay(nextWave?400:360+620);
    if(!valid(scene))return;
    scene.living.delete(u.vis);
    el.classList.remove('br-hold','br-falling');
    el.classList.add('br-ko');
  }
  function finalVictory(){
    if(multiBattle?.active?aliveMultiEnemies().length:eHp>0)return false;
    if(isTutorialRescueBattleActive()&&tutorialBattleSession.enemyQueue.length)return false;
    if(activeHuntRequest?.source==='prologue_part2'){
      if(activeHuntRequest.battleMode==='invasion_pending')return false;
      if(pHp<=0&&!livingPartySwitchCandidates().length)return false;
    }
    return true;
  }
  async function finish(scene){
    if(!valid(scene)||scene!==current)return false;
    if(standalone)await standalone.done;
    for(const {u,before,after,name,display} of scene.ticks){
      if(!valid(scene))return false;
      show('status',u.name,name+'のダメージ');
      display();
      await drain(scene,u,before,after,true);
      await battleMotionDelay(250);
    }
    await settleMotion();
    if(!valid(scene))return false;
    const units=battleCombatants(),fallen=units.filter(u=>scene.living.has(u.vis)&&u.hp<=0);
    for(const u of units)paint(u,u.hp,u.hp);
    if(fallen.length){
      await Promise.all(fallen.map(u=>fall(scene,u)));
      if(!valid(scene))return false;
      if(finalVictory()){
        await battleMotionDelay(250);
        if(!valid(scene))return false;
        // Match the actual outcome handlers. An inactive tutorial checkpoint
        // or a multi-battle outside the story never hands off to the tutorial.
        const tutorial=!multiBattle?.active&&tutorialBattleSession?.active&&currentTutorialState();
        const story=isMapStoryBattle()||isProloguePart2Battle()||tutorial?.status==='in_progress'||tutorial?.replaying;
        if(!story||typeof showStoryVictory!=='function'){
          show('win','','勝負に勝った！');
          await battleMotionDelay(1100);
        }
      }
    }else{
      await messages(scene);
      if(scene.side!=='end')await battleMotionDelay(scene.side==='ally'?450:300);
    }
    if(!valid(scene))return false;
    hide();current=null;
    return true;
  }
  function reset(){
    epoch++;current=null;standalone=null;hide();
    document.querySelectorAll('#battle .br-sparks').forEach(el=>el.remove());
    document.querySelectorAll('#battle .battle-stage-slot').forEach(el=>el.classList.remove('br-ready','br-hold','br-falling','br-ko'));
  }
  return {begin,prepare,settleMotion,finish,notify,beginTicks,hit,restore,holding,reset};
})();
