import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';

const out='artifacts/story-practice';
const server=spawn(process.execPath,['scripts/dev-server.mjs','--port','0'],{stdio:['ignore','pipe','inherit']});
let browser;
try{
  const [banner]=await once(server.stdout,'data');
  const origin='http://127.0.0.1:'+String(banner).match(/:(\d+)/)[1];
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
  const page=await browser.newPage({viewport:{width:360,height:780},hasTouch:true,isMobile:true,reducedMotion:'reduce',deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await mkdir(out,{recursive:true});
  await page.goto(origin+'/?legacy=1');
  async function enter(){await page.locator('#titleScreen').dblclick();await page.locator('#titleScreen').waitFor({state:'detached'});}
  await enter();
  await page.addInitScript(()=>{
    window.addEventListener('load',()=>{
      const notify=handleTutorialScreenChange;
      handleTutorialScreenChange=function(id){
        if(document.body.dataset.storyPractice)throw Error('Unexpected tutorial notification during story practice: '+id);
        return notify(id);
      };
    });
  });
  async function seed(id,cursor){
    await page.evaluate(({id,cursor})=>{
      clearTutorialUi();save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});
      for(const key of Object.keys(save.progress.tutorial.guides))save.progress.tutorial.guides[key]=true;
      save.instances=[];save.party=[addInstance('freigal',12).uid];
      save.coins=800;grantSkillCards('s110_001',7);
      for(const ep of prologuePart2Episodes()){
        if(ep.id===id)break;
        save.prologuePart2.episodes[ep.id]={...prologuePart2DefaultEpisode(),completed:true,rewardClaimed:true};
      }
      save.prologuePart2.episodes[id]={...prologuePart2DefaultEpisode(),cursor};
      save.contractor.pendingRankUps=[];
      saveGame();openProloguePart2(id);
    },{id,cursor});
  }
  const inventory=()=>page.evaluate(()=>({coins:save.coins,cards:{...save.skillCards},uids:save.instances.map(i=>i.uid)}));
  const next=async()=>{
    await page.evaluate(()=>prologuePart2Typewriter?.finish());
    await page.locator('#prologuePart2Content [aria-label="次へ"]').tap();
  };
  const shot=async(name)=>{
    await page.evaluate(async()=>{prologuePart2Typewriter?.finish();await document.fonts.ready;
      await Promise.all([...document.images].filter(i=>i.getClientRects().length).map(i=>i.decode().catch(()=>{})));});
    await page.screenshot({path:out+'/'+name+'.png',animations:'disabled'});
  };
  const card=async(id)=>{
    await page.locator('#prologuePart2.active [data-card="'+id+'"]').waitFor();
    assert.equal(await page.locator('#prologuePart2Content .story-scene-panel .panel').count(),0);
  };
  const resume=async(id)=>{
    await page.reload();await enter();
    assert(await page.evaluate(id=>openProloguePart2(id),id));
  };
  const back=()=>page.getByRole('button',{name:'物語に戻る',exact:true}).tap();
  async function replayAt(id,cursor){
    await page.evaluate(({id,cursor})=>{
      const state=prologuePart2WritableEpisode(id);state.completed=true;state.rewardClaimed=true;
      saveGame();openProloguePart2(id,{replay:true});
      prologuePart2Ui.index=prologuePart2Episode(id).steps.findIndex(s=>s.id===cursor);
      renderProloguePart2();
    },{id,cursor});
  }

  await seed('pb_11','pb_11_pre_32');await shot('01-synthesis-before');
  const before=await inventory();
  await next();
  assert.equal(await page.locator('#skillSynthesis #synthesisAuto,#skillSynthesis #synthesisKeepOne').count(),0);
  const materials=page.locator('#skillSynthesis.active [data-synthesis-material]');
  assert.deepEqual(await materials.evaluateAll(rows=>rows.map(row=>row.dataset.synthesisMaterial)),['s110_001','s110_002','s110_008']);
  assert.equal(await page.locator('#skillSynthesis .synthesis-tier-picker button:visible,.app-bottom-nav:visible,.app-topbar:visible,#skillSynthesis .ui-back-link:visible').count(),0);
  await page.locator('#synthesis-add-s110_001').tap();
  await resume('pb_11');
  assert(await page.locator('#skillSynthesisSubmit').isDisabled());
  for(const id of ['s110_001','s110_002','s110_008'])await page.locator('#synthesis-add-'+id).tap();
  await shot('02-synthesis-materials');
  await page.locator('#skillSynthesisSubmit').tap();
  await page.locator('#skillSynthesisResult').waitFor();
  await shot('03-synthesis-result');
  const earned={...before,cards:{...before.cards,s110_061:(before.cards.s110_061||0)+1}};
  assert.deepEqual(await inventory(),earned);
  await resume('pb_11');
  await page.locator('#skillSynthesisResult').waitFor();
  assert.equal(await page.locator('#skillSynthesisSubmit').count(),0);
  await back();await card('pb_11_post_01');await shot('04-synthesis-return');
  await next();await next();await card('pb_11_post_03');await shot('05-equip-before');
  await next();await page.locator('#skillEdit.active #storySkillEditGuide').waitFor();
  assert.equal(await page.locator('#skillCardList [data-skill-card-id]').count(),1);
  await shot('06-equip-screen');await back();await card('pb_11_post_04');await shot('07-equip-return');
  await replayAt('pb_11','pb_11_battle');
  assert.equal(await page.locator('#skillSynthesisSubmit').count(),0);await back();await card('pb_11_post_01');
  await next();await next();await next();
  assert.equal(await page.locator('#skillEdit button:enabled:visible').count(),1);
  await back();assert.deepEqual(await inventory(),earned);

  await seed('pb_ep','pb_ep_gacha_02');await shot('08-gacha-before');await next();
  const free=page.getByRole('button',{name:'無料で1回',exact:true});
  await free.waitFor();await shot('09-gacha-free');
  assert.equal(await page.locator('#gachaHub.active button:enabled:visible').count(),1);
  await page.evaluate(()=>openGachaTab('item'));assert.equal(await page.evaluate(()=>gachaTab),'character');
  const original=await inventory();
  await free.tap();await page.locator('#soulContractPresentation').waitFor();
  await shot('10-gacha-animation');
  const received=await inventory();
  assert.equal(received.coins,original.coins);assert.equal(received.uids.length,original.uids.length+1);
  for(const [id,count] of Object.entries(original.cards))assert(received.cards[id]>=count);
  await resume('pb_ep'); // Close mid-animation; reopen the same receipt with no second draw.
  await page.locator('#gachaResultOverlay').waitFor();
  const resultName=await page.locator('#gachaResultCards strong').innerText();
  assert.equal(resultName,await page.evaluate(()=>by(ProloguePart2Events.characterReceipt().unitId).name));
  assert(!(await page.locator('#gachaResultRepeat').isVisible()));
  await shot('11-gacha-result');await back();await card('pb_ep_gacha_03');await shot('12-gacha-return');
  await resume('pb_ep');await card('pb_ep_gacha_03');assert.deepEqual(await inventory(),received);
  await replayAt('pb_ep','pb_ep_gacha_draw');await page.locator('#gachaResultOverlay').waitFor();
  assert.equal(await page.locator('#gachaResultCards strong').innerText(),resultName);
  await back();await card('pb_ep_gacha_03');assert.deepEqual(await inventory(),received);
  assert.equal(await page.locator('[data-story-practice]').count(),0);
  await page.evaluate(()=>show('characterGacha'));
  assert(await page.locator('#gachaTabItem').isVisible());
  assert.match(await page.locator('[data-gacha-draw="1"]').innerText(),/100/);
  assert.deepEqual(errors,[]);
  console.log('PASS 360×780 synthesis, equipment and free contract; persisted receipt, reload, replay, return and ordinary controls.');
}finally{await browser?.close();server.kill();}
