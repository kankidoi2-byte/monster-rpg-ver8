// 第1部第1章 v3「片方だけの手袋」／場面「世界の狭間」
registerStoryScene({
  id:'ch01_ep01_between',title:'第1話　片方だけの手袋',background:'images/maps/world_between.webp',
  stage:{left:'gnosis',right:'galdra'},
  lines:[
    {id:'ch01_01_01',kind:'narration',text:'星の足場に、白い粉がひと筋こぼれた。ガルドラが鼻を寄せ、くしゃみをした。'},
    {id:'ch01_01_02',kind:'dialogue',speakerId:'gnosis',text:'雪だ。……向こうから、ここまで飛んできたんだ。'},
    {id:'ch01_01_03',kind:'narration',text:'裂け目から氷の翼が突き出た。ガルドラを抱えた契約者も、振り向いたグノーシスも、まとめて翼の上へすくい上げられた。'},
    {id:'ch01_01_04',kind:'dialogue',speakerId:'contractor',text:'ちょっと待て、まだガルドラの尻尾が――！'},
    {id:'ch01_01_05',kind:'dialogue',speakerId:'gnosis',text:'わっ、こっちが下なのかい！？'},
    {id:'ch01_01_06',kind:'narration',exit:['gnosis','galdra'],text:'竜は雪原の上でぐいと体を傾けた。三人は団子のように翼を転がり落ちた。竜は行き先を確かめもせず雲の中へ消えた。'}
  ]
});
