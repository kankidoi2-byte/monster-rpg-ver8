// Shared story art. Stage slots reference these IDs, independently of the displayed speaker name.
function storyMonsterPortrait(name,file,scale,lift){
  const portrait='images/monsters/motion/'+file+'.webp';
  return {name,portrait,scale,lift,monster:true,artException:{file:portrait,reason:'モンスターの透過全身絵'}};
}

const STORY_CHARACTERS=Object.freeze({
  noxvelg: storyMonsterPortrait('ノクスヴェルグ','noxvelg_v1_static',1.10,0),
  nightmare: storyMonsterPortrait('ナイトメア','nightmare_v1_static',0.85,0),
  morglum: storyMonsterPortrait('モルグラム','morglum_v1_static',1.10,0),
  noclaid: storyMonsterPortrait('ノクレイド','noclaid_v1_static',0.90,0),
  volmoog: storyMonsterPortrait('ボルモーグ','volmoog_v18_static',0.90,0),
  nemes: storyMonsterPortrait('ネメス','nemes_v1_static',0.48,0),
  nemesia: storyMonsterPortrait('ネメシア','nemesia_v1_static',0.85,0),
  slime: storyMonsterPortrait('スライム','slime_adopted_static',0.45,0),
  goblin: storyMonsterPortrait('ゴブリン','goblin_v1_static',0.70,0),
  grassbeat: storyMonsterPortrait('グラスビート','grassbeat_v1_static',0.60,0),
  thornbeat: storyMonsterPortrait('ソーンビート','thornbeat_v1_static',0.85,0),
  sylphin: storyMonsterPortrait('シルフィン','sylphin_v1_static',0.50,7),
  astralepis: storyMonsterPortrait('アストラレピス','astralepis_v1_static',0.42,7),
  spaquinn: storyMonsterPortrait('スパクイン','spaquinn_v4_static',0.85,7),
  volteck: storyMonsterPortrait('ボルテック','volteck_v4_static',0.60,7),
  voltax: storyMonsterPortrait('ボルタックス','voltax_v5_static',1.05,7),
  nocle: storyMonsterPortrait('ノクル','nocle_v1_static',0.50,0),
  freigal: storyMonsterPortrait('フレイガル','freigal_v2_static',0.55,0),
  aquaron: storyMonsterPortrait('アクアロン','aquaron_v3_static',0.55,0),
  rikasheef: storyMonsterPortrait('リカシーフ','rikasheef_v1_static',0.65,0),
  zephyray: storyMonsterPortrait('ゼファーレイ','zephyray_v1_static',0.95,7),
  proto_icegolem: storyMonsterPortrait('ゴーレム','proto_icegolem_v3_static',1.05,0),
  slime_gold: storyMonsterPortrait('スライムゴールド','slime_gold_v1_static',0.45,0),
  seralphia: storyMonsterPortrait('セラルフィア','seralphia_v1_static',1.05,0),
  freiwolf: storyMonsterPortrait('フレイウルフ','freiwolf_v2_static',0.88,0),
  ignaros: storyMonsterPortrait('イグナロス','ignaros_v1_static',1.00,0),
  ashleia: storyMonsterPortrait('アシュレイア','ashleia_v2_static',1.10,7),
  "gnosis": {
    "name": "グノーシス",
    "portrait": "images/tutorial/characters/gnosis-dialogue-transparent-final.compact.png",
    "artException": {"file": "images/tutorial/characters/gnosis-dialogue-transparent-final.compact.png", "reason": "浮遊するちび絵"},
    "scale": 0.77,
    "lift": 10
  },
  "galdra": {
    "name": "ガルドラ",
    "portrait": "images/tutorial/characters/galdra_story_v1.webp",
    "artException": {"file": "images/tutorial/characters/galdra_story_v1.webp", "reason": "幼体の透過全身絵"},
    "scale": 0.48,
    "lift": 0
  },
  "tsubaki": {
    "name": "ツバキ",
    "portrait": "images/monsters/motion/tsubaki_v1_static.webp",
    "artException": {"file": "images/monsters/motion/tsubaki_v1_static.webp", "reason": "精霊の透過全身絵"},
    "scale": 0.88,
    "lift": 5
  },
  "tobia": {
    "name": "トビア",
    "portrait": "images/monsters/character_tobia_2_fullbody_20261122.webp",
    "scale": 1,
    "lift": 0
  },
  "bordo": {
    "name": "ボルド",
    "portrait": "images/monsters/character_bordo_3_fullbody_20261123.webp",
    "scale": 1,
    "lift": 0
  },
  "lize": {
    "name": "リゼ",
    "portrait": "images/monsters/character_lize_2_fullbody_20261123.webp",
    "scale": 1,
    "lift": 0
  },
  "mireille": {
    "name": "ミレーユ",
    "portrait": "images/monsters/character_mireille_2_fullbody_20261130.webp",
    "scale": 1,
    "lift": 0
  },
  "elna": {
    "name": "エルナ",
    "portrait": "images/monsters/elna_beginner_fullbody_20261104.webp",
    "scale": 1,
    "lift": 0,
    "facePortrait": "images/tutorial/characters/elna_beginner.compact.png",
    "facePrefix": "images/story/faces/elna/erna_",
    "faces": ["normal","smile","laugh","shy","wry","surprise","panic","angry","pout","sleepy"],
    "faceNote": "表情を指定した場面では、場面を通して同じ腰上の構図を使う"
  },
  "selene": {
    "name": "セレネ",
    "portrait": "images/monsters/character_selene_2_fullbody_20261123.webp",
    "scale": 1,
    "lift": 0
  },
  "stella": {
    "name": "ステラ",
    "portrait": "images/monsters/stella_apprentice_fullbody_20261121.webp",
    "scale": 1,
    "lift": 0
  },
  "lumina": {
    "name": "ルミナ",
    "portrait": "images/monsters/lumina_apprentice_fullbody_20261121.webp",
    "scale": 1,
    "lift": 0
  },
  "roden": {
    "name": "ローデン",
    "portrait": "images/monsters/character_roden_2_fullbody_20261122.webp",
    "scale": 1,
    "lift": 0
  },
  "brigitte": {
    "name": "ブリジット",
    "portrait": "images/monsters/character_brigitte_3_fullbody_20261122.webp",
    "scale": 1,
    "lift": 0
  },
  "nico": {
    "name": "ニコ",
    "portrait": "images/monsters/character_nico_2_fullbody_20261130.webp",
    "scale": 1,
    "lift": 0
  },
  "safira": {
    "name": "サフィラ",
    "portrait": "images/monsters/character_safira_2_fullbody_20261123.webp",
    "scale": 1,
    "lift": 0
  },
  "regus": {
    "name": "レグス",
    "portrait": "images/monsters/character_regus_2_fullbody_20261123.webp",
    "scale": 1,
    "lift": 0
  },
  "remnes": {
    "name": "レムネス",
    "portrait": "images/monsters/character_remnes_3_fullbody_20261130.webp",
    "scale": 1,
    "lift": 0
  },
  "nemesion": {
    "name": "ネメシオン",
    "portrait": "images/monsters/motion/nemesion_v1_static.webp",
    "artException": {"file": "images/monsters/motion/nemesion_v1_static.webp", "reason": "竜の透過全身絵"},
    "scale": 1.08,
    "lift": 0
  },
  "false_dragon_alfa": {
    "name": "偽竜 code:alfa",
    "portrait": "images/monsters/motion/false_dragon_alfa_v2_static.webp",
    "artException": {"file": "images/monsters/motion/false_dragon_alfa_v2_static.webp", "reason": "偽竜の透過全身絵"},
    "monster": true,
    "scale": 1.08,
    "lift": 0
  }
});

const STORY_OFFSTAGE_NAMES=Object.freeze({contractor:'契約者', narrator:'情景', system:'システム',
  mob:'通行人', gatekeeper:'門番', traveler:'旅人', coachman:'御者'});
function storySpeakerName(id){
  return STORY_CHARACTERS[id]?.name||STORY_OFFSTAGE_NAMES[id]||'';
}

// Keep the authored speaker for portrait matching. Resolve the current name only for display.
function storySpeakerLabel(speaker,playerName){
  if(speaker!=='contractor'&&speaker!==STORY_OFFSTAGE_NAMES.contractor)return speaker;
  if(playerName===undefined&&typeof save!=='undefined')playerName=save?.progress?.tutorial?.playerName;
  return typeof playerName==='string'&&playerName.trim()||STORY_OFFSTAGE_NAMES.contractor;
}
