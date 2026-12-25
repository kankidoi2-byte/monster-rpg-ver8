// Startup recovery hold: a missing, corrupt or inconsistent primary never overwrites
// the last good generation without an explicit choice, in both profile slots.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';

const source=name=>fs.readFileSync(new URL(`../js/${name}.js`,import.meta.url),'utf8');
const startupSave=source('init').split('\n').find(line=>line.trim()==='saveStartupState();');
const primary=slot=>slot===1?'mb_v95c':'mb_v95c_profile2';
const backup=slot=>`${primary(slot)}_lastKnownGood`;
const held=slot=>`${primary(slot)}_heldOriginals_v1`;
const results=[];

function boot({slot=1,store,answers=[]}){
  const writes=[],alerts=[],downloads=[],confirms=[];let reloads=0;
  const context=vm.createContext({console,crypto:webcrypto,Date,JSON,Math,structuredClone,
    localStorage:{getItem:key=>store.get(key)??null,setItem(key,value){writes.push(key);store.set(key,String(value));},removeItem(key){writes.push(key);store.delete(key);}},
    sessionStorage:{getItem:()=>String(slot),setItem(){}},
    alert:message=>alerts.push(message),confirm:message=>{confirms.push(message);return answers.length?answers.shift():false;},location:{reload:()=>reloads++},
    document:{getElementById:()=>null,querySelector:()=>null},addEventListener(){}});
  const run=code=>vm.runInContext(code,context);
  for(const file of ['data','core','profiles'])run(source(file));
  run(source('save'));
  context.captureDownload=(filename,text)=>downloads.push({filename,text});
  run('downloadTextFile=captureDownload');
  return {run,store,writes,alerts,downloads,confirms,reloads:()=>reloads};
}
// A healthy save written by the real saveGame, with identifiable individuals.
function healthy(coins,prefix,{inProgress=false}={}){
  const store=new Map();const h=boot({store});
  h.run(`save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:${!inProgress}});
    ${inProgress?"save.progress.tutorial.status='in_progress';save.progress.tutorial.stepId='elna_contract_intro';":''}
    ['freigal','aquaron','grassbeat'].forEach((id,i)=>{const ins=addInstance(id,11+i);ins.uid='${prefix}'+i;});
    save.party=save.instances.map(i=>i.uid);save.coins=${coins};saveGame();`);
  return {raw:store.get('mb_v95c'),hash:payload=>h.run(`saveHash(${JSON.stringify(payload)})`)};
}
const A=healthy(32109,'QA-'),B=healthy(87654,'QB-'),P=healthy(32109,'QA-',{inProgress:true});
const fields=h=>h.run('JSON.stringify([save.coins,save.instances.map(i=>i.uid),save.party,save.progress.tutorial.stepId])');
const expectFields=(raw)=>{const d=JSON.parse(raw);return JSON.stringify([d.coins,d.instances.map(i=>i.uid),d.party,d.progress.tutorial.stepId]);};
const mutate=(base,fn,rehash=false)=>{const d=JSON.parse(base.raw);fn(d);if(rehash)d.saveMeta.integrityHash=base.hash(d);return JSON.stringify(d);};

