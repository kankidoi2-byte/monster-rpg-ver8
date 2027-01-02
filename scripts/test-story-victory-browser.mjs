import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
import {enterTitle} from './prologue-e2e/evidence.mjs';

const out='artifacts/story-victory';
fs.mkdirSync(out,{recursive:true});
const origin='http://127.0.0.1:4793';
const server=spawn(process.execPath,['scripts/dev-server.mjs','--port','4793'],{stdio:['ignore','pipe','inherit']});
let browser,page;
const errors=[];
try{
  await new Promise((ok,fail)=>{server.stdout.once('data',ok);server.once('error',fail);});
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
  const context=await browser.newContext({viewport:{width:360,height:780},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  async function boot(reload=false){
    if(reload)await page.reload();
    else{
      page=await context.newPage();
      page.setDefaultTimeout(6500);
      page.on('pageerror',e=>errors.push(e.message));
      page.on('dialog',d=>d.accept());
      await page.route('**/js/prologue-v2*',r=>r.fulfill({contentType:'text/javascript',body:''})); // 前の序章の戦闘だけを確かめる（新しい序章はprologue-e2eで通す）
      await page.goto(origin+'/?legacy=1');
    }
    await enterTitle(page);
    await page.evaluate(()=>{
      const audio=GameAudio;
      window.victorySounds=[];
      window.GameAudio={...audio,endBattle(kind){
        if(kind==='victory')victorySounds.push(performance.now());
        return audio.endBattle(kind);
      }};
    });
  }
  const advance=()=>page.locator('#battleOutcome').getByRole('button',{name:'物語へ進む',exact:true});
  const shot=name=>page.screenshot({path:out+'/'+name+'.png'});
  async function settle(id){
    await page.evaluate(()=>{
      window.started=performance.now();victorySounds.length=0;
      startBattleTurn();
      if(multiBattle?.active){
        multiBattle.enemies.forEach(e=>{if(e.alive)e.defeatedByPlayer=true;e.hp=0;e.alive=false;});
        update();winMultiBattle();winMultiBattle();
      }else{eHp=0;update();win();win();}
    });
    assert(await page.evaluate(()=>busy&&battleRewardGranted&&activeScreenId()==='battle'),id);
    assert(!await page.locator('#battleOutcome').isVisible(),id);
    await advance().waitFor();
    const times=await page.evaluate(()=>victorySounds.map(t=>t-started));
    assert.equal(times.length,1,id);
    assert(times[0]>=800,id+' appeared early');
    assert.deepEqual(await page.locator('#battleOutcome button:visible').allTextContents(),['物語へ進む']);
    assert(!/\+0\b|獲得なし/.test(await page.locator('#battleOutcomeRewards').innerText()));
    if(id==='p2_14_a')assert.doesNotMatch(await page.locator('#renewalResultMeta').innerText(),/敵どうし/);
    if(['p2_07_a','p2_14_a','gl_01','rescue','stella'].includes(id))await shot(id);
  }
  async function fresh(){
    await page.evaluate(()=>{
      clearTutorialUi();closeProloguePart2Battle();prologuePart2StopText();prologuePart2Ui=null;
      save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});
      for(const key in save.progress.tutorial.guides)save.progress.tutorial.guides[key]=true;
      save.instances=[];save.party=[addInstance('freigal',12).uid];save.coins=500;
      save.contractor.pendingRankUps=[];clearTimeout(contractorRankUpTimer);
      document.getElementById('contractorRankUpOverlay').classList.add('hidden');
      saveGame();
    });
  }
  async function startLate(id){
    await fresh();
    return page.evaluate(id=>{
      const ep=prologuePart2Episodes().find(e=>e.steps.some(s=>s.battleId===id));
      for(const e of prologuePart2Episodes()){
        if(e===ep)break;
        save.prologuePart2.episodes[e.id]={...prologuePart2DefaultEpisode(),completed:true,rewardClaimed:true};
      }
      const index=ep.steps.findIndex(s=>s.battleId===id);
      const wonBattleIds=ep.steps.slice(0,index).filter(s=>s.kind==='battle').map(s=>s.battleId);
      save.prologuePart2.episodes[ep.id]={...prologuePart2DefaultEpisode(),cursor:ep.steps[index].id,wonBattleIds};
      const before=save.items.contract_scroll;
      if(!saveGame()||!openProloguePart2(ep.id)||!prologuePart2StartBattle())throw Error(id);
      return {ep:ep.id,before};
    },id);
  }
  await boot();
  for(const kind of ['rescue','stella']){
    await page.evaluate(kind=>{
      clearTutorialUi();save=initSave();setTutorialPlayerName('旅人');ensureTutorialStarterContracts();
      if(kind==='stella')commitTutorialElnaContract();
      startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{stepId:kind==='rescue'?'elna_rescue_start':'stella_mock_battle',persist:true});
      tutorialPresentation.writer?.finish();tutorialNext(true);
      if(!tutorialBattleSession.active)throw Error('tutorial battle missing');
    },kind);
    if(kind==='rescue'){
      await page.evaluate(()=>{eHp=0;win();});
      assert(await page.evaluate(()=>eHp>0&&!battleRewardGranted&&!victorySounds.length));
    }
    if(kind==='stella'){
      await page.evaluate(()=>{
        const original=Storage.prototype.setItem;
        Storage.prototype.setItem=function(key,value){
          if(key===MonsterProfiles.key(SAVE_KEY))throw Error('quota');
          return original.call(this,key,value);
        };
        eHp=0;win();Storage.prototype.setItem=original;
      });
      assert(await page.locator('#battleOutcome.is-save-pending').isVisible());
      assert.equal(await advance().count(),0);
      await page.evaluate(()=>{victorySounds.length=0;window.started=performance.now();});
      await page.getByRole('button',{name:'保存を再試行',exact:true}).click();
      await advance().waitFor();
      assert.equal(await page.evaluate(()=>victorySounds.length),1);
      await shot(kind);
    }else await settle(kind);
    const step=kind==='rescue'?'elna_rescue_complete':'stella_mock_victory';
    assert.equal(await page.evaluate(()=>JSON.parse(safeStorageGet(SAVE_KEY)).progress.tutorial.stepId),step);
    assert.equal(await page.locator('#battleRewardCoins').count(),kind==='rescue'?1:0);
    await advance().click();
    await page.waitForFunction(step=>tutorialCurrentStepId()===step,step);
    console.log('PASS',kind,step);
  }
  const ids=await page.evaluate(()=>Object.keys(prologuePart2Data().battles));
  assert.equal(ids.length,15);
  for(const id of ids){
    const {ep,before}=await startLate(id);
    if(id==='p2_14_a'){
      await page.evaluate(()=>{victorySounds.length=0;startBattleTurn();eHp=0;win();});
      await page.waitForTimeout(1050);
      assert(await page.evaluate(()=>prologuePart2Raid&&aliveMultiEnemies().length===1&&!battleRewardGranted&&!victorySounds.length));
      assert(!await page.locator('#battleOutcome').isVisible());
      await shot('invasion');
      while(await page.locator('#prologuePart2Raid button').isVisible())await page.locator('#prologuePart2Raid button').click();
    }
    await settle(id);
    const cursor=await page.evaluate(({id,ep,before})=>{
      const disk=JSON.parse(safeStorageGet(SAVE_KEY)),s=disk.prologuePart2.episodes[ep];
      if(s.wonBattleIds.filter(x=>x===id).length!==1||s.rewardTargetUids[0]!==save.party[0]||
        disk.items.contract_scroll!==before+Number(id==='p2_07_a')||disk.coins!==500)throw Error(id);
      return s.cursor;
    },{id,ep,before});
    assert.equal(await page.locator('#battleOutcomeRewards span').count(),Number(id==='p2_07_a'));
    await advance().click();
    assert.equal(await page.locator('#prologuePart2Content [data-card]').getAttribute('data-card'),cursor);
    if(id==='p2_07_a'){
      await page.getByRole('button',{name:'契約を確認',exact:true}).click();
      await shot('contract');
      await page.getByRole('button',{name:'契約を見送る'}).click();
      assert.equal(await page.evaluate(()=>prologuePart2EpisodeState('pb_07').contractOutcome),'skip');
    }
    console.log('PASS',id,cursor);
  }
  for(const mode of ['reload','close']){
    for(const id of ['p2_07_a','gl_01']){
      const late=id==='p2_07_a';
      if(late)await startLate(id);
      else{
        await fresh();
        await page.evaluate(()=>{openMapStory('grassland_whose');startMapStoryEpisode('gl_01');launchMapStoryBattle('gl_01');});
      }
      await settle(id);
      const snapshot=()=>page.evaluate(()=>[save.coins,save.items.contract_scroll,save.instances.map(i=>[i.uid,i.level,i.exp]),
        save.prologuePart2.episodes.pb_07?.wonBattleIds,save.prologuePart2.episodes.pb_07?.rewardTargetUids,
        save.mapStories.grassland_whose.episodes.gl_01?.victoryCount]);
      const before=await snapshot();
      if(mode==='close')await page.close();
      await boot(mode==='reload');
      if(late){
        await page.evaluate(()=>{clearTutorialUi();openProloguePart2('pb_07');});
        await page.getByRole('button',{name:'契約を確認',exact:true}).click();
        await page.getByRole('button',{name:'契約を見送る'}).click();
      }else{
        await page.evaluate(()=>{clearTutorialUi();openMapStory('grassland_whose');startMapStoryEpisode('gl_01');});
        assert.equal(await page.evaluate(()=>mapStoryState().resume.phase),'post');
      }
      assert.deepEqual(await snapshot(),before);
      console.log('PASS',mode,id,'saved once');
    }
  }
  assert.deepEqual(errors,[]);
}finally{
  if(page&&!page.isClosed())await page.screenshot({path:out+'/last.png'}).catch(()=>{});
  await browser?.close();server.kill();
}
