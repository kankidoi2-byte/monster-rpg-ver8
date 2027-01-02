// npm run check:story-victory-pwa -- /path/to/assembled-main /path/to/assembled-candidate
// Build each tree with its own scripts/assemble-pwa-preview.mjs and the same
// deployment checkout. Serve the unmodified distributions at one loopback URL.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {chromium} from 'playwright';
import {enterTitle} from './prologue-e2e/evidence.mjs';

const sites=process.argv.slice(2).map(p=>fs.realpathSync(p));
assert.equal(sites.length,2,'expected assembled main and candidate directories');
const inventories=sites.map(site=>JSON.parse(fs.readFileSync(path.join(site,'pwa-assets.js'),'utf8').trim().slice('self.PWA_ASSETS='.length,-1)));
assert.notEqual(inventories[0].version,inventories[1].version);
const scope='/monster-rpg-ver8/',mime={html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',webmanifest:'application/manifest+json',woff2:'font/woff2',webp:'image/webp',png:'image/png',m4a:'audio/mp4',webm:'video/webm',mp4:'video/mp4'};
let offline=false,index=0,browser;
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(offline||!url.pathname.startsWith(scope)){res.writeHead(503).end();return;}
  const root=sites[index],file=path.resolve(root,decodeURIComponent(url.pathname.slice(scope.length))||'index.html');
  if(!file.startsWith(root+path.sep)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile()){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':mime[path.extname(file).slice(1)]||'application/octet-stream','Cache-Control':'no-store'});
  fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const origin='http://127.0.0.1:'+server.address().port;
// Reopen the same isolated profile after a real browser shutdown. No player
// profile is read, and the server rejects every request during offline checks.
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'mb-upgrade-'));
try{
  const errors=[];
  const open=async()=>{
    browser=await chromium.launchPersistentContext(profile,{
      executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,
      viewport:{width:412,height:915},isMobile:true,hasTouch:true,offline
    });
    await browser.route(url=>url.origin!==origin,r=>r.abort());
    const page=browser.pages()[0]||await browser.newPage();
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    page.on('dialog',d=>d.accept());
    const rank=page.locator('#contractorRankUpOverlay:not(.hidden)');
    await page.addLocatorHandler(rank,async()=>rank.locator('button').first().click());
    if(offline){
      const cdp=await browser.newCDPSession(page);
      // A fresh navigation can reset Chromium's native online signal. As in
      // test-pwa-browser, keep both the server and browser transport offline.
      const signal=()=>cdp.send('Network.overrideNetworkState',{offline:true,latency:0,downloadThroughput:-1,uploadThroughput:-1});
      await signal();
      page.on('domcontentloaded',()=>{void signal().catch(e=>errors.push(e.message));});
    }
    return page;
  };
  let page=await open();
  const enter=async()=>{
    await enterTitle(page);
  };
  const verify=async i=>{
    const hashes=Object.fromEntries(inventories[i].rows.map(r=>[r.p,r.h]));
    // Check every referenced script and stylesheet against the build, including
    // unchanged paths whose query string is discarded by the worker.
    const result=await page.evaluate(async hashes=>{
      const urls=[...document.querySelectorAll('script[src],link[rel=stylesheet]')].map(el=>el.src||el.href)
        .filter(u=>new URL(u).origin===location.origin);
      const mismatches=[];
      for(const u of urls){
        const p=new URL(u).pathname.slice(new URL('./',location.href).pathname.length);
        const res=await fetch(u);
        const bytes=await res.arrayBuffer();
        const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
        if(!res.ok||h!==hashes[p])mismatches.push(p);
      }
      return {count:urls.length,mismatches,story:typeof showStoryVictory,version:UPDATE_RELEASES.at(-1).version};
    },hashes);
    assert.deepEqual(result.mismatches,[]);assert(result.count>80);
    assert.equal(result.story,i?'function':'undefined');
    const expected=fs.readFileSync(path.join(sites[i],'index.html'),'utf8').match(/src="js\/update-releases\.js\?v=([^"]+)"/)[1];
    assert.equal(result.version,expected);
    console.log('Verified',inventories[i].version,result);
    return result.version;
  };
  const play=async()=>{
    await page.locator('#battleSkillButton').tap();
    await page.locator('#commands .skill-button').first().tap();
    await page.locator('#battleOutcome.is-victory').waitFor();
  };
  const snapshot=()=>page.evaluate(()=>[save.coins,save.gBless.reserve,save.history.wins,save.party,save.instances.map(x=>[x.uid,x.level,x.exp]),save.items.contract_scroll]);
  await page.goto(origin+scope);
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:120000});
  await enter();
  const stamp=await page.evaluate(()=>{
    clearTutorialUi();save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});
    for(const k of Object.keys(save.progress.tutorial.guides))save.progress.tutorial.guides[k]=true;
    const unit=addInstance('freigal',12);save.party=[unit.uid];save.equippedSkills[unit.uid]=['s110_001'];
    save.coins=12345;save.items.contract_scroll=7;
    if(!saveGame())throw Error('baseline save');
    show('home');startBattleFromParty();
    const req=createHuntRequest(MAPS[0],by('slime'),'normal',[],{allowOvertier:false});
    req.battleMode='single';beginChosenBattle(MAPS[0].id,'slime','normal',req);
    eHp=1;update();
    window.oldWorker=navigator.serviceWorker.controller;
    return performance.timeOrigin;
  });
  index=1;
  await page.evaluate(async()=>{await (await navigator.serviceWorker.getRegistration()).update();});
  await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting,null,{timeout:120000});
  assert.deepEqual(await page.evaluate(()=>[performance.timeOrigin,activeScreenId(),eHp,navigator.serviceWorker.controller===oldWorker]),[stamp,'battle',1,true]);
  await verify(0);
  await play();
  const saved=await snapshot();
  assert.equal(saved[2],1);assert(saved[0]>12345);
  assert.equal(await page.evaluate(()=>performance.timeOrigin),stamp);
  console.log('PASS T12 waiting worker, uninterrupted baseline skill and reward');
  page.on('load',()=>console.log('Navigation to title',page.url()));
  await page.waitForLoadState('networkidle');
  await page.locator('#battleOutcome.is-revealing').waitFor({state:'hidden'});
  await page.reload();
  // Activation can replace the document while Playwright is waiting.
  const nextScript=fs.readFileSync(path.join(sites[1],'index.html'),'utf8').match(/src="(js\/update-releases\.js\?v=[^"]+)"/)[1];
  const checkTitle=async()=>console.log('Title update',await page.evaluate(async()=>{
    const reg=await navigator.serviceWorker.getRegistration();
    return {title:!!document.querySelector('#titleScreen'),version:UPDATE_RELEASES.at(-1).version,
      waiting:reg?.waiting?.state,active:reg?.active?.state,keys:await caches.keys()};
  }).catch(()=>null));
  const timer=setInterval(checkTitle,10000);
  try{await page.locator('script[src="'+nextScript+'"]').waitFor({state:'attached',timeout:120000});}
  finally{clearInterval(timer);}
  await page.waitForLoadState('load');
  await page.locator('#titleScreen').waitFor();
  assert(await page.evaluate(()=>!!navigator.serviceWorker.controller));
  const version=await verify(1);
  assert.deepEqual(await page.evaluate(async()=>(await caches.keys()).filter(k=>k.includes('shell:')).map(k=>k.split('shell:')[1])),[inventories[1].version]);
  await enter();assert.deepEqual(await snapshot(),saved);
  console.log('PASS T13 title activation, single release, profile preserved');
  const claim=await page.evaluate(async v=>{
    clearTutorialUi();
    const key='update:'+v,count=()=>pendingGifts().filter(g=>g.key===key).length;
    const before=count();
    const ok=await claimGifts([key]);
    const duplicate=commitGiftClaim([key],saveTransactionIdentity(),save);
    return [before,!!ok,count(),duplicate.ok];
  },version);
  assert.deepEqual(claim,[1,true,0,false]);
  const expected=structuredClone(saved);expected[0]+=100;expected[1]+=10;
  assert.deepEqual(await snapshot(),expected);
  offline=true;
  await browser.close();
  page=await open();
  await page.goto(origin+scope);
  await page.waitForFunction(()=>!navigator.onLine && !!navigator.serviceWorker.controller);
  await enter();
  assert.deepEqual(await snapshot(),expected);
  assert(!await page.evaluate(v=>save.updateRewards.pending.includes(v),version));
  console.log('PASS T23 one claim, +100 coins +10 reserve, no redelivery');
  await verify(1);
  await page.evaluate(()=>{
    clearTutorialUi();openMapStory('grassland_whose');startMapStoryEpisode('gl_01');launchMapStoryBattle('gl_01');
    eHp=1;update();
    window.sounds=0;const audio=GameAudio;
    window.GameAudio={...audio,endBattle(kind){if(kind==='victory')window.sounds++;return audio.endBattle(kind);}};
  });
  assert.equal(await page.evaluate(()=>navigator.onLine),false,'offline before story battle');
  for(const weight of [400,700]){
    const name='css/fonts/KaiseiOpti-'+weight+'.woff2';
    assert(inventories[1].rows.some(r=>r.p===name&&!r.lazy),name+' in initial cache');
    const faces=await page.evaluate(async weight=>{
      const loaded=await document.fonts.load(weight+' 18px "Kaisei Opti"','物語へ進む 123');
      return loaded.map(f=>[f.weight,f.status]);
    },weight);
    assert(faces.some(([w,status])=>w===String(weight)&&status==='loaded'),name+' offline: '+JSON.stringify(faces));
    assert.equal(await page.evaluate(()=>navigator.onLine),false,'offline after loading '+name);
  }
  await play();
  const button=page.getByRole('button',{name:'物語へ進む',exact:true});
  assert(await button.isVisible());
  assert.deepEqual(await page.evaluate(()=>[window.sounds,JSON.parse(safeStorageGet(SAVE_KEY)).mapStories.grassland_whose.resume.phase]),[1,'post']);
  if(process.env.STORY_TEMPO_EVIDENCE){
    fs.mkdirSync(process.env.STORY_TEMPO_EVIDENCE,{recursive:true});
    await page.locator('#battleOutcome.is-revealing').waitFor({state:'hidden'});
    await page.screenshot({path:path.join(process.env.STORY_TEMPO_EVIDENCE,'offline.png')});
  }
  const earned=await snapshot();
  await button.tap();assert(await page.locator('#mapStory.active').isVisible());
  await browser.close();
  page=await open();
  await page.goto(origin+scope);
  await page.waitForFunction(()=>!navigator.onLine && !!navigator.serviceWorker.controller);
  await enter();
  assert.deepEqual(await snapshot(),earned);
  await verify(1);
  assert.deepEqual(await page.evaluate(()=>[navigator.onLine,mapStoryState().resume.phase,mapStoryProgress('gl_01').victoryCount]),[false,'post',1]);
  assert.deepEqual(errors,[]);
  console.log('PASS T14 two offline browser restarts, both weights, real skill, story result and resume');
}finally{
  await browser?.close();server.closeAllConnections();server.close();
  fs.rmSync(profile,{recursive:true,force:true});
}
