import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';

const origin='http://127.0.0.1:4275';
const server=spawn(process.execPath,['scripts/dev-server.mjs','--host','127.0.0.1','--port','4275'],{stdio:['ignore','pipe','inherit']});
const evidence='artifacts/save-failure-ui/app-resource-bar';
const amounts=[[9999,'9,999'],[50000,'50,000'],[99999,'99,999'],[123456,'12万'],[1234567,'123万']];
const screens=['home','growthHub','moreMenu','partySet','shop','battleChoices'];
let browser;
try {
  await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);});
  browser=await chromium.launch({headless:true});
  fs.mkdirSync(evidence,{recursive:true});
  for(const width of [360,384,412]){
    const page=await browser.newPage({viewport:{width,height:820},hasTouch:true,reducedMotion:'reduce',timezoneId:'Asia/Tokyo'});
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await page.goto(origin+'/?legacy=1',{waitUntil:'networkidle'});
    await page.locator('#titleScreen').dblclick();
    await page.locator('#titleScreen').waitFor({state:'detached'});
    await page.evaluate(()=>{
      clearTutorialUi();save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});
      Object.keys(save.progress.tutorial.guides).forEach(id=>{save.progress.tutorial.guides[id]=true;});
      save.contractor.pendingRankUps=[];clearTimeout(contractorRankUpTimer);
      document.getElementById('contractorRankUpOverlay').classList.add('hidden');
      const member=addInstance('aquaron',5);save.party=[member.uid];
      save.gBless={...normalizeGBless(null),week:100,reserve:0};
    });
    for(const screen of screens){
      await page.evaluate(screen=>{show(screen);if(screen==='battleChoices')showWorldMapOverview();},screen);
      assert(await page.locator('#'+screen+'.active').isVisible());
      assert(await page.locator('#gBlessChip').isVisible());
      for(const [coins,expected] of amounts){
        const actual=await page.evaluate(({coins,screen})=>{
          save.coins=coins;updateAppResourceBar();
          const coin=document.getElementById('appCoinView'),bless=document.getElementById('gBlessChipText');
          const resource=coin.closest('.app-resource'),chip=bless.closest('button'),rank=document.querySelector('.app-topbar .contractor-rank');
          const cleanText=el=>{
            const range=document.createRange();range.selectNodeContents(el);
            const line=[...range.getClientRects()].filter(r=>r.width&&r.height);
            const box=el.getBoundingClientRect();
            return {
              ok:line.length===1&&line[0].left>=box.left-1&&line[0].right<=box.right+1&&el.scrollWidth<=el.clientWidth+1,
              lines:line.map(rect=>Math.round(rect.width*100)/100),
              width:Math.round(box.width*100)/100,scroll:el.scrollWidth,client:el.clientWidth
            };
          };
          const list=screen==='battleChoices'?document.querySelector('.wm-list-toggle')?.getBoundingClientRect():null;
          const [r,g,c]=[rank,chip,resource].map(el=>el.getBoundingClientRect());
          const boxes=Object.fromEntries([['rank',r],['bless',g],['coin',c],...(list?[['mapList',list]]:[])].map(([name,box])=>[name,[box.left,box.top,box.right,box.bottom].map(v=>Math.round(v*100)/100)]));
          const separated=(a,b)=>a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1;
          return {
            coin:coin.textContent,full:coin.title,accessible:resource.getAttribute('aria-label'),
            bless:bless.textContent,coinFit:cleanText(coin),blessFit:cleanText(bless),
            boxes,noOverlap:separated(r,g)&&separated(g,c)&&separated(r,c)&&[r,g,c].every(box=>box.left>=0&&box.right<=innerWidth+1&&(!list||separated(box,list)))
          };
        },{coins,screen});
        const full=coins.toLocaleString('ja-JP');
        const {coinFit,blessFit,boxes,noOverlap,...value}=actual;
        const label=`${width}px ${screen} ${coins}`;
        assert(noOverlap,`${label} rank and resource positioning: ${JSON.stringify(boxes)}`);
        assert.deepEqual(value,{coin:expected,full,accessible:'所持コイン '+full,bless:'G-BLESS 100'},label);
        assert(coinFit.ok,`${label} coin fit: ${JSON.stringify(coinFit)}`);
        assert(blessFit.ok,`${label} G-BLESS fit: ${JSON.stringify(blessFit)}`);
        if(width===360&&coins===99999)await page.screenshot({path:`${evidence}/${screen}-360.png`,animations:'disabled'});
      }
    }
    await page.close();
  }
  console.log('PASS all 90 resource bar conditions in 360/384/412px: six screens, five balances, exact accessible amount and one-line G-BLESS.');
}finally{await browser?.close();server.kill();}
