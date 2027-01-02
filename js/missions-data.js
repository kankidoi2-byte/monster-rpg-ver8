// Add a row with a stable id and a later added date to extend a chain.
// Regular steps sort by order. Hidden entries (order 0) are independent.
const MISSION_BASE_DATE='2027-01-03';
const MISSION_TABS=Object.freeze({explore:'探索',battle:'戦い',growth:'育成',collect:'収集',story:'ストーリー'});
const HOME_MISSIONS=(()=>{
  const coins=amount=>({kind:'coins',amount});
  const item=(id,amount)=>({kind:'item',id,amount});
  const title=(id,name)=>({kind:'title',id,name});
  const step=(group,order,id,name,metric,target,unit,reward,added=MISSION_BASE_DATE)=>
    Object.freeze({group,order,id,name,metric,target,unit,hidden:order===0,reward:Object.freeze(reward),added});
  return Object.freeze([
    step('explore',1,'grassland_3','草原で3回勝つ','map:grassland',3,'勝',coins(300)),
    step('explore',2,'maps_5','5つのマップで勝つ','maps',5,'マップ',coins(500)),
    step('explore',3,'stronger_once','格上に1回勝つ','strongerWins',1,'勝',item('strong_incense',1)),
    step('explore',4,'nushi_once','ヌシを1体倒す','nushiWins',1,'体',item('revive_drop',1)),
    step('explore',5,'maps_all','世界地図の全マップで勝つ','maps','all','マップ',title('mission_world','世界を歩む者')),
    step('explore',0,'reach_gold','黄金郷にたどり着く','goldenLandReached',1,'回',item('gold_dust',3)),

    step('battle',1,'d2_5','難易度Ⅱで5回勝つ','difficulty:d2',5,'勝',coins(300)),
    step('battle',2,'d3_10','難易度Ⅲで10回勝つ','difficulty:d3',10,'勝',item('max_potion',2)),
    step('battle',3,'d4_once','難易度Ⅳで勝つ','difficulty:d4',1,'勝',item('full_heal',2)),
    step('battle',4,'d5_once','難易度Ⅴで勝つ','difficulty:d5',1,'勝',item('revive_drop',2)),
    step('battle',5,'extreme_once','Extremeで勝つ','difficulty:extreme',1,'勝',title('mission_extreme','死線を越えし者')),
    step('battle',0,'nushi_clean','道具を使わずにヌシを倒す','noItemNushiWins',1,'勝',item('strong_incense',2)),

    step('growth',1,'alchemy_once','錬成を 1 回実行する','alchemyCount',1,'回',coins(500)),
    step('growth',2,'evolve_once','モンスターを1体進化させる','evolutionCount',1,'体',coins(500)),
    step('growth',3,'expedition_3','遠征を3回終える','expeditions',3,'回',item('kilo_data',3)),
    step('growth',4,'material_once','素材クエストを1回クリアする','material',1,'回',item('mega_data',2)),
    step('growth',5,'level_60','1体をLv60まで育てる','bestLevel',60,'Lv',item('max_potion',3)),
    step('growth',6,'level_100','1体をLv100まで育てる','bestLevel',100,'Lv',title('mission_growth','育て上げし者')),

    step('collect',1,'dex_10','図鑑に10種類登録する','dex',10,'種類',coins(300)),
    step('collect',2,'cards_10','技カードを10種類集める','cards',10,'種類',coins(500)),
    step('collect',3,'dex_25','図鑑に25種類登録する','dex',25,'種類',item('full_heal',2)),
    step('collect',4,'elements_all','全属性のモンスターを仲間にする','elements','all','属性',item('revive_drop',1)),
    step('collect',5,'dex_prologue','序章の図鑑をすべて埋める','prologueDex','all','種類',title('mission_catalog','万象の記録者')),
    step('collect',0,'gold_ally','スライムゴールドを仲間にする','caught:slime_gold',1,'体',item('gold_dust',3)),

    step('story',1,'prologue_clear','序章前半（第6話まで）を終える','firstHalf',1,'回',coins(500)),
    step('story',2,'map_story_once','マップストーリーを1つ読み終える','mapStories',1,'編',coins(300)),
    step('story',3,'prologue_end','序章を終幕まで終える','finale',1,'回',title('mission_finale','序章の終わりを見届けし者')),
  ]);
})();
