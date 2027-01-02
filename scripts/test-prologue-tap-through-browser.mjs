// Real fresh-save journey: progress only via coordinate taps and name entry.
// No fixture injection, state advancement, locator clicks or scripted scrolling.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const out=process.env.PROLOGUE_EVIDENCE_DIR||'artifacts/save-failure-ui/prologue-taps';
fs.mkdirSync(out,{recursive:true});
const port=process.env.PROLOGUE_TEST_PORT||'4196';
const server=spawn(process.execPath,['scripts/dev-server.mjs','--port',port],{stdio:['ignore','pipe','inherit']});
await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject)});
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
const reports=[];
try{
 for(const [width,height] of [[412,780],[360,640]]){
  if(process.env.PROLOGUE_TEST_WIDTH&&width!==+process.env.PROLOGUE_TEST_WIDTH)continue;
  const context=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const page=await context.newPage();page.setDefaultTimeout(5000);
  await page.route('**/js/prologue-v2*',r=>r.fulfill({contentType:'text/javascript',body:''})); // 借りている側の手順（tutorial.js・prologue-part2.js）だけを確かめる
  const report={width,height,steps:[],targets:[],taps:[],rankDismissals:[],pageErrors:[],dialogs:[],sheetChecks:[],reloads:[],pauses:[],retreats:[],retrySkips:[],chapterChecks:[],stabilityChecks:[],tapGuidance:[],alchemyChecks:[],chapter7Card:[]};reports.push(report);
  page.on('pageerror',e=>report.pageErrors.push(e.message));
  page.on('dialog',async d=>{report.dialogs.push(d.message());await d.dismiss()});
  const recordRank=async()=>{
   const state=await page.evaluate(()=>({active:tutorialUiState.active,step:tutorialCurrentStepId(),screen:activeScreenId(),chapterGate:currentTutorialState().chapterGate}));
   assert.equal(state.active,false,'rank-up must never cover active tutorial guidance');
   assert.notEqual(state.screen,'alchemyResult','rank-up must wait for alchemy result guidance');
   report.rankDismissals.push(state);
   await page.screenshot({path:`${out}/${width}-rank-boundary-${report.rankDismissals.length}.png`});
  };
  const tap=async selector=>{
   // Pending rank-ups are shown at a chapter break, after Pause, or on completion.
   if(selector!=='#contractorRankUpOverlay button'&&await page.locator('#contractorRankUpOverlay:not(.hidden)').isVisible()){
    await recordRank();
    await tap('#contractorRankUpOverlay button');
   }
   const point=await page.locator(selector).first().evaluate(el=>{
    const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,hit=document.elementFromPoint(x,y);
    return {x,y,hit:hit?.outerHTML?.slice(0,180),ok:r.width>0&&r.height>0&&(hit===el||el.contains(hit))};
   });
   assert(point.ok,`Cannot tap ${selector}: ${JSON.stringify(point)}`);
   report.taps.push({selector,x:point.x,y:point.y});
   await page.touchscreen.tap(point.x,point.y);await page.waitForTimeout(180);
  };
  const isVisible=selector=>page.locator(selector).first().isVisible();
  const alchemySnapshot=(stored=false)=>page.evaluate(stored=>{
   const state=stored?JSON.parse(safeStorageGet(SAVE_KEY)):save;
   return {
    coins:state.coins,
    materials:Object.fromEntries(TUTORIAL_LUMINA_ALCHEMY.materials.map(id=>[id,state.items[id]])),
    uids:state.instances.map(ins=>ins.uid),
    galdra:state.instances.filter(ins=>ins.id==='galdra').length,
    completed:state.progress.tutorial.alchemyLessonCompleted
   };
  },stored);
  let alchemyBefore;
  await page.goto(`http://127.0.0.1:${port}/?legacy=1`,{waitUntil:'networkidle'});
  await tap('#titleScreen');await tap('#titleScreen');await page.locator('#titleScreen').waitFor({state:'detached'});await page.waitForTimeout(150);
  const longestGuide=await page.evaluate(()=>tutorialFlowSteps(TUTORIAL_MAIN_FLOW_ID).filter(s=>s.target).sort((a,b)=>tutorialResolvedText(b).length-tutorialResolvedText(a).length)[0].id);
  let longestGuideCaptured=false;
  let last='',repeats=0,complete=false,expectedRetryFree=null;
  const reloaded=new Set(),paused=new Set(),retreated=new Set();
  for(let n=0;n<650;n++){
   await page.waitForTimeout(120);
   if(await isVisible('#contractorRankUpOverlay:not(.hidden)')){
    await recordRank();await tap('#contractorRankUpOverlay button');continue;
   }
   if(await isVisible('.story-episode-title button')){
    await tap('.story-episode-title button');continue;
   }
   const state=await page.evaluate(()=>{
    const step=tutorialUiState.steps[tutorialUiState.index];
    return {active:tutorialUiState.active,id:tutorialCurrentStepId(),page:tutorialDialogueState.page,target:step?.target,action:tutorialStepRequiresAction(step),input:step?.input,typing:Boolean(tutorialPresentation.writer&&!tutorialPresentation.writer.isComplete()),busy:typeof busy!=='undefined'&&busy,screen:activeScreenId(),status:currentTutorialState().status};
   });
   if(state.active)assert(await page.locator('#tutorialBubble').evaluate(e=>{
     const arc=e.querySelector('.story-orbit');
     const surface=getComputedStyle(e,'::before');
     return arc&&surface.backgroundImage.includes('rgba(9, 12, 20')&&
       getComputedStyle(arc,'::before').borderTopColor==='rgb(63, 224, 216)';
   }),'all guides including battle have a dark surface and a turquoise orbit');
   const key=JSON.stringify(state);
   if(key===last)repeats++;else {last=key;repeats=0;console.log(width,state.id||state.screen,state.page)}
   assert(repeats<35,`Stalled ${key}`);
   if(state.id&&!report.steps.includes(state.id))report.steps.push(state.id);
   if(expectedRetryFree){
    const first=expectedRetryFree==='battle_free'?'battle_enemy':'stella_mock_enemy';
    assert.notEqual(state.id,first,'learned retry must skip the repeated battle explanation');
    if(state.id===expectedRetryFree){report.retrySkips.push(state.id);expectedRetryFree=null;}
   }
   if(state.target){
    // Allow async rendering/animations to settle without moving the viewport ourselves.
    await page.waitForFunction(()=>{
     const el=tutorialUiState.target;if(!el)return false;
     const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
     return r.width>0&&r.height>0&&(hit===el||el.contains(hit));
    },null,{timeout:4500}).catch(async error=>{
     console.error('TARGET FAILURE',await page.evaluate(()=>({step:tutorialCurrentStepId(),target:tutorialUiState.target?.outerHTML?.slice(0,400),rect:tutorialUiState.target?.getBoundingClientRect().toJSON(),bubble:document.getElementById('tutorialBubble').getBoundingClientRect().toJSON(),hit:(()=>{const r=tutorialUiState.target?.getBoundingClientRect();return r&&document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.outerHTML?.slice(0,500)})()})));throw error;
    });
    report.targets.push(await page.evaluate(()=>{const el=tutorialUiState.target,r=el.getBoundingClientRect();return {step:tutorialCurrentStepId(),rect:r.toJSON(),hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.tagName}}));
   }
   if(state.id==='expedition_active'){
    const samples=await page.evaluate(async()=>{
     const points=[];
     for(let i=0;i<24;i++){
      await new Promise(requestAnimationFrame);
      const target=tutorialUiState.target.getBoundingClientRect(),bubble=document.getElementById('tutorialBubble').getBoundingClientRect();
      points.push([target.top+target.height/2,bubble.top]);
     }
     return points.slice(-12);
    });
    for(const axis of [0,1])assert(Math.max(...samples.map(p=>p[axis]))-Math.min(...samples.map(p=>p[axis]))<1,'target and guide must settle before tapping, without alternating scroll positions');
    report.stabilityChecks.push({step:state.id,samples});
   }
   if(state.id==='growth_skill_open'&&!report.sheetChecks.length){
    assert(await page.locator('.roster-sheet-close').isDisabled());
    // Exercise the actual sheet controls, not a coordinate now occupied by
    // the separate tutorial Pause button (which legitimately pauses guidance).
    // No locator click, scroll or synthetic dispatch: inspect hit targets, then
    // send a real touch only to an exposed point of the intended control.
    for(const selector of ['.roster-sheet-close','.roster-sheet-backdrop']){
     const sample=await page.locator(selector).evaluate(el=>{
      const r=el.getBoundingClientRect(),backdrop=el.classList.contains('roster-sheet-backdrop');
      const describe=e=>e?{tag:e.tagName,id:e.id,className:e.className,html:e.outerHTML.slice(0,300)}:null;
      const original={x:r.left+r.width/2,y:backdrop?4:r.top+r.height/2};
      const originalHit=document.elementFromPoint(original.x,original.y);
      const points=[original],left=Math.max(0,r.left),right=Math.min(innerWidth,r.right),top=Math.max(0,r.top),bottom=Math.min(innerHeight,r.bottom);
      // Center-first, then a dense in-viewport grid. For a backdrop, children
      // are not equivalent: only its own surface invokes the dismiss handler.
      for(let y=top+2;y<bottom;y+=4)for(let x=left+2;x<right;x+=4)points.push({x,y});
      const point=points.find(p=>{const hit=document.elementFromPoint(p.x,p.y);return backdrop?hit===el:hit===el||el.contains(hit);});
      return {selector:backdrop?'.roster-sheet-backdrop':'.roster-sheet-close',rect:r.toJSON(),original,originalHit:describe(originalHit),point:point||null,pointHit:point?describe(document.elementFromPoint(point.x,point.y)):null,step:tutorialCurrentStepId(),tools:document.querySelector('.tutorial-tools')?.getBoundingClientRect().toJSON()};
     });
     const stem=`${out}/${width}-growth-skill-${selector.slice(1)}`;
     fs.writeFileSync(stem+'.json',JSON.stringify(sample,null,2));await page.screenshot({path:stem+'-before.png'});
     assert(sample.point,`Sheet control has no exposed touch point: ${JSON.stringify(sample)}`);
     await page.touchscreen.tap(sample.point.x,sample.point.y);await page.waitForTimeout(150);
     await page.screenshot({path:stem+'-after.png'});
     assert(await isVisible('.roster-sheet'));
     assert.equal(await page.evaluate(()=>tutorialCurrentStepId()),'growth_skill_open',JSON.stringify(sample));
     report.sheetChecks.push(selector);
    }
    await page.screenshot({path:`${out}/${width}-growth-skill.png`});
   }
   if(['menu_dex_open','expedition_destination','stella_skill_open','stella_attribute_intro','lumina_execute','expedition_dispatch'].includes(state.id))await page.screenshot({path:`${out}/${width}-${state.id}.png`});
   if(process.env.PROLOGUE_TEST_RELOAD==='1'&&['battle_choose_skill','battle_free','growth_skill_open','stella_skill_equip','stella_mock_free','lumina_execute','lumina_wait','expedition_member','expedition_active'].includes(state.id)&&!reloaded.has(state.id)){
    reloaded.add(state.id);report.reloads.push({from:state.id,saved:await page.evaluate(()=>currentTutorialState().stepId)});
    await page.reload({waitUntil:'networkidle'});await tap('#titleScreen');await tap('#titleScreen');await page.locator('#titleScreen').waitFor({state:'detached'});await page.waitForTimeout(150);
    const saved=report.reloads.at(-1).saved;
    await page.waitForFunction(id=>tutorialCurrentStepId()===id,saved);continue;
   }
   if(process.env.PROLOGUE_TEST_PAUSE==='1'&&['menu_dex_open','growth_skill_open','stella_skill_equip','lumina_execute','expedition_member','expedition_dispatch','expedition_active'].includes(state.id)&&!paused.has(state.id)){
    paused.add(state.id);report.pauses.push(state.id);await tap('.tutorial-pause');
    assert.equal(await page.evaluate(()=>tutorialUiState.active),false);
    if(state.id==='growth_skill_open'){
     assert.equal(await page.locator('.roster-sheet-close').isDisabled(),false,'pausing releases the sheet close control');
     await page.touchscreen.tap(width/2,4);assert.equal(await page.locator('.roster-sheet').count(),0);
    }
    await tap('[data-nav="home"]');await tap('#homeAdventureButton');
    assert(await page.locator('#storyPrologueChapter').evaluate(el=>el.open),'unfinished prologue must expose Continue without expanding details');
    await tap('#storyContinueCard button');continue;
   }
   // The first real text tap completes the 30ms/character presentation only.
   // Do not try a hidden name/choice form or mistake a custom-button tap for
   // advancement while its dialogue is still typing. No runtime advancement.
   if(state.active&&state.typing&&await page.evaluate(()=>Boolean(tutorialPresentation.writer&&!tutorialPresentation.writer.isComplete()))){
    await tap('#tutorialText');
    // Typing can naturally finish between hit-testing and the tap; the next
    // iteration reads the resulting STEP/page instead of assuming either outcome.
    continue;
   }
   if(['battle_enemy','dex_freigal','battle_actor_open'].includes(state.id)&&!report.tapGuidance.some(entry=>entry.id===state.id)){
    const targets={battle_enemy:'battle_actor_open',dex_freigal:'home_growth_open',battle_actor_open:'battle_actor_select'};
    const nextButton=page.locator('#tutorialBubble #tutorialNextButton');
    const hint=page.locator('#tutorialAdvanceHint');
    assert(await isVisible('.tutorial-target-active'),'the relevant control or explanation still has a spotlight');
    if(state.id==='battle_actor_open'){
     assert.equal(await nextButton.isVisible(),false,'a required action has no Next');
     assert(await hint.isVisible());assert.equal(await hint.innerText(),'光っている場所をタップ');
     await tap('#tutorialText');
     assert.equal(await page.evaluate(()=>tutorialCurrentStepId()),state.id,'tapping the explanation cannot skip a required action');
     await tap('.tutorial-target-active');
    }else{
     if(state.id==='battle_enemy'){
      assert(await page.evaluate(()=>{
       const rect=id=>document.getElementById(id).getBoundingClientRect();
       const ally=rect('tutorialAllySpotlight'),enemy=rect('tutorialSpotlight');
       return ally.width>0&&enemy.width>0&&Math.max(ally.bottom,enemy.bottom)+10<=rect('tutorialBubble').top&&
        document.getElementById('tutorialGuidePortrait').hidden&&document.querySelector('#tutorialBubble .story-orbit i').hidden;
      }),'both HP frames must be clear of the arc; hide the portrait and speaker star together');
     }
     assert(await nextButton.isVisible());assert.equal(await nextButton.innerText(),'次へ');
     assert.equal(await hint.isVisible(),false,'a display-only spotlight cannot prompt an action');
     await page.screenshot({path:`${out}/${width}-${state.id}-next.png`});
     await tap('#tutorialNextButton');
    }
    await page.waitForFunction(id=>tutorialCurrentStepId()===id,targets[state.id]);
    report.tapGuidance.push({id:state.id,next:targets[state.id],required:state.action});
    console.log(`PASS tutorial tap guidance ${width}x${height}: ${state.id} -> ${targets[state.id]}`);
    continue;
   }
   if(state.id==='lumina_start'&&!alchemyBefore){
    assert.equal(await page.locator('#tutorialAlchemyMaterials .alchemy-material-row').count(),4);
    assert.match(await page.locator('#tutorialAlchemyMaterials').textContent(),/各1個/);
    assert.match(await page.locator('#tutorialAlchemyCoin').textContent(),/250枚/);
    assert.match(await page.locator('#tutorialText').textContent(),/素材4種類を各1個とコイン250枚[\s\S]*アニマは消費しない/);
    alchemyBefore=await alchemySnapshot();
    await page.screenshot({path:`${out}/${width}-chapter5-materials.png`});
   }
   if(state.id==='lumina_execute'&&!report.alchemyChecks.includes('cancel-and-retry')){
    assert.deepEqual(await alchemySnapshot(),alchemyBefore,'opening confirmation cannot spend');
    const summary=await page.locator('#alchemyConfirmContent').textContent();
    assert.match(summary,/錬成の最終確認/);
    assert.match(summary,/250枚/);
    assert.match(summary,/仲間の消費なし/);
    assert.equal([...summary.matchAll(/×1(?=\s|$)/g)].length,4);
    await tap('#alchemyConfirmContent .secondary-button');
    await page.waitForFunction(()=>tutorialCurrentStepId()==='lumina_start'&&activeScreenId()==='alchemy');
    assert.deepEqual(await alchemySnapshot(),alchemyBefore,'cancel cannot spend or award anything');
    assert.deepEqual(await alchemySnapshot(true),alchemyBefore,'cancel also leaves saved inventory unchanged');
    report.alchemyChecks.push('cancel-and-retry');
    console.log(`PASS Chapter 5 alchemy ${width}x${height}: final confirmation shows four x1, 250 coins and no companion spend; cancel unchanged`);
    continue;
   }
   if(state.id==='lumina_alchemy_result'&&!report.alchemyChecks.includes('single-charge-and-dialogue')){
    const after=await alchemySnapshot();
    assert.equal(after.coins,alchemyBefore.coins-250);
    for(const id of Object.keys(alchemyBefore.materials))assert.equal(after.materials[id],alchemyBefore.materials[id]-1,id);
    assert(after.completed&&alchemyBefore.uids.every(uid=>after.uids.includes(uid)));
    assert.equal(after.uids.length,alchemyBefore.uids.length+1);
    assert.equal(after.galdra,alchemyBefore.galdra+1);
    assert.deepEqual(await alchemySnapshot(true),after,'the one charge and result are persisted');
    report.alchemyChecks.push('single-charge-and-dialogue');
    console.log(`PASS Chapter 5 alchemy ${width}x${height}: retry executes once and resumes the success dialogue`);
   }
   if(state.id===longestGuide&&!state.typing&&!longestGuideCaptured){
    await page.screenshot({path:`${out}/${width}-longest-guide.png`});
    assert(await page.locator('#tutorialText').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'longest guide text must not overflow horizontally');
    report.longestGuide=longestGuide;longestGuideCaptured=true;
   }
   if(process.env.PROLOGUE_TEST_RETREAT==='1'&&['battle_free','stella_mock_free'].includes(state.id)&&!retreated.has(state.id)){
    retreated.add(state.id);report.retreats.push(state.id);expectedRetryFree=state.id;await tap('#tutorialNextButton');
    await page.waitForFunction(()=>!busy);await tap('#battleEscapeButton');continue;
   }
   if(state.id==='prologue_epilogue')complete=true;
   if(state.active){
    if(state.input==='player_name'){
     await page.locator('#tutorialPlayerNameInput').waitFor({state:'visible'});
     await tap('#tutorialPlayerNameInput');await page.keyboard.insertText('通し検査');await tap('#tutorialNameForm button');
    }else if(await isVisible('#tutorialDialogueChoices:not([hidden]) button'))await tap('#tutorialDialogueChoices button');
    else if(state.action&&state.target){
     // A dynamic party guide selects remove/add/save on this same saved STEP.
     await tap('.tutorial-target-active');
    }else if(await isVisible('#tutorialNextButton:not([hidden]):not(:disabled)'))await tap('#tutorialNextButton');
    else if(!state.action&&!state.input){await tap('#tutorialText');}
    else await page.waitForTimeout(250);
   }else if(complete&&state.status==='completed')break;
   else if(state.screen==='storyMode'){
    const checkpoint=await page.evaluate(()=>currentTutorialState().stepId);
    report.chapterChecks.push(checkpoint);
    if(checkpoint==='expedition_intro'&&!report.chapter7Card.includes('locked')){
     const chapter7=page.locator('#storyEpisodeList [data-prologue-episode="pb_07"]');
     assert.equal(await chapter7.count(),1);
     assert(await chapter7.isVisible());
     assert(await chapter7.evaluate(card=>card.classList.contains('is-locked')));
     assert.equal(await chapter7.locator('p').innerText(),'第6話クリアで第7話を解放');
     assert.equal(await chapter7.getByRole('button').count(),0);
     assert.equal(await page.locator('#storyEpisodeList [data-prologue-episode]').count(),1);
     assert.equal(await page.locator('#storyChapterProgress').innerText(),'続き：第6話 ・ 前半 5/6 完了（全23話）');
     assert(!((await page.locator('#storyPanel-main').innerText()).includes('今後追加されます')));
     report.chapter7Card.push('locked');
     console.log(`PASS Chapter 7 card ${width}x${height}: one locked card at chapter 6 (5/6), with unlock criterion`);
     await page.screenshot({path:`${out}/${width}-chapter7-locked.png`});
    }
    await page.waitForTimeout(550);
    if(report.chapterChecks.length===1)await page.screenshot({path:`${out}/${width}-story-open.png`});
    assert(await page.locator('#storyPrologueChapter').evaluate(el=>el.open),'unfinished prologue must expose Continue without expanding details');
    await tap('#storyContinueCard button');
   }else if(state.screen==='battle'){
    // A KO with two reserves alive waits for the player to pick the next unit.
    if(await isVisible('#battleSwitchLayer.is-faint:not(.hidden) .br-switch-card:not(:disabled)')){
     await tap('#battleSwitchLayer.is-faint:not(.hidden) .br-switch-card:not(:disabled)');continue;
    }
    if(await isVisible('#battleOutcomeActions .battle-next-button')){
     assert.deepEqual(await page.locator('#battleOutcome button:visible').allTextContents(),['物語へ進む']);
     await tap('#battleOutcomeActions .battle-next-button');continue;
    }
    if(state.busy){await page.waitForTimeout(300);continue;}
    if(await isVisible('[data-tutorial-normal-attack]'))await tap('[data-tutorial-normal-attack]');
    else if(await isVisible('#battleSkillButton:not(:disabled)'))await tap('#battleSkillButton');
    else await page.waitForTimeout(300);
   }else if(state.screen==='alchemyResult')await page.waitForTimeout(300);
   else if(state.screen==='home'&&state.status!=='completed')await tap('#homeAdventureButton');
   else throw Error(`Unhandled UI ${key}`);
  }
  assert(complete,'must reach final episode');
  assert.deepEqual(report.alchemyChecks,['cancel-and-retry','single-charge-and-dialogue']);
  assert.deepEqual(report.tapGuidance.map(entry=>entry.id),['battle_enemy','battle_actor_open','dex_freigal']);
  await page.waitForTimeout(550);
  while(await isVisible('#contractorRankUpOverlay:not(.hidden)')){await recordRank();await tap('#contractorRankUpOverlay button');await page.waitForTimeout(550);}
  assert.equal(await page.evaluate(()=>save.contractor.pendingRankUps.length),0,'all queued rank notices remain available through chapter/pause/completion');
  if(process.env.PROLOGUE_TEST_RETREAT==='1')assert.deepEqual(report.retrySkips.sort(),['battle_free','stella_mock_free']);
  assert.equal(await page.evaluate(()=>currentTutorialState().status),'completed');
  assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.dialogs,[]);
  await page.screenshot({path:`${out}/${width}-complete.png`});
  assert.equal(await page.locator('#prologuePart2Content [data-card]').getAttribute('data-card'),'pb_07_pre_01','first half leads directly to episode 7');
  await tap('#prologuePart2Content [aria-label="会話を閉じて話一覧へ戻る"]');
  assert(await page.locator('#storyPrologueChapter').evaluate(el=>el.open));
  assert.equal(await page.locator('#storyEpisodeList .story-episode-card.is-completed').count(),6,'all six episodes display completed');
  const chapter7=page.locator('#storyEpisodeList [data-prologue-episode="pb_07"]');
  assert.equal(await chapter7.count(),1);
  assert(await chapter7.isVisible());
  assert(await chapter7.evaluate(card=>card.classList.contains('is-current')));
  assert(await chapter7.getByRole('button',{name:'つづきから ›',exact:true}).isVisible());
  assert.equal(await chapter7.locator('p').count(),0);
  assert.equal(await page.locator('#storyEpisodeList .story-episode-card').count(),23);
  assert.equal(await page.locator('#storyChapterProgress').innerText(),'続き：第7話 ・ 6/23 完了');
  assert(!((await page.locator('#storyPanel-main').innerText()).includes('今後追加されます')));
  assert.deepEqual(report.chapter7Card,['locked']);
  report.chapter7Card.push('current');
  console.log(`PASS Chapter 7 card ${width}x${height}: real chapter 6 clear yields one current card (6/23)`);
  await page.screenshot({path:`${out}/${width}-six-episodes-complete.png`});
  console.log(`PASS ${width}x${height}: ${report.steps.length} steps, ${report.targets.length} target-center checks, ${report.taps.length} coordinate taps`);
  await context.close();
 }
}catch(error){
 const page=browser.contexts().at(-1)?.pages().at(-1);if(page){await page.screenshot({path:`${out}/failure.png`});fs.writeFileSync(`${out}/failure.html`,await page.content())}
 throw error;
}finally{fs.writeFileSync(`${out}/report.json`,JSON.stringify(reports,null,2));await browser.close();server.kill()}
