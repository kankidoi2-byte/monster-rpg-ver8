// Puppet idle motion in real battles and on the home screen. Real Chromium, software WebGL.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const evidence=path.resolve(process.env.IDLE_PUPPET_EVIDENCE||'artifacts/idle-puppet');fs.mkdirSync(evidence,{recursive:true});
const server=spawn(process.execPath,['scripts/dev-server.mjs','--host','127.0.0.1','--port','4361'],{stdio:['ignore','pipe','inherit']});
let browser;const checks=[];
const pass=text=>{checks.push(text);console.log('ok '+text);};
try{
 await new Promise((ok,fail)=>{server.stdout.once('data',ok);server.once('error',fail);server.once('exit',code=>fail(new Error('Development server exited: '+code)));});
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const open=async({webgl=true,...options}={})=>{
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,...options});
  page.errors=[];page.on('pageerror',e=>page.errors.push(e.message));page.on('console',m=>{if(/active WebGL contexts|INVALID_|Shader/i.test(m.text()))page.errors.push(m.text());});
  await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  await page.goto('http://127.0.0.1:4361/?legacy=1');await page.locator('#titleScreen').dblclick();await page.locator('#titleScreen').waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>idlePuppetSupported()),false,'WebGL drawn by the CPU keeps the video or still');
  // This browser draws on the CPU, so the test chooses the path itself.
  await page.evaluate(on=>{
   idlePuppetSupport=on;clearTutorialUi();save=initSave();completeTutorial();
   Object.keys(save.progress.tutorial.guides).forEach(key=>save.progress.tutorial.guides[key]=true);
   window.settle=()=>{save.contractor.pendingRankUps=[];clearTimeout(contractorRankUpTimer);document.getElementById('contractorRankUpOverlay').classList.add('hidden');};
   window.fight=(ally,enemies)=>{
    save.instances=[];save.party=[];for(const id of [ally,'aquaron','volteck'])save.party.push(addInstance(id,20).uid);settle();
    endPartyRecovery();prepareBattleParty();selectedMap=MAPS[0];enemy=by(enemies[0]);
    activeHuntRequest=createHuntRequest(selectedMap,enemy,'normal',[],{allowOvertier:false});activeHuntRequest.battleMode=enemies[1]?'three_way':'single';
    if(enemies[1])activeHuntRequest.secondEnemyId=enemies[1];
    beginChosenBattle(selectedMap.id,enemies[0],'normal',activeHuntRequest);show('battle');settle();
   };
   window.motions=()=>[...battleIdleRecords.values()].map(r=>({id:Object.keys(IDLE_PUPPET_DATA).find(id=>r.config.src===IDLE_PUPPET_DATA[id])||r.config.src,tag:r.video.tagName,playing:r.media.classList.contains('idle-playing'),paused:r.video.paused,still:getComputedStyle(r.img).visibility,failed:r.failed}));
  },webgl);
  return page;
 };
 const playing=(page,count)=>page.waitForFunction(n=>{const m=motions();return m.length===n&&m.every(r=>r.playing);},count,{timeout:20000});
 const page=await open(),ids=await page.evaluate(()=>Object.keys(IDLE_PUPPET_DATA));

 // Every unit, as ally and as enemy: it plays, covers the still exactly, is not blank and is never cut off at the canvas edge.
 for(const id of ids)for(const side of ['pVis','eVis']){
  await page.evaluate(({id,side})=>side==='pVis'?fight(id,['slime']):fight('slime',[id]),{id,side});await playing(page,2);
  const result=await page.evaluate(({id,side})=>{
   const r=[...battleIdleRecords.values()].find(r=>r.config.src===IDLE_PUPPET_DATA[id]),unit=IdlePuppet.stage.units.find(u=>u.canvas===r.video);
   const c=r.video.getBoundingClientRect(),i=r.img.getBoundingClientRect(),[x,y,w,h]=unit.data.art,k=c.width/unit.data.view[0],mirrored=/scaleX\(-1\)/.test(r.facing.style.transform);
   const left=mirrored?c.right-(x+w)*k:c.left+x*k,offset=Math.max(Math.abs(left-i.left),Math.abs(c.top+y*k-i.top),Math.abs(w*k-i.width),Math.abs(h*k-i.height));
   const g=unit.gl,W=g.drawingBufferWidth,H=g.drawingBufferHeight,all=new Uint8Array(W*H*4),row=new Uint8Array(W*4),column=new Uint8Array(H*4);
   let edge=0;const alpha=a=>{let m=0;for(let n=3;n<a.length;n+=4)m=Math.max(m,a[n]);return m;};
   unit.draw();g.readPixels(0,0,W,H,g.RGBA,g.UNSIGNED_BYTE,all);let filled=0;for(let n=3;n<all.length;n+=4)filled+=all[n]>128;
   for(let n=0;n<160;n++){
    unit.step(.25);unit.draw();
    for(const py of [0,H-1]){g.readPixels(0,py,W,1,g.RGBA,g.UNSIGNED_BYTE,row);edge=Math.max(edge,alpha(row));}
    for(const px of [0,W-1]){g.readPixels(px,0,1,H,g.RGBA,g.UNSIGNED_BYTE,column);edge=Math.max(edge,alpha(column));}
   }
   return {tag:r.video.tagName,still:getComputedStyle(r.img).visibility,offset,filled:filled/(W*H),edge,error:g.getError(),density:W/c.width};
  },{id,side});
  assert.equal(result.tag,'CANVAS',id);assert.equal(result.still,'hidden',id);assert(result.offset<.75,`${id} ${side}: covers the still (${result.offset}px)`);
  assert(result.filled>.1&&result.filled<.8,`${id}: drawn (${result.filled})`);assert(result.edge<24,`${id}: not cut off at the canvas edge (alpha ${result.edge})`);assert.equal(result.error,0,id);assert(result.density>1.9,`${id}: sharp`);
  await page.screenshot({path:`${evidence}/${id}-${side}.png`});
 }
 pass(`${ids.length} units as ally and enemy: play, cover the still, never cut off`);

 // Three at once, dialogs, party change, leaving.
 await page.evaluate(()=>fight('elna_beginner',['freigal','kimeragna']));await playing(page,3);
 assert.deepEqual(await page.evaluate(()=>motions().map(r=>r.id)),['elna_beginner','freigal','kimeragna']);assert.equal(await page.evaluate(()=>IdlePuppet.stage.units.length),3);
 await page.screenshot({path:`${evidence}/three-way.png`});
 const pose=()=>page.evaluate(()=>IdlePuppet.stage.units.map(u=>Array.from(u.pos.slice(0,40))));
 const before=await pose();await page.waitForTimeout(500);assert.notDeepEqual(await pose(),before,'keeps moving');
 await page.evaluate(()=>{document.getElementById('renewalSheet').showModal();syncBattleIdleMedia();});
 assert.deepEqual(await page.evaluate(()=>({m:motions().map(r=>[r.playing,r.paused,r.still]),n:IdlePuppet.stage.units.length})),{m:Array(3).fill([false,true,'visible']),n:0},'a dialog pauses every unit on its still');
 await page.evaluate(()=>{document.getElementById('renewalSheet').close();syncBattleIdleMedia();});await playing(page,3);
 for(let i=0;i<12;i++){await page.evaluate(i=>fight(['elna_middle','kimeragna'][i%2],['freigal','elna_beginner']),i);await playing(page,3);}
 await page.evaluate(()=>show('home'));await page.waitForTimeout(100);
 assert.deepEqual(await page.evaluate(()=>[document.querySelectorAll('#battle canvas').length,battleIdleRecords.size]),[0,0],'leaving the battle removes every canvas');
 pass('three at once, dialog pause, 12 battles in a row without leaking WebGL contexts');

 // The canvas keeps the promise contract of a video: pausing before the first frame cancels play() and nothing starts later.
 assert.deepEqual(await page.evaluate(async()=>{
  const c=IdlePuppet.element(),mine=()=>IdlePuppet.stage.units.filter(u=>u.canvas===c).length,play=()=>c.play().then(()=>'played',e=>e.name),later=()=>new Promise(r=>setTimeout(r,400));
  c.style.cssText='position:fixed;left:0;top:0;width:80px;height:80px';document.body.append(c);c.src=IDLE_PUPPET_DATA.freigal;
  const first=play();c.pause();const out=[await first];await later();out.push(mine(),c.paused);
  out.push(await play(),mine(),c.paused);c.pause();out.push(mine());
  const last=play();c.removeAttribute('src');c.load();out.push(await last);await later();out.push(mine(),c.paused);c.remove();return out;
 }),['AbortError',0,true,'played',1,false,0,'AbortError',0,true]);
 pass('play, pause and load behave like a video');

 // A skill moves the visible picture toward its target and puts it back. The hidden still alone moved before.
 const step=(source,target)=>page.evaluate(async([source,target])=>{
  const S=document.getElementById(source),T=document.getElementById(target),shown=e=>e.querySelector('.idle-playing .battle-idle-video')||e.querySelector('img'),mid=e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];};
  const a=shown(S);for(let stable=0,last='';stable<20;){await new Promise(requestAnimationFrame);const now=String([...mid(a),...mid(shown(T))]);stable=now===last?stable+1:0;last=now;}
  const from=mid(a),to=mid(shown(T)),length=Math.hypot(to[0]-from[0],to[1]-from[1]),styles=a.style.cssText;let done=false,most=0,side=0;
  const move=playBattleSkillMotion(source,target,skillToMove('s110_040')).then(()=>{done=true;});
  while(!done){await new Promise(requestAnimationFrame);const now=mid(a),d=[now[0]-from[0],now[1]-from[1]],forward=(d[0]*(to[0]-from[0])+d[1]*(to[1]-from[1]))/length;if(forward>most){most=forward;side=Math.sqrt(Math.max(0,d[0]**2+d[1]**2-forward**2));}}
  await move;const end=mid(a);return {tag:a.tagName,mirrored:/scaleX\(-1\)/.test(a.closest('.battle-facing').style.transform),most,side,back:Math.hypot(end[0]-from[0],end[1]-from[1]),restored:a.style.cssText===styles,effects:document.querySelectorAll('#battle .battle-arena>canvas').length};
 },[source,target]);
 const seen=new Set();
 for(const [ally,enemies] of [['freigal',['elna_beginner','slime']],['aquaron',['kimeragna','grassbeat']]]){
  await page.evaluate(([ally,enemies])=>fight(ally,enemies),[ally,enemies]);await playing(page,3);
  for(const [source,target] of [['pVis','enemy_bVis'],['enemy_aVis','pVis'],['enemy_bVis','pVis']]){
   const r=await step(source,target);seen.add(`${r.tag} ${r.mirrored}`);const label=`${ally} battle, ${source}: ${JSON.stringify(r)}`;
   assert(r.most>20,label);assert(r.side<r.most*.35,'straight toward the target, mirrored or not. '+label);assert(r.back<.5&&r.restored&&r.effects===0,'returns to its place. '+label);
  }
 }
 assert(['CANVAS true','CANVAS false','VIDEO true'].every(kind=>seen.has(kind)),[...seen].join());
 pass('skills step toward the target: puppet and video, mirrored and not');

 // Android may take the GPU context away. Rebuild once, then stay on the still.
 await page.evaluate(()=>fight('elna_beginner',['slime']));await playing(page,2);
 const lose=()=>page.evaluate(()=>{const r=[...battleIdleRecords.values()].find(r=>r.config.puppet);window.lostCanvas=r.video;IdlePuppet.stage.units.find(u=>u.canvas===r.video).gl.getExtension('WEBGL_lose_context').loseContext();});
 await lose();await page.waitForFunction(()=>{const r=[...battleIdleRecords.values()].find(r=>r.config.puppet);return r.video!==lostCanvas&&r.media.classList.contains('idle-playing');},null,{timeout:10000});
 await lose();await page.waitForFunction(()=>{const r=[...battleIdleRecords.values()].find(r=>r.config.puppet);return r.failed&&getComputedStyle(r.img).visibility==='visible'&&!r.media.classList.contains('idle-playing');});
 pass('lost GPU context: rebuilt once, then the still');

 // Home screen: same place as the still, hidden page, lost context, leaving.
 for(const id of ids){
  await page.evaluate(id=>{addInstance(id,5);settle();save.homeFavoriteId=id;show('home');renderHome();settle();},id);
  await page.waitForFunction(()=>waterHomeRecord?.art?.classList.contains('is-playing'),null,{timeout:10000});
  const offset=await page.evaluate(()=>{const {video:c,poster:p}=waterHomeRecord,unit=IdlePuppet.stage.units.find(u=>u.canvas===c),a=c.getBoundingClientRect(),b=p.getBoundingClientRect(),[x,y,w,h]=unit.data.art,k=a.width/unit.data.view[0];return Math.max(Math.abs(a.left+x*k-b.left),Math.abs(a.top+y*k-b.top),Math.abs(w*k-b.width),Math.abs(h*k-b.height));});
  assert(offset<.75,`${id} home (${offset}px)`);await page.screenshot({path:`${evidence}/${id}-home.png`});
 }
 const visibility=hidden=>page.evaluate(hidden=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});document.dispatchEvent(new Event('visibilitychange'));},hidden);
 await visibility(true);assert.deepEqual(await page.evaluate(()=>[waterHomeRecord.video.paused,waterHomeRecord.art.classList.contains('is-playing'),IdlePuppet.stage.units.length]),[true,false,0]);
 await visibility(false);await page.waitForFunction(()=>waterHomeRecord.art.classList.contains('is-playing'));
 // Leaving the page before the first frame must not count as a failure.
 await page.evaluate(()=>renderHome());await visibility(true);await visibility(false);await page.waitForFunction(()=>waterHomeRecord.art.classList.contains('is-playing'),null,{timeout:10000});
 await page.evaluate(()=>{window.lostCanvas=waterHomeRecord.video;IdlePuppet.stage.units[0].gl.getExtension('WEBGL_lose_context').loseContext();});
 await page.waitForFunction(()=>waterHomeRecord.video!==lostCanvas&&waterHomeRecord.art.classList.contains('is-playing'),null,{timeout:10000});
 await page.evaluate(()=>show('notices'));assert.equal(await page.evaluate(()=>IdlePuppet.stage.units.length),0,'leaving home stops the motion');
 pass('home: covers the still, pauses while hidden, recovers a lost GPU context');

 // Unit data that cannot be loaded leaves the still in place.
 assert.deepEqual(page.errors,[]);await page.close();
 const missing=await open();await missing.route('**/puppet/elna_middle_v*',r=>r.abort());await missing.evaluate(()=>fight('elna_middle',['slime']));
 await missing.waitForFunction(()=>motions().some(r=>r.id==='elna_middle'&&r.failed&&r.still==='visible'));assert.deepEqual(missing.errors,[]);await missing.close();
 // No WebGL: exactly the video and still that shipped before.
 const plain=await open({webgl:false});await plain.evaluate(()=>fight('elna_beginner',['freigal']));await plain.waitForFunction(()=>motions().length===1&&motions()[0].playing,null,{timeout:20000});
 assert.deepEqual(await plain.evaluate(()=>[motions()[0].tag,document.querySelectorAll('#battle canvas').length,battleDisplayMedia('elna_beginner')===BATTLE_STATIC_MEDIA.elna_beginner,battleDisplayMedia('freigal')===BATTLE_IDLE_MEDIA.freigal]),['VIDEO',0,true,true]);await plain.close();
 const reduced=await open({reducedMotion:'reduce'});await reduced.evaluate(()=>fight('elna_beginner',['kimeragna']));await reduced.waitForTimeout(800);
 assert(await reduced.evaluate(()=>motions().every(r=>!r.playing&&r.still==='visible')&&IdlePuppet.stage.units.length===0));await reduced.close();
 pass('missing data, no WebGL and reduced motion all keep a visible picture');
 console.log(`PASS puppet idle motion browser (${checks.length} groups)`);
}finally{await browser?.close();server.kill();}
