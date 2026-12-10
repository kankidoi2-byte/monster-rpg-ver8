import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';

// When the site's storage quota is full, the player gets a message about the
// site's save quota (not the device's free space) and a way to free old copies.
const read=name=>fs.readFileSync(new URL(`../js/${name}.js`,import.meta.url),'utf8');
class QuotaError extends Error{constructor(){super('quota');this.name='QuotaExceededError';this.code=22;}}
function harness(limit=Infinity){
  const storage=new Map(),elements=new Map(),alerts=[],infos=[],confirms=[];
  const used=()=>[...storage].reduce((n,[k,v])=>n+k.length+v.length,0);
  const element=id=>{
    if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:'',style:{},dataset:{},hidden:false,
      classList:{contains:()=>false,add(){},remove(){}},scrollIntoView(){}});
    return elements.get(id);
  };
  const localStorage={
    get length(){return storage.size;},key:i=>[...storage.keys()][i]??null,
    getItem:key=>storage.get(key)??null,removeItem:key=>storage.delete(key),
    setItem(key,value){value=String(value);const next=used()-(storage.has(key)?key.length+storage.get(key).length:0)+key.length+value.length;
      if(next>h.limit)throw new QuotaError();storage.set(key,value);},
  };
  const context=vm.createContext({console,Math:Object.create(Math),Date,JSON,crypto:webcrypto,localStorage,
    sessionStorage:{getItem:()=>null,setItem(){}},
    document:{getElementById:element,querySelectorAll:()=>[],querySelector:()=>null,body:element('body')},
    addEventListener(){},location:{reload(){}},alert:text=>alerts.push(String(text)),
    showUiNotice:(text,kind)=>(kind==='info'?infos:alerts).push(String(text)),
    confirm:text=>{confirms.push(String(text));return context.answer;},
    vis:unit=>`<img alt="${unit.name}">`,updateAppResourceBar(){},refreshContractorRankUi(){},
  });
  const h={context,storage,alerts,infos,confirms,element,limit,used,run:source=>vm.runInContext(source,context)};
  context.answer=true;
  for(const file of ['data','core','save','skills','contractor-rank','character-gacha'])vm.runInContext(read(file),context,{filename:`js/${file}.js`});
  h.run('save=initSave();save.coins=10;saveGame();');
  return h;
}
const QUOTA=/このサイト用の保存枠（約5MB）がいっぱいです/;

// 1. A save that does not fit: the quota message, not "device free space".
{
  const h=harness();h.limit=h.used()+50;
  assert.equal(h.run('save.coins=11;save.note="x".repeat(5000);saveGame()'),false);
  assert(h.alerts.some(text=>QUOTA.test(text)),h.alerts.join(' / '));
  assert(!h.alerts.some(text=>/端末の空き容量/.test(text)),'quota is not about the device');
}
console.log('PASS full quota: save failure names the site save quota');

// 2. A load/reset that cannot stage its recovery record: the same message.
{
  const h=harness();
  h.run('save.coins=20;saveGame();');
  h.limit=h.used()+100;
  const raw=h.run('(()=>{const s=initSave();s.coins=30;return JSON.stringify(s);})()');
  h.context.importInput={files:[{text:async()=>raw}],value:'selected'};
  await h.run('importSaveData(importInput)');
  assert(h.alerts.some(text=>QUOTA.test(text)),h.alerts.join(' / '));
  assert.equal(JSON.parse(h.storage.get('mb_v95c')).coins,20,'the current save is unchanged');
}
console.log('PASS full quota: load is stopped with the quota message and the save is unchanged');

// 3. Freeing space removes the previous recovery record and the pre-110-skill archive, then saving works.
{
  const h=harness();
  const big=h.run('(()=>{const s=initSave();s.coins=1;s.note="y".repeat(20000);return JSON.stringify(s);})()');
  for(const coins of [40,50]){
    const raw=h.run(`(()=>{const s=initSave();s.coins=${coins};s.note="z".repeat(20000);return JSON.stringify(s);})()`);
    h.context.importInput={files:[{text:async()=>raw}],value:'selected'};
    await h.run('importSaveData(importInput)');h.run('save=loadSave();');
  }
  const record=JSON.parse(h.storage.get(h.run('SAVE_REPLACEMENT_RECOVERY_KEY')));
  assert.equal(record.history.length,1,'a previous record exists before freeing');
  h.run(`save.skill110MigrationBackup=JSON.parse(${JSON.stringify(big)});saveGame();`);
  const before=h.used();
  h.element('saveStorageUsage');h.run('refreshSaveStorageUsage()');
  assert.match(h.element('saveStorageUsage').textContent,/^保存の使用量：約\d+%$/);
  h.alerts.length=0;
  assert.equal(h.run('freeSaveStorage()'),true,h.alerts.join(' / '));
  assert.match(h.confirms.at(-1),/1世代前の読込・復旧記録/);
  assert.match(h.confirms.at(-1),/技が110種類になる前のセーブの控え/);
  const after=JSON.parse(h.storage.get(h.run('SAVE_REPLACEMENT_RECOVERY_KEY')));
  assert.deepEqual(after.history,[]);
  assert.equal(after.before,record.before,'the latest record is kept');
  assert.equal(h.run('!!save.skill110MigrationBackup'),false);
  assert.equal(JSON.parse(h.storage.get('mb_v95c')).skill110MigrationBackup,undefined);
  assert(h.used()<before,'storage use goes down');
  assert(h.infos.includes('古い記録を消しました。'));
  // Nothing left to remove.
  assert.equal(h.run('freeSaveStorage()'),false);
  assert(h.alerts.includes('消せる古い記録はありません。'));
}
console.log('PASS free space: previous record and pre-110 archive removed after confirmation; latest record kept');

// 4. A pending replacement keeps its history; declining changes nothing.
{
  const h=harness();
  const key=h.run('SAVE_REPLACEMENT_RECOVERY_KEY');
  const identity=h.run('saveTransactionIdentity()');
  const pending=JSON.stringify({version:1,identity,status:'pending',kind:'import',history:[{before:'{}',after:'{}',backupBefore:null,status:'completed'}],createdAt:'2026-12-01T00:00:00Z',before:'{}',backupBefore:null,after:'{}'});
  h.storage.set(key,pending);
  assert.equal(h.run('freeSaveStorage()'),false);
  assert.equal(h.storage.get(key),pending,'a pending record is never trimmed');
  h.run('save.skill110MigrationBackup={coins:1};saveGame();');
  h.context.answer=false;
  assert.equal(h.run('freeSaveStorage()'),false);
  assert.equal(h.run('!!save.skill110MigrationBackup'),true,'declining keeps the archive');
}
console.log('PASS free space: pending records are kept and declining changes nothing');
