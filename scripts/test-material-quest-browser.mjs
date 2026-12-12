import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium,devices} from 'playwright';
import fs from 'node:fs';
const out=process.env.MATERIAL_QUEST_EVIDENCE;
if(out)fs.mkdirSync(out,{recursive:true});
const srv=spawn(process.execPath,['scripts/dev-server.mjs','--host','127.0.0.1','--port','4348'],{stdio:['ignore','pipe','inherit']});
const root='http://127.0.0.1:4348';let browser;
const dataIds=['kilo_data','mega_data','giga_data'];
try{
 await new Promise((ok,no)=>{srv.stdout.once('data',ok);srv.once('error',no);});
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
 for(const [width,height] of [[360,640],[412,915]]){
  const context=await browser.newContext({...devices['Pixel 7'],viewport:{width,height},deviceScaleFactor:1,reducedMotion:'reduce'});
  const page=await context.newPage(),errs=[];page.on('pageerror',e=>errs.push(e.message));
  await context.route('**/*',r=>new URL(r.request().url()).origin===root?r.continue():r.abort());
  const shot=async n=>{if(out)await page.screenshot({path:out+'/'+width+'-'+n+'.png'});};
  async function boot(){
   await page.goto(root+'/?legacy=1',{waitUntil:'domcontentloaded'});
   const title=page.locator('#titleScreen');await title.tap();if(await title.count())await title.tap();await title.waitFor({state:'detached'});
  }
  const find=selector=>page.locator(selector);
  const snap=()=>page.evaluate(ids=>({items:{...save.items},coins:save.coins,exp:getPartyInstances()[0]?.exp,
   incense:save.strongIncenseRemainingDepartures,cleared:[...save.materialQuest.clearedDifficultyIds],seen:save.materialQuest.seen}),dataIds);
  const map=()=>find('button[data-nav=battle]:visible').tap();
  const corridor=()=>find('#materialQuestActions button').tap();
  const tier=id=>find('#materialQuestScene [data-mq-tier="'+id+'"]').tap();
  const isResult=()=>find('#battleOutcome:not(.hidden)').waitFor({state:'visible'});
  const returnCorridor=()=>find('[data-mq-result=corridor]').tap();
  await boot();
  await page.evaluate(()=>{
   clearTutorialUi();save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});
   for(const g of TUTORIAL_GUIDE_IDS)save.progress.tutorial.guides[g]=true;
   save.contractor.exp=1000000;save.party=[addInstance('slime',100).uid];save.worldMap=normalizeWorldMapState(save.worldMap);save.worldMap.guides.map_intro=true;
   save.strongIncenseRemainingDepartures=7;show('home');
   if(!saveGame())throw Error('fixture save');
  });
  const old=await page.evaluate(()=>{
    const source=structuredClone(save);delete source.materialQuest;
    const loaded=parseAndPrepareSave(JSON.stringify(source));
    return {state:loaded.materialQuest,key:SAVE_KEY,ids:loaded.party,oldIds:source.party};
  });
  assert.deepEqual(old.state,{seen:false,clearedDifficultyIds:[]});assert.equal(old.key,'mb_v95c');assert.deepEqual(old.ids,old.oldIds);
  await map();assert(await find('#materialQuestActions').isHidden(),'unavailable after tutorial but before finale');
  await page.evaluate(()=>{save.prologuePart2.completed=true;if(!saveGame())throw Error('fixture unlock save');showBattleChoices();});
  await find('#materialQuestActions .mq-new').waitFor();
  const position=async s=>find(s).boundingBox();
  const ent=await position('#materialQuestActions button'),exp=await position('#battleExpeditionButton');assert(ent.y+ent.height<=exp.y);
  await shot('map');await corridor();assert((await snap()).seen);
  await find('#materialQuestScene').waitFor();assert.equal(await find('#materialQuestScene [data-mq-tier]').count(),5);
  assert(await find('.mq-layers').evaluate(el=>el.scrollWidth<=el.clientWidth+1));await shot('corridor');
  await find('[data-mq-action=bag]').tap();assert.equal(await find('.mq-sheet .mq-data-list li').count(),3);
  await find('.mq-sheet .mq-close').tap();
  for(const [index,id] of ['d1','d2','d3','d4','d5'].entries()){
   await tier(id);
   await find('.mq-sheet').waitFor();assert(await find('.mq-sheet').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   assert.equal(await find('[data-mq-runs]:disabled').count(),4);
   if(index===4){await find('[data-mq-action=depart]').scrollIntoViewIfNeeded();await shot('detail');}
   const before=await snap();await find('[data-mq-action=depart]').tap();
   const request=await page.evaluate(()=>({mode:activeHuntRequest.battleMode,overtier:activeHuntRequest.overtier,conditions:activeHuntRequest.conditions,
     level:activeHuntRequest.enemyLevel,image:document.querySelector('#battleMapBanner img').getAttribute('src'),boosted:activeHuntRequest.strongIncenseBoosted}));
   assert.equal(request.mode,'single');assert.equal(request.overtier,null);assert.deepEqual(request.conditions,[]);assert(!request.boosted);assert(request.image.endsWith('material-quest-battle.webp'));
   const reward=await page.evaluate(()=>{eHp=0;win();return normalVictoryReceipt?.candidate?.outcome?.materialQuestReward;});
   assert(reward&&reward.firstCoins===[300,600,1000,1500,2500][index]);await isResult();
   const after=await snap();
   assert.equal(after.incense,before.incense);
   assert(after.coins>=before.coins+reward.firstCoins);
   for(const [key,val] of Object.entries(after.items))assert.equal(val-(before.items[key]||0),reward.items[key]||0,key);
   for(const [key,val] of Object.entries(reward.items))assert.match(await find('#battleOutcomeRewards').innerText(),new RegExp('×'+val));
   assert.match(await find('#battleOutcomeEyebrow').innerText(),/QUEST CLEAR/);
   if(index===4)await shot('result');
   await returnCorridor();assert((await snap()).cleared.includes(id));
  }
  const before=await snap();await tier('d1');await find('[data-mq-action=depart]').tap();
  const first=await page.evaluate(()=>{eHp=0;win();return normalVictoryReceipt.candidate.outcome.materialQuestReward.firstCoins;});
  assert.equal(first,0);await returnCorridor();
  await tier('d1');await find('[data-mq-action=depart]').tap();const retreatBefore=await snap();
  await page.evaluate(()=>runAway());await isResult();assert.deepEqual((await snap()).items,retreatBefore.items);await returnCorridor();
  // This matrix supplies each KO itself. Stop the scheduled AI in the same
  // browser task as departure so a slow driver cannot race the scripted win.
  // Real timed autoAct turns are covered by check:auto-battle and check:story-victory-tempo.
  await page.evaluate(()=>{
    window.addEventListener('click',event=>{
      if(event.target.closest('[data-mq-action=depart]')&&autoRun?.phase==='fight')autoClearTimer();
    });
  });
  await tier('d1');await find('[data-mq-runs="3"]').tap();const beforeAuto=await snap();
  await find('[data-mq-action=depart]').tap();
  assert.equal(await page.evaluate(()=>save.autoBattle.run?.times),3);
  for(let n=0;n<3;n++){
    await page.waitForFunction(i=>autoRun?.phase==='fight'&&autoRun.battles.length===i,n);
    await page.evaluate(()=>{autoClearTimer();eHp=0;win();});
    if(n<2)await page.evaluate(()=>{autoClearTimer();autoAdvance();autoClearTimer();});
  }
  await page.evaluate(()=>{autoClearTimer();autoAdvance();autoClearTimer();});await isResult();
  const auto=await page.evaluate(()=>({result:structuredClone(autoRun.items),wins:autoRun.battles.length}));
  const afterAuto=await snap();assert.equal(auto.wins,3);assert.match(await find('#battleOutcomeNote').innerText(),/3回周回した合計/);
  for(const key of dataIds)assert.equal(afterAuto.items[key]-beforeAuto.items[key],auto.result[key]||0);await shot('auto');await returnCorridor();
  if(width===360){
    for(const rounds of [1,5,10]){
      await tier('d1');await find('[data-mq-runs="'+rounds+'"]').tap();const start=await snap();await find('[data-mq-action=depart]').tap();
      for(let n=0;n<rounds;n++){
        await page.waitForFunction(i=>autoRun?.phase==='fight'&&autoRun.battles.length===i,n);
        await page.evaluate(()=>{autoClearTimer();eHp=0;win();autoClearTimer();autoAdvance();autoClearTimer();});
      }
      await isResult();assert.match(await find('#battleOutcomeNote').innerText(),new RegExp(rounds+'回周回した合計'));
      const autoCase=await page.evaluate(()=>({total:autoRun.battles.length,items:autoRun.items}));
      assert.equal(autoCase.total,rounds);const end=await snap();for(const key of dataIds)assert.equal(end.items[key]-start.items[key],autoCase.items[key]||0);
      await returnCorridor();
    }
    await tier('d1');await find('[data-mq-runs="3"]').tap();await find('[data-mq-action=depart]').tap();
    await page.evaluate(()=>{autoClearTimer();eHp=0;win();autoClearTimer();autoAdvance();autoClearTimer();});
    await page.waitForFunction(()=>autoRun?.phase==='fight'&&autoRun.battles.length===1);
    const beforeLoss=await snap();
    await page.evaluate(()=>{autoClearTimer();losePartyBattle();});
    await isResult();assert.match(await find('#battleOutcomeNote').innerText(),/1回周回した合計.*負けた/);
    const result=await page.evaluate(()=>autoRun.battles);assert.deepEqual(result,['win','defeat']);
    assert.deepEqual((await snap()).items,beforeLoss.items);
    await boot();await isResult();assert.match(await find('#battleOutcomeNote').innerText(),/1回周回した合計.*負けた/);
    assert.deepEqual((await snap()).items,beforeLoss.items);await returnCorridor();
  }
  const after=await snap();await boot();assert.deepEqual(await snap(),after);await map();assert.equal(await find('#materialQuestActions .mq-new').count(),0);
  assert.deepEqual(errs,[]);await context.close();console.log('PASS '+width+'x'+height+' quest access, UI, five rewards, no extra loot/incense, retreat, three rounds and reload');
 }
}finally{await browser?.close();srv.kill();}
