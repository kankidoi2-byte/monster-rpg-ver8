import {enterTitle} from './prologue-e2e/evidence.mjs';
// Usage: node scripts/test-pwa-browser.mjs /absolute/path/to/assembled-site
// Isolated origin and synthetic profile. Network loss also stops responses to the worker itself.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {chromium} from 'playwright';
const root=fs.realpathSync(process.argv[2]),scope='/monster-rpg-ver8/';
const inventory=JSON.parse(fs.readFileSync(path.join(root,'pwa-assets.js'),'utf8').slice('self.PWA_ASSETS='.length).trim().slice(0,-1));
const gameName='フールズコード',manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.webmanifest'),'utf8'));
assert.equal(manifest.name,gameName);
assert.equal(manifest.short_name,gameName);
assert(fs.readFileSync(path.join(root,'url-transfer.html'),'utf8').includes(`<title>${gameName} お引っ越し</title>`));
for(const {src} of manifest.icons)assert(inventory.rows.some(r=>r.p===src&&!r.lazy),src+' in initial cache');
const movie=inventory.rows.find(x=>x.p.endsWith('.webm')&&x.p.includes('galdra')).p;
const renamed=movie.replace('galdra_', 'renamed_galdra_');
// Count requests at the origin: page events alone miss worker installation.
const soundRequests=[];
const sounds=JSON.parse(fs.readFileSync(path.join(root,'sound-manifest.json'),'utf8'));
const isSound=name=>name==='sound-manifest.json'||name.startsWith('audio/');
for(const file of ['sound-manifest.json',...Object.values(sounds.bgm).map(s=>s.file),...Object.values(sounds.se).map(s=>s.file)]){
  assert(inventory.rows.some(r=>r.p===file&&r.lazy),file+' must stay available for on-demand and offline downloads');
}
let online=true,revision=0;
const inventoryRequests=[0,0,0,0];
const mime={js:'text/javascript',json:'application/json',webmanifest:'application/manifest+json',html:'text/html',css:'text/css',m4a:'audio/mp4',mp3:'audio/mpeg',wav:'audio/wav',webm:'video/webm',mp4:'video/mp4',svg:'image/svg+xml',woff2:'font/woff2',webp:'image/webp',png:'image/png'};
const server=http.createServer((q,r)=>{
  const p=decodeURIComponent(new URL(q.url,'http://local').pathname);
  if(!online||!p.startsWith(scope)){r.writeHead(503).end();return;}
  const name=p.slice(scope.length).replace(/\/$/,'/index.html')||'index.html',file=path.resolve(root,name);
  if(isSound(name))soundRequests.push(name);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){r.writeHead(404).end();return;}
  r.setHeader('Content-Type',mime[file.split('.').at(-1)]||'application/octet-stream');r.setHeader('Cache-Control','no-store');
  // Each simulated release really changes its HTML bytes. A correct restart
  // can go straight to the new worker or activate and reload once.
  if(revision&&(name==='index.html'||name==='pwa-assets.js')){
    const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace('</head>','<meta name="fixture-release" content="'+revision+'"></head>');
    if(name==='index.html'){r.end(html);return;}
    inventoryRequests[revision]++;
    const n=Buffer.byteLength(html),h=createHash('sha256').update(html).digest('hex'),delta=n-inventory.rows.find(row=>row.p==='index.html').n;
    r.end('self.PWA_ASSETS='+JSON.stringify({...inventory,initial:inventory.initial+delta,total:inventory.total+delta,version:'fixture-'+revision,
      rows:inventory.rows.map(row=>row.p==='index.html'?{...row,n,h}:row.p===movie?{...row,p:renamed}:row)})+';');return;
  }
  fs.createReadStream(file).on('error',()=>r.destroy()).pipe(r);
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port;
// Use a new, automatically removed on-disk profile for each run. During
// installation the full media cache and both shell versions coexist.
let ctx;try{
 ctx=await chromium.launchPersistentContext('',{
   executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,
   args:['--autoplay-policy=no-user-gesture-required'],viewport:{width:412,height:915},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
 const page=ctx.pages()[0]??await ctx.newPage();page.setDefaultTimeout(12000);
 const feedback=new Set(),seen=[],acks=new Set();let loseReply=true;
 await ctx.route('**/*',async r=>{
   const u=new URL(r.request().url());if(u.origin===origin)return r.continue();
   if(!online||u.origin!=='https://fools-code.pages.dev'||!u.pathname.startsWith('/api/'))return r.abort();
   if(u.pathname==='/api/feedback'){const b=r.request().postDataJSON();seen.push(b.id);feedback.add(b.id);
     if(loseReply){loseReply=false;return r.abort();}return r.fulfill({json:{accepted:1}});}
   if(u.pathname.endsWith('/claimed')){acks.add(r.request().postDataJSON().requestId);return r.fulfill({json:{ok:true}});}
   return r.fulfill({json:u.pathname.endsWith('/pending')?{gifts:[]}:{accepted:1}});
 });
 // Chromium versions differ on whether Playwright's request emulation also
 // updates the DOM network signal after navigation. Drive the native signal
 // explicitly, while the independent HTTP server still rejects every offline GET.
 const cdp=await ctx.newCDPSession(page);
 const signal=async flag=>{await cdp.send('Network.overrideNetworkState',{offline:flag,latency:0,downloadThroughput:-1,uploadThroughput:-1});};
 const off=async flag=>{online=!flag;await ctx.setOffline(flag);await signal(flag);};
 page.on('domcontentloaded',()=>{void signal(!online).catch(()=>{});});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 page.on('dialog',d=>d.accept());
 const enter=async()=>{await enterTitle(page);};
 const checkControl=()=>page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:120000});
 await page.goto(origin+scope);await checkControl();
 assert.equal(await page.evaluate(()=>GameAudio.debugState().unlocked),false);
 assert.deepEqual(soundRequests,[],'no manifest or audio from the page or worker before the first gesture');
 await page.locator('#titleScreen').tap({position:{x:12,y:12}});
 const deferred=new Set(JSON.parse(fs.readFileSync('scripts/sound-pack-04-assets.json','utf8')).map(asset=>asset.key));
 const activeSE=Object.entries(sounds.se).filter(([key])=>key!=='critical'&&!deferred.has(key)).map(([,s])=>s.file);
 await page.waitForFunction(count=>{
   const state=GameAudio.debugState();
   return state.currentTrack==='title'&&state.seBuffers.length===count;
 },activeSE.length,{timeout:60000});
 assert.deepEqual(soundRequests.slice().sort(),['sound-manifest.json',sounds.bgm.title.file,...activeSE].sort(),
   'first tap fetches only the manifest, title and active effects, once each');
 console.log('PASS no audio traffic before first input, then title and '+activeSE.length+' active effects');
 await off(true);await page.reload();
 await page.locator('#titleScreen').tap({position:{x:12,y:12}});
 await page.waitForFunction(()=>GameAudio.debugState().currentTrack==='title'&&GameAudio.debugState().seBuffers.includes('hit'),null,{timeout:60000});
 console.log('PASS cached title, manifest and hit effect decode offline');
 assert.equal(await page.title(),gameName);
 const logo=page.locator('.title-logo');
 assert.equal(await logo.getAttribute('alt'),gameName);
 await logo.evaluate(img=>img.decode());
 await page.locator('#titleScreen').tap();await page.locator('#titleScreen').waitFor({state:'detached'});
 await page.evaluate(()=>{
   clearTutorialUi();save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});for(const ep of prologuePart2Episodes())save.prologuePart2.episodes[ep.id]={completed:true};save.prologuePart2.completed=true;
   for(const k of Object.keys(save.progress.tutorial.guides))save.progress.tutorial.guides[k]=true;
   save.contractor.exp=CONTRACTOR_MAX_EXP;save.contractor.pendingRankUps=[];clearTimeout(contractorRankUpTimer);
   const unit=addInstance('voltax',90);save.party=[unit.uid];save.homeFavoriteId='voltax';save.coins=15000;
   if(!saveGame())throw Error('seed');show('home');
 });
 assert(await page.locator('#home.active').isVisible());console.log('PASS offline restart title/home');
 for(const weight of [400,700]){
   const name='css/fonts/KaiseiOpti-'+weight+'.woff2';
   assert(inventory.rows.some(r=>r.p===name&&!r.lazy),name+' in initial cache');
   assert(await page.evaluate(async weight=>{
     const faces=await document.fonts.load(weight+' 18px "Kaisei Opti"','勝負に勝った！ 123');
     return !navigator.onLine&&faces.some(f=>f.status==='loaded'&&f.weight===String(weight));
   },weight),'battle face available after offline restart '+weight);
 }
 console.log('PASS Kaisei Opti 400/700 loaded after offline restart');
 assert.deepEqual(await page.evaluate(()=>[navigator.onLine,save.prologuePart2.completed,document.querySelector('#homeDriftButton')?.classList.contains('is-offline')]),[false,true,true],'native offline signal, unlock and button styling');
 await page.locator('#homeDriftButton.is-offline').click();
 assert.equal(await page.locator('#uiNotice').innerText(),'通信できる場所で見られます');
 assert.equal(await page.evaluate(()=>save.driftRecord.used),0);
 await page.evaluate(()=>{show('diagnosticsScreen');});assert(await page.locator('#pwaUpdate').isDisabled());
 await page.evaluate(()=>show('audioSettings'));assert(await page.locator('#pwaDownload').isDisabled());
 const track='audio/bgm/bgm_battle_lake.m4a';
 assert.equal(await page.evaluate(async p=>(await fetch(p)).status,movie),503);
 assert.equal(await page.evaluate(async p=>(await fetch(p)).status,track),503);
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.evaluate(()=>{save.homeFavoriteId='galdra';if(!save.instances.some(i=>i.id==='galdra'))addInstance('galdra',1);show('home');renderHomeFavorite();});
 await page.waitForFunction(()=>{const r=waterHomeRecord;return r?.failed&&r.poster.complete&&r.poster.naturalWidth>0&&!r.art.classList.contains('is-playing');});
 await page.evaluate(async()=>{await GameAudio.setScene('battle:lake');if(GameAudio.debugState().currentTrack)throw Error('uncached BGM playing');});
 console.log('PASS unseen motion falls back to a decoded poster and missing BGM stays silent');
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.evaluate(()=>openMapStory('grassland_whose'));const story=page.locator('#mapStoryContent');
 for(const label of ['第1話を始める','会話スキップ','戦闘開始'])await story.getByRole('button',{name:label}).click();
 await page.locator('#battleSkillButton').click();await page.locator('#commands .skill-button').first().click();
 await page.getByRole('button',{name:'物語へ進む'}).click({timeout:30000});
 for(const label of ['会話スキップ','第1話を終える'])await story.getByRole('button',{name:label}).click();
 assert(await page.evaluate(()=>mapStoryState().episodes.gl_01.completed));console.log('PASS offline battle and story episode');
 const uid=await page.evaluate(()=>{const fast=addInstance('aquaron',13,needExp(13)-1,{evolutionOffset:-2});save.items.giga_data=2;if(!saveGame())throw Error();show('party');return fast.uid;});
 await page.locator('[data-instance-uid="'+uid+'"]').click();await page.locator('#rosterSheetHost summary').click();await page.locator('#rosterSheetHost button').filter({hasText:'ギガデータ'}).click();
 await page.locator('#itemQuantityDialog [data-item-quantity-action="submit"]').click();await page.locator('#evoChoices button').filter({hasText:'ハイアクアロンに進化する'}).click();
 assert.equal(await page.evaluate(u=>getInstance(u).id,uid),'highaquaron');
 const snapshot=await page.evaluate(async()=>{
   show('shop');const before=save.items.potion||0;if(!buyItem('potion')||save.items.potion!==before+1)throw Error('purchase');
   const catalyst=addInstance('freigal',1),recipe=ALCHEMY_RECIPE_BY_ID.elixion_standard;
   selectedAlchemyRecipeId=recipe.recipeId;selectedAlchemyMaterialIds=recipe.materialChoices.map(c=>c.normal);selectedAlchemyMaterialCounts=[2,1,1,1];
   selectedAlchemyCatalystUid=catalyst.uid;selectedAlchemyCoinOptionId='low';selectedAlchemyMaterialIds.forEach(id=>save.items[id]=20);
   showAlchemy();const plan=alchemyPlan();if(validateAlchemyPlan(plan).length)throw Error(validateAlchemyPlan(plan));
   await executeAlchemyConfirmed();await new Promise((ok,no)=>{let n=0;const t=setInterval(()=>{if(!alchemyBusy){clearInterval(t);ok();}else if(++n>120){clearInterval(t);no(Error('alchemy timeout'));}},50);});if(getInstance(catalyst.uid)||!document.querySelector('#alchemyResult.active'))throw Error('alchemy');
   const g=commitCharacterGacha(1);if(!g.ok)throw Error(JSON.stringify(g));return [save.coins,save.items.potion,g.entries[0].instance.uid];
 });
 await page.reload();await enter();assert.deepEqual(await page.evaluate(([u,g])=>[getInstance(u).id,save.coins,save.items.potion,getInstance(g).uid],[uid,snapshot[2]]),['highaquaron',...snapshot]);
 console.log('PASS growth/evolution, shop, alchemy, contract, persisted after restart');
 await page.evaluate(()=>{clearTutorialUi();show('feedbackBox');});await page.locator('.kind[data-k="idea"]').click();await page.locator('#fb-body').fill('隔離したテストで送る十文字以上の意見');
 await page.locator('#fb-send').click();await page.getByRole('heading',{name:/お礼をプレゼントBOX/}).waitFor();
 const reward=await page.evaluate(()=>PersonalGifts.entries().find(g=>g.type==='auto'));
 assert(reward);assert(await page.evaluate(g=>claimGifts([g.key]),reward));assert.equal(await page.evaluate(()=>save.coins),snapshot[0]+500);
 await page.reload();await enter();assert.equal(await page.evaluate(()=>MonsterFeedback.pending()),1);assert.equal(seen.length,0);
 await off(false);await page.waitForFunction(()=>navigator.onLine);await page.evaluate(()=>MonsterFeedback.flush());await page.evaluate(()=>MonsterFeedback.flush());await page.evaluate(()=>PersonalGifts.sync());
 assert.equal(feedback.size,1);assert.equal(seen.length,2);assert.equal(seen[0],seen[1]);assert.equal(acks.size,1);
 assert.equal(await page.evaluate(()=>MonsterFeedback.pending()),0);assert.equal(await page.evaluate(()=>save.coins),snapshot[0]+500);console.log('PASS offline opinion/reward, lost response, stable UUID, one gift and ACK');
 for(const p of [movie,track]){assert.equal(await page.evaluate(async p=>(await fetch(p,{headers:{Range:'bytes=2-9'}})).status,p),206);}
 await off(true);
 for(const p of [movie,track]){
   const original=fs.readFileSync(path.join(root,p));
   for(const [range,start,end] of [['bytes=3-12',3,12],['bytes=-9',original.length-9,original.length-1],['bytes='+(original.length-7)+'-',original.length-7,original.length-1]]){
     const result=await page.evaluate(async([p,range])=>{const r=await fetch(p,{headers:{Range:range}});return [r.status,r.headers.get('Content-Range'),Array.from(new Uint8Array(await r.arrayBuffer()))];},[p,range]);
     assert.deepEqual(result,[206,'bytes '+start+'-'+end+'/'+original.length,[...original.subarray(start,end+1)]]);
   }
   assert.equal(await page.evaluate(async p=>(await fetch(p,{headers:{Range:'bytes=9999999999-'}})).status,p),416);
   const t=await page.evaluate(async p=>{const e=document.createElement(p.endsWith('.webm')?'video':'audio');e.muted=true;e.src=p;document.body.append(e);
     try{await e.play();await new Promise((ok,no)=>{const timer=setTimeout(()=>no(Error('seek timeout')),7000);e.onseeked=()=>{clearTimeout(timer);ok();};e.currentTime=e.duration*.55;});return [e.currentTime,e.duration];}finally{e.pause();e.remove();}},p);
   assert(t[0]>0&&t[0]<t[1]);
 }console.log('PASS cached WebM and M4A decoded, played and sought offline; exact 206/416 and suffix/open bytes');
 await off(false);await page.evaluate(()=>show('audioSettings'));await page.locator('#pwaDownload').click();await page.getByRole('button',{name:'中断',exact:true}).click();
 await page.getByRole('button',{name:'すべてダウンロード',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#pwaProgress').textContent==='保存済み',null,{timeout:120000});
 const second=await ctx.newPage();await second.goto(origin+scope+'english/');await second.waitForFunction(()=>!!navigator.serviceWorker.controller);
 revision++;await page.evaluate(async()=>{await (await navigator.serviceWorker.getRegistration()).update();});await page.evaluate(async()=>{
   const reg=await navigator.serviceWorker.getRegistration(),deadline=Date.now()+90000;
   while(!reg.waiting){if(Date.now()>deadline)throw Error('no fully installed waiting release');await new Promise(ok=>setTimeout(ok,80));}
 });
 assert(await page.locator('#audioSettings.active').isVisible());assert.equal(await page.locator('meta[name="fixture-release"]').count(),0);
 // A second in-scope client must delay activation. Closing it while the
 // first client remains at title should unlock the same pending release.
 assert.equal(await page.evaluate(async()=>{const reg=await navigator.serviceWorker.getRegistration(),channel=new MessageChannel();
   return new Promise(ok=>{channel.port1.onmessage=e=>{channel.port1.close();ok(e.data);};reg.waiting.postMessage({type:'activateAtTitle'},[channel.port2]);});
 }),false);
 await page.reload();await page.locator('#titleScreen').waitFor();
 await second.close();await page.locator('meta[name="fixture-release"][content="1"]').waitFor({state:'attached',timeout:120000});
 await checkControl();await page.locator('#titleScreen').waitFor();
 // A controller may already exist before the reloaded page's load handler has
 // registered its updatefound listener. Do not cut the network during registration.
 await page.waitForLoadState('load');
 await page.waitForFunction(()=>document.querySelector('#pwaSize')?.textContent.includes('MB') &&
   document.querySelector('#pwaDownload')?.disabled===false,null,{timeout:60000});
 // Finish any navigation-triggered check against the unchanged server.
 // No network toggle or revision change while Chromium still has an update in flight.
 const settled=async()=>{
   await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();});
   await page.waitForFunction(async()=>{
     const r=await navigator.serviceWorker.getRegistration();
     return r?.active?.state==='activated' && navigator.serviceWorker.controller===r.active &&
       !r.installing && !r.waiting && document.querySelector('meta[name="fixture-release"]')?.content==='1';
   });
 };
 await settled();
 await off(true);assert.equal(await page.evaluate(async p=>(await fetch(p,{headers:{Range:'bytes=1-1'}})).status,renamed),206);
 await off(false);
 await page.waitForFunction(()=>navigator.onLine && document.querySelector('#pwaUpdate')?.disabled===false);
 await settled();
 const lifecycle=[];
 cdp.on('ServiceWorker.workerErrorReported',({errorMessage:e})=>lifecycle.push([e.errorMessage,e.lineNumber]));
 await cdp.send('ServiceWorker.enable');
 ctx.on('requestfailed',req=>{
   if(req.url().startsWith(origin))lifecycle.push([req.url().slice(origin.length),req.failure()?.errorText]);
 });
 console.log('Before fixture 2',await page.evaluate(()=>navigator.storage.estimate()));
 const record=msg=>{if(msg.text().startsWith('PWA probe:'))lifecycle.push(msg.text());};
 page.on('console',record);
 await page.evaluate(async()=>{
   const r=await navigator.serviceWorker.getRegistration();
   r.addEventListener('updatefound',()=>{
     const worker=r.installing;
     if(worker)worker.addEventListener('statechange',()=>console.debug('PWA probe: '+worker.state));
   });
   navigator.serviceWorker.addEventListener('controllerchange',()=>console.debug('PWA probe: controllerchange'));
 });
 revision++;
 // Observe a real browser update. Only the game may activate the worker or reload.
 const secondRelease=page.locator('meta[name="fixture-release"][content="2"]');
 const deadline=Date.now()+120000;
 try{
   await page.evaluate(async()=>{await (await navigator.serviceWorker.getRegistration()).update();});
   assert(inventoryRequests[2]>0,'Browser did not check fixture 2');
   await secondRelease.waitFor({state:'attached',timeout:Math.max(1,deadline-Date.now())});
   await checkControl();
   await page.locator('#titleScreen').waitFor();
   await page.waitForFunction(async()=>{
     const r=await navigator.serviceWorker.getRegistration();
     return r?.active?.state==='activated' && r.active===navigator.serviceWorker.controller && !r.installing && !r.waiting;
   });
 }catch(err){
   console.log('Update diagnostics',inventoryRequests,lifecycle,await page.evaluate(async()=>{
     const r=await navigator.serviceWorker.getRegistration();
     return {storage:await navigator.storage.estimate(),online:navigator.onLine,active:r?.active?.state,waiting:r?.waiting?.state,
       installing:r?.installing?.state,title:document.body.classList.contains('title-mode'),
       control:!!navigator.serviceWorker.controller,shell:(await caches.keys()).filter(k=>k.includes('shell:'))};
   }).catch(()=>null),errors);
   throw err;
 }
 assert(await page.locator('#titleScreen').isVisible());
 assert.deepEqual((await page.evaluate(()=>caches.keys())).filter(k=>k.includes('shell:')).map(k=>k.split('shell:')[1]),['fixture-2']);
 console.log('PASS interrupted/resumed full download and delayed update outside title');
 // Also open a client AFTER the title requests activation, while the worker
 // is giving the outgoing release time to finish its navigation requests.
 const joining=await ctx.newPage();
 revision++;
 await page.evaluate(()=>{
   const send=ServiceWorker.prototype.postMessage;
   ServiceWorker.prototype.postMessage=function(...args){
     const value=send.apply(this,args);
     if(args[0]?.type==='activateAtTitle'){
       window.activationRequested=true;
       ServiceWorker.prototype.postMessage=send;
     }
     return value;
   };
   void navigator.serviceWorker.getRegistration().then(r=>r.update());
 });
 await page.waitForFunction(()=>window.activationRequested,null,{timeout:120000});
 await page.waitForTimeout(100);
 await joining.goto(origin+scope+'english/');
 await joining.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await page.waitForTimeout(1100);
 assert.equal(await page.locator('meta[name="fixture-release"]').getAttribute('content'),'2');
 assert(await page.evaluate(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting));
 await joining.close();
 await page.locator('meta[name="fixture-release"][content="3"]').waitFor({state:'attached',timeout:120000});
 assert(await page.locator('#titleScreen').isVisible());
 assert.deepEqual((await page.evaluate(()=>caches.keys())).filter(k=>k.includes('shell:')).map(k=>k.split('shell:')[1]),['fixture-3']);
 console.log('PASS title re-check protects a game opened during activation');
 assert.deepEqual(errors,[]);console.log('PASS',inventory.initial,inventory.total);
}finally{await ctx?.close();server.closeAllConnections();server.close();}
