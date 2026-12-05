import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';

const origin='http://127.0.0.1:4796';
const server=spawn(process.execPath,['scripts/dev-server.mjs','--port','4796'],{stdio:['ignore','pipe','inherit']});
let browser;
try{
  await new Promise((ok,fail)=>{server.stdout.once('data',ok);server.once('error',fail);});
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
  const page=await browser.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await page.goto(origin+'/?legacy=1');
  await page.locator('#titleScreen').dblclick();
  await page.locator('#titleScreen').waitFor({state:'detached'});
  await page.evaluate(()=>{
    clearTutorialUi();
    save=initSave();
    save.progress.tutorial=tutorialSaveDefaults({legacy:true});
    save.contractor.pendingRankUps=[];
    clearTimeout(contractorRankUpTimer);
    closeContractorRankUp();
    show('home');
  });

  const names=['ソラ',null,'星'.repeat(20),'W'.repeat(20),`<b>星&"'</b>`,'グノーシス'];
  for(const playerName of names){
    const counts=await page.evaluate(playerName=>{
      const expected=playerName??'契約者';
      if(playerName===null)delete save.progress.tutorial.playerName;
      else save.progress.tutorial.playerName=playerName;
      const check=(root,id,logSelector)=>{
        const plate=root.querySelector('.story-scene-nameplate');
        const log=root.querySelector(logSelector);
        for(const el of [plate,log]){
          if(!el||el.textContent!==expected||el.childElementCount)throw Error(id+' incorrect speaker or interpreted HTML');
        }
        const rect=plate.getBoundingClientRect();
        if(plate.hidden||!rect.width||rect.left<0||rect.right>innerWidth+0.5||plate.scrollWidth>plate.clientWidth+1||
            rect.bottom>root.querySelector('.story-scene-text').getBoundingClientRect().top+0.5)throw Error(id+' plate overflow '+JSON.stringify(rect));
        const list=log.closest('.map-story-log-lines, #tutorialLogLines');
        if(list.scrollWidth>list.clientWidth+1)throw Error(id+' log overflow');
        if(root.querySelector('.is-speaking'))throw Error(id+' highlighted another character');
      };
      // No current tutorial page is spoken by the player. Exercise the real adapter with a fixture.
      startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{stepId:'intro_gnosis',persist:false});
      const step=tutorialUiState.steps[tutorialUiState.index];
      tutorialPresentationStop();
      tutorialPresentationRender(step,{...tutorialDialogueView(step),speaker:'contractor'});
      tutorialPresentationFinishTyping();
      tutorialPresentationLog();
      check(document.getElementById('tutorialOverlay'),'tutorial','#tutorialLogLines strong');
      tutorialPresentationLog();
      clearTutorialUi();
      const counts={late:0,map:0};
      const identity=saveTransactionIdentity();
      show('prologuePart2');
      for(const episode of prologuePart2Episodes())for(const [index,row] of episode.steps.entries()){
        if(row.speaker!=='契約者'&&row.speaker!=='contractor')continue;
        save.prologuePart2.episodes[episode.id]={...prologuePart2DefaultEpisode(),cursor:row.id};
        for(const replay of [false,true]){
          prologuePart2Ui={identity,id:episode.id,index,replay,seen:[]};
          renderProloguePart2();
          prologuePart2Typewriter.finish();
          prologuePart2Log();
          check(prologuePart2Root(),row.id,'#prologuePart2Log article:last-child b');
        }
        counts.late++;
      }
      show('mapStory');
      for(const story of MAP_STORIES)for(const episode of story.episodes)for(const phase of ['pre','post']){
        for(const [cursor,row] of episode[phase+'Nodes'].entries()){
          if(row.speaker!=='contractor')continue;
          mapStoryId=story.id;
          mapStoryState().resume={episodeId:episode.id,phase,nodeId:row.id};
          for(const replay of [false,true]){
            mapStoryUi={identity,episodeId:episode.id,phase,cursor,replay};
            renderMapStoryDialogue();
            mapStoryTypewriter.finish();
            toggleMapStoryLog();
            check(document.getElementById('mapStoryContent'),row.id,'#mapStoryLog article:last-child b');
          }
          counts.map++;
        }
      }
      show('home');
      return counts;
    },playerName);
    assert.deepEqual(counts,{late:33,map:19});
  }
  for(const name of names){
    await page.goto(origin+'/tools/story-preview/?case='+names.indexOf(name)+(name?'#playerName='+encodeURIComponent(name):''));
    await page.evaluate(()=>{index=pages.findIndex(card=>card.speakerId==='contractor');showPage();});
    const plate=page.locator('.story-scene-nameplate');
    assert.equal(await plate.textContent(),name??'契約者');
    assert(await plate.evaluate(el=>!el.childElementCount&&el.clientWidth>0&&el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth));
  }
  assert.deepEqual(errors,[]);
  console.log('PASS live/replay player nameplates and logs at 360×780: tutorial fixture, 33 prologue + 19 map lines and chapter preview, 6 name cases');
}finally{await browser?.close();server.kill();}
