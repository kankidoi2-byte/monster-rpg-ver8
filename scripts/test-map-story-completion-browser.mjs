import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';

const url=process.env.GAME_TEST_URL||'http://127.0.0.1:4785/?legacy=1';
const server=process.env.GAME_TEST_URL?null:spawn(process.execPath,['scripts/dev-server.mjs','--host','127.0.0.1','--port','4785'],{stdio:['ignore','pipe','inherit']});
let browser;
try{
  if(server)await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);});
  browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
  const page=await browser.newPage({viewport:{width:360,height:640},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(url).origin?route.continue():route.abort());
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('dialog',dialog=>dialog.accept());
  await page.goto(url,{waitUntil:'networkidle'});
  await page.locator('#titleScreen').dblclick();
  await page.locator('#titleScreen').waitFor({state:'detached'});
  await page.evaluate(()=>{
    clearTutorialUi();
    save=initSave();
    save.progress.tutorial=tutorialSaveDefaults({legacy:true});
    save.contractor.pendingRankUps=[];
    clearTimeout(contractorRankUpTimer);
    document.getElementById('contractorRankUpOverlay').classList.add('hidden');
    save.instances=[];save.party=[];
    save.party.push(addInstance('slime',1).uid);
    saveGame();
    openMapStory('grassland_whose');
  });
  const root=page.locator('#mapStoryContent');
  const notice=page.locator('#uiNotice.is-story-complete');
  const coinsBefore=await page.evaluate(()=>save.coins);
  const reward=await page.evaluate(()=>GRASSLAND_STORY.episodes[0].firstReward);
  await root.getByRole('button',{name:'第1話を始める'}).click();
  await root.getByRole('button',{name:'会話スキップ'}).click();
  assert.equal(await root.locator('[data-slot="right"][data-actor="slime"]').count(),1,'enemy stays on battle preparation');
  await root.getByRole('button',{name:'戦闘開始'}).click();
  await page.evaluate(()=>{eHp=0;win();});
  await page.getByRole('button',{name:'物語の続きを見る'}).click();
  assert.equal(await page.evaluate(()=>mapStoryState().resume.phase),'post');
  assert.equal(await root.locator('[data-actor="slime"]').count(),0,'the first slime has retreated');
  assert.equal(await page.evaluate(()=>save.coins),coinsBefore+reward.coins);
  // Victory has already saved its reward. Reload before finishing the dialogue.
  await page.reload({waitUntil:'networkidle'});
  await page.locator('#titleScreen').dblclick();
  await page.locator('#titleScreen').waitFor({state:'detached'});
  await page.evaluate(()=>{clearTutorialUi();openMapStory('grassland_whose');});
  await root.getByRole('button',{name:'戦闘後から再開'}).click();
  await root.getByRole('button',{name:'会話スキップ'}).click();
  await root.getByRole('button',{name:'第1話を終える'}).click();
  assert(await root.locator('.map-story-list').isVisible());
  assert.equal(await root.getByRole('heading',{name:'第1話 完了'}).count(),0);
  const next=root.locator('[data-next-episode].story-episode-next-highlight');
  assert.equal(await next.count(),1);
  assert.match(await next.getByRole('button',{name:'第2話を始める'}).innerText(),/第2話を始める/);
  assert.match(await next.innerText(),/NEXT/);
  assert(await notice.isVisible());
  const noticeCopy=await notice.innerText();
  assert.match(noticeCopy,/第1話 完了/);
  assert.match(noticeCopy,/基本報酬/);
  assert(noticeCopy.includes('コイン+'+reward.coins.toLocaleString('ja-JP')));
  assert(noticeCopy.includes('EXP+'+reward.exp.toLocaleString('ja-JP')));
  assert(await notice.evaluate(n=>Number(getComputedStyle(n).opacity)>.9),'notice is visible with reduced motion');
  assert.equal(await page.evaluate(()=>save.coins),coinsBefore+reward.coins);
  await page.waitForFunction(()=>!document.getElementById('uiNotice')?.classList.contains('is-visible'),null,{timeout:5000});

  // Re-reading uses the same list without an announcement or any save mutation.
  const saved=await page.evaluate(()=>[JSON.stringify(save),safeStorageGet(SAVE_KEY)]);
  await root.getByRole('button',{name:'読み返す',exact:true}).click();
  await root.getByRole('button',{name:'会話スキップ'}).click();
  await root.getByRole('button',{name:'戦闘後へ'}).click();
  await root.getByRole('button',{name:'会話スキップ'}).click();
  await root.getByRole('button',{name:'読み返しを終える'}).click();
  assert(await root.locator('.map-story-list').isVisible());
  assert.equal(await page.locator('#uiNotice.is-story-complete.is-visible').count(),0);
  assert.deepEqual(await page.evaluate(()=>[JSON.stringify(save),safeStorageGet(SAVE_KEY)]),saved);

  // Resume a completed battle of the final episode; keep the all-complete page.
  await page.evaluate(()=>{
    const {episodes}=currentMapStory(),end=episodes.at(-1),state=mapStoryState();
    for(const e of episodes)state.episodes[e.id]={completed:e!==end,firstVictory:true,firstRewardClaimed:true,victoryCount:1};
    state.resume={episodeId:end.id,phase:'post',nodeId:null,attemptId:null,rewardCommitted:true,postPending:true,participantUids:[]};
    saveGame();startMapStoryEpisode(end.id);
  });
  await root.getByRole('button',{name:/物語を終える/}).click();
  assert(await root.getByRole('heading',{name:/全11話 完了/}).isVisible());
  assert.equal(await root.locator('.map-story-list').count(),0);
  for(const storyId of ['grassland_whose','volcano_breath'])await checkDialogueResume(page,root,storyId);
  assert.deepEqual(errors,[]);
  console.log('PASS map story browser: normal completion, NEXT, reduced-motion timed reward notice, readonly replay and unchanged finale.');
}finally{
  await browser?.close();
  server?.kill();
}

