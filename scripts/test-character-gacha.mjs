import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=p=>fs.readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const storage=new Map();
const context=vm.createContext({console,Math,Date,JSON,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},alert:()=>{},confirm:()=>false});
for(const file of ['js/data.js','js/core.js','js/save.js','js/character-gacha.js']) vm.runInContext(read(file),context,{filename:file});
const run=s=>vm.runInContext(s,context);
run('save=initSave();save.coins=10000');
assert.equal(run('characterGachaPool().length'),15);
assert(run('characterGachaPool().every(isCharacterUnit)'));
assert.deepEqual(Array.from(run('characterGachaPool().map(unit=>unit.id)')).slice(0,3),['elna_beginner','stella_apprentice','lumina_apprentice']);
assert(run('characterGachaPool().every(unit=>!unit.evolutionOnly && unit.characterNo!==12)'));
const initial=run('save.instances.length');
for(let i=0;i<15;i++){
 const rates=run('characterGachaRates()');
 context.rollValue=rates.slice(0,i).reduce((sum,row)=>sum+row.rate,0)+rates[i].rate/2;
 const result=run('performCharacterGacha(1,()=>rollValue)');
 assert(result.ok);
 assert.equal(result.entries[0].unit.id,run(`characterGachaPool()[${i}].id`));
 assert.equal(result.entries[0].instance.level,1);
}
assert.equal(run('save.instances.length'),initial+15);
assert.equal(run('save.coins'),8500);
const ten=run('performCharacterGacha(10,()=>0)');
assert(ten.ok);assert.equal(ten.entries.length,10);
assert.equal(new Set(ten.entries.map(e=>e.instance.uid)).size,10);
assert(ten.entries.every(e=>!e.isNew));
assert.equal(run('save.coins'),7600);
run('save.coins=99');
const before=run('JSON.stringify(save)');
assert.equal(run('performCharacterGacha(1).ok'),false);
assert.equal(run('performCharacterGacha(10).ok'),false);
assert.equal(run('performCharacterGacha(2).ok'),false);
assert.equal(run('JSON.stringify(save)'),before);
assert.equal(run('saveGame()'),true);
assert.equal(run('parseAndPrepareSave(localStorage.getItem(SAVE_KEY),[]).instances.length'),initial+25);
assert.equal(run('parseAndPrepareSave(localStorage.getItem(SAVE_KEY),[]).coins'),99);
console.log('Character gacha passed: all 15 base forms reachable, costs, duplicates/UIDs, rejection without mutation, real save/reload.');

const elements=new Map();
const element=id=>{if(!elements.has(id)) elements.set(id,{innerHTML:'',textContent:'',scrollIntoView(){}});return elements.get(id);};
const buttons=[1,10].map(count=>({dataset:{characterGachaCount:String(count)},disabled:false}));
context.document={getElementById:element,querySelectorAll:()=>buttons};
context.vis=unit=>`<img alt="${unit.name}">`;
run('renderCharacterGacha()');
assert(buttons.every(button=>button.disabled));
assert.match(element('characterGachaPoolSummary').textContent,/全15形態/);
assert.equal((element('characterGachaRateList').innerHTML.match(/<article/g)||[]).length,15);
run('save.coins=1000;rollCharacterGacha(10)');
assert.equal(run('save.coins'),100);
assert.equal((element('characterGachaResult').innerHTML.match(/<article/g)||[]).length,10);
assert.equal(buttons[0].disabled,false);assert.equal(buttons[1].disabled,true);
assert.equal(run('parseAndPrepareSave(localStorage.getItem(SAVE_KEY),[]).coins'),100);
console.log('Character gacha UI handlers passed: pool disclosure, affordability, ten-result rendering, immediate persistence.');

// Inspect each card individually, including a mixed ten-pull and a recovered receipt.
const labelCases=[
 {isNew:true,locked:false,label:'NEW・図鑑登録'},
 {isNew:false,locked:false,label:''},
 {isNew:false,locked:true,label:'自動ロック'},
 {isNew:true,locked:true,label:'NEW・図鑑登録・自動ロック'},
];
function assertResultLabels(cases,recovered=false){
 const unit=run('characterGachaPool()[0]');
 context.labelResult={count:cases.length,receiptId:'display-test',entries:cases.map(({isNew,locked})=>({unit,isNew,instance:{locked}}))};
 run(`renderCharacterGachaResults(labelResult,{recovered:${recovered}})`);
 const cards=Array.from(element('characterGachaResult').innerHTML.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/g),m=>m[1]);
 assert.equal(cards.length,cases.length);
 for(const [i,{label}] of cases.entries()){
   // No caption also means no placeholder element, text or replacement icon.
   assert.equal(cards[i].split('</small>')[1],label?`<span>${label}</span>`:'');
 }
}
for(const row of labelCases)assertResultLabels([row]);
const mixedTen=Array.from({length:10},(_,i)=>labelCases[i%4]);
assertResultLabels(mixedTen);
assertResultLabels(mixedTen,true);

vm.runInContext(read('js/dex.js'),context);
assert(run("M.filter(isCharacterUnit).every(unit=>monsterObtainEntries(unit).some(entry=>entry.kind==='gacha')===CHARACTER_GACHA_IDS.includes(unit.id))"));
console.log('Character dex obtain hints match the 15-character pool; Elysia and evolved forms excluded.');

// The acquisition result must lead to the screen that can add the new ally.
let destination=null;
context.show=id=>{destination=id;};
const equipAction=element('characterGachaResult').innerHTML.match(/<button onclick="([^"]+)">編成する<\/button>/);
assert.ok(equipAction,'the result must offer a party action');
run(equipAction[1]);
assert.equal(destination,'partySet','編成する must open party setup, not the training roster');
assert.match(read('index.html'),/<section id="partySet"/);
console.log('Character acquisition result opens the party setup screen.');
