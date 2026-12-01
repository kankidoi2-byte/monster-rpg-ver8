/* Local media catalog and rewards. The fifth daily record always uses the special reward. */
const DRIFT_RECORD_DATA = (() => {
  const records = [
    {id:'gnosis_galdra',file:'images/drift/drift_record_001_gnosis_galdra.mp4',seconds:30.5}
  ];
  const pool = [
    {id:'coins', quantity:300, weight:30, note:'どこかの世界で使われていた硬貨。不思議とこの世界でも通じる。'},
    {id:'magic_crystal', quantity:2, weight:20, note:'記録の中で光っていた結晶が、そのまま流れ着いた。'},
    {id:'potion', quantity:3, weight:20, note:'瓶の底に、まだ温かさの残る薬が入っていた。'},
    {id:'upper_potion', quantity:1, weight:15, note:'別の世界の薬師が残したらしい、上等な薬。'},
    {id:'fine_magic_crystal', quantity:1, weight:10, note:'濃い魔力を宿した結晶。記録の主の宝物だったのかもしれない。'},
    {id:'silver_contract_scroll', quantity:1, weight:5, note:'誰かが結ぶはずだった契約の書。今はあなたの手の中にある。'}
  ];
  const special = {id:'gold_contract_scroll', quantity:1, note:'今日最後の記録には、金色の契約書が挟まっていた。'};

  function pick(used,random=Math.random){
    if(used===DRIFT_DAILY_LIMIT-1)return special;
    let roll=random()*pool.reduce((sum,row)=>sum+row.weight,0);
    return pool.find(row=>(roll-=row.weight)<0);
  }
  return {source:'house',records,pick};
})();