async function checkDialogueResume(page,root,storyId){
  // Use the game's victory and reward transaction to build one paid save per map.
  await page.evaluate(id=>{
    save=initSave();
    save.progress.tutorial=tutorialSaveDefaults({legacy:true});
    save.coins=100;
    save.party=[addInstance('slime',20).uid];
    const other=MAP_STORIES.find(story=>story.id!==id),[first,second]=other.episodes;
    const state=save.mapStories[other.id];
    state.episodes[first.id]={completed:true,firstVictory:true,firstRewardClaimed:true,victoryCount:2};
    state.resume={episodeId:second.id,phase:'pre',nodeId:second.preNodes[1].id};
    openMapStory(id);
  },storyId);
  await root.getByRole('button',{name:'第1話を始める'}).click();
  await root.getByRole('button',{name:'会話スキップ'}).click();
  const enemy=storyId==='grassland_whose'?'slime':'freigal';
  assert.equal(await root.locator('[data-slot="right"]').getAttribute('data-actor'),enemy);
  await root.getByRole('button',{name:'戦闘開始'}).click();
  await page.evaluate(()=>{eHp=0;win();});
  await page.getByRole('button',{name:'物語の続きを見る'}).click();
  const fixture=await page.evaluate(()=>JSON.parse(safeStorageGet(SAVE_KEY)));
  const [episode,second]=await page.evaluate(()=>currentMapStory().episodes.slice(0,2));
  const ids=episode.postNodes.map(node=>node.id);
  const paid=fixture.mapStories[storyId];
  assert.equal(paid.episodes[episode.id].victoryCount,1);
  assert.equal(paid.episodes[episode.id].firstRewardClaimed,true);
  assert.equal(fixture.coins,100+episode.firstReward.coins);
  assert(fixture.instances[0].exp>0); // The slime's trait can increase the base EXP.

  async function reloadStory(){
    await page.reload();
    await page.locator('#titleScreen').dblclick();
    await page.locator('#titleScreen').waitFor({state:'detached'});
    assert(await page.evaluate(id=>{clearTutorialUi();return openMapStory(id);},storyId));
  }
  const snapshot=()=>page.evaluate(()=>({
    mapStories:save.mapStories,coins:save.coins,items:save.items,instances:save.instances,history:save.history
  }));
  const expected={mapStories:fixture.mapStories,coins:fixture.coins,items:fixture.items,instances:fixture.instances,history:fixture.history};
  const finish=root.getByRole('button',{name:'第1話を終える'});
  const nextLine=root.getByRole('button',{name:'次へ',exact:true});
  const nextEpisode=root.getByRole('button',{name:'第2話を始める'});

  for(const [saved,start] of [[ids[1],1],['retired_post_line',0],[null,ids.length]]){
    // Write the older payload directly so the current save writer cannot repair the fixture.
    assert(await page.evaluate(({fixture,storyId,saved})=>{
      fixture.mapStories[storyId].resume.nodeId=saved;
      fixture.saveMeta.integrityHash=saveHash(fixture);
      return safeStorageSet(SAVE_KEY,JSON.stringify(fixture));
    },{fixture,storyId,saved}));
    await reloadStory();
    const resumed=structuredClone(expected);
    resumed.mapStories[storyId].resume.nodeId=ids[start]??null;
    assert.deepEqual(await snapshot(),resumed);
    assert(await nextEpisode.isDisabled());
    await root.getByRole('button',{name:'戦闘後から再開'}).click();
    for(const nodeId of ids.slice(start)){
      const cursor=()=>page.evaluate(()=>mapStoryState().resume.nodeId);
      assert.equal(await cursor(),nodeId);
      assert.equal(await finish.count(),0);
      assert(await root.getByRole('button',{name:'会話スキップ'}).isEnabled());
      await nextLine.click();
      if(await cursor()===nodeId)await nextLine.click(); // First tap can finish the typewriter.
    }
    assert.equal(await page.evaluate(()=>mapStoryState().resume.nodeId),null);
    await finish.click();
    const completed=structuredClone(expected);
    completed.mapStories[storyId].episodes[episode.id].completed=true;
    completed.mapStories[storyId].resume=null;
    assert.deepEqual(await snapshot(),completed);
    assert(await nextEpisode.isEnabled());
    await reloadStory();
    assert.deepEqual(await snapshot(),completed);
    await nextEpisode.click();
    assert.equal(await page.evaluate(()=>mapStoryState().resume.episodeId),second.id);
  }
  console.log(`PASS ${episode.id} paid save: valid/stale/null from reload to next episode; ${fixture.coins} coins, ${fixture.instances[0].exp} EXP, 1 victory preserved.`);
}