for(const slot of [1,2]){
  const otherSlot=slot===1?2:1,good=slot===1?A:B;
  const seed=(p,b)=>{const store=new Map([[primary(otherSlot),A.raw]]);if(p!==null)store.set(primary(slot),p);if(b!==null)store.set(backup(slot),b);return store;};
  const otherUntouched=h=>assert.equal(h.store.get(primary(otherSlot)),A.raw);
  // Restart twice after each decision: the result must survive later startup saves.
  const restart=(store,answers=[])=>{let h=boot({slot,store,answers:[...answers]});h.run(startupSave);h=boot({slot,store,answers:[...answers]});h.run(startupSave);return h;};

  // ① Missing primary, lone backup: resume from it; decline keeps it untouched.
  {
    let store=seed(null,good.raw),h=boot({slot,store,answers:[true]});assert.equal(h.run(startupSave),false);assert.equal(store.has(primary(slot)),false);assert.equal(h.run("resumeFromSaveHold('backup')"),true);
    assert.equal(fields(h),expectFields(good.raw));h=restart(store);assert.equal(fields(h),expectFields(good.raw));
    assert.equal(JSON.parse(store.get(primary(slot))).coins,JSON.parse(good.raw).coins);otherUntouched(h);
    store=seed(null,good.raw);h=boot({slot,store,answers:[false]});
    assert.equal(h.run('saveHoldState().reason'),'missing_primary');assert.equal(h.run(startupSave),false);
    h=restart(store,[false]);assert.equal(store.get(backup(slot)),good.raw);assert.equal(store.has(primary(slot)),false);otherUntouched(h);
    results.push(`slot${slot} missing primary: resume and hold`);
  }
  // ② Corrupt primary: cancelling holds both originals; a corrupt backup too.
  {
    const broken=good.raw.slice(0,400);
    let store=seed(broken,good.raw),h=boot({slot,store,answers:[false]});
    assert.equal(h.run('saveHoldState().reason'),'corrupt');assert.equal(h.run(startupSave),false);
    assert.equal(fields(h),expectFields(good.raw),'the backup is shown read-only');
    h.run("var shown=[];showUiNotice=(m)=>shown.push(m)");
    assert.equal(h.run("commitSaveMutation(()=>setTutorialStep('intro_gnosis'))"),false,'tutorial autosave cannot write during the hold');
    h=restart(store,[false]);assert.equal(store.get(primary(slot)),broken);assert.equal(store.get(backup(slot)),good.raw);otherUntouched(h);
    store=seed(broken,good.raw.slice(0,900));h=restart(store,[true,true]);
    assert.equal(h.run('saveHoldState().reason'),'corrupt');assert.equal(store.get(primary(slot)),broken);assert.equal(store.get(backup(slot)),good.raw.slice(0,900));
    // The explicit choice archives both originals before starting over.
    assert.equal(h.run('(confirm=()=>true,startFreshFromSaveHold())'),true);
    const archive=JSON.parse(store.get(held(slot)));assert.equal(archive.records.at(-1).primary,broken);assert.equal(archive.records.at(-1).backup,good.raw.slice(0,900));
    results.push(`slot${slot} corrupt primary: cancel holds, both-corrupt holds, explicit new start archives`);
  }
  // JSON objects without a roster must never turn into blank saves during migration.
  for(const raw of ['{}','{"game":"other","score":1}',
    '{"schemaVersion":1}','{"schemaVersion":2}','{"schemaVersion":3}']){
    const store=seed(raw,good.raw);
    store.set(backup(otherSlot),B.raw);
    for(let i=0;i<3;i++){
      const h=boot({slot,store,answers:[false]});
      assert.equal(h.run('saveHoldState()?.reason'),'integrity',raw);
      assert.equal(h.run('saveHoldState().candidates.join()'),'backup');
      assert.equal(fields(h),expectFields(good.raw));
      assert.equal(h.run(startupSave),false);
      assert.equal(h.run('saveGame()'),false);
      assert.equal(store.get(primary(slot)),raw);
      assert.equal(store.get(backup(slot)),good.raw);
      assert.equal(store.get(backup(otherSlot)),B.raw);
      otherUntouched(h);
    }
    const resumed=boot({slot,store,answers:[true]});
    assert.equal(resumed.run(startupSave),true);
    assert.equal(store.get(backup(slot)),good.raw);
    const record=JSON.parse(store.get(held(slot))).records.at(-1);
    assert.deepEqual([record.primary,record.backup],[raw,good.raw]);
    assert.equal(fields(restart(store)),expectFields(good.raw));
    for(const [p,b] of [[raw,null],[raw,raw],[null,raw]]){
      const blocked=boot({slot,store:seed(p,b),answers:[true]});
      assert.equal(blocked.run('saveHoldState().candidates.length'),0);
      assert.equal(blocked.confirms.length,0);
      assert.equal(blocked.run(startupSave),false);
      assert.deepEqual([blocked.store.get(primary(slot))??null,blocked.store.get(backup(slot))??null],[p,b]);
    }
  }
  // Neither a failed repair nor manual replacement may offer the same empty data.
  {
    const store=seed(good.raw,'{}'),h=boot({slot,store,answers:[true]});
    for(const raw of ['{}','{"coins":10}','{"schemaVersion":"3"}','{"instances":[]}',
      '{"caught":[]}','{"caught":["not_a_game_id"]}','{"instances":[{"game":"other"}]}',
      '{"version":1,"before":"{}","after":"{}"}']){
      const text=JSON.stringify(raw);
      assert.equal(h.run(`prepareRecoveryCandidate(${text},'repaired')`),null);
      assert.equal(h.run(`prepareRecoveryCandidate(${text},'backup')`),null);
      await h.run(`importSaveData({files:[{text:async()=>${text}}],value:'input.json'})`);
      assert.match(h.alerts.at(-1),/セーブデータの形式/);
    }
    assert.equal(h.run('restoreLastKnownGood()'),false);
    h.run(`safeStorageSet(SAVE_REPLACEMENT_RECOVERY_KEY,JSON.stringify({version:1,
      identity:saveTransactionIdentity(),status:'completed',before:'{}',after:safeStorageGet(SAVE_KEY),backupBefore:null}))`);
    assert.equal(await h.run('undoSaveReplacement()'),false);
    assert.equal(h.run('readReplacementRecovery().record.before'),'{}');
    assert.equal(h.confirms.length,0);
    assert.equal(h.reloads(),0);
    assert.equal(store.get(primary(slot)),good.raw);
    assert.equal(store.get(backup(slot)),'{}');
    otherUntouched(h);
  }
  for(const minimal of [{caught:['freigal']},{instances:[{id:'freigal',uid:'legacy'}]}]){
    const h=restart(seed(JSON.stringify(minimal),null));
    assert.equal(h.run('saveHoldActive()'),false);
    assert(h.run("save.caught.includes('freigal')"));
  }
  for(const roster of [{caught:['freigal']},{instances:[]},{caught:[]}]){
    const h=restart(seed(JSON.stringify({...roster,coins:240}),null));
    assert.equal(h.run('saveHoldActive()'),false);
    assert.equal(h.run('save.coins'),240);
    if(roster.caught?.length)assert(h.run("save.caught.includes('freigal')"));
  }
  results.push(`slot${slot} unrecognized JSON held, backup restored only on consent, legacy rosters accepted`);
  // ③ Readable but inconsistent primaries never replace the good backup.
  for(const [name,raw] of [
    ['stale hash',mutate(good,d=>{d.coins=9;})],
    ['instances type',mutate(good,d=>{d.instances={list:d.instances};},true)],
    ['negative counts',mutate(good,d=>{d.coins=-81;d.items.potion=-5;},true)],
    ['missing fields',mutate(good,d=>{delete d.instances;delete d.caught;delete d.party;},true)],
  ]){
    let store=seed(raw,good.raw),h=boot({slot,store,answers:[true]});h.run(startupSave);
    assert.equal(fields(h),expectFields(good.raw),`${name}: backup restored`);
    h=restart(store);assert.equal(fields(h),expectFields(good.raw));
    assert.equal(store.get(`${primary(slot)}_corrupt`),raw,`${name}: original kept`);otherUntouched(h);
    store=seed(raw,good.raw);h=restart(store,[false,false]);
    assert.equal(h.run('saveHoldState().reason'),'integrity');assert.equal(store.get(backup(slot)),good.raw);assert.equal(store.get(primary(slot)),raw);
  }
  // No saveMeta is required to recognize a current-version record with missing fields.
  {
    const damaged=mutate(good,d=>{delete d.saveMeta;delete d.party;});
    const h=boot({slot,store:seed(damaged,good.raw)});
    assert.equal(h.run('saveHoldState().reason'),'integrity');
  }
  // Explicit repair exports + adopts only that choice and preserves both raw generations.
  {
    const damaged=mutate(good,d=>{d.coins=9;}),store=seed(damaged,good.raw);
    const h=boot({slot,store,answers:[false,true]});
    assert(h.run("exportSaveHoldCandidate('repaired')"));
    const exported=JSON.parse(h.downloads.at(-1).text);
    assert.equal(exported.coins,9);assert.equal(exported.saveMeta.integrityHash,good.hash(exported));
    assert(h.run("resumeFromSaveHold('repaired')"));
    assert.equal(restart(store).run('save.coins'),9);
    const record=JSON.parse(store.get(held(slot))).records.at(-1);
    assert.deepEqual([record.primary,record.backup],[damaged,good.raw]);otherUntouched(h);
  }
  // If only the corrupt-copy key fits, the two distinct originals must both survive.
  {
    const store=seed('{broken',good.raw),h=boot({slot,store,answers:[false,true]});
    const set=h.run('localStorage.setItem');h.run('localStorage').setItem=(k,v)=>{if(k===held(slot))throw Error('quota');set(k,v);};
    assert.equal(h.run("resumeFromSaveHold('backup')"),false);
    assert(h.run('saveHoldActive()'));assert.deepEqual([store.get(primary(slot)),store.get(backup(slot))],['{broken',good.raw]);
  }
  // A readable backup changing in a different tab invalidates an outstanding choice.
  {
    const store=seed(null,good.raw),h=boot({slot,store,answers:[true]});
    store.set(backup(slot),'other-tab');
    assert.equal(h.run("resumeFromSaveHold('backup')"),false);assert(!store.has(primary(slot)));assert.equal(store.get(backup(slot)),'other-tab');
  }
  // Controls: legitimate spending and a hashless legacy save load without any prompt.
  {
    const store=seed(good.raw,good.raw);let h=boot({slot,store});h.run('save.coins-=1000;saveGame()');h=restart(store);
    assert.equal(h.confirms.length,0);assert.equal(h.run('save.coins'),JSON.parse(good.raw).coins-1000);
    const legacy=mutate(good,d=>{delete d.schemaVersion;delete d.saveMeta;});
    h=restart(seed(legacy,null));assert.equal(h.confirms.length,0);assert.equal(h.run('save.instances.length'),3);
    results.push(`slot${slot} inconsistent primaries protected; spending and legacy controls unaffected`);
  }
  // ④ String versions: "4" keeps the resume point, "5" is protected like 5, "abc" is not legacy.
  {
    let store=seed(mutate(P,d=>{d.schemaVersion='4';},true),P.raw),h=restart(store);
    assert.equal(h.confirms.length,0);assert.equal(h.run('save.progress.tutorial.stepId'),'elna_contract_intro');
    for(const version of ['5',5]){
      const raw=mutate(good,d=>{d.schemaVersion=version;},true);store=seed(raw,good.raw);h=restart(store);
      assert.equal(h.run('saveHoldState().reason'),'future');assert.equal(store.get(primary(slot)),raw);assert.equal(store.get(backup(slot)),good.raw);
    }
    const invalid=mutate(good,d=>{d.schemaVersion='abc';},true);store=seed(invalid,good.raw);h=restart(store,[false]);
    assert.equal(h.run('saveHoldState().reason'),'invalid_version');assert.equal(store.get(primary(slot)),invalid);
    results.push(`slot${slot} schemaVersion "4"/"5"/5/"abc"`);
  }
}
// ⑤ Only the backup write fails: the primary commits once and the player is told which generation remains.
{
  const store=new Map();const h=boot({store});
  h.run("save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});save.coins=100;saveGame();save.coins=200;saveGame();");
  const set=h.run('localStorage.setItem');let fail=true;
  h.run('localStorage').setItem=(key,value)=>{if(fail&&key==='mb_v95c_lastKnownGood')throw Error('quota');set(key,value);};
  h.run('var shown=[];showUiNotice=(m)=>shown.push(m)');
  assert.equal(h.run('save.coins=300;saveGame()'),true);
  assert.equal(JSON.parse(store.get('mb_v95c')).coins,300);assert.equal(JSON.parse(store.get('mb_v95c_lastKnownGood')).coins,100);
  assert.match(h.run('shown[0]'),/バックアップは更新できませんでした.*コイン 100/);
  fail=false;assert.equal(h.run('save.coins=400;saveGame()'),true);
  assert.equal(JSON.parse(store.get('mb_v95c_lastKnownGood')).coins,300);assert.equal(h.run('backupStaleNotice'),null);
  results.push('backup-only failure: primary saved once, stale generation announced, next rotation clears it');
}
console.log('PASS save startup hold:\n  '+results.join('\n  '));
