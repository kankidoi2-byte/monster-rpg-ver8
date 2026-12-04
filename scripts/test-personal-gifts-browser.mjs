import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const server=spawn(process.execPath,['scripts/dev-server.mjs','--host','127.0.0.1','--port','4266'],{stdio:['ignore','pipe','inherit']});
let browser;const out=process.env.FEEDBACK_EVIDENCE||'/tmp/feedback-thanks-qa';fs.mkdirSync(out,{recursive:true});
try{
 await new Promise((r,j)=>{server.stdout.once('data',r);server.once('error',j)});browser=await chromium.launch({headless:true});
 for(const viewport of [{width:412,height:780},{width:360,height:640}]){
  const context=await browser.newContext({viewport,timezoneId:'Asia/Tokyo',reducedMotion:'reduce'}),page=await context.newPage(),errors=[],ack=[];
  let gifts=[],failAck=true,mode='ok',pendingCalls=0,heldRoute,autoId;
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.route('**/*',async r=>{
   const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();
   if(u.pathname==='/api/feedback'){const b=r.request().postDataJSON();const gift={id:autoId='pg-auto-'+b.id,profileId:b.profileId,feedbackId:b.id,type:'auto',title:'意見箱のお礼',letter:'ありがとう。<script>window.bad=1</script>',rewards:[{kind:'coins',amount:500}],createdAt:new Date().toISOString(),claimedAt:null};gifts=[gift];return r.fulfill({json:{accepted:1,gift}});}
   if(u.pathname==='/api/gifts/pending'){
    pendingCalls++;
    if(mode==='offline')return r.abort('internetdisconnected');
    if(mode==='reject')return r.fulfill({status:401,json:{}});
    if(mode==='timeout'){heldRoute=r;return;}
    return r.fulfill({json:{gifts}});
   }
   if(u.pathname==='/api/gifts/claimed'){if(failAck)return r.abort();ack.push(r.request().postDataJSON());gifts=[];return r.fulfill({json:{ok:true}});}
   return r.abort();
  });
  await page.goto('http://127.0.0.1:4266/?legacy=1',{waitUntil:'networkidle'});await page.locator('#titleScreen').dblclick();await page.locator('#titleScreen').waitFor({state:'detached'});
  // The unrelated rank-up dialog must not compete with the gift history test,
  // including after the intentional title reload and save migration.
  await page.evaluate(()=>{clearTutorialUi();clearTimeout(contractorRankUpTimer);document.getElementById('contractorRankUpOverlay').classList.add('hidden');save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});save.contractor.exp=CONTRACTOR_MAX_EXP;save.contractor.pendingRankUps=[];save.giftClaimedIds=DEV_GIFTS.map(g=>g.id);save.coins=7;saveGame();show('feedbackBox');});
  await page.evaluate(()=>showGiftBox());
  await page.evaluate(()=>PersonalGifts.sync());
  const retry=page.getByRole('button',{name:'もう一度確認',exact:true}),warning=page.locator('#personalGiftMessage');
  const badgeHidden=()=>page.locator('#giftUnreadCount').evaluate(el=>el.hidden);
  const empty='受け取れるプレゼントはありません。';
  const network='通信できないため、開発者からのプレゼントを確認できませんでした。通信できる場所で「もう一度確認」を押してください。';
  const rejected='開発者からのプレゼントを確認できませんでした。時間をおいて「もう一度確認」を押してください。続く場合は意見箱でお知らせください。';
  assert.equal(await page.locator('#giftList').innerText(),empty);
  assert(await retry.isHidden());assert(await badgeHidden());
  for(const [condition,message] of [['reject',rejected],['offline',network],['timeout',network]]){
    mode=condition;
    if(condition==='timeout'){
      const count=pendingCalls;
      await retry.click();assert(await retry.isDisabled());
      await page.locator('#personalGiftRetry:enabled').waitFor({timeout:15000});
      assert.equal(pendingCalls,count+1);await heldRoute.abort().catch(()=>{});
    }else await page.evaluate(()=>PersonalGifts.sync());
    assert.equal(await warning.innerText(),message);assert(await retry.isEnabled());
    assert.equal(await page.locator('#giftList').innerText(),'');assert(await badgeHidden());
    assert(await retry.evaluate(el=>el.getBoundingClientRect().right<=innerWidth));
    console.log(viewport.width,condition,message,'retry enabled, badge hidden');
  }
  const profileId=await page.evaluate(()=>MonsterProfiles.current().id);
  const recovered={id:'pg-retry',profileId,feedbackId:'retry',type:'special',title:'再確認のお礼',letter:'ありがとう',rewards:[{kind:'coins',amount:10}],createdAt:new Date().toISOString(),claimedAt:null};
  gifts=[recovered,{...recovered,id:'pg-foreign',profileId:'another-slot'}];
  mode='ok';await retry.click();await page.locator('[data-gift-claim="developer:pg-retry"]').waitFor();
  assert(await retry.isHidden());assert.equal(await page.locator('#giftUnreadCount').textContent(),'1');
  assert.equal(await page.locator('[data-gift-claim="developer:pg-foreign"]').count(),0);
  mode='reject';await page.evaluate(()=>PersonalGifts.sync());
  assert.equal(await warning.innerText(),rejected);assert.equal(await page.locator('#giftUnreadCount').textContent(),'1');
  assert(await page.evaluate(()=>claimGifts(['developer:pg-retry'])));
  await page.locator('#giftDialogClose').click();
  assert.equal(await page.evaluate(()=>claimGifts(['developer:pg-retry'])),false);
  assert.equal(await page.evaluate(()=>save.coins),17);assert(await badgeHidden());
  mode='ok';gifts=[];await page.evaluate(()=>{show('feedbackBox');});
  await page.locator('.kind[data-k="idea"]').click();await page.locator('#fb-body').fill('操作がわかりやすくなりました。');assert(await page.locator('#fb-thanks-min').isHidden());
  await page.screenshot({path:out+'/feedback-'+viewport.width+'.png'});
  await page.locator('#fb-send').click();await page.getByRole('heading',{name:'届きました。お礼をプレゼントBOXに届けました。',exact:true}).waitFor();
  autoId=await page.evaluate(()=>PersonalGifts.entries().find(g=>g.type==='auto').id);await page.getByRole('button',{name:'プレゼントBOXへ',exact:true}).click();await page.locator(`[data-gift-detail="developer:${autoId}"]`).waitFor();
  await page.screenshot({path:out+'/box-'+viewport.width+'.png'});
  // Tutorial gating applies to personal gifts too.
  await page.evaluate(()=>{save.progress.tutorial=tutorialSaveDefaults();renderGiftBox();});assert(await page.locator(`[data-gift-claim="developer:${autoId}"]`).isDisabled());
  await page.evaluate(()=>{save.progress.tutorial=tutorialSaveDefaults({legacy:true});renderGiftBox();});
  await page.locator(`[data-gift-detail="developer:${autoId}"]`).click();assert.match(await page.locator('.gift-letter').innerText(),/意見を送って|<script>/);assert.equal(await page.evaluate(()=>window.bad),undefined);await page.locator('#giftDialogClose').click();
  const before=await page.evaluate(()=>JSON.stringify(save));
  assert.equal(await page.evaluate(async id=>{const real=saveGame;saveGame=()=>false;try{return await claimGifts(['developer:'+id]);}finally{saveGame=real;}},autoId),false);assert.equal(await page.evaluate(()=>JSON.stringify(save)),before);
  assert.equal(await page.evaluate(id=>claimGifts(['developer:'+id]),autoId),true);await page.locator('#giftDialogClose').click();assert.equal(await page.evaluate(()=>save.coins),517);assert.equal(await page.evaluate(id=>claimGifts(['developer:'+id]),autoId),false);
  // Lost ACK + reload cannot re-award; server record is retried after local receipt has persisted.
  failAck=false;await page.reload({waitUntil:'networkidle'});await page.locator('#titleScreen').dblclick();await page.locator('#titleScreen').waitFor({state:'detached'});
  await page.evaluate(()=>PersonalGifts.sync());assert.equal(await page.evaluate(()=>save.coins),517);assert.equal(await page.evaluate(()=>PersonalGifts.entries().length),0);assert(ack.some(x=>x.ids.includes(autoId)));
  await page.evaluate(()=>{clearTutorialUi();showGiftBox();});await page.locator('#giftHistoryTab').click();assert(await page.locator(`[data-gift-detail="developer:${autoId}"]`).isVisible());
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);await context.close();
 }
 console.log('PASS personal gift browser: 412/360 portrait feedback->BOX, text safety, tutorial gate, atomic save rollback, reload, lost ACK retry, no duplicate coins.');
}finally{await browser?.close();server.kill();}
