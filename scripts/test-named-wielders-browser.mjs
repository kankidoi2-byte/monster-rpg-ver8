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
const cardsById={
 s110_092:['オルカアビス','『オルカ』と名の付くアニマの場合、相手から奪った力で回復する。'],
 s110_096:['コード・アルファ','『偽竜』と名の付くアニマの場合、相手の守りを無視する。'],
 s110_099:['終焉竜波','『ネメシオン』と名の付くアニマの場合、相手のHPが多いほど威力が上がる。'],
 s110_103:['エリクシオン・ノヴァ','『エリクシオン』と名の付くアニマの場合、攻撃力が上がる。'],
 s110_104:['錬核崩砕','錬成で生まれたアニマの場合、反動が半分になる。'],
 s110_105:['アポカリプスノヴァ','『ネメシオン』と名の付くアニマの場合、反動を受けない。'],
 s110_106:['終焉の一斉射撃','『ヴェーラ』と名の付くアニマの場合、連続攻撃になり、威力が上がる。']
};
const ids=Object.keys(cardsById);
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
  async function title(){await page.locator('#titleScreen').click({position:{x:12,y:12}});
    await page.locator('#titleScreen[aria-label="ゲームを開始"]:not(.title-leaving)').waitFor();
    await page.locator('#titleScreen').click({position:{x:12,y:12}});await page.locator('#titleScreen').waitFor({state:'detached'});}
  await title();
  await page.evaluate(()=>{
   clearTutorialUi();save=initSave();save.party=[addInstance('elixion',95).uid,addInstance('character_regus_4',95).uid];migrateSkillSystem();completeTutorial();
   Object.keys(save.progress.tutorial.guides).forEach(k=>save.progress.tutorial.guides[k]=true);
   for(const uid of save.party)save.equippedSkills[uid]=[];
   save.coins=50000;save.skillCards.s110_104=6;save.contractor.pendingRankUps=[];clearTimeout(contractorRankUpTimer);document.getElementById('contractorRankUpOverlay').classList.add('hidden');saveGame();show('home');
  });
  const saveProjection=()=>page.evaluate(()=>JSON.stringify([save.party,save.instances.map(i=>[i.uid,i.id]),save.equippedSkills,save.skillCards]));
  const before=await saveProjection();
  await page.locator('[data-nav=more]').click();await page.locator('#homeDexButton').click();await page.locator('#dexHubGrid button').filter({hasText:'技図鑑'}).click();
  assert.equal(await page.locator('#skillDexList .tcg-card').count(),110);
  assert.deepEqual((await page.locator('#skillDexList .tcg-card:has(.tcg-named-effect)').evaluateAll(els=>els.map(e=>e.dataset.tcgId))).sort(),ids);
  const measurements=[];
  for(const [id,[name,effect]] of Object.entries(cardsById)){
   await page.locator('#skillDexSearch').fill(name);
   const card=page.locator('#skillDexList [data-tcg-id="'+id+'"]');
   measurements.push(await verifyCard(card,effect));
   if(width===360&&id==='s110_092')await screenshot(page,'01-skill-dex',card);
   await card.click();
   const detail=page.locator('#skillDexDetail .tcg-card');
   await verifyCard(detail,effect);
   if(width===360&&id==='s110_092')await screenshot(page,'02-skill-dex-detail',detail);
  }
  const colors=[];
  for(const [unit,active] of [['elixion',true],['character_regus_4',false]]){
   await page.locator('[data-nav=monsters]').click();await page.locator('#partyList [data-monster-id="'+unit+'"]').click();
   await page.locator('[data-roster-action=skills]').click();if(!await page.locator('#skillSearchInput').isVisible())await page.locator('.skill-filter-panel>summary').click();await page.locator('#skillSearchInput').fill('');
   const shown=page.locator('#skillCardList .tcg-card:has(.tcg-named-effect)');
   assert.deepEqual((await shown.evaluateAll(els=>els.map(e=>e.dataset.tcgId))).sort(),ids);
   for(const id of ids){
    const card=page.locator('#skillCardList [data-tcg-id="'+id+'"]');
    const m=await verifyCard(card,cardsById[id][1]);measurements.push(m);
    assert.equal(m.active,active&&['s110_103','s110_104'].includes(id));
    if(id==='s110_104')colors.push(m.color);
   }
   await page.locator('#skillSearchInput').fill('錬核崩砕');
   assert(await page.locator('#skillCardList button').isEnabled(),'either wielder can equip this card');
   if(width===360)await screenshot(page,active?'03-equipment-elixion':'04-equipment-regus',page.locator('#skillCardList .tcg-card'));
  }
  assert.notEqual(colors[0],colors[1]);assert.equal(await saveProjection(),before,'browsing must not change inventory or loadouts');
  await page.locator('[data-nav=gacha]').click();await page.locator('[data-gacha-tab=skill]').click();
  const draws=[...ids.map(id=>[id]),[...ids,'s110_001','s110_002','s110_003']];
  for(const draw of draws){
   await page.evaluate(ids=>{const pool=ids.slice();pickSkillGachaCard=()=>SKILL_BY_ID[pool.shift()];},draw);
   await page.locator('[data-gacha-draw="'+draw.length+'"]').click();
   await page.locator('#gachaResultOverlay').waitFor({state:'visible',timeout:20000});
   const cards=page.locator('#gachaResultCards .tcg-card');assert.equal(await cards.count(),draw.length);
   if(draw.length===1){
    measurements.push(await verifyCard(cards,cardsById[draw[0]][1]));
    if(width===360&&draw[0]==='s110_096')await screenshot(page,'05-gacha-single',cards);
   }else{
    assert.equal(await cards.locator('.tcg-named-effect').count(),0);
    assert.equal(await page.locator('#gachaResultCards .tcg-compact').count(),10);
    if(width===360)await screenshot(page,'06-gacha-compact');
   }
   for(const [i,id] of draw.entries()){
    await page.locator('#gachaResultCards>button').nth(i).click();
    const detail=page.locator('#gachaResultDetail .tcg-card');
    if(cardsById[id])measurements.push(await verifyCard(detail,cardsById[id][1]));
    else assert.equal(await detail.locator('.tcg-named-effect').count(),0);
    if(width===360&&draw.length===10&&id==='s110_105')await screenshot(page,'07-gacha-expanded',detail);
    await page.locator('#gachaResultDetail button').click();
   }
   await page.locator('#gachaResultOverlay [data-modal-close]').click();
  }
  const after=await saveProjection();
  for(const id of ids)assert.equal(JSON.parse(after)[3][id]-(JSON.parse(before)[3][id]||0),2);
  await page.reload({waitUntil:'networkidle'});await title();assert.equal(await saveProjection(),after);
  assert.deepEqual(errors,[]);report.viewports.push({width,height,measurements});await page.close();
 }
 fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log('PASS named-wielder browser: dex, equip, draw, compact, expansion, save reload; 360/390/412px',out);
}finally{try{await browser?.close();}finally{server.kill();}}
