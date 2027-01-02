import {applyRenamedMonsterIds} from './renamed-monster-baseline.mjs';
import {legacyUnitProjection} from './skill110-legacy-projection.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const dataSource = fs.readFileSync(new URL('../js/data.js', import.meta.url), 'utf8');
const dexSource = fs.readFileSync(new URL('../js/dex.js', import.meta.url), 'utf8');
const coreSource = fs.readFileSync(new URL('../js/core.js', import.meta.url), 'utf8');
const itemsSource = fs.readFileSync(new URL('../js/items.js', import.meta.url), 'utf8');
const multiSource = fs.readFileSync(new URL('../js/multi-battle.js', import.meta.url), 'utf8');
const saveSource = fs.readFileSync(new URL('../js/save.js', import.meta.url), 'utf8');

const context = {};
vm.createContext(context);
vm.runInContext(`${dataSource};globalThis.__MONSTERS__=M`, context);
const records = context.__MONSTERS__;
const characters = records.filter(record => record.entityKind === 'character').sort((a,b) => a.characterNo - b.characterNo);
const characterIds = Array.from(characters, record => record.id);

assert.deepEqual(characterIds.slice(0,14), ['elna_beginner','elna_middle','elna_advanced','elna_water','elna_kaen','stella_apprentice','stella_wizard','stella_sorcerer','lumina_apprentice','lumina_wizard','lumina_sorcerer','elysia','elysia_prayer','hikari']);
assert.deepEqual(Array.from(characters, record => record.characterNo), [...Array.from({length:47},(_,i)=>i+1),51,52,53]);
assert(records.filter(record => record.entityKind === 'character').every(record => record.contractable === false));
assert(records.filter(record => record.entityKind === 'character').every(record => Object.entries(record.eligibility).every(([key,value]) => value === (key === 'alchemyCatalyst'))));
assert.equal(records.find(record => record.id === 'elna_beginner').no, 21);
assert.equal(records.find(record => record.id === 'elna_water').no, 25);
assert.equal(records.find(record => record.id === 'elna_kaen').no, 46);
assert.deepEqual(Array.from(records.filter(record => record.entityKind === 'monster').map(record => record.dexNo ?? record.no).sort((a,b)=>a-b)),Array.from({length:50},(_,index)=>index+1));
const expectedMonsterDexOrder = [
  'freigal',
  'freiwolf',
  'aquaron',
  'highaquaron',
  'shenhairon',
  'tienhairon',
  'grassbeat',
  'thornbeat',
  'granbeat',
  'rikasheef',
  'seralphia',
  'volteck',
  'spaquinn',
  'voltax',
  'sylphin',
  'zephyray',
  'tempestray',
  'luxseed',
  'luxiard',
  'lux_galdion',
  'nocle',
  'noclaid',
  'noxvelg',
  'orcana',
  'orca_stream',
  'orca_abyss',
  'volmoog',
  'gran_volmoog',
  'slime',
  'slime_gold',
  'goblin',
  'ignaros',
  'tsubaki',
  'suiren',
  'proto_icegolem',
  'icegolem',
  'nightmare',
  'astralepis',
  'ashleia',
  'morglum',
  'nemes',
  'nemesia',
  'nemesion',
  'doom_nemesion',
  'false_dragon_alfa',
  'galdra',
  'alchemion',
  'kimeragna',
  'kimeragna_apex',
  'elixion'
];
const actualMonsterDexOrder = Array.from(
  records.filter(record => record.entityKind === 'monster').sort((a,b)=>(a.dexNo??a.no)-(b.dexNo??b.no)),
  record => record.id
);
assert.deepEqual(actualMonsterDexOrder, expectedMonsterDexOrder);
assert(records.filter(record => record.id.startsWith('stella_') || record.id.startsWith('lumina_') || record.id.startsWith('elysia') || record.id === 'hikari').every(record => record.entityKind === 'character'));
assert.match(coreSource, /function isContractableUnit/);
assert.match(itemsSource, /!isContractableUnit\(enemy\)/);
assert.match(multiSource, /isContractableUnit\(entry\.mon\)/);
assert.match(saveSource, /const SAVE_KEY = 'mb_v95c'/);
assert.match(saveSource, /safeStorageGet\(SAVE_KEY\)/);
assert.match(saveSource, /safeStorageSet\(SAVE_KEY,raw\)/);

