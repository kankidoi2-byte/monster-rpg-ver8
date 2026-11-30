// Real UI routes with an isolated, synthetic save. Only the draw selection is deterministic.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright';

const out=process.env.NAMED_WIELDERS_EVIDENCE||fs.mkdtempSync(path.join(os.tmpdir(),'named-wielders-'));
fs.mkdirSync(out,{recursive:true});
const server=spawn(process.execPath,['scripts/dev-server.mjs','--host','127.0.0.1','--port','0'],{stdio:['ignore','pipe','inherit']});
const ids=['s110_099','s110_103','s110_106'];
const texts=['『ネメシオン』と名の付くモンスターの場合、相手のHPが多いほど威力が上がる。','『エリクシオン』と名の付くモンスターの場合、攻撃力が上がる。','『ヴェーラ』と名の付くキャラクターの場合、3回攻撃になり、威力が上がる。'];
const report={environment:'Chromium, mobile touch emulation; no physical device',viewports:[],screenshots:[]};
let browser;
async function verifyCard(card,expected) {
 assert.equal(await card.count(),1);
 const result=await card.evaluate(el=>{
  const section=el.querySelector('.tcg-named-effect'),desc=el.querySelector('.tcg-description'),power=el.querySelector('.tcg-power');
  if(!section||!desc||!power)return null;
  const outer=el.getBoundingClientRect(),box=section.getBoundingClientRect();
  const rectOfText=document.createRange();rectOfText.selectNodeContents(section);
  const lines=[...rectOfText.getClientRects()].filter(r=>r.width>0&&r.height>0);
  const near=(a,b)=>a<=b+2;
  return {text:section.textContent,clip:section.scrollWidth>section.clientWidth+2||section.scrollHeight>section.clientHeight+2||
   !lines.length||lines.some(r=>!near(outer.left,r.left)||!near(r.right,outer.right)||!near(outer.top,r.top)||!near(r.bottom,outer.bottom))||
   !near(desc.getBoundingClientRect().bottom,box.top)||!near(box.bottom,power.getBoundingClientRect().top)||!near(power.getBoundingClientRect().bottom,outer.bottom),
   width:Math.round(outer.width),height:Math.round(outer.height),color:getComputedStyle(section).borderInlineStartColor,active:section.classList.contains('is-active')};
 });
 assert(result,`missing effect: ${expected}`);assert.equal(result.text.replace(/\s/g,''),'名の効果'+expected);
 assert(!result.clip,`card clipping: ${JSON.stringify(result)}`);
 return result;
}
async function screenshot(page,name,element){
 if(element)await element.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 await page.screenshot({path:path.join(out,name+'.png'),animations:'disabled'});report.screenshots.push(name+'.png');
}
try{
 const [ready]=await once(server.stdout,'data');const origin='http://'+String(ready).match(/127\.0\.0\.1:\d+/)[0];
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
 for(const [width,height] of [[360,800],[390,844],[412,915]]){
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'}),errors=[];
  page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await page.goto(origin+'/?legacy=1',{waitUntil:'networkidle'});
  async function title(){await page.locator('#titleScreen').dblclick();await page.locator('#titleScreen').waitFor({state:'detached'});}
  await title();
  await page.evaluate(()=>{
   clearTutorialUi();save=initSave();save.party=[addInstance('character_vera_3',95).uid,addInstance('character_regus_4',95).uid];migrateSkillSystem();completeTutorial();
   Object.keys(save.progress.tutorial.guides).forEach(k=>save.progress.tutorial.guides[k]=true);
   save.coins=50000;save.skillCards.s110_106=6;save.contractor.pendingRankUps=[];clearTimeout(contractorRankUpTimer);document.getElementById('contractorRankUpOverlay').classList.add('hidden');saveGame();show('home');
  });
  const saveProjection=()=>page.evaluate(()=>JSON.stringify([save.party,save.instances.map(i=>[i.uid,i.id]),save.equippedSkills,save.skillCards]));
  const before=await saveProjection();
  await page.locator('[data-nav=more]').click();await page.locator('#homeDexButton').click();await page.locator('#dexHubGrid button').filter({hasText:'技図鑑'}).click();
  assert.equal(await page.locator('#skillDexList .tcg-card').count(),110);
  assert.deepEqual((await page.locator('#skillDexList .tcg-card:has(.tcg-named-effect)').evaluateAll(els=>els.map(e=>e.dataset.tcgId))).sort(),ids);
  const measurements=[];
  for(const [i,id] of ids.entries())measurements.push(await verifyCard(page.locator('#skillDexList [data-tcg-id="'+id+'"]'),texts[i]));
  const dex=page.locator('#skillDexList [data-skill-dex-id="s110_099"]');
  await page.locator('#skillDexSearch').fill('終焉竜波');
  if(width===360)await screenshot(page,'01-skill-dex',dex);await dex.click();
  await verifyCard(page.locator('#skillDexDetail .tcg-card'),texts[0]);
  if(width===360)await screenshot(page,'02-skill-dex-detail',page.locator('#skillDexDetail .tcg-card'));
  const colors=[];
  for(const [unit,active] of [['character_vera_3',true],['character_regus_4',false]]){
   await page.locator('[data-nav=monsters]').click();await page.locator('#partyList [data-monster-id="'+unit+'"]').click();
   await page.locator('[data-roster-action=skills]').click();if(!await page.locator('#skillSearchInput').isVisible())await page.locator('.skill-filter-panel>summary').click();await page.locator('#skillSearchInput').fill('終焉の一斉射撃');
   const card=page.locator('#skillCardList [data-tcg-id="s110_106"]'),m=await verifyCard(card,texts[2]);assert.equal(m.active,active);colors.push(m.color);measurements.push(m);
   if(width===360)await screenshot(page,active?'03-equipment-vera':'04-equipment-regus',card);
  }
  assert.notEqual(colors[0],colors[1]);assert.equal(await saveProjection(),before,'browsing must not change inventory or loadouts');
  await page.locator('[data-nav=gacha]').click();await page.locator('[data-gacha-tab=skill]').click();
  await page.evaluate(()=>{pickSkillGachaCard=()=>SKILL_BY_ID.s110_103;});
  for(const count of [1,10]){
   await page.locator('[data-gacha-draw="'+count+'"]').click();
   await page.locator('#gachaResultOverlay').waitFor({state:'visible',timeout:20000});
   const cards=page.locator('#gachaResultCards .tcg-card');assert.equal(await cards.count(),count);
   if(count===1){measurements.push(await verifyCard(cards,texts[1]));if(width===360)await screenshot(page,'05-gacha-single',cards);}
   else{assert.equal(await cards.locator('.tcg-named-effect').count(),0);assert.equal(await page.locator('#gachaResultCards .tcg-compact').count(),10);if(width===360)await screenshot(page,'06-gacha-compact');}
   await page.locator('#gachaResultCards>button').first().click();const detail=page.locator('#gachaResultDetail .tcg-card');measurements.push(await verifyCard(detail,texts[1]));
   if(width===360&&count===10)await screenshot(page,'07-gacha-expanded',detail);
   await page.locator('#gachaResultDetail button').click();await page.locator('#gachaResultOverlay [data-modal-close]').click();
  }
  const after=await saveProjection();assert.equal((JSON.parse(after)[3].s110_103||0)-(JSON.parse(before)[3].s110_103||0),11);
  await page.reload({waitUntil:'networkidle'});await title();assert.equal(await saveProjection(),after);
  assert.deepEqual(errors,[]);report.viewports.push({width,height,measurements});await page.close();
 }
 fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log('PASS named-wielder browser: dex, equip, draw, compact, expansion, save reload; 360/390/412px',out);
}finally{try{await browser?.close();}finally{server.kill();}}
