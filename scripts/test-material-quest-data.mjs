import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const vmContext=vm.createContext({});
vm.runInContext(readFileSync('js/material-quest-data.js','utf8'),vmContext);
const inGame=expression=>JSON.parse(vm.runInContext('JSON.stringify('+expression+')',vmContext));
const {tiers,itemIds,runCounts,connectionMs}=inGame('MATERIAL_QUEST_DATA');
assert.deepEqual(tiers.map(t=>[t.id,t.name,t.weights,t.count,t.firstCoins]),[
  ['d1','第一層',[85,15,0],[2,3],300],
  ['d2','第二層',[65,32,3],[2,3],600],
  ['d3','第三層',[45,45,10],[3,4],1000],
  ['d4','第四層',[25,55,20],[3,4],1500],
  ['d5','最深層',[10,50,40],[4,5],2500]
]);
assert.deepEqual(itemIds,['kilo_data','mega_data','giga_data']);
assert.deepEqual(runCounts,[1,3,5,10]);
assert.equal(connectionMs,900);
for(const tier of tiers){
  assert.equal(tier.weights.reduce((a,b)=>a+b),100);
  for(const countRoll of [0,.999]){
    for(let sample=0;sample<100;sample++){
      const draws=inGame(`(()=>{let n=0;return materialQuestRollDrops('${tier.id}',()=>n++?${sample+.25}/100:${countRoll});})()`);
      const index=tier.weights.findIndex((_,i)=>sample<tier.weights.slice(0,i+1).reduce((a,b)=>a+b,0));
      assert.deepEqual(draws,[{id:itemIds[index],count:tier.count[countRoll===0?0:1]}]);
    }
  }
}
assert.deepEqual(inGame("materialQuestRollDrops('extreme',()=>0)"),[]);
assert.deepEqual(inGame(`(()=>{const draws=[0,.99,.4,.1];return materialQuestRollDrops('d4',()=>draws.shift())})()`),
  [{id:'giga_data',count:1},{id:'mega_data',count:1},{id:'kilo_data',count:1}]);
console.log('Material Quest five tiers: exact weights, counts, item IDs, order and first bonuses passed.');
