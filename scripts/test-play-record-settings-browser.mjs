import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright';

const server=spawn(process.execPath,['scripts/dev-server.mjs','--port','0'],{stdio:['ignore','pipe','inherit']});
let browser;
try{
  const [ready]=await once(server.stdout,'data');
  const origin='http://'+String(ready).trim().split(' ').at(-1);
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
  const context=await browser.newContext({viewport:{width:360,height:800},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const events=[],feedback=[],gifts=[];
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===origin)return route.continue();
    const data=route.request().postDataJSON();
    switch(url.pathname){
      case '/api/events':
        events.push(data);return route.fulfill({json:{accepted:1}});
      case '/api/feedback':{
        feedback.push(data);
        const gift={id:'pg-optional',profileId:data.profileId,feedbackId:data.id,type:'auto',title:'意見箱のお礼',
          letter:'ありがとうございます。',rewards:[{kind:'coins',amount:10}],createdAt:new Date().toISOString(),claimedAt:null};
        gifts.push(gift);return route.fulfill({json:{accepted:1,gift}});
      }
      case '/api/gifts/pending':return route.fulfill({json:{gifts:gifts.filter(g=>g.profileId===data.profileId)}});
      case '/api/gifts/claimed':return route.fulfill({json:{ok:true}});
      default:return route.abort();
    }
  });
  const page=await context.newPage();
  page.on('dialog',dialog=>dialog.accept());
  await page.goto(origin+'/?legacy=1');
  async function enterSettings(){
    await page.locator('#titleScreen').dblclick();
    await page.locator('#titleScreen').waitFor({state:'detached'});
    await page.evaluate(()=>{
      clearTutorialUi();clearTimeout(contractorRankUpTimer);
      document.getElementById('contractorRankUpOverlay').classList.add('hidden');
      save.progress.tutorial=tutorialSaveDefaults({legacy:true});
      for(const k of Object.keys(save.progress.tutorial.guides))save.progress.tutorial.guides[k]=true;
      show('moreMenu');
      // Showing a screen queues any pending Rank-up again. This check is about the settings screen.
      clearTimeout(contractorRankUpTimer);
    });
    await page.locator('button[onclick="show(\'audioSettings\')"]').click();
  }
  const setting=page.getByRole('checkbox',{name:'プレイ記録を送る'});
  const recordKey=()=>page.evaluate(()=>'mb_analytics_queue_'+MonsterProfiles.current().id);
  const queue=async()=>page.evaluate(key=>localStorage.getItem(key),await recordKey());
  await enterSettings();
  assert(events.length>0);const firstId=events[0].profileId;
  assert(await setting.isChecked());
  assert(await page.locator('#analyticsExplanation').evaluate(el=>{
    const range=document.createRange();range.selectNodeContents(el);
    return [...range.getClientRects()].every(r=>r.left>=0&&r.right<=innerWidth&&r.bottom<=el.getBoundingClientRect().bottom+1);
  }));
  assert(JSON.parse(await queue()).length>0);
  await setting.uncheck();const count=events.length;
  assert.equal(await queue(),null);
  await page.evaluate(()=>{
    show('party');show('battle');showBattleOutcome({kind:'retreat',title:'撤退'});hideBattleOutcome();show('feedbackBox');
  });
  await page.locator('.kind[data-k="idea"]').click();
  await page.locator('#fb-body').fill('設定の説明が読みやすくなりました。');
  await page.locator('#fb-send').click();
  await page.getByRole('button',{name:'プレゼントBOXへ'}).click();
  await page.locator('[data-gift-claim="developer:pg-optional"]').waitFor();
  const before=await page.evaluate(()=>save.coins);
  assert(await page.evaluate(()=>claimGifts(['developer:pg-optional'])));
  assert.equal(await page.evaluate(()=>save.coins),before+10);
  assert.equal(feedback[0].profileName,await page.evaluate(()=>MonsterProfiles.current().name));
  await page.clock.install();await page.clock.runFor(31000);
  assert.equal(events.length,count);assert.equal(await queue(),null);
  await page.reload();await enterSettings();assert.equal(await setting.isChecked(),false);
  const raw=await page.evaluate(()=>JSON.stringify({...save,coins:12345}));
  await Promise.all([page.waitForEvent('domcontentloaded'),page.locator('#saveImportInput').setInputFiles({
    name:'import.json',mimeType:'application/json',buffer:Buffer.from(raw)
  })]);
  await enterSettings();assert.equal(await page.evaluate(()=>save.coins),12345);
  assert.equal(await setting.isChecked(),false);assert.equal(events.length,count);
  async function switchSlot(n){
    await Promise.all([page.waitForEvent('domcontentloaded'),page.evaluate(slot=>MonsterProfiles.switchTo(slot),n)]);
    await enterSettings();
  }
  await switchSlot(2);assert(await setting.isChecked());
  assert(events.some(e=>e.profileId!==firstId));
  await switchSlot(1);assert.equal(await setting.isChecked(),false);assert.equal(await queue(),null);
  assert.equal(events.filter(e=>e.profileId===firstId).length,count);
  await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname==='/api/events'),setting.check()]);
  const resumed=events.filter(e=>e.profileId===firstId).slice(count);
  assert.deepEqual(resumed.flatMap(e=>e.events.map(row=>row.type)),['session_start']);
  assert(events.every(e=>!Object.hasOwn(e,'name')&&!Object.hasOwn(e,'profileName')));
  console.log('PASS 360px: default unnamed events, OFF queue cleared, screen/battle/31 s silent, feedback and gift, reload/import, both slots, clean restart.');
}finally{await browser?.close();server.kill();}
