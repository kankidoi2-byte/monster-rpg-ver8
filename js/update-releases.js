/* The first row is the permanent migration baseline (no gift for this row).
 * Append releases oldest-first. Never edit or drop a published row.
 * From 2026-12-15 use YYYYMMDD.N (JST, N starts at 1 each day).
 * Set index.html's update-releases.js?v= to the new latest version.
 * Optional extraRewards use the same records as gifts-data.js.
 */
const UPDATE_RELEASES = [
  {version:'8.0.1',date:'2026-11-21',change:'アップデートごとにプレゼントBOXへ報酬が届くようになりました。'},
  {version:'8.0.2',date:'2026-11-21',change:'画質を保ったまま、タイトルや会話、仲間の編成で画像を読み込む待ち時間を短くしました。'},
  {version:'8.0.3',date:'2026-11-22',change:'エリシア、光祈の巫女エリシア、光の女神エリシアの立ち絵をホームと戦闘に追加しました。'},
  {version:'8.0.4',date:'2026-11-22',change:'接雷の従士ブリジット、雷壁騎士ブリジット、城塞隊長ブリジットの立ち絵をホームと戦闘に追加しました。'},
  {version:'8.0.5',date:'2026-11-22',change:'風便見習いトビア、峡谷便使いトビア、天路伝令長トビアの立ち絵をホームと戦闘に追加しました。'},
  {version:'8.0.6',date:'2026-11-22',change:'流炉職人ローデン、戦炉術師ローデン、百錬の炉匠ローデンの立ち絵をホームと戦闘に追加しました。'},
  {version:'8.0.7',date:'2026-11-23',change:'巡回水医セレネ、水脈医セレネ、命泉の医導師セレネの立ち絵をホームと戦闘に追加しました。'},
  {version:'8.0.8',date:'2026-11-23',change:'隊商槍士サフィラ、砂嵐槍士サフィラ、紅砂護商長サフィラの立ち絵をホームと戦闘に追加しました。'},
  {version:'8.0.9',date:'2026-11-23',change:'新入りのボルド、熟練のボルド、司厨長ボルドの立ち絵をホームと戦闘に追加しました。'},
  {version:'8.0.10',date:'2026-11-23',change:'札売り娘リゼ、影札師リゼ、千契の奇術頭リゼの立ち絵をホームと戦闘に追加しました。'},
  {version:'8.0.11',date:'2026-11-23',change:'傷負いの剣士レグス、呪鉄剣士レグス、断呪の紫刃レグスの立ち絵をホームと戦闘に追加しました。'},
  {version:'8.0.12',date:'2026-11-24',change:'経験値データのまとめ使いとショップのまとめ買いに対応し、属性・状態異常の表示とアイテムのイラストを更新しました。'},
  {version:'8.0.13',date:'2026-11-25',change:'全身立ち絵がある仲間や敵は、バトル開始時や交代時から立ち絵で表示されるようになりました。'},
  {version:'8.0.14',date:'2026-11-26',change:'序章前半のミッションと第13話の退避条件の案内、会話送りボタンを修正しました。'},
  {version:'8.0.15',date:'2026-11-27',change:'命中音のなかった技と弱点命中、HP回復に効果音を追加しました。'},
  {version:'8.0.16',date:'2026-11-27',change:'序章後半の会話で、再び話し始めた人物の立ち絵が表示されるようになりました。'},
  {version:'8.0.17',date:'2026-11-27',change:'序章の会話で、トビアなど8人の立ち絵の背景が隣の人物や風景を隠す不具合を修正しました。'},
  {version:'8.0.18',date:'2026-11-27',change:'タイトル画面の最初のタップで曲が流れ、2回目でゲームが始まるようになりました。'},
  {version:'8.0.19',date:'2026-11-27',change:'お知らせを以前のカード表示に戻し、同じ変更が重複して表示される不具合を修正しました。'},
  {version:'8.0.20',date:'2026-11-28',change:'戦闘中と技の説明で、状態異常の名前を「ねむり」「こんらん」に統一しました。'},
  {version:'8.0.21',date:'2026-11-28',change:'画面やお知らせで使う「キャラクター」「契約者ランク」などの呼び方をそろえました。'},
  {version:'8.0.22',date:'2026-11-28',change:'ホームのお気に入りがレベル進化後の姿を引き継ぐようにしました。'},
  {version:'8.0.23',date:'2026-11-29',change:'ランク報酬の空表示を1か所にし、錬成の最終確認から重複する説明を省きました。'},
  {version:'8.0.24',date:'2026-11-29',change:'メニューと上部バーの表示、特殊進化の個体選択、プレゼントBOXの報酬欄と送り主の表記を修正しました。'},
  {version:'8.0.25',date:'2026-11-29',change:'セーブ読込の取り消し、ガチャの提供割合のタップ操作、救援報告の報酬表示を改善しました。'},
  {version:'8.0.26',date:'2026-11-29',change:'プレゼントBOXの再確認、属性相性表の等倍説明、プロフィールごとのプレイ記録送信設定を追加しました。'},
  {version:'8.0.27',date:'2026-11-30',change:'序章のエルナに台詞ごとの表情を追加し、契約書・鉱石・骨の6種類の画像を透過しました。'},
  {version:'8.0.28',date:'2026-11-30',change:'レムネス3形態の立ち絵をホームと戦闘に追加し、序章の会話にも記憶騎装レムネスの立ち絵を追加しました。'},
  {version:'8.0.29',date:'2026-11-30',change:'ホームと戦闘にニコの3形態の立ち絵を追加しました。序章の会話にも、もの作り少年ニコの立ち絵が登場します。'},
  {version:'8.0.30',date:'2026-11-30',change:'ホームと戦闘にミレーユの3形態の立ち絵を追加しました。序章の会話には、流れ芸人ミレーユの立ち絵が登場します。'},
  {version:'8.0.31',date:'2026-11-30',change:'ホームと戦闘に、人間兵器ヴェーラ、黒炎戦姫ヴェーラ、終焉の殲滅姫ヴェーラの立ち絵を追加しました。'},
  {version:'8.0.32',date:'2026-12-01',change:'世界地図の閉じるボタンの「×」を中央にそろえました。'},
  {version:'8.0.33',date:'2026-12-01',change:'一部の技カードに、名を持つ使い手のための効果を追加しました。'},
  {version:'8.0.34',date:'2026-12-01',change:'序章の終幕後、世界地図から素材クエスト「電脳回廊」へ出発できるようになりました。'},
  {version:'8.0.35',date:'2026-12-01',change:'世界地図で選んだ場所の丸いピンがずれて地名に重なる表示を修正しました。'},
  {version:'8.0.36',date:'2026-12-01',change:'序章の終幕後、ホームで漂流記録を見届けて品物を拾えるようになりました。'},
  {version:'8.0.37',date:'2026-12-02',change:'草原・火山の物語で、戦闘後の会話を再開して次の話へ進めるように修正しました。'},
  {version:'8.0.38',date:'2026-12-02',change:'序章前半で進行の保存に失敗したとき、その場からやり直せるようになりました。'},
  {version:'8.0.39',date:'2026-12-02',change:'序章・草原・火山の会話と読み返しで、立ち絵の位置と演出の表示を修正しました。'},
  {version:'8.0.40',date:'2026-12-03',change:'スマホでホームの会話、世界地図、戦闘などの表示と操作を改善しました。'},
  {version:'8.0.41',date:'2026-12-03',change:'セーブの復旧時に元データを保護し、仲間が多いときの一覧と編成を速くしました。'},
  {version:'8.0.42',date:'2026-12-03',change:'初回の読み込み後、圏外でもバトルやストーリーを遊べるようになりました。'},
  {version:'8.0.43',date:'2026-12-04',change:'保存停止中の案内を開いても、縦画面のホームをスクロールして操作できるようにしました。'},
  {version:'8.0.44',date:'2026-12-05',change:'キャラクターガチャの結果で、重複した仲間の説明文を省き、初入手の印を見分けやすくしました。'},
  {version:'8.0.45',date:'2026-12-05',change:'序章の技合成・技装備と無料のキャラクター契約を専用画面で体験できるようにしました。'},
  {version:'8.0.46',date:'2026-12-05',change:'物語で主人公が話すとき、名札と会話ログに序章で付けた名前が表示されるようになりました。'},
  {version:'8.0.47',date:'2026-12-06',change:'序章と草原・火山の物語にモンスターの立ち絵を追加しました。'},
  {version:'8.0.48',date:'2026-12-07',change:'序章とマップストーリーの各話に、タップで飛ばせるタイトル画面を追加しました。'},
  {version:'8.0.49',date:'2026-12-12',change:'バトルの技名、HPの減り方、勝利の演出を見直しました。'},
  {version:'8.0.50',date:'2026-12-12',change:'技合成に「おまかせ」を追加し、素材選びから合成までを1画面にまとめました。'},
  {version:'8.0.51',date:'2026-12-14',change:'序章の世界「プロトピア」と王都プリミア、14か所の地名を地図や図鑑に表示しました。'},
  {version:'8.0.52',date:'2026-12-15',change:'ゲーム名を「フールズコード」に変更し、タイトル画面とアプリアイコンに白竜と黒竜のロゴを採用しました。'},
  {version:'20261215.1',date:'2026-12-15',change:'診断画面と、コピー・共有する要約を短くまとめました。'},
  {version:'20261221.1',date:'2026-12-21',change:'シルヴァの森をはじめとする5つのマップに戦闘曲を追加し、技や防御の効果音を増やしました。'},
  {version:'20261221.2',date:'2026-12-21',change:'設定で、プレイ記録に含まれる内容を確認できるよう説明を更新しました。'},
  {version:'20261222.1',date:'2026-12-22',change:'序章第15話の崩れた礼拝所を、月明かりが差す夜の風景に変更しました。'},
  {version:'20261224.1',date:'2026-12-24',change:'勝利時と漂流記録の「金色の記録」で流れるファンファーレに、BGMの音量とミュートが反映されるようになりました。'},
  {version:'20261226.1',date:'2026-12-26',change:'仲間の記録を確認できないデータで、正常なバックアップが上書きされる不具合を修正しました。'},
  {version:'20261227.1',date:'2026-12-27',change:'初級剣士エルナなど4体の待機中の動きを新しくし、技を使うときに相手のほうへ踏み込むようにしました。'},
  {version:'20261228.1',date:'2026-12-28',change:'ルクシア平原やアステラ平原などの戦闘に4曲を追加し、爪や属性攻撃、状態異常、逃走、敗北などに音を付けました。'},
  {version:'20261230.1',date:'2026-12-30',change:'序章の共闘と連戦の案内、タイトル、仲間の編成画面を見やすくしました。'},
  {version:'20270103.1',date:'2027-01-03',change:'会話では話し手を星で示し、操作の案内と選択肢を見やすくしました。'},
  {version:'20270103.2',date:'2027-01-03',change:'5系統の連鎖ミッションと、報酬のまとめ受け取りを追加しました。'},
  {version:'20270103.3',date:'2027-01-03',change:'オルカアビス、アポカリプスノヴァ、錬核崩砕、コード・アルファに「名の効果」を追加しました。'},
  {version:'20270103.4',date:'2027-01-03',change:'序章と草原・火山の物語で、戦闘に勝ったあとに結果を確認できるようになりました。'},
  {version:'20270103.5',date:'2027-01-03',change:'序章を全36話に書き直しました。第1話から読み始められます。'}
];

