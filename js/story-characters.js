// Shared story art. Stage slots reference these IDs, independently of the displayed speaker name.
const STORY_CHARACTERS=Object.freeze({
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
    "portrait": "images/monsters/motion/false_dragon_alfa_v1_static.webp",
    "artException": {"file": "images/monsters/motion/false_dragon_alfa_v1_static.webp", "reason": "偽竜の透過全身絵"},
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
