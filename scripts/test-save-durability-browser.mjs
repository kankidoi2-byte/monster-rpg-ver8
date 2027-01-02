// Real storage and navigation, isolated from all non-local origins.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';

const server=spawn(process.execPath,['scripts/dev-server.mjs','--port','0'],{stdio:['ignore','pipe','inherit']});
let browser;
try {
  const origin=await new Promise((ok,fail)=>{server.stdout.once('data',d=>ok('http://'+String(d).trim().split(' ').at(-1)));server.once('error',fail);});
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
  const errors=[];
  async function isolated(){
    const ctx=await browser.newContext({viewport:{width:360,height:740},hasTouch:true,timezoneId:'Asia/Tokyo',serviceWorkers:'block'});
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
    const p=await ctx.newPage();p.setDefaultTimeout(8000);
    await p.goto(origin+'/?legacy=1');return {ctx,p};
  }
  async function home(p,resumesStory=false){
    if(resumesStory)await p.evaluate(()=>{const original=show;show=function(id,...args){const r=original(id,...args);if(id==='home')window.qaHomeSeen=document.querySelector('#home').classList.contains('active');return r;};});
    const title=p.locator('#titleScreen');
    await title.tap();await title.tap();await title.waitFor({state:'detached'});if(resumesStory)await p.waitForFunction(()=>window.qaHomeSeen);else await p.locator('#home.active').waitFor({state:'attached'});
  }
  const primary=slot=>slot===1?'mb_v95c':'mb_v95c_profile2';
  const section=process.env.SAVE_DURABILITY_SECTION||'all';
  for(const slot of (['all','startup'].includes(section)?[1,2]:[])){
    const {ctx,p}=await isolated(),key=primary(slot),other=primary(3-slot);
    const fixtures=await p.evaluate(({slot,key,other})=>{
      save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});
      for(const [i,id] of ['freigal','aquaron','grassbeat'].entries())addInstance(id,10+i).uid='test-'+slot+'-'+i;
      save.party=save.instances.map(x=>x.uid);save.coins=slot===1?32109:87654;
      save.contractor.pendingRankUps=[];if(!saveGame())throw Error('fixture');
      const raw=localStorage.getItem(MonsterProfiles.key(SAVE_KEY));
      const change=(fn,rehash=true)=>{const s=JSON.parse(raw);fn(s);if(rehash)s.saveMeta.integrityHash=saveHash(s);return JSON.stringify(s);};
      sessionStorage.setItem('mb_profile_tab_v1',String(slot));
      const sentinel=change(s=>s.coins=777);
      localStorage.setItem(other,sentinel);localStorage.setItem(other+'_lastKnownGood',sentinel);
      return {raw,sentinel,badHash:change(s=>s.coins=9,false),v4:change(s=>{s.schemaVersion='4';s.progress.tutorial=tutorialSaveDefaults();s.progress.tutorial.status='in_progress';s.progress.tutorial.stepId='elna_contract_intro';}),v5:change(s=>s.schemaVersion='5'),invalid:change(s=>s.schemaVersion='x')};
    },{slot,key,other});
    const {raw,sentinel}=fixtures,coins=JSON.parse(raw).coins;
    const states=[
      ['missing',null,raw,'missing_primary'],['cancel','{broken',raw,'corrupt'],
      ['integrity',fixtures.badHash,raw,'integrity'],['unknown',fixtures.invalid,raw,'invalid_version'],
      ['both broken','{p','{b','corrupt'],['bad backup','{p',fixtures.badHash,'corrupt'],
      ['future',fixtures.v5,raw,'future'],['string 4',fixtures.v4,raw,null],
      ['accept corrupt','{broken',raw,null]
    ];
    let answer=false,questions=[];
    p.on('dialog',async d=>{if(d.type()==='confirm')questions.push(d.message());if(d.type()!=='confirm'||answer)await d.accept();else await d.dismiss();});
    const stored=()=>p.evaluate(k=>[localStorage.getItem(k),localStorage.getItem(k+'_lastKnownGood')],key);
    async function invariants(hold){
      const actual=await p.evaluate(({other})=>({hold:saveHoldState()?.reason??null,coins:save.coins,uids:save.party.slice(),step:save.progress.tutorial.stepId,
        other:[localStorage.getItem(other),localStorage.getItem(other+'_lastKnownGood')]}),{other});
      assert.equal(actual.hold,hold);assert.deepEqual(actual.other,[sentinel,sentinel]);return actual;
    }
    for(const [name,a,b,hold] of states){
      questions=[];answer=name==='accept corrupt';
      await p.evaluate(({a,b,key})=>{if(a===null)localStorage.removeItem(key);else localStorage.setItem(key,a);localStorage.setItem(key+'_lastKnownGood',b);},{a,b,key});
      for(let n=0;n<3;n++){
        await p.reload();const onTitle=await invariants(hold);
        if(hold){
          assert.deepEqual(await stored(),[a,b]);
          const layout=await p.evaluate(()=>({banner:saveHoldBanner.getBoundingClientRect().bottom,title:titleScreen.getBoundingClientRect().top}));
          assert(layout.title>=layout.banner-1,JSON.stringify(layout));
        }else{
          assert.equal(onTitle.coins,coins);assert.deepEqual(onTitle.uids,JSON.parse(raw).party);
          if(name==='string 4')assert.equal(onTitle.step,'elna_contract_intro');
        }
        await home(p,name==='string 4');await invariants(hold);
        if(!hold)continue;
        assert.deepEqual(await stored(),[a,b]);
        if(n===0&&name==='integrity'){
          await p.locator('#saveHoldBanner summary').tap();
          const ui=await p.evaluate(()=>{
            const banner=saveHoldBanner,box=banner.getBoundingClientRect(),bar=document.querySelector('.app-topbar').getBoundingClientRect();
            return {bottom:box.bottom,barTop:bar.top,align:getComputedStyle(banner.querySelector('p')).textAlign,
              buttons:[...banner.querySelectorAll('button:not([hidden])')].map(b=>{const r=b.getBoundingClientRect();return [r.left,r.right,r.height];})};
          });
          assert(ui.barTop>=ui.bottom-1,JSON.stringify(ui));assert.equal(ui.align,'left');
          assert(ui.buttons.length>=5&&ui.buttons.every(([l,r,h])=>l>=0&&r<=360&&h>=44),JSON.stringify(ui));
          for(const id of ['primary','backup']){const btn=p.locator('[data-hold-export="'+id+'"]');const wait=p.waitForEvent('download');await btn.tap();const stream=await (await wait).createReadStream();const chunks=[];for await(const c of stream)chunks.push(c);assert.equal(Buffer.concat(chunks).toString(),id==='primary'?a:b);}
          answer=true;
          const blocked=await p.evaluate(async raw=>{
            const persisted=saveGame(),draw=commitCharacterGacha(1),del=resetSave();
            await importSaveData({files:[{text:async()=>raw}],value:'test'});await restoreLastKnownGood();
            save.contractor.pendingRankUps=[{fromRank:1,toRank:2,unlockedTitleIds:[]}];presentNextContractorRankUp();
            return [persisted,draw.ok,document.querySelector('#contractorRankUpOverlay').classList.contains('hidden'),safeStorageSet(SAVE_BACKUP_KEY,'no'),safeStorageRemove(SAVE_KEY)];
          },raw);
          answer=false;
          assert.deepEqual(blocked,[false,false,true,false,false]);assert.deepEqual(await stored(),[a,b]);
        }
      }
      if(name==='both broken'||name==='bad backup'||name==='future')assert.equal(await p.locator('[data-hold-resume]').count(),0);
      if(name==='string 4')assert.deepEqual(questions,[]);
      if(['missing','cancel','integrity','unknown'].includes(name)){
        answer=true;const details=p.locator('#saveHoldBanner details');if(!await details.evaluate(el=>el.open))await details.locator('summary').tap();
        await Promise.all([p.waitForNavigation(),p.locator('[data-hold-resume="backup"]').tap()]);
        for(let n=0;n<3;n++){if(n)await p.reload();await home(p);const result=await invariants(null);assert.equal(result.coins,coins);assert.deepEqual(result.uids,JSON.parse(raw).party);}
        const archive=await p.evaluate(k=>JSON.parse(localStorage.getItem(k+'_heldOriginals_v1')).records.at(-1),key);
        assert.deepEqual([archive.primary,archive.backup],[a,b]);
      }
      console.log('PASS slot',slot,name);
    }
    // Switch from a held profile without flushing its read-only view.
    await p.evaluate(k=>localStorage.removeItem(k),key);const beforeSwitch=await stored();await p.reload();await home(p);
    await Promise.all([p.waitForNavigation(),p.evaluate(n=>MonsterProfiles.switchTo(n),3-slot)]);
    assert.equal(await p.evaluate(()=>save.coins),777);assert.deepEqual(await stored(),beforeSwitch);
    await ctx.close();
  }
  // Use the browser's actual localStorage quota. No error is manufactured.
  for(const shrink of (['all','storage'].includes(section)?[false,true]:[])){
    const {ctx,p}=await isolated();
    const result=await p.evaluate(shrink=>{
      save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});save.coins=100;if(!saveGame())throw Error('small generation');
      save.qaPadding='x'.repeat(50000);save.coins=200;if(!saveGame())throw Error('large generation');
      const key='test-fill';let lo=0,hi=8*1024*1024,quota=false;
      while(lo+1<hi){const mid=(lo+hi)>>>1;try{localStorage.setItem(key,'x'.repeat(mid));lo=mid;}catch(e){if(e.name!=='QuotaExceededError')throw e;quota=true;hi=mid;}}
      localStorage.setItem(key,'x'.repeat(lo-250));
      const native=Storage.prototype.setItem,trace=[];
      Storage.prototype.setItem=function(k,v){try{native.call(this,k,v);trace.push([k,'ok']);}catch(e){trace.push([k,e.name]);throw e;}};
      try{
        if(shrink)delete save.qaPadding;
        const success=commitSaveMutation(()=>save.coins+=100);
        refreshBackupGenerationStatus();
        return {quota,success,trace:trace.filter(([k])=>[SAVE_KEY,SAVE_BACKUP_KEY].includes(k)),
          main:JSON.parse(localStorage.getItem(SAVE_KEY)).coins,bak:JSON.parse(localStorage.getItem(SAVE_BACKUP_KEY)).coins,
          status:document.querySelector('#backupGenerationStatus').textContent};
      }finally{Storage.prototype.setItem=native;localStorage.removeItem(key);}
    },shrink);
    assert(result.quota&&result.success);assert.equal(result.main,300);assert.equal(result.bak,shrink?200:100);
    assert.deepEqual(result.trace.map(x=>x[1]),['QuotaExceededError','ok',shrink?'ok':'QuotaExceededError']);
    assert.match(result.status,shrink?/コイン 200/:/コイン 100.*容量不足/);
    console.log('PASS real quota',shrink?'space freed after primary write':'stale backup',result.trace);
    await ctx.close();
  }
  // Reload the real page immediately after the backup write, unwinding the
  // interrupted save stack. Capture the bytes before any new startup script runs.
  if(['all','storage'].includes(section)){
    const {ctx,p}=await isolated();
    await p.evaluate(()=>{save.progress.tutorial=tutorialSaveDefaults({legacy:true});save.coins=713;if(!saveGame())throw Error('baseline');});
    await p.addInitScript(()=>{window.interruptedBoot=['mb_v95c','mb_v95c_lastKnownGood'].map(k=>JSON.parse(localStorage.getItem(k)).coins);});
    await Promise.all([p.waitForNavigation(),p.evaluate(()=>{
      const original=safeStorageSet,interrupted=new Error('forced reload');
      safeStorageSet=(k,v)=>{
        const success=original(k,v);
        if(success&&k===SAVE_BACKUP_KEY){location.reload();throw interrupted;}
        return success;
      };
      save.coins=991;
      try{saveGame();throw Error('expected interruption');}catch(e){if(e!==interrupted)throw e;}
    })]);
    assert.deepEqual(await p.evaluate(()=>window.interruptedBoot),[713,713]);
    for(let i=0;i<3;i++){if(i)await p.reload();await home(p);assert.equal(await p.evaluate(()=>save.coins),713);}
    await ctx.close();console.log('PASS forced reload between backup and primary');
  }
  for(const total of (['all','roster'].includes(section)?[5000,10000]:[])){
    for(let trial=0;trial<2;trial++){
      const {ctx,p}=await isolated();await home(p,true);
      const times=await p.evaluate(async total=>{
        clearTutorialUi();save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});
        const base=addInstance('freigal',12);save.instances=Array.from({length:total},(_,i)=>({...base,id:i===0?'elna_beginner':i%2?'aquaron':'freigal',uid:'qa-'+i}));
        save.party=save.instances.slice(0,3).map(x=>x.uid);save.contractor.pendingRankUps=[];clearTimeout(contractorRankUpTimer);
        const results=[];
        for(const [screen,listId] of [['party','partyList'],['partySet','partySelectList']]){
          const start=performance.now();show(screen);await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));const ms=Math.round(performance.now()-start);
          const list=document.getElementById(listId),first=list.querySelectorAll('.roster-icon').length;
          list.querySelector('[data-roster-more]').scrollIntoView({block:'center'});
          const until=performance.now()+3000;while(list.querySelectorAll('.roster-icon').length===first&&performance.now()<until)await new Promise(ok=>setTimeout(ok,25));
          const chunk=[...list.querySelectorAll('.roster-icon')],uids=chunk.map(el=>el.dataset.instanceUid||el.dataset.partyUid);
          results.push({screen,ms,first,second:chunk.length,unique:new Set(uids).size,order:uids.every((v,i)=>!i||Number(v.slice(3))<Number(uids[i-1].slice(3)))});
        }
        return results;
      },total);
      for(const m of times){assert.equal(m.first,240);assert.equal(m.second,480);assert.equal(m.unique,480);assert(m.order);}
      console.log('PASS roster',total,trial+1,JSON.stringify(times));await ctx.close();
    }
  }
  assert.deepEqual(errors,[]);
} finally {await browser?.close();server.kill();}
