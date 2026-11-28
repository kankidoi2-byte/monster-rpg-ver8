import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
// Baseline restores only the two exact former copy branches, in an isolated browser response.
const copy={
  "oldRank": "<small>${pendingRanks.length?`未受取 ${pendingRanks.length}件`:'受け取れる報酬はありません'}</small>",
  "newRank": "${pendingRanks.length?`<small>未受取 ${pendingRanks.length}件</small>`:''}",
  "oldAlchemy": "<p class=\"alchemy-guarantee\"><b>${plan.tutorialLesson?'入門錬成は初回100％成功します。':'結果は錬成完了まで不明です。'}</b></p>",
  "newAlchemy": "${plan.tutorialLesson?'<p class=\"alchemy-guarantee\"><b>入門錬成は初回100％成功します。</b></p>':''}"
};
(async function run(){
 const server=spawn(process.execPath,['scripts/dev-server.mjs','--host','127.0.0.1','--port','4267'],{stdio:['ignore','pipe','inherit']});
 const out='artifacts/skill-card-layout/rank-alchemy-copy';fs.mkdirSync(out,{recursive:true});
 let browser;
 try{
  await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',code=>reject(new Error(`dev server exited: ${code}`)));});
  browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
  const observed={};
  for(const old of [true,false]){
   const mode=old?'before':'after';
   const context=await browser.newContext({viewport:{width:360,height:800},hasTouch:true,reducedMotion:'reduce',timezoneId:'Asia/Tokyo'});
   const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',async route=>{
    const url=new URL(route.request().url());if(url.hostname!=='127.0.0.1')return route.abort();
    const pair=url.pathname==='/js/ui.js'?[copy.newRank,copy.oldRank]:url.pathname==='/js/alchemy.js'?[copy.newAlchemy,copy.oldAlchemy]:null;
    if(!old||!pair)return route.continue();
    const response=await route.fetch(); const text=await response.text();
    assert.equal(text.split(pair[0]).length,2,'restore the exact pre-change wording in baseline only');
    await route.fulfill({response,body:text.replace(pair[0],pair[1])});
   });
   await page.goto('http://127.0.0.1:4267/?legacy=1',{waitUntil:'networkidle'});
   await page.locator('#titleScreen').dblclick();await page.locator('#titleScreen').waitFor({state:'detached'});
   const startingScrolls=await page.evaluate(()=>{
    clearTutorialUi();clearTimeout(contractorRankUpTimer);
    save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});
    Object.keys(save.progress.tutorial.guides).forEach(k=>save.progress.tutorial.guides[k]=true);
    const rank=ensureContractorState();rank.exp=contractorCumulativeExpForRank(2);
    rank.claimedRankRewards=[];rank.pendingRankUps=[]; saveGame();
    showContractorRankRewards();
    return Number(save.items.contract_scroll||0);
   });
   const summary=page.locator('#contractorRewardContent .contractor-reward-summary');
   const claimAll=summary.getByRole('button',{name:'すべて受け取る'});
   const available=page.locator('#contractorRewardContent .contractor-reward-section').first();
   assert.equal(await summary.locator('small').textContent(),'未受取 1件');
   assert(await claimAll.isEnabled());
   const claim=available.getByRole('button',{name:'受け取る',exact:true});assert(await claim.isEnabled());await claim.click();
   await available.getByText('現在受け取れる報酬はありません。',{exact:true}).waitFor({state:'visible'});
   assert(await claimAll.isDisabled());
   assert.equal(await summary.getByText('受け取れる報酬はありません',{exact:true}).count(),old?1:0);
   assert.equal(await available.locator('.contractor-reward-empty').count(),1);
   assert.deepEqual(await page.evaluate(()=>[...save.contractor.claimedRankRewards]),[2]);
   assert.equal(await page.evaluate(()=>Number(save.items.contract_scroll||0)),startingScrolls+2);
   await page.screenshot({path:`${out}/rank-${mode}-360.png`,animations:'disabled'});
   const materials=await page.evaluate(()=>{
    deactivateTutorialAlchemyLesson();
    const catalyst=addInstance('freigal',1);
    const spare=addInstance('aquaron',1);
    save.party=[spare.uid];save.coins=20000;
    const recipe=ALCHEMY_RECIPE_BY_ID.elixion_standard;
    selectedAlchemyRecipeId=recipe.recipeId;
    selectedAlchemyMaterialIds=recipe.materialChoices.map(choice=>choice.normal);
    selectedAlchemyMaterialCounts=[2,1,1,1];
    selectedAlchemyCatalystUid=catalyst.uid;selectedAlchemyCoinOptionId='low';
    selectedAlchemyMaterialIds.forEach(id=>save.items[id]=20);
    showAlchemy();
    const plan=alchemyPlan();const issues=validateAlchemyPlan(plan);
    if(issues.length)throw new Error(issues.join(' / '));
    return plan.selection.materialIds.map((id,i)=>ITEM_DEX_BY_ID[id].name+' ×'+plan.selection.materialCounts[i]);
   });
   await page.locator('#alchemy.active .alchemy-start-button').click();
   const normal=page.locator('#alchemyConfirm.active .alchemy-confirm-card');await normal.waitFor({state:'visible'});
   assert.equal(await normal.getByText('結果は錬成完了まで不明です。',{exact:true}).count(),old?1:0);
   const text=await normal.innerText();
   for(const material of materials)assert(text.includes(material),material);
   assert.match(text,/成功率：\s*\d+%/);assert.match(text,/投入コイン：\s*\d+枚/);assert.match(text,/触媒契約体1体を消費します。元には戻せません。/);
   assert(await normal.getByRole('button',{name:'消費して錬成を実行'}).isEnabled());
   assert.match(text,/個体ID\s+[a-z0-9]+/i);
   observed[mode]=text.replace(/(個体ID\s+)[a-z0-9]+/i,'$1<検証個体>').replace('結果は錬成完了まで不明です。','').replace(/\s+/g,' ').trim();
   await page.screenshot({path:`${out}/alchemy-${mode}-360.png`,animations:'disabled'});
   if(!old){
    await page.evaluate(()=>{
     const materials=['monster_bone','magic_crystal','unstable_alchemy_matter','raptor_feather'];materials.forEach(id=>save.items[id]=20);
     activateTutorialAlchemyLesson({recipeId:'galdra_standard',resultId:'galdra',coinOptionId:'high',coins:250,materials,displayName:'入門錬成'});
     const issues=validateAlchemyPlan(alchemyPlan());if(issues.length)throw new Error(issues.join(' / '));
     openAlchemyConfirmation();
    });
    const lesson=page.locator('#alchemyConfirm.active .alchemy-confirm-card');await lesson.getByText('入門錬成は初回100％成功します。',{exact:true}).waitFor({state:'visible'});
    assert(await lesson.getByRole('button',{name:'消費して錬成を実行'}).isEnabled());
   }
   assert.deepEqual(errors,[]);
   await context.close();
  }
  assert.equal(observed.after,observed.before,'normal confirmation copy is otherwise unchanged');
  console.log('PASS 360px before/after: rank reward counts/claim/empty state and normal/tutorial alchemy confirmation');
 }finally{await browser?.close();server.kill();}
})();
