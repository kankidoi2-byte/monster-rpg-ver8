// Isolated synthetic profiles only. External requests blocked; no real player save.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const out='artifacts/save-transactions';fs.mkdirSync(out,{recursive:true});
const report={cases:[],limitations:['Chromium mobile emulation, not physical Android/Galaxy/Chromebook','No global atomicity guarantee across noncooperating legacy writers']};
const publicUrl=process.env.GAME_TEST_URL;
const server=publicUrl?null:spawn(process.execPath,['scripts/dev-server.mjs','--host','127.0.0.1','--port','4198'],{stdio:['ignore','pipe','inherit']});let browser;
try{
 if(server)await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject)});browser=await chromium.launch({headless:true});
 for(const width of [320,360,390,430])for(const slot of [1,2]){
  const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true});
  await context.route('**/*',r=>r.request().url().startsWith(publicUrl||'http://127.0.0.1:4198')?r.continue():r.abort());
  const page=await context.newPage();page.on('dialog',d=>d.accept());
  await page.addInitScript(slot=>sessionStorage.setItem('mb_profile_tab_v1',String(slot)),slot);
  await page.goto(publicUrl||'http://127.0.0.1:4198/?legacy=1',{waitUntil:'networkidle'});
  await page.locator('#titleScreen').dblclick();await page.locator('#titleScreen').waitFor({state:'detached'});
  await page.evaluate(()=>{clearTutorialUi();save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});save.coins=20000;const unit=addInstance('aquaron',1);save.party=[unit.uid];migrateSkillSystem();ensureContractorState().pendingRankUps=[];saveGame();show('home');});
  for(const screen of ['home','partySet','battleChoices']){await page.evaluate(screen=>show(screen),screen);assert(await page.locator(`#${screen}`).isVisible());}
  const result=await page.evaluate(async()=>{
   prepareBattleParty();enemy=by('freigal');battleRewardGranted=true;singleBattleContractAttempted=false;save.items.contract_scroll=3;saveGame();show('battle');
   const before=JSON.stringify(save),key=MonsterProfiles.key(SAVE_KEY),otherKey=MonsterProfiles.slot()===1?'mb_v95c_profile2':'mb_v95c',other=localStorage.getItem(otherKey),disk=localStorage.getItem(key);
   const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)throw new DOMException('Injected quota','QuotaExceededError');return set.call(this,k,v)};
   const animation=playContractAnimation;playContractAnimation=async()=>{};const random=Math.random;Math.random=()=>0;
   try{await useContractScrollConfirmed();}finally{Storage.prototype.setItem=set;Math.random=random;playContractAnimation=animation;}
   return {same:before===JSON.stringify(save),diskSame:disk===localStorage.getItem(key),otherSame:other===localStorage.getItem(otherKey),attempted:singleBattleContractAttempted,slot:MonsterProfiles.slot()};
  });assert(result.same&&result.diskSame&&result.otherSame&&!result.attempted);assert.equal(result.slot,slot);
  await page.screenshot({path:`${out}/${width}-slot${slot}-save-failure.png`});
  const committed=await page.evaluate(async()=>{const animation=playContractAnimation;playContractAnimation=async()=>{throw Error('Injected animation rejection')};const before=save.instances.length;try{await useContractScrollConfirmed();}finally{playContractAnimation=animation;}return {delta:save.instances.length-before,scrolls:save.items.contract_scroll,attempt:singleBattleContractAttempted,busy:postBattleContractBusy};});
  assert.equal(committed.delta,1);assert.equal(committed.scrolls,2);assert(committed.attempt&&!committed.busy);
  await page.reload({waitUntil:'networkidle'});assert.equal(await page.evaluate(()=>save.items.contract_scroll),2);assert.equal(await page.evaluate(()=>save.instances.filter(x=>x.id==='freigal').length),1);
  await page.locator('#titleScreen').dblclick();await page.locator('#titleScreen').waitFor({state:'detached'});
  // The preceding successful contract earned rank notices; acknowledge them before
  // the next, unrelated tutorial save-failure fixture (and before fault injection).
  await page.evaluate(()=>{ensureContractorState().pendingRankUps=[];clearTimeout(contractorRankUpTimer);contractorRankUpTimer=null;document.getElementById('contractorRankUpOverlay')?.classList.add('hidden');if(!saveGame())throw Error('Rank notice fixture save failed');});
  await page.evaluate(async()=>{clearTutorialUi();save.progress.tutorial=tutorialSaveDefaults();save.progress.tutorial.status='in_progress';save.progress.tutorial.stepId='contract_confirm';save.saveMeta.migrations=[];save.items.contract_scroll=0;setTutorialContractContext();saveGame();window.testStorageSet=Storage.prototype.setItem;const key=MonsterProfiles.key(SAVE_KEY);Storage.prototype.setItem=function(k,v){if(k===key)throw Error('Injected quota');return window.testStorageSet.call(this,k,v);};await useContractScrollConfirmed();});
  assert(await page.locator('#contractConfirm').isVisible());
  const retry=page.locator('#contractConfirm button[onclick="useContractScrollConfirmed()"]');assert(await retry.isVisible());assert(await retry.isEnabled());
  await page.evaluate(()=>{Storage.prototype.setItem=window.testStorageSet;window.testAnimation=playContractAnimation;playContractAnimation=async()=>{};});
  await retry.click();await page.waitForFunction(()=>save.progress.tutorial.firstContractGuaranteeUsed);
  await page.evaluate(()=>{playContractAnimation=window.testAnimation;clearTutorialUi();save.progress.tutorial=tutorialSaveDefaults({legacy:true});ensureContractorState().pendingRankUps=[];clearTimeout(contractorRankUpTimer);document.getElementById('contractorRankUpOverlay')?.classList.add('hidden');saveGame();});
  await page.evaluate(async()=>{show('moreMenu');const old=initSave();old.coins=7;safeStorageSet(SAVE_BACKUP_KEY,JSON.stringify(old));const key=MonsterProfiles.key(SAVE_KEY),set=Storage.prototype.setItem,get=Storage.prototype.getItem;let uncertain=false;Storage.prototype.setItem=function(k,v){if(k===key){uncertain=true;throw new DOMException('Injected quota','QuotaExceededError');}return set.call(this,k,v)};Storage.prototype.getItem=function(k){if(uncertain&&k===key)throw Error('Primary unreadable after write failure');return get.call(this,k)};try{await restoreLastKnownGood();}finally{Storage.prototype.setItem=set;Storage.prototype.getItem=get;}document.querySelector('.save-management').open=true;});
  await page.reload({waitUntil:'networkidle'});await page.locator('#titleScreen').dblclick();await page.locator('#titleScreen').waitFor({state:'detached'});await page.evaluate(()=>{clearTutorialUi();show('moreMenu');document.querySelector('.save-management').open=true;});
  assert.match(await page.locator('#replacementRecoveryStatus').textContent(),/途中で止まった読込があります。セーブ管理で書き出してください。/);
  for(const [kind,coins] of [['before',20000],['after',7],['backupBefore',7]]){
   const button=page.locator(`button[onclick="exportReplacementRecovery('${kind}')"]`);await button.scrollIntoViewIfNeeded();
   assert(await button.evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.height>=44;}));
   const pending=page.waitForEvent('download');await button.click();const download=await pending;
   const json=JSON.parse(fs.readFileSync(await download.path(),'utf8'));assert.equal(json.coins,coins);assert(Array.isArray(json.instances));
  }
  await page.screenshot({path:`${out}/${width}-slot${slot}-recovery-controls.png`});
  for(const feature of ['expItem','recall']){
   const outcome=await page.evaluate(async feature=>{
    clearTutorialUi();save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});save.coins=20000;
    const hero=addInstance('aquaron',1);save.party=[];const item=SHOP_ITEMS.find(x=>x.expItem);save.items[item.id]=1;
    save.expeditions.active=[{id:'browser-recall',mapId:'grassland',distanceId:'short',memberUids:[hero.uid],progress:1,requiredWins:3,status:'active',suitability:{greatRate:0},reward:null}];
    saveGame();const before=JSON.stringify(save),key=MonsterProfiles.key(SAVE_KEY),disk=localStorage.getItem(key),otherKey=MonsterProfiles.slot()===1?'mb_v95c_profile2':'mb_v95c',other=localStorage.getItem(otherKey);
    const action=async()=>{
     if(feature==='expItem')return useExpItemOnInstance(item.id,hero.uid);
     const recall=recallExpedition('browser-recall');
     document.querySelector('#gameConfirmDialog [data-game-confirm-action="ok"]')?.click();
     return recall;
    };
    const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)throw new DOMException('Injected quota','QuotaExceededError');return set.call(this,k,v);};
    try{await action();}finally{Storage.prototype.setItem=set;}
    const rolledBack=before===JSON.stringify(save)&&disk===localStorage.getItem(key);await action();const committed=localStorage.getItem(key);await action();
    return {rolledBack,committed:committed===JSON.stringify(save),once:committed===localStorage.getItem(key),otherSame:other===localStorage.getItem(otherKey),feature};
   },feature);
   assert(outcome.rolledBack&&outcome.committed&&outcome.once&&outcome.otherSame);
  }
  report.cases.push({width,slot,result:'PASS',checks:['title/home/party/hunt/battle surface','primary quota rollback','inactive profile unchanged','saved outcome retained through animation exception and reload','XP item and early recall quota rollback, retry, no repeated grant, profile isolation']});await context.close();
 }
}finally{fs.writeFileSync(`${out}/manifest.json`,JSON.stringify(report,null,2));await browser?.close();server?.kill();}
console.log('PASS browser save transaction scenarios');
