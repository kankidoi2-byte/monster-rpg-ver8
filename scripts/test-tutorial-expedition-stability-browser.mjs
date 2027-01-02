// Focused regression fixture; the separate prologue-taps journey starts fresh
// and advances only through screen taps. This fixture reproduces sticky-header
// transitions at the expedition-active checkpoint and reloads an old save
// missing the tutorial dispatch marker without replaying every scene.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const server=spawn(process.execPath,['scripts/dev-server.mjs','--port','4199'],{stdio:['ignore','pipe','inherit']});
await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject)});
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
const out='artifacts/save-failure-ui/expedition-stability';fs.mkdirSync(out,{recursive:true});
try{
 for(const [width,height,fontSize] of [[360,640,13],[360,640,14],[412,780,13]]){
  const context=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/js/prologue-v2*',r=>r.fulfill({contentType:'text/javascript',body:''})); // 借りている側の手順（tutorial.js・prologue-part2.js）だけを確かめる
  await page.goto('http://127.0.0.1:4199/?legacy=1',{waitUntil:'networkidle'});
  await page.locator('#titleScreen').dblclick();await page.locator('#titleScreen').waitFor({state:'detached'});
  await page.addStyleTag({content:`#tutorialBubble p{font-size:${fontSize}px}`});
  const early=width===412;
  await page.evaluate(early=>{
   clearTutorialUi();save=initSave();ensureTutorialStarterContracts();commitTutorialElnaContract();
   const f=tutorialOwnedStarterInstance('freigal'),a=tutorialOwnedStarterInstance('aquaron'),e=tutorialElnaContractInstance(),g=addInstance('galdra',1);
   save.party=[g.uid,a.uid,e.uid];save.progress.tutorial.alchemyLessonCompleted=true;save.progress.tutorial.alchemyLessonPrepared=true;
   save.contractor.pendingRankUps=[];clearTimeout(contractorRankUpTimer);setTutorialStep('expedition_dispatch');show('expedition');
   expeditionSelectedMapId='grassland';expeditionSelectedDistanceId='short';expeditionSelectedUids=[f.uid];renderExpedition();
   startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{stepId:early?'expedition_suitability':'expedition_dispatch',persist:true});
  },early);
  await page.locator('#expeditionStartButton').tap();
  const dispatch=await page.evaluate(()=>({
   active:save.expeditions.active.length,
   flagged:save.expeditions.active[0]?.tutorialPrologue===true
  }));
  assert.deepEqual(dispatch,{active:1,flagged:true},early?'early dispatch is credited':'normal dispatch is credited');
  await page.waitForFunction(()=>tutorialCurrentStepId()==='expedition_active');
  if(early){
   // Keep the expedition created by the real screen tap, but reproduce the
   // checkpoint and missing markers an older build left in local storage.
   const original=await page.evaluate(()=>{
    const entry=save.expeditions.active[0];
    delete entry.tutorialPrologue;
    setTutorialStep('expedition_home_open');
    currentTutorialState().expeditionDispatched=false;
    if(!saveGame())throw Error('could not seed the legacy expedition save');
    return {id:entry.id,coins:save.coins,completed:save.expeditions.completedCount};
   });
   await page.reload({waitUntil:'networkidle'});
   await page.locator('#titleScreen').dblclick();await page.locator('#titleScreen').waitFor({state:'detached'});
   await page.waitForFunction(()=>tutorialCurrentStepId()==='expedition_active');
   await page.locator('[data-tutorial-expedition-active]').waitFor({state:'visible'});
   await page.addStyleTag({content:`#tutorialBubble p{font-size:${fontSize}px}`});
   const recovered=await page.evaluate(()=>{
    const entry=save.expeditions.active[0];
    return {id:entry?.id,coins:save.coins,completed:save.expeditions.completedCount,
     count:save.expeditions.active.length,slots:expeditionUnlockedSlots(),
     flagged:entry?.tutorialPrologue===true,
     guided:currentTutorialState().expeditionDispatched===true,reward:entry?.reward};
   });
   assert.deepEqual(recovered,{...original,count:1,slots:1,flagged:true,guided:true,reward:null});
   assert.equal(await page.locator('#expeditionStartButton').count(),0,'recovery does not offer a second dispatch');
   console.log('PASS expedition reload: the old checkpoint reuses the same active expedition without creating a reward.');
  }
  // Wait for the complete text before measuring and tapping. A tap during
  // typing reveals the rest, and repositions the guide as the text grows.
  await page.waitForFunction(()=>tutorialCurrentStepId()==='expedition_active'
   &&tutorialPresentation.writer?.isComplete()&&Date.now()>=tutorialDialogueState.lockedUntil);
  await page.waitForTimeout(400);
  const samples=await page.evaluate(async()=>{
   const points=[];for(let i=0;i<30;i++){
    await new Promise(requestAnimationFrame);
    const target=tutorialUiState.target,r=target.getBoundingClientRect(),bubble=document.getElementById('tutorialBubble').getBoundingClientRect();
    points.push([r.top+r.height/2,bubble.top,scrollY]);
    if(!target.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))throw Error('target center is obscured');
   }return points;
  });
  for(const axis of [0,1,2])assert(Math.max(...samples.map(p=>p[axis]))-Math.min(...samples.map(p=>p[axis]))<1,`stable target/guide/scroll at ${width}x${height}, font ${fontSize}`);
  const text=page.locator('#tutorialText');
  try{
   await text.tap({timeout:5000});
   await page.waitForFunction(()=>tutorialCurrentStepId()==='prologue_epilogue',null,{timeout:5000});
  }catch(error){
   const details=await page.evaluate(()=>{
    const el=document.getElementById('tutorialText'),r=el.getBoundingClientRect();
    const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    return {step:tutorialCurrentStepId(),screen:activeScreenId(),text:el.textContent,
     typing:tutorialPresentation.writer?!tutorialPresentation.writer.isComplete():null,
     locked:Date.now()<tutorialDialogueState.lockedUntil,
     hit:hit?.id||hit?.className||hit?.tagName,scrollY};
   });
   await page.screenshot({path:`${out}/advance-failure-${width}-${fontSize}.png`});
   throw new Error(`Expedition guide did not advance after a physical dialogue tap: ${JSON.stringify({details,errors})}`,{cause:error});
  }
  assert.deepEqual(errors,[]);
  await page.screenshot({path:`${out}/${width}-${fontSize}.png`});
  console.log(`PASS expedition stable ${width}x${height} font ${fontSize}: 30 frames, target/Dialogue centers, physical Next tap advances.`);
  await context.close();
 }
}finally{await browser.close();server.kill()}
