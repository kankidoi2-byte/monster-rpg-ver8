// Usage: node scripts/test-pwa-update-title-browser.mjs /absolute/path/to/assembled-site
// (assemble it as in docs/offline-pwa.md). Isolated origin; external requests are fulfilled locally.
// 1. The diagnostics "最新の状態へ更新" button reports its result.
// 2. Right after a restart with a waiting release, quick taps never hold the title for long.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {chromium} from 'playwright';
const root=fs.realpathSync(process.argv[2]),scope='/monster-rpg-ver8/';
const inventory=JSON.parse(fs.readFileSync(path.join(root,'pwa-assets.js'),'utf8').slice('self.PWA_ASSETS='.length).trim().slice(0,-1));
let revision=0;
const mime={js:'text/javascript',json:'application/json',webmanifest:'application/manifest+json',html:'text/html',css:'text/css',m4a:'audio/mp4',mp3:'audio/mpeg',wav:'audio/wav',webm:'video/webm',mp4:'video/mp4',svg:'image/svg+xml',png:'image/png',webp:'image/webp',jpg:'image/jpeg',woff2:'font/woff2'};
const server=http.createServer((q,r)=>{
  const p=decodeURIComponent(new URL(q.url,'http://local').pathname);
  if(!p.startsWith(scope)){r.writeHead(503).end();return;}
  const name=p.slice(scope.length).replace(/\/$/,'/index.html')||'index.html',file=path.resolve(root,name);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){r.writeHead(404).end();return;}
  r.setHeader('Content-Type',mime[file.split('.').at(-1)]||'application/octet-stream');r.setHeader('Cache-Control','no-store');
  // Each simulated release changes the HTML bytes and its inventory row.
  if(revision&&(name==='index.html'||name==='pwa-assets.js')){
    const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace('</head>','<meta name="fixture-release" content="'+revision+'"></head>');
    if(name==='index.html'){r.end(html);return;}
    const n=Buffer.byteLength(html),h=createHash('sha256').update(html).digest('hex'),delta=n-inventory.rows.find(row=>row.p==='index.html').n;
    r.end('self.PWA_ASSETS='+JSON.stringify({...inventory,initial:inventory.initial+delta,total:inventory.total+delta,version:'fixture-'+revision,
      rows:inventory.rows.map(row=>row.p==='index.html'?{...row,n,h}:row)})+';');return;
  }
  fs.createReadStream(file).on('error',()=>r.destroy()).pipe(r);
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
  const ctx=await browser.newContext({viewport:{width:360,height:740},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.fulfill({json:{gifts:[]}}));
  const page=await ctx.newPage();page.setDefaultTimeout(15000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  const release=()=>page.evaluate(()=>document.querySelector('meta[name="fixture-release"]')?.content||'0');
  const status=()=>page.locator('#diagnosticsActionStatus').textContent();
  const enterGame=async()=>{
    await page.locator('#titleScreen').dblclick();await page.locator('#titleScreen').waitFor({state:'detached'});
    await page.evaluate(()=>{clearTutorialUi();save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});saveGame();show('home');});
  };
  const waitWaiting=()=>page.evaluate(async()=>{
    const reg=await navigator.serviceWorker.getRegistration(),deadline=Date.now()+90000;
    while(!reg.waiting){if(Date.now()>deadline)throw Error('no waiting release');await new Promise(ok=>setTimeout(ok,80));}
  });
  await page.goto(origin+scope);
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:120000});

  // 1. The update button outside the title reports its result.
  await enterGame();
  await page.evaluate(()=>show('diagnosticsScreen'));
  await page.locator('#pwaUpdate').click();
  await page.waitForFunction(()=>document.querySelector('#diagnosticsActionStatus').textContent==='最新です。');
  revision=1;
  await page.locator('#pwaUpdate').click();
  await page.waitForFunction(()=>document.querySelector('#diagnosticsActionStatus').textContent==='新しい版を取得しました。ゲームを閉じて開き直すと切り替わります。',null,{timeout:120000});
  assert.equal(await release(),'0','the running release stays until the game is opened again');
  await page.screenshot({path:'artifacts/pwa-update-button-360x740.png'}).catch(()=>{});
  console.log('PASS update button: "最新です。" and the new release message');

  // 2. Quick taps right after a restart while a release is waiting.
  await page.reload();
  await page.locator('#titleScreen').waitFor();
  await page.waitForTimeout(800);
  const started=Date.now();let outcome='';
  for(;;){
    const state=await page.evaluate(()=>({title:!!document.getElementById('titleScreen'),release:document.querySelector('meta[name="fixture-release"]')?.content||'0'})).catch(()=>null);
    if(state&&state.release==='1'){outcome='switched to the new release';break;}
    if(state&&!state.title){outcome='game started on the running release';break;}
    assert(Date.now()-started<7000,'the title held taps for more than 7 s');
    await page.locator('#titleScreen').tap({timeout:1000}).catch(()=>{});
    await page.waitForTimeout(250);
  }
  console.log(`PASS quick taps after a restart: ${outcome} in ${Date.now()-started} ms`);

  assert.deepEqual(errors,[]);
}finally{await browser?.close();server.closeAllConnections();server.close();}
