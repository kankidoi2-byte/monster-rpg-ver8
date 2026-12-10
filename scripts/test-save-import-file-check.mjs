import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';

// Save import must reject files that are not saves (they used to become an
// empty save), and must offer the pre-replacement save inside an exported
// load/recovery record.
const read=name=>fs.readFileSync(new URL(`../js/${name}.js`,import.meta.url),'utf8');
function harness(){
  const storage=new Map(),elements=new Map(),alerts=[],confirms=[];let reloads=0;
  const element=id=>{
    if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:'',style:{},dataset:{},hidden:false,
      classList:{contains:()=>false,add(){},remove(){}},scrollIntoView(){}});
    return elements.get(id);
  };
  const context=vm.createContext({console,Math:Object.create(Math),Date,JSON,crypto:webcrypto,
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)},
    sessionStorage:{getItem:()=>null,setItem(){}},
    document:{getElementById:element,querySelectorAll:()=>[],querySelector:()=>null,body:element('body')},
    addEventListener(){},location:{reload(){reloads++;}},alert:text=>alerts.push(String(text)),
    confirm:text=>{confirms.push(String(text));return context.answer;},
    vis:unit=>`<img alt="${unit.name}">`,updateAppResourceBar(){},refreshContractorRankUi(){},
  });
  context.answer=false;
  for(const file of ['data','core','save','skills','contractor-rank','character-gacha'])vm.runInContext(read(file),context,{filename:`js/${file}.js`});
  const run=source=>vm.runInContext(source,context);
  run('save=initSave();save.coins=1234;saveGame();');
  const importText=async raw=>{context.importInput={files:[{text:async()=>raw}],value:'selected'};await run('importSaveData(importInput)');};
  return {context,run,alerts,confirms,importText,reloads:()=>reloads,primary:()=>storage.get('mb_v95c')};
}

// Files that are not saves: nothing is asked and nothing changes.
for(const [label,raw,reason] of [
  ['empty object','{}','セーブデータのファイルではありません'],
  ['unrelated JSON',JSON.stringify({name:'notes',version:'1.0.0',items:[1,2,3]}),'セーブデータのファイルではありません'],
  ['array','[]','セーブデータのファイルではありません'],
  ['not JSON','hello','JSONとして読めないファイルです'],
  ['record with a broken save',JSON.stringify({version:1,before:'{broken',after:'{}',backupBefore:null,status:'completed'}),'置換前のセーブが壊れています'],
  ['record without a save inside',JSON.stringify({version:1,before:'{}',after:'{}',backupBefore:null,status:'completed'}),'セーブデータのファイルではありません'],
]){
  const h=harness();const before=h.primary();
  await h.importText(raw);
  assert.equal(h.confirms.length,0,label+': must not ask to load');
  assert.equal(h.primary(),before,label+': save must stay unchanged');
  assert.equal(h.run('save.coins'),1234,label);
  assert(h.alerts.some(text=>text.includes(reason)),label+': '+h.alerts.join(' / '));
}
console.log('PASS save import rejects {} / unrelated JSON / arrays / non-JSON / broken records without changing the save');

// An exported recovery record offers its pre-replacement save.
{
  const h=harness();
  const beforeRaw=h.run('(()=>{const s=initSave();s.coins=777;return JSON.stringify(s);})()');
  const record=JSON.stringify({version:1,identity:'other',kind:'import',before:beforeRaw,after:h.primary(),backupBefore:null,status:'completed',history:[]});
  await h.importText(record);
  assert.equal(h.confirms.length,1);
  assert.match(h.confirms[0],/置換前のセーブ/);
  assert.match(h.confirms[0],/コイン 777/);
  assert.equal(h.run('save.coins'),1234,'declining keeps the current save');
  h.context.answer=true;h.confirms.length=0;
  await h.importText(record);
  assert.equal(h.confirms.length,1);
  assert.equal(h.reloads(),1);
  assert.equal(JSON.parse(h.primary()).coins,777,'the pre-replacement save is loaded');
}
console.log('PASS recovery record import uses the pre-replacement save after confirmation');

// Real saves still load, including legacy saves without schemaVersion.
{
  const h=harness();h.context.answer=true;
  const legacy=h.run('(()=>{const s=initSave();delete s.schemaVersion;delete s.saveMeta;s.coins=55;return JSON.stringify(s);})()');
  await h.importText(legacy);
  assert.equal(h.confirms.length,1);
  assert.doesNotMatch(h.confirms[0],/置換前/);
  assert.equal(JSON.parse(h.primary()).coins,55);
  const h2=harness();h2.context.answer=true;
  const current=h2.run('(()=>{const s=initSave();s.coins=99;return JSON.stringify(s);})()');
  await h2.importText(current);
  assert.equal(JSON.parse(h2.primary()).coins,99);
}
console.log('PASS current and legacy saves still import');