// Reserved encyclopedia slots must not become obtainable battle units.
const elements=Object.fromEntries(['dex','dexList','dexDetail','animaFilters','dexHubGrid'].map(id=>[id,{innerHTML:'',classList:{contains:()=>true},scrollIntoView(){}}]));
Object.assign(context,{
  document:{getElementById:id=>elements[id]},
  isCharacterUnit:unit=>unit.entityKind==='character',
  vis:unit=>`<img data-unit="${unit.id}">`,
  typesHtml:types=>types.join('/'),
  caughtHas:id=>id==='elna_beginner',
  syncItemDexFromInventory(){},
  ITEM_DEX_ITEMS:[],
  save:{itemDex:[],mapDex:[]}
});
vm.runInContext(coreSource,context);
vm.runInContext(fs.readFileSync(new URL('../js/skill-dex.js',import.meta.url),'utf8'),context);
vm.runInContext(dexSource,context);
const entries=vm.runInContext('[...M].sort((a,b)=>animaDexNumber(a)-animaDexNumber(b))',context);
assert.deepEqual(Array.from(entries,context.animaDexNumber),Array.from({length:100},(_,i)=>i+1));
assert.equal(entries[0].name,'初級剣士エルナ');
assert.equal(entries[14].name,'接雷の従士ブリジット');
assert.deepEqual(Array.from(entries.slice(47,50),e=>e.id),['character_vera_3','character_vera_4','character_vera_5']);
assert.deepEqual(Array.from(entries.slice(50),e=>e.id),expectedMonsterDexOrder);
vm.runInContext('renderDex();renderDexHub()',context);
assert.deepEqual(elements.dexList.innerHTML.match(/No\.\d{3}/g),Array.from(entries,context.formatAnimaDexNumber));
assert.equal((elements.dexHubGrid.innerHTML.match(/<button /g)||[]).length,4);
assert.match(elements.dexHubGrid.innerHTML,/アニマ図鑑.*1 \/ 100/);
assert.doesNotMatch(elements.animaFilters.innerHTML,/entity:|element:|モンスター|キャラクター/);
const tags=[...new Set(entries.flatMap(m=>m.tags))].filter(t=>!/^(entity|element):/.test(t));
assert.deepEqual([...vm.runInContext('ANIMA_TAGS',context)].sort(),tags.sort());
for(const [key,values,include] of [
  ['type',vm.runInContext('ANIMA_TYPES',context),(m,v)=>m.types.includes(v)],
  ['rarity',['1','2','3','4','5'],(m,v)=>m.rarity.length===Number(v)],
  ['tag',tags,(m,v)=>m.tags.includes(v)]
])for(const value of values){
  context.setAnimaDexFilter('filter','all');
  context.setAnimaDexFilter(key,value);
  assert.deepEqual(elements.dexList.innerHTML.match(/No\.\d{3}/g)||[],Array.from(entries.filter(m=>include(m,value)),context.formatAnimaDexNumber));
}
context.setAnimaDexFilter('filter','all');
assert.equal(context.animaMatches({types:[],rarity:'★'},{tag:'species:beast'}),false);
console.log('PASS unified hub, numbering, all types, rarities and existing tags.');

// Every retired reservation is already represented by the same implemented form.
const {execFileSync}=await import('node:child_process');
const baseline=applyRenamedMonsterIds(execFileSync('git',['show','accc2c5187ddd627c2ea8fbe35f91ece48eeb9d1:js/data.js'],{encoding:'utf8'}));
const oldContext=vm.createContext({});vm.runInContext(baseline,oldContext);
const retired=vm.runInContext('CHARACTER_DEX_RESERVED_SLOTS',oldContext);
assert.equal(retired.length,36);
for(const slot of retired){
 const mon=characters.find(m=>m.characterNo===slot.characterNo);
 assert(mon,`implemented equivalent for ${slot.slotId}`);
 for(const field of ['name','rarity','types','imgKey','chapter'])assert.equal(JSON.stringify(mon[field]),JSON.stringify(slot[field]),`${slot.slotId}: ${field}`);
 assert.equal(mon.prologueCharacterNo??mon.characterNo,slot.prologueCharacterNo??slot.characterNo);
}
assert.equal(vm.runInContext('CHARACTER_DEX_RESERVED_SLOTS.length',context),0);
const oldUnits=vm.runInContext('M',oldContext);
const retiredIcons=new Set(['🛡️','📮','⚒️','💧','🔱','🍲','🃏','🗡️','⚙️','🔧','🎭']);
const expectedUnits=oldUnits.map(unit=>retiredIcons.has(unit.icon)?{...unit,icon:''}:unit);
assert(records.every(unit=>!retiredIcons.has(unit.icon)),'historical unit emoji are no longer shown');
assert.equal(JSON.stringify(records.map((unit,i)=>legacyUnitProjection(unit,expectedUnits[i]))),JSON.stringify(expectedUnits),'all historical unit data except retired emoji preserved; live110 loadouts tested separately');
assert(!elements.dexHubGrid.innerHTML.includes('登場予定'),'no stale coming-soon label');
// Only implemented forms count toward the playable collection.
assert.equal(entries.some(e=>e.planned),false);
console.log('PASS retired reservations: 36 implemented equivalents and unchanged historical units.');
