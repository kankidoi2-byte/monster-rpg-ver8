import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright';

const server=spawn(process.execPath,['scripts/dev-server.mjs','--port','0'],{stdio:['ignore','pipe','inherit']});
let browser;
try{
  const [ready]=await once(server.stdout,'data');
  const origin='http://'+String(ready).trim().split(' ').at(-1);
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
  for(const [width,height] of [[360,640],[412,915]])for(const slot of [1,2]){
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true});
    await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await context.addInitScript(slot=>{
      sessionStorage.setItem('mb_profile_tab_v1',String(slot));
      window.saveRows=(other=false)=>{
        const suffix=(other?3-slot:slot)===2?'_profile2':'';
        return ['','_lastKnownGood','_replacement_recovery_v1'].map(k=>localStorage.getItem('mb_v95c'+suffix+k));
      };
      window.writes=[];
      const set=Storage.prototype.setItem;
      Storage.prototype.setItem=function(k,v){window.writes.push(k);return set.call(this,k,v);};
    },slot);
    const page=await context.newPage();
    let accept=true;
    page.on('dialog',dialog=>accept?dialog.accept():dialog.dismiss());
    await page.goto(origin+'/?legacy=1');
    const rows=()=>page.evaluate(()=>saveRows());
    const fields=data=>[data.coins,data.instances.map(i=>i.uid).sort(),data.party,data.progress,data.giftClaimedIds];
    const state=async()=>fields(JSON.parse((await rows())[0]));
    const seed=await page.evaluate(slot=>{
      const other='mb_v95c'+(slot===1?'_profile2':'');
      for(const k of ['','_lastKnownGood','_replacement_recovery_v1'])localStorage.setItem(other+k,'other-slot-'+k);
      save.progress.tutorial=tutorialSaveDefaults({legacy:true});
      for(const k of Object.keys(save.progress.tutorial.guides))save.progress.tutorial.guides[k]=true;
      save.party=[addInstance('aquaron',4).uid];
      save.progress.storyFlags={auditA:true};save.giftClaimedIds=['gift-a'];save.coins=3000+slot;
      if(!saveGame())throw Error('A fixture');
      const a=JSON.parse(saveRows()[0]),b=structuredClone(a);
      b.coins=slot===1?1211:2345;b.instances[0].uid='incoming-unit';b.party=[b.instances[0].uid];
      b.progress.storyFlags={auditB:true};b.giftClaimedIds=['gift-b'];
      return {a,b,other:saveRows(true)};
    },slot);
    const unchangedOther=async()=>assert.deepEqual(await page.evaluate(()=>saveRows(true)),seed.other);
    const reloadAction=async action=>{
      await Promise.all([page.waitForEvent('domcontentloaded'),action()]);
      await page.waitForFunction(()=>typeof save!=='undefined'&&window.writes.includes(MonsterProfiles.key(SAVE_KEY)));
      await unchangedOther();
    };
    const loadFile=raw=>page.locator('#saveImportInput').setInputFiles({name:'slot.json',mimeType:'application/json',buffer:Buffer.from(raw)});
    const press=fn=>page.locator('button[onclick="'+fn+'()"]').evaluate(el=>el.click());
    const exported=async(fn)=>{
      const [download]=await Promise.all([page.waitForEvent('download'),fn()]);
      return readFile(await download.path(),'utf8');
    };
    // Identical save, no import history: never suggest an unavailable undo.
    await page.evaluate(()=>localStorage.setItem(MonsterProfiles.key(SAVE_BACKUP_KEY),saveRows()[0]));
    const untouched=await rows();
    await press('restoreLastKnownGood');
    assert.equal(await page.locator('#uiNotice').textContent(),'バックアップは現在のデータと同じです。');
    assert.deepEqual(await rows(),untouched);
    const original=await exported(()=>press('exportSaveData'));
    await reloadAction(()=>loadFile(original));assert.deepEqual(await state(),fields(seed.a));
    accept=false;
    const beforeCancel=await rows();
    await page.evaluate(()=>window.writes.length=0);
    await loadFile(JSON.stringify(seed.b));await page.waitForFunction(()=>!document.querySelector('#saveImportInput').value);
    await press('restoreLastKnownGood');await page.evaluate(()=>resetSave());
    assert.deepEqual(await rows(),beforeCancel);
    assert.deepEqual(await page.evaluate(()=>writes.filter(k=>k.startsWith('mb_v95c'))),[]);
    accept=true;
    for(const raw of ['{broken','{"schemaVersion":999}']){
      await loadFile(raw);await page.waitForFunction(()=>!document.querySelector('#saveImportInput').value);
      assert.match(await page.locator('#uiNotice').textContent(),/読み込めません/);
      assert.deepEqual(await rows(),beforeCancel);
    }
    await reloadAction(()=>loadFile(JSON.stringify(seed.b)));
    assert.equal(JSON.parse((await rows())[1]).coins,seed.a.coins);
    await page.evaluate(()=>{
      const key=MonsterProfiles.key(SAVE_KEY),set=Storage.prototype.setItem;
      Storage.prototype.setItem=function(k,v){
        if(k===key){Storage.prototype.setItem=set;throw new DOMException('test quota','QuotaExceededError');}
        return set.call(this,k,v);
      };
    });
    await press('acknowledgeReplacementRecovery');
    const exportLabel=await page.locator('button[onclick="exportReplacementRecovery()"]').textContent();
    assert((await page.locator('#uiNotice').textContent()).includes('「'+exportLabel+'」'));
    const beforeFail=await rows();await press('restoreLastKnownGood');
    await page.waitForFunction(()=>document.querySelector('#uiNotice')?.textContent.includes('保存'));
    assert.deepEqual(await rows(),beforeFail);await unchangedOther();
    await reloadAction(()=>press('restoreLastKnownGood'));assert.deepEqual(await state(),fields(seed.a));
    const historyFile=await exported(()=>page.locator('#exportPreviousReplacement').evaluate(el=>el.click()));
    assert.deepEqual(fields(JSON.parse(historyFile)),fields(seed.a));
    await reloadAction(()=>loadFile(historyFile));assert.deepEqual(await state(),fields(seed.a));
    await reloadAction(()=>loadFile(JSON.stringify(seed.b)));
    await page.evaluate(async()=>{
      prepareBattleParty();const request=createHuntRequest(MAPS.find(m=>m.id==='grassland'),by('slime'),'normal',[],{allowOvertier:false});
      request.battleMode='single';request.invasionEnemyId=null;request.secondEnemyId=null;
      beginChosenBattle('grassland','slime','normal',request);eHp=1;Math.random=()=>.5;await turn(-1);
      if(!battleRewardGranted)throw Error('victory not committed');
    });
    const played=await state();assert.notEqual(played[0],seed.b.coins);
    await reloadAction(()=>press('undoSaveReplacement'));assert.deepEqual(await state(),fields(seed.a));
    assert.match(await page.locator('#undoSaveReplacement').textContent(),/読込後の状態に戻す/);
    await reloadAction(()=>press('undoSaveReplacement'));assert.deepEqual(await state(),played);
    const record=JSON.parse((await rows())[2]);assert.equal(record.history.length,1);assert.equal(record.history[0].history,undefined);
    await page.evaluate(()=>{save.coins=1444;if(!saveGame())throw Error('first save');save.coins=1555;if(!saveGame())throw Error('second save');});
    await reloadAction(()=>press('restoreLastKnownGood'));assert.equal((await state())[0],1444);
    await page.evaluate(()=>{if(!saveGame())throw Error('save');});
    const same=await rows();await press('restoreLastKnownGood');
    assert.match(await page.locator('#uiNotice').textContent(),/現在のデータと同じ/);assert.deepEqual(await rows(),same);
    const undoText=await page.locator('#undoSaveReplacement').textContent();
    assert.match(undoText,/復旧前/);
    assert((await page.locator('#uiNotice').textContent()).includes(undoText));
    await reloadAction(()=>page.evaluate(()=>resetSave()));assert.match(await page.locator('#undoSaveReplacement').textContent(),/削除前/);
    await reloadAction(()=>press('undoSaveReplacement'));assert.equal((await state())[0],1444);
    await page.evaluate(()=>{safeStorageSet(SAVE_KEY,'{damaged');location.reload();});
    await page.waitForFunction(()=>typeof save!=='undefined'&&saveRecoveryReport.some(s=>s.includes('破損データをバックアップから復旧')));
    await unchangedOther();
    await context.close();console.log('PASS replacement and actual startup save',width,height,slot);
  }
}finally{await browser?.close();server.kill();}
