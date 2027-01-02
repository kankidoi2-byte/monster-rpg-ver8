import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';

const port=4386;
const server=spawn(process.execPath,['scripts/dev-server.mjs','--port',String(port)],{stdio:['ignore','pipe','inherit']});
let browser;
try{
  await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);});
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
  const context=await browser.newContext({viewport:{width:412,height:915},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  const page=await context.newPage(), errors=[];
  await page.route('**/js/prologue-v2*',r=>r.fulfill({contentType:'text/javascript',body:''})); // 借りている側の手順（tutorial.js・prologue-part2.js）だけを確かめる
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:'+port+'/?legacy=1');
  async function enter(){
    await page.locator('#titleScreen').dblclick();
    await page.locator('#titleScreen').waitFor({state:'detached'});
  }
  async function dismissTitle(){
    const skip=page.locator('#tutorialEpisodeCaption button');
    if(await skip.isVisible())await skip.tap();
  }
  async function seed(id){
    assert(await page.evaluate(id=>startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{stepId:id,persist:true}),id));
    await dismissTitle();
    await page.waitForFunction(id=>document.getElementById('tutorialGuideTitle').textContent===tutorialFlowSteps(TUTORIAL_MAIN_FLOW_ID).find(step=>step.id===id).title,id);
  }
  // Fail only the active profile's primary write. Backups, bookmarks and all reads still work.
  async function failOnce(nth=1){
    await page.evaluate(nth=>{
      const put=Storage.prototype.setItem,key=MonsterProfiles.key(SAVE_KEY);
      Storage.prototype.setItem=function(k,v){
        if(k===key&&--nth===0){Storage.prototype.setItem=put;throw new DOMException('test quota','QuotaExceededError');}
        return put.call(this,k,v);
      };
    },nth);
  }
  async function triple(){
    return page.evaluate(()=>{
      const steps=tutorialFlowSteps(TUTORIAL_MAIN_FLOW_ID);
      let displayed=activeScreenId();
      if(document.getElementById('tutorialOverlay').getAttribute('aria-hidden')==='false'){
        tutorialPresentationFinishTyping();
        const title=document.getElementById('tutorialGuideTitle').textContent;
        const line=document.getElementById('tutorialText').textContent;
        displayed=steps.find(step=>step.title===title&&[step,...(step.dialogue||[])].some(view=>tutorialResolvedText(view)===line))?.id;
      }
      return [displayed,currentTutorialState().stepId,JSON.parse(safeStorageGet(SAVE_KEY)).progress.tutorial.stepId];
    });
  }
  async function expectStep(label,id,checkpoint=id){
    await dismissTitle();
    const result=await triple();
    console.log(label,...result);
    assert.deepEqual(result,[id,checkpoint,checkpoint],label);
  }
  async function send(count=1){
    await page.evaluate(count=>{
      tutorialPresentationFinishTyping();
      for(let i=0;i<count;i++)document.getElementById('tutorialBubble').click();
    },count);
  }
  await enter();
  await seed('intro_gnosis');
  await send();
  await expectStep('normal','gnosis_call_2');
  await seed('intro_gnosis');
  await failOnce();await send();
  await expectStep('failed','intro_gnosis');
  await page.reload();await enter();
  await expectStep('reloaded','intro_gnosis');
  await failOnce();await send();
  await expectStep('failed before in-place retry','intro_gnosis');
  await send();
  await expectStep('retried','gnosis_call_2');
  await seed('intro_gnosis');
  await failOnce();await send();await send(8);
  await expectStep('rapid retry','gnosis_call_2');
  await seed('intro_gnosis');await send(8);
  await expectStep('normal rapid taps','gnosis_call_2');
  const click=id=>page.locator('#'+id).evaluate(el=>el.click());
  await seed('gnosis_call_2');
  await failOnce();await click('tutorialBackButton');
  await expectStep('back failed','gnosis_call_2');
  await click('tutorialBackButton');await expectStep('back retried','intro_gnosis');
  await seed('intro_gnosis');
  await failOnce();await click('tutorialDialogueSkipButton');
  await expectStep('skip failed','intro_gnosis');
  await click('tutorialDialogueSkipButton');await expectStep('skip retried','gnosis_name');

  await seed('stella_mock_victory');
  await failOnce();await send();
  await expectStep('chapter failed','stella_mock_victory');
  const gates=()=>page.evaluate(()=>[currentTutorialState().chapterGate,JSON.parse(safeStorageGet(SAVE_KEY)).progress.tutorial.chapterGate]);
  assert.deepEqual(await gates(),[false,false]);
  await send();await expectStep('chapter retried','storyMode','lumina_intro');
  assert.deepEqual(await gates(),[true,true]);
  await failOnce();
  assert.equal(await page.evaluate(()=>continuePrologueStory()),false);
  await expectStep('chapter entry failed','storyMode','lumina_intro');
  assert.deepEqual(await gates(),[true,true]);
  assert(await page.evaluate(()=>continuePrologueStory()));
  await expectStep('chapter entry retried','lumina_intro');
  assert.deepEqual(await gates(),[false,false]);

  // The name transaction succeeds first. Retrying the step must leave the
  // submitted name alone and perform only one additional primary write.
  await seed('gnosis_name');
  await page.evaluate(()=>tutorialPresentationFinishTyping());
  await page.locator('#tutorialPlayerNameInput').fill('テスト契約者');
  await failOnce(2);
  await page.locator('#tutorialNameForm').evaluate(form=>form.requestSubmit());
  await expectStep('external action checkpoint failed','gnosis_name');
  assert(await page.locator('#tutorialSaveRetry').isVisible());
  await page.evaluate(()=>{
    window.retryWrites=0;
    const put=Storage.prototype.setItem,key=MonsterProfiles.key(SAVE_KEY);
    Storage.prototype.setItem=function(k,v){if(k===key)window.retryWrites++;return put.call(this,k,v);};
    const button=document.getElementById('tutorialSaveRetry');
    for(let i=0;i<8;i++)button.click();
    Storage.prototype.setItem=put;
  });
  await expectStep('rapid retry button','gnosis_contract_power');
  assert.deepEqual(await page.evaluate(()=>[window.retryWrites,currentTutorialState().playerName]),[1,'テスト契約者']);

  // A page with a face has its own bookmark. A turn leaves the primary bytes
  // untouched, and a failed departure preserves the last face after reload.
  await seed('elna_rescue_complete');
  const primary=()=>page.evaluate(()=>safeStorageGet(SAVE_KEY));
  const before=await primary();
  await send();
  assert.equal(await primary(),before);
  await page.waitForFunction(()=>Date.now()>=tutorialDialogueState.lockedUntil);
  await failOnce();await send();
  await expectStep('last face page failed','elna_rescue_complete');
  assert.equal(await primary(),before);
  await page.reload();await enter();
  await expectStep('last face page restored','elna_rescue_complete');
  assert.equal(await page.evaluate(()=>tutorialDialogueState.page),1);
  assert.match(await page.locator('#tutorialCast img.is-speaking').getAttribute('src'),/erna_smile/);
  await send();await expectStep('last face page retried','elna_contract_intro');

  await seed('request_reward_claim');
  const reward=()=>page.evaluate(()=>[save.coins,...TUTORIAL_ALCHEMY_SUPPLY_REWARD.materials.map(id=>save.items[id]||0)]);
  const original=await reward();
  await failOnce();await click('tutorialRequestClaimButton');
  await expectStep('reward failed','request_reward_claim');
  assert.deepEqual(await reward(),original);
  await page.locator('#tutorialRequestClaimButton').evaluate(el=>{for(let i=0;i<8;i++)el.click();});
  await expectStep('reward collected once','request_reward_received','stella_intro');
  assert.deepEqual(await reward(),original.map((v,i)=>v+(i===0?250:1)));

  await seed('elna_rescue_start');
  await page.evaluate(()=>{
    window.battleStarts=0;
    const start=startChosenBattle;
    startChosenBattle=(...args)=>{window.battleStarts++;return start(...args);};
  });
  const owned=()=>page.evaluate(()=>save.instances.map(i=>i.uid));
  const beforeBattle=await owned();
  await failOnce();await send();
  await expectStep('battle failed','elna_rescue_start');
  assert.equal(await page.evaluate(()=>window.battleStarts),0);
  assert.deepEqual(await owned(),beforeBattle);
  await send(8);
  await page.waitForFunction(()=>activeScreenId()==='battle'&&document.getElementById('tutorialGuideTitle').textContent===tutorialFlowSteps(TUTORIAL_MAIN_FLOW_ID).find(s=>s.id==='battle_enemy').title);
  await expectStep('battle started once','battle_enemy','elna_rescue_start');
  assert.equal(await page.evaluate(()=>window.battleStarts),1);
  assert.deepEqual(await page.evaluate(()=>['freigal','aquaron'].map(id=>save.instances.filter(i=>i.id===id).length)),[1,1]);
  await seed('intro_gnosis');
  assert(await page.evaluate(()=>{save.expeditions.completedCount=1;return saveGame();}));
  await failOnce();
  const openExisting=()=>page.evaluate(()=>startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{stepId:'expedition_intro',persist:true}));
  assert.equal(await openExisting(),false);
  await expectStep('existing expedition checkpoint failed','intro_gnosis');
  assert.equal(await page.evaluate(()=>currentTutorialState().expeditionDispatched),false);
  assert(await openExisting());
  await expectStep('existing expedition checkpoint retried','expedition_replay','prologue_epilogue');
  assert.equal(await page.evaluate(()=>JSON.parse(safeStorageGet(SAVE_KEY)).progress.tutorial.expeditionDispatched),true);

  await seed('intro_gnosis');
  const beforeSkip=await primary();
  await failOnce();await click('tutorialSkipButton');
  const confirm=page.locator('[data-game-confirm-action="ok"]');
  await confirm.click();
  await expectStep('full skip failed','intro_gnosis');
  assert.equal(await primary(),beforeSkip);
  await click('tutorialSkipButton');
  await confirm.evaluate(el=>{for(let i=0;i<8;i++)el.click();});
  await expectStep('full skip retried','home',null);
  assert.deepEqual(await page.evaluate(()=>[currentTutorialState().status,
    ...['freigal','aquaron','elna_beginner','galdra'].map(id=>save.instances.filter(i=>i.id===id).length),
    save.skillCards[TUTORIAL_STELLA_SKILL_ID]]),['skipped',1,1,1,1,1]);
  assert.deepEqual(errors,[]);
}finally{await browser?.close();server.kill();}
