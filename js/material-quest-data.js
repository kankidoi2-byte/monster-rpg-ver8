const MATERIAL_QUEST_DATA=Object.freeze({
  runCounts:Object.freeze([1,3,5,10]),
  connectionMs:900,
  itemIds:Object.freeze(['kilo_data','mega_data','giga_data']),
  tiers:Object.freeze([
    ['d1','第一層',[85,15,0],[2,3],300],
    ['d2','第二層',[65,32,3],[2,3],600],
    ['d3','第三層',[45,45,10],[3,4],1000],
    ['d4','第四層',[25,55,20],[3,4],1500],
    ['d5','最深層',[10,50,40],[4,5],2500]
  ].map(([id,name,weights,count,firstCoins])=>Object.freeze({
    id,name,weights:Object.freeze(weights),count:Object.freeze(count),firstCoins
  })))
});

function materialQuestTier(id){
  return MATERIAL_QUEST_DATA.tiers.find(tier=>tier.id===id)||null;
}

function materialQuestRollDrops(id,random=Math.random){
  const tier=materialQuestTier(id);
  if(!tier)return [];
  const [min,max]=tier.count,total=min+Math.floor(random()*(max-min+1));
  const counts=MATERIAL_QUEST_DATA.itemIds.map(()=>0);
  for(let n=0;n<total;n++){
    let roll=random()*100;
    const index=tier.weights.findIndex(weight=>(roll-=weight)<0);
    if(index>=0)counts[index]++;
  }
  return MATERIAL_QUEST_DATA.itemIds.map((itemId,index)=>({id:itemId,count:counts[index]}))
    .reverse().filter(item=>item.count>0);
}

function materialQuestEncounterCandidates(difficultyId){
  if(!materialQuestTier(difficultyId))return [];
  const pool=new Map();
  for(const map of MAPS){
    if(map.bossOnly||map.rareOnly||map.goldenLand)continue;
    for(const unit of worldMapCandidates(map,difficultyId)){
      if(!isCharacterUnit(unit)&&!isBossClassMonster(unit))pool.set(unit.id,unit);
    }
  }
  return [...pool.values()];
}

function materialQuestBuildHuntRequest(difficultyId,random=Math.random){
  const pool=materialQuestEncounterCandidates(difficultyId);
  if(!pool.length)return null;
  const unit=pool[Math.min(pool.length-1,Math.floor(random()*pool.length))];
  const baseMap=MAPS[0];
  // Use the canonical reward arithmetic without opting into world-map roll events.
  const request=createHuntRequest(baseMap,unit,difficultyId,[],{
    randomFn:random,allowOvertier:false,candidatesFor:()=>[]
  });
  return {...request,source:'material_quest'};
}
