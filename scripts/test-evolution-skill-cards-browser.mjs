import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
const server=spawn(process.execPath,['scripts/dev-server.mjs','--host','127.0.0.1','--port','4179'],{stdio:['ignore','pipe','inherit']});
let browser;
try{
 await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);});
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
 const errors=[];const nativeDialogs=[];page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>{nativeDialogs.push(dialog.type());return dialog.dismiss();});
 await page.goto('http://127.0.0.1:4179/?legacy=1',{waitUntil:'networkidle'});
 assert(await page.locator('#titleScreen').isVisible());await page.locator('#titleScreen').dblclick();await page.locator('#titleScreen').waitFor({state:'detached'});
 await page.evaluate(()=>{
  clearTutorialUi();save=initSave();save.saveMeta.migrations.push(SKILL_CARD_INVENTORY_MIGRATION);
  save.progress.tutorial=tutorialSaveDefaults({legacy:true});
  // This regression covers evolution rewards/save behavior for a returning
  // player. First-visit dialogue pagination has dedicated tutorial coverage.
  Object.keys(save.progress.tutorial.guides).forEach(id=>{save.progress.tutorial.guides[id]=true;});
  // A returning player at max rank does not queue an unrelated mid-flow rank-up overlay.
  save.contractor.exp=1000000;save.contractor.pendingRankUps=[];
  clearTimeout(contractorRankUpTimer);document.getElementById('contractorRankUpOverlay').classList.add('hidden');
  save.instances=[];save.party=[];save.equippedSkills={};
  const ins=addInstance('spaquinn',30,0,{evolutionOffset:0});save.party=[ins.uid];
  save.skillCards=Object.fromEntries(MOVE_CARDS.map(sk=>[sk.id,7]));show('home');
 });
 assert(await page.locator('#home').isVisible());await page.evaluate(()=>show('partySet'));assert(await page.locator('#partySet').isVisible());
 const before=await page.evaluate(()=>({...save.skillCards}));
 await page.evaluate(()=>{checkEvolution(save.instances[0]);processNextEvolution();});
 assert(await page.locator('#evolution').isVisible());
 assert(!(await page.locator('#tutorialOverlay').isVisible()),'returning-player fixture has no first-visit guide');
 await page.locator('#evoChoices button').filter({hasText:'ボルタックスに進化する'}).click();
 const result=await page.evaluate(()=>({id:save.instances[0].id,cards:{...save.skillCards},ids:evolutionSkillCardIdsForMonster(by('voltax')),equipped:getEquippedSkillIds(save.instances[0])}));
 assert.equal(result.id,'voltax');assert(result.ids.length>=1);assert(result.ids.every(id=>/^s110_/.test(id)&&Number(id.slice(5))<=106));
 for(const id of result.ids)assert.equal(result.cards[id],before[id]+1);assert(result.equipped.length<=3);
 await page.evaluate(()=>dismissUiNotice());
 await page.setViewportSize({width:360,height:800});
 const fixture=await page.evaluate(()=>{
  const a=addInstance('elna_advanced',3),b=addInstance('elna_advanced',8),c=addInstance('elna_advanced',12);
  const away=addInstance('elna_advanced',9);
  a.locked=false;b.locked=true;c.locked=false;
  save.party=[b.uid];
  save.homeFavoriteId=a.id;
  save.expeditions.active.push({id:'fusion-away-test',mapId:'grassland',distanceId:'short',memberUids:[away.uid],progress:0,requiredWins:1,status:'active',suitability:0,reward:null});
  save.items.fire_orb=2;showFusion();
  return {a:a.uid,b:b.uid,c:c.uid,away:away.uid,recipe:FUSIONS.findIndex(f=>f.to==='elna_kaen')};
 });
 const capture=()=>page.evaluate(()=>JSON.stringify(save));
 const original=await capture();
 const first=await page.evaluate(()=>({...save.skillCards}));
 const card=page.locator('#fusionList .fusion-card').nth(fixture.recipe);
 const chooser=page.locator('#fusionChoiceDialog[open]');
 const options=chooser.locator('.fusion-choice-option');
 const option=(uid)=>chooser.locator(`[data-fusion-uid="${uid}"]`);
 const confirm=page.locator('#gameConfirmDialog[open]');
 await card.click();
 await chooser.waitFor();
 assert.equal(await options.count(),3,'only three available individuals, not the expedition member');
 assert.deepEqual(await options.evaluateAll(nodes=>nodes.map(n=>n.dataset.fusionUid)),[fixture.a,fixture.b,fixture.c]);
 assert.match(await option(fixture.b).innerText(),/★.*Lv\.8[\s\S]*ロック.*ホームのお気に入り.*編成中/);
 assert(!/ロック|編成中/.test(await option(fixture.a).innerText()));
 for(const image of await options.locator('img').all()){
  await image.evaluate(img=>img.decode());
  assert(await image.evaluate(img=>img.naturalWidth>0&&img.clientWidth===48));
 }
 assert(await chooser.locator('section').evaluate(e=>e.scrollWidth<=e.clientWidth&&e.getBoundingClientRect().width<=innerWidth),'360px sheet fits');
 assert(await options.evaluateAll(nodes=>nodes.every(e=>e.scrollWidth<=e.clientWidth&&e.clientHeight>=44)),'candidate cards fit and are tappable');
 const out='artifacts/skill-card-layout/fusion-choice';
 fs.mkdirSync(out,{recursive:true});
 await page.screenshot({path:`${out}/candidates-360.png`,animations:'disabled'});
 await chooser.getByRole('button',{name:'キャンセル',exact:true}).click();
 assert.equal(await capture(),original,'candidate cancellation is inert');
 await card.click();await chooser.waitFor();await page.keyboard.press('Escape');await chooser.waitFor({state:'detached'});
 assert.equal(await capture(),original,'Escape changes nothing');
 await card.click();await option(fixture.b).click();
 await confirm.locator('[data-game-confirm-action="cancel"]').click();
 assert.equal(await capture(),original,'final confirmation cancellation is inert');
 await card.click();await option(fixture.b).click();
 await confirm.locator('[data-game-confirm-action="ok"]').click();
 const afterOne=await page.evaluate(({a,b,c,away})=>({a:getInstance(a).id,b:getInstance(b).id,c:getInstance(c).id,away:getInstance(away).id,materials:save.items.fire_orb}),fixture);
 assert.deepEqual(afterOne,{a:'elna_advanced',b:'elna_kaen',c:'elna_advanced',away:'elna_advanced',materials:1});
 await card.click();await option(fixture.c).click();await confirm.locator('[data-game-confirm-action="ok"]').click();
 const special=await page.evaluate(()=>({ids:evolutionSkillCardIdsForMonster(by('elna_kaen')),cards:{...save.skillCards},count:save.instances.filter(i=>i.id==='elna_kaen').length,materials:save.items.fire_orb}));
 assert.equal(special.count,2);assert.equal(special.materials,0);
 for(const id of special.ids)assert.equal(special.cards[id],first[id]+2);
 assert.deepEqual(nativeDialogs,[],'special evolution no longer opens a native prompt');
 const saved=await page.evaluate(()=>{
  renderFusion();renderParty();renderDex();if(!saveGame())throw Error('save failed');
  return JSON.stringify({instances:save.instances,party:save.party,skillCards:save.skillCards,equippedSkills:save.equippedSkills});
 });
 await page.reload({waitUntil:'networkidle'});await page.locator('#titleScreen').dblclick();await page.locator('#titleScreen').waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>JSON.stringify({instances:save.instances,party:save.party,skillCards:save.skillCards,equippedSkills:save.equippedSkills})),saved);
 await page.evaluate(()=>startBattleFromParty());assert(await page.locator('#battleChoices').isVisible());
 await page.evaluate(()=>startChosenBattle('grassland','slime','easy'));assert(await page.locator('#battle').isVisible());
 assert.equal(errors.length,0,errors.join('\n'));
 console.log('PASS evolution browser: title/home/party, normal 110-system evolution, two special evolutions through the 360px choice sheet; cancel, expedition exclusion, save/reload, hunt/battle.');
}finally{if(browser)await browser.close();server.kill();}
