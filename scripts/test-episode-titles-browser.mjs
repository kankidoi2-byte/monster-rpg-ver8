import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import {chromium} from 'playwright';

const origin='http://127.0.0.1:4797';
const server=spawn(process.execPath,['scripts/dev-server.mjs','--port','4797'],{stdio:['ignore','pipe','inherit']});
const out='artifacts/episode-titles';
fs.mkdirSync(out,{recursive:true});
let browser;
try{
  await new Promise((ok,fail)=>{server.stdout.once('data',ok);server.once('error',fail);});
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
  const page=await browser.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await page.goto(origin+'/?legacy=1');
  await page.locator('#titleScreen').dblclick();
  await page.locator('#titleScreen').waitFor({state:'detached'});
  const title=page.locator('.story-episode-title:visible');
  const shot=async id=>{
    await title.locator('img').evaluateAll(images=>Promise.all(images.map(i=>i.decode())));
    await page.screenshot({path:out+'/'+id+'.png'});
  };
  const episodes=await page.evaluate(()=>{
    clearTutorialUi();save=initSave();save.contractor.pendingRankUps=[];
    clearTimeout(contractorRankUpTimer);closeContractorRankUp();show('home');
    return [...PROLOGUE_STORY_EPISODES.map(e=>({group:'early',id:e.startStepId,title:e.title})),
      ...prologuePart2Episodes().map(e=>({group:'late',id:e.id,title:e.title})),
      ...MAP_STORIES.flatMap(s=>s.episodes.map(e=>({group:'map',story:s.id,id:e.id,title:e.title})))];
  });
  const lengths=episodes.map(e=>Array.from(e.title).length);
  for(const e of episodes){
    const opened=await page.evaluate(({group,id,story})=>{
      if(group==='early')return startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{stepId:id});
      clearTutorialUi();save.progress.tutorial=tutorialSaveDefaults({legacy:true});
      if(group==='late'){
        for(const ep of prologuePart2Episodes()){
          if(ep.id===id)break;
          save.prologuePart2.episodes[ep.id]={...prologuePart2DefaultEpisode(),completed:true,rewardClaimed:true};
        }
        return openProloguePart2(id);
      }
      openMapStory(story);mapStoryState().resume=null;
      for(const ep of currentMapStory().episodes){
        if(ep.id===id)break;
        mapStoryState().episodes[ep.id]={completed:true,firstVictory:true,firstRewardClaimed:true,victoryCount:1};
      }
      return startMapStoryEpisode(id);
    },e);
    assert(opened,e.id);
    await title.waitFor();
    assert.equal(await title.locator('strong').innerText(),e.title,e.id);
    assert.equal(await page.locator('.map-story-dialogue:visible,#tutorialBubble:visible,#tutorialCast:visible,.map-story-character-stage:visible').count(),0,e.id);
    assert(await title.evaluate(scene=>{
      const copy=scene.querySelector('.story-episode-copy'),rect=copy.getBoundingClientRect();
      const css=getComputedStyle(copy),heading=copy.querySelector('strong');
      return css.opacity==='1'&&css.animationName==='none'&&getComputedStyle(scene.querySelector('button')).backgroundColor==='rgba(0, 0, 0, 0)'&&
        parseFloat(getComputedStyle(heading).fontSize)>=28&&heading.scrollWidth<=heading.clientWidth+1&&
        rect.left>=0&&rect.right<=innerWidth&&rect.bottom<=innerHeight&&
        Math.abs(scene.querySelector('.story-orbit').getBoundingClientRect().top-innerHeight*.58)<1&&
        rect.top>=innerHeight*.58+26;
    }),e.id+' reduced motion, contrast and bounds');
    const longest=Array.from(e.title).length===Math.max(...lengths);
    if(longest||Array.from(e.title).length===Math.min(...lengths)){
      const lines=await title.locator('strong').evaluate(el=>Math.round(el.getBoundingClientRect().height/parseFloat(getComputedStyle(el).lineHeight)));
      assert.equal(lines,longest?2:1,e.id+' balanced line count');
    }
    const background=await title.evaluate(el=>el.querySelector('img')?.getAttribute('src')??null);
    if(longest||['elna_encounter','pb_11','gl_01'].includes(e.id))await shot(e.id);
    const before=await page.evaluate(()=>JSON.stringify(save));
    await page.touchscreen.tap(25,700);
    assert.equal(await title.count(),0,e.id+' dismiss');
    assert.equal(await page.evaluate(()=>JSON.stringify(save)),before,e.id+' title never advances save');
    if(e.group==='early'){
      assert.equal(await page.evaluate(()=>tutorialDialogueState.page),0);
      assert(await page.locator('#tutorialBubble').isVisible());
      const image=await page.evaluate(()=>{
        const backdrop=document.getElementById('tutorialStoryBackdrop');
        return getComputedStyle(backdrop.hidden?document.body:backdrop).backgroundImage;
      });
      if(background)assert(image.includes(background),e.id+' first background');
      else assert.equal(image,'none');

    }else{
      assert(await page.locator('.map-story-heading span:visible').isVisible(),e.id);
      assert.equal(await page.locator('.active .map-story-scene').evaluate(scene=>scene.querySelector('.map-story-bg')?.getAttribute('src')??null),background,e.id);

      assert(await page.evaluate(group=>group==='late'?prologuePart2Step().id===prologuePart2Root().firstElementChild.dataset.card:
        mapStoryState().resume.nodeId===mapStoryEpisode(mapStoryUi.episodeId).preNodes[0].id,e.group));
    }
  }
  console.log('PASS',episodes.length,'openings and taps, reduced motion, longest titles:',episodes.filter(e=>e.title.length===Math.max(...lengths)).map(e=>e.title));
  await page.evaluate(()=>{advanceMapStoryNode();const id=mapStoryUi.episodeId;closeMapStoryDialogue();startMapStoryEpisode(id);});
  assert.equal(await title.count(),0);
  await page.locator('#mapStoryText').waitFor({state:'visible'});
  assert(await page.evaluate(()=>mapStoryState().resume.nodeId===mapStoryEpisode(mapStoryUi.episodeId).preNodes[1].id));
  await page.evaluate(()=>{
    closeMapStoryDialogue();save.prologuePart2.episodes.pb_07={...prologuePart2DefaultEpisode(),cursor:'pb_07_pre_02'};
    openProloguePart2('pb_07');
  });
  assert.equal(await title.count(),0);
  assert.equal(await page.locator('#prologuePart2Content [data-card]').getAttribute('data-card'),'pb_07_pre_02');
  await page.evaluate(()=>{show('home');startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{stepId:'gnosis_call_2'});});
  assert.equal(await title.count(),0);
  assert(await page.locator('#tutorialBubble').isVisible());
  await page.evaluate(()=>{clearTutorialUi();openMapStory(GRASSLAND_STORY.id);readMapStoryEpisode('gl_03');});
  assert.equal(await title.locator('small').innerText(),'読み返し');
  await shot('replay');
  await title.locator('button').tap();
  assert.equal(await page.evaluate(()=>mapStoryUi.cursor),0);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.evaluate(()=>{
    closeMapStoryDialogue();openPrologueReplay('rescue');prologuePart2Ui.auto=true;
    window.titleStarted=performance.now();
    const observer=new MutationObserver(()=>{
      if(!document.querySelector('#prologuePart2Text'))return;
      window.titleElapsed=performance.now()-window.titleStarted;
      observer.disconnect();
    });
    observer.observe(prologuePart2Root(),{childList:true});
    renderProloguePart2();
  });
  assert.equal(await title.locator('small').innerText(),'読み返し');
  assert.equal(await title.locator('.story-episode-copy').evaluate(el=>getComputedStyle(el).animationName),'orbit-caption');
  await page.waitForTimeout(750);await shot('motion');
  assert(await page.evaluate(()=>!prologuePart2Typewriter&&prologuePart2Ui.seen.length===0));
  await page.locator('#prologuePart2Text').waitFor({state:'visible'});
  const elapsed=await page.evaluate(()=>window.titleElapsed);
  assert(elapsed>=2450&&elapsed<3500,'automatic close in '+elapsed+'ms');
  assert.equal(await page.evaluate(()=>prologuePart2Ui.index),0);
  await page.evaluate(()=>prologuePart2Typewriter.finish());
  await page.waitForFunction(()=>prologuePart2Ui.index===1);
  assert.deepEqual(errors,[]);
  console.log('PASS all three resumes, replay, automatic close and auto-advance',Math.round(elapsed),'ms');
}finally{await browser?.close();server.kill();}