const UpdateReleases = (() => {
  const LIMIT = 20;
  const baseline = UPDATE_RELEASES[0].version;
  const current = UPDATE_RELEASES.at(-1).version;
  const rewards = {small:[{kind:'coins',amount:100},{kind:'bless',amount:10}]};
  const dates = new Map(UPDATE_RELEASES.map(r=>[r.version,r.date]));
  function monthDay(date){
    const [,month,day]=date.split('-');
    return Number(month)+'/'+Number(day);
  }
  function giftTitle(version,createdAt){
    const date=dates.get(version);
    if(date)return 'アップデート報酬（'+monthDay(date)+'）';
    // A receipt can outlive its catalog row (for example when opening an older build).
    // Only use a complete timestamp with an explicit zone, so it cannot depend on the device zone.
    if(typeof createdAt==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(createdAt)){
      const time=Date.parse(createdAt), calendarDate=createdAt.slice(0,10);
      const midnight=Date.parse(calendarDate+'T00:00:00Z');
      if(Number.isFinite(time)&&Number.isFinite(midnight)&&new Date(midnight).toISOString().startsWith(calendarDate+'T')){
        const jstDate=new Date(time+9*3600000);
        return 'アップデート報酬（'+(jstDate.getUTCMonth()+1)+'/'+jstDate.getUTCDate()+'）';
      }
    }
    return 'アップデート報酬';
  }
  function parts(version){
    if(typeof version!=='string'||!/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*))?$/.test(version))return null;
    const numbers=version.split('.').map(Number);
    if(!numbers.every(Number.isSafeInteger))return null;
    return [numbers[0],numbers[1],numbers[2]??0];
  }
  function compare(a,b){
    const first=parts(a),second=parts(b);
    return first[0]-second[0]||first[1]-second[1]||first[2]-second[2];
  }
  function normalize(state){
    const delivered=parts(state?.delivered)?state.delivered:baseline;
    const pending=Array.isArray(state?.pending)?[...new Set(state.pending.filter(v=>parts(v)&&compare(v,baseline)>0&&compare(v,delivered)<=0))]:[];
    return {delivered,pending:pending.sort(compare).slice(-LIMIT)};
  }
  function advance(state){
    const next=normalize(state);
    // Do not rewind markers or erase gifts from a newer build on downgrade.
    if(compare(next.delivered,current)>=0)return next;
    return normalize({
      delivered:current,
      pending:[...next.pending,...UPDATE_RELEASES.slice(1).filter(r=>compare(r.version,next.delivered)>0).map(r=>r.version)]
    });
  }
  function gifts(state){
    const pending=new Set(normalize(state).pending);
    // Newest version first even when several releases share the same date.
    return UPDATE_RELEASES.slice(1).map(release=>{
      if(!pending.has(release.version))return null;
      const tier='small';
      return {
        id:release.version,key:'update:'+release.version,source:'update',tier,
        title:giftTitle(release.version),letter:release.change,
        createdAt:new Date(release.date+'T00:00:00+09:00').toISOString(),until:null,
        rewards:[...rewards[tier],...(release.extraRewards||[])]
      };
    }).filter(Boolean).reverse();
  }
  return {current,parts,compare,normalize,advance,gifts,giftTitle};
})();
