# フールズコード　サウンド第4弾の実装・検証記録

2026年12月27日　開発ブランチ `feature/sound-pack-04-20261227`
着手時の main は仕様書と同じ `5f5fc2aca7d6cfcef165eec6adefe95ce2095e55`。

[第4弾の仕様書](https://docs.google.com/document/d/1Zo_BIBDtJl68sG4xdappvn2Bhs2gBYIjm302XHk2SR4/edit?usp=drivesdk)と[追加JSON](https://drive.google.com/file/d/1H75TDYjgv4m6up5dTIi82BtDSF6V7byF/view?usp=drivesdk)を照合した。[採用フォルダ](https://drive.google.com/drive/folders/15rG7ATCeQLLdRih-kQsNyDzN1PucbPrT)の21件は指定ID・名前・取得サイズが一致。MP3は17件とも元ファイルとSHA-256が一致した。Driveの原本は変更していない。

## 変換と容量

全曲が48 kHz・ステレオ。FFmpeg 7.1.6 で `-map 0:a:0 -c:a aac -profile:a aac_low -ar 48000 -ac 2 -b:a 192k -movflags +faststart` を指定し、M4A（AAC-LC、目標192 kbps）に変換した。音量変更、カット、時間補正は行っていない。[検証データ](../scripts/sound-pack-04-assets.json)にID、変換条件、ハッシュ、PCMサンプル数、相関、継ぎ目の振幅を記録した。

|曲|Ogg形式|元の秒数|M4A秒数|元のバイト数|M4Aバイト数|実測kbps|ループ終点 → 始点（秒）|
|---|---|---:|---:|---:|---:|---:|---|
|ルクシア平原の戦闘|Opus|141.194437|141.188|2,976,477|3,464,351|194.719|140.188 → 67.594|
|アステラ平原・遥かなる星の海の戦闘|Vorbis|200.555000|200.555|3,812,889|4,963,898|196.097|199.955 → 135.199|
|女神の降臨（女神たちの共通曲）|Opus|255.638500|255.632|5,300,195|6,207,216|192.711|255.032 → 160.394|
|滅亡の星 ネメシオン（世界の危機）|Vorbis|171.261000|171.261|3,269,012|4,229,421|195.597|170.661 → 77.515|

4曲合計は 15,358,573 → 18,864,886 バイト（約17.99 MiB）。MP3は353,499バイト。音声の追加分は19,218,385バイト。アステラ平原と遥かなる星の海は同じファイルを使う。

第3弾と同じく前後を48 kHzのステレオ浮動小数点PCMへ復号した。先頭、10秒、ループ開始点、終了点を含む各2秒の区間で左右別に±2,400サンプルの相互相関を計算。全32比較でずれは0サンプル（0 ms）、最小相関係数は0.99628。AACの先頭PTSは−1,024、スキップ指定は1,024、再生開始は0秒。Opusの表示時間に含まれる先頭スキップとコンテナの丸めで長さに差が出ている。

## 仕様書7の確認結果

実機での聴感は未確認。以下はローカルの自動検査と波形測定。

|番号|内容|確認方法と結果|
|---:|---|---|
|1|3マップのイントロ|ゲームの選曲テストとChromiumの実音源で、3マップが指定の2ファイルを開始位置0秒から使うことを確認。ホーム曲のフェードは0.8秒。|
|2|専用曲|IDごとに通常・格上・ヌシを組み合わせて検査。実画面の戦闘開始でもエリシア、滅亡の星、通常ネメシオンの曲と遭遇音を確認。専用曲の2戦だけ格上指定にかかわらず encounterStrong。|
|3|継ぎ目|上表の4組をChromiumのOfflineAudioContextで48 kHz・左右別に前後100 msずつレンダリング。復号した終点直前と始点以後をつないだ波形との差の最大値は全曲0、無音の挿入なし。耳でのクリック音判定は未実施。|
|4|技と効果音|現行110件と旧316件を走査。属性音は最大1つ。水の斬撃は重ねず、炎の斬撃は従来どおり。弱点、防御、強打、回避、溜め、しっぽも検査した。|
|5|状態異常|実画面で味方の毒・麻痺と敵の眠り・凍結を付与し、ターン減少、毒のHP減少、混乱、再描画での再生を監視。単体検査では解除後の再付与とやけどの無音も確認。|
|6|攻撃力|1対1と複数戦で双方の上昇・低下、上下限、攻撃付きの技、前衛と控えへの薬の連続使用を確認。攻撃付きは0.33秒以上遅らせる。解除・交代・初期化には再生を追加していない。|
|7|逃走と敗北|実画面で撤退・敗北の音を確認。Chromiumの実音源と模擬Web Audio時計で逃走は直ちに、敗北は0.6秒の戦闘曲フェードと味方の戦闘不能音の両方が終わってから再生。BGM・SEの個別ミュート、出力先、結果の重複抑止、勝利の従来動作を検査。|
|8|ストーリー・チュートリアル|map_story、prologue_part2、tutorialの各リクエストに専用IDと格上条件も与え、従来のotherBattleと遭遇音なしを確認。|
|9|起動|変更前後とも初回タップ前の音声関連通信0件。初回タップ後はタイトル曲、既存効果音35件、マニフェストの37件。マニフェスト増加は4,414バイト。第4弾は戦闘開始まで取得しない。|
|10|iPhone・iPad|実機未確認。全曲のAAC-LC形式を検査し、Chromiumで復号とWeb Audio開始を確認。|

起動時間はChromiumのPixel 7設定、ローカル配信、新規プロファイルで計測。別のテストと同時に実行した初回の各5回の中央値は783 msと930 ms。単独計測では各1回の予備試行後、順番を交互にして各9回計測。ページ読み込み完了の中央値は変更前 1092 ms、変更後 634 ms。 端末や通信環境で変動するため、実機での速度は未確定。

## 技の割り当て

通常命中時の動作音と属性音を示す。弱点や回避などは既存の命中演出を優先する。爪は形状タグで選び、属性は技の並びの先頭から採用済みの音を1つ選ぶ。動作音との間隔は0.11秒。岩・石造・大地は無属性限定。月華水刃、流水斬り、蒼流連閃の3件は `slashWater` に水音が入っている。星・竜の属性音はなし。

|音|現行の装備対象|旧技にのみある名前|
|---|---|---|
|claw|フレイムクロー、竜のひっかき、星雲の爪、ボルテッククロー|神海の爪、星界の爪、滅星爪、偽神の爪、雷爪、グランボルトクロー、夜竜爪、光竜爪|
|water|水流弾、大波召喚、吸水、ストリームテイル、蒼海の突進、ハイドロスパイラル、命流採水、オルカアビス|水竜弾、神海の爪、海王瀑流、凍結クラッシュ、氷塊拳、大氷河クラッシュ、水霊弾、水鏡の波紋、アクアテイル、クリスタルウェーブ、蒼流の突撃、オルカウェーブ、アビステイル、深海の奔流、水圧診断、経絡の水針、鎮痛の水環|
|grass|リーフカッター、森の一撃、ポイズンニードル、ソーンホーン、若葉の突進、ガイアスラッシュ、トキシックガーデン、古森の波動|吸収、スパイクラッシュ、グランホーン、リーフスパーク、翠翼の突風、セラフィックリーフ、胞子弾、香草の投げ皿、煮立つ大鍋、仕込み包丁|
|thunder|雷撃、雷光弾、サンダーボルト、ボルテックストーム、サンダーストーム、ボルテッククロー、過負荷の蒼雷|雷つつき、雷鳴弾、パラライズショック、ライトニングチェイン、スパークダイブ、雷嵐、疾風迅雷、雷爪、雷岩砕き、グランボルトクロー、混成竜雷、引き槍、蓄雷突き、放電の楯、雷壁の槍陣、天雷迎撃、跳雷の円盤、磁縛ワイヤー、逆流コイル、跳雷トラップ、蒼電の投射器|
|ice|氷の拳、氷塊拳|なし|
|wind|突風、ゼファーカッター、追い風の封書、暴風刃、峡谷の風便、アペクスストーム|急降下、猛毒翔破、そよ風のひれ、エアスライド、スカイランページ、テンペストフィン、天嵐大旋回、猛毒天翔破、速達投函、追跡封印便、天路の急送、最終便の滑空、砂塵突き、熱風の穿槍|
|earth|石造拳、巨岩クラッシュ|なし|
|dark|影打ち、闇の波動、呪いの視線、影牙、ノクスエクリプス、衰弱の呪印、夜天竜牙、総決算の影札|ムーンシャドウ、黒インクの毒札、契約の抜け道、影札の取り立て、追徴の封印札、千契の紙吹雪、片刃の牽制、疼く呪鉄、血路の返し刃、呪鎖断ち、呪紋を断つ刃、明日を拓く黒刃、影弾掃射、影裂きミサイル、夜を裂く誘導弾|
|light|光雫弾、祈光弾、癒しの光弾、ルクスホーン、ジャッジメント、浄光のメス、コード・アルファ|聖光の槍、虚光砲、光芽弾、守光竜牙、ガルディオンレイ、光脈穿ち|

<details>
<summary>対象185件の技IDと再生順（新旧・同名を区別）</summary>

|区分|ID|技|属性|通常命中時の動作音・属性音|
|---|---|---|---|---|
|現行|`s110_016`|水流弾|water|water|
|現行|`s110_017`|大波召喚|water|water|
|現行|`s110_018`|吸水|water|water|
|現行|`s110_019`|リーフカッター|grass|slashLight → grass|
|現行|`s110_020`|森の一撃|grass|grass|
|現行|`s110_021`|ポイズンニードル|grass|grass|
|現行|`s110_022`|雷撃|thunder|thunder|
|現行|`s110_023`|雷光弾|thunder|thunder|
|現行|`s110_024`|サンダーボルト|thunder|thunder|
|現行|`s110_025`|突風|wind|wind|
|現行|`s110_026`|ゼファーカッター|wind|slashLight → wind|
|現行|`s110_027`|追い風の封書|wind|wind|
|現行|`s110_028`|光雫弾|light|light|
|現行|`s110_029`|祈光弾|light|light|
|現行|`s110_030`|癒しの光弾|light|light|
|現行|`s110_031`|影打ち|dark|dark|
|現行|`s110_032`|闇の波動|dark|dark|
|現行|`s110_033`|呪いの視線|dark|dark|
|現行|`s110_043`|フレイムクロー|fire|claw → fire|
|現行|`s110_044`|竜のひっかき|dragon|claw|
|現行|`s110_045`|星雲の爪|star|claw|
|現行|`s110_047`|影牙|dark|bite → dark|
|現行|`s110_051`|ストリームテイル|water|swing → water|
|現行|`s110_052`|ソーンホーン|grass|grass|
|現行|`s110_054`|ルクスホーン|light|light|
|現行|`s110_055`|氷の拳|ice|ice|
|現行|`s110_056`|石造拳|normal|earth|
|現行|`s110_057`|氷塊拳|ice|ice|
|現行|`s110_059`|若葉の突進|grass|grass|
|現行|`s110_060`|蒼海の突進|water|water|
|現行|`s110_069`|ハイドロスパイラル|water|water|
|現行|`s110_070`|命流採水|water|water|
|現行|`s110_071`|ガイアスラッシュ|grass|grass|
|現行|`s110_072`|トキシックガーデン|grass|grass|
|現行|`s110_073`|ボルテックストーム|thunder|thunder|
|現行|`s110_074`|サンダーストーム|thunder|thunder|
|現行|`s110_075`|暴風刃|wind|wind|
|現行|`s110_076`|峡谷の風便|wind|wind|
|現行|`s110_077`|ジャッジメント|light|light|
|現行|`s110_078`|浄光のメス|light|light|
|現行|`s110_079`|ノクスエクリプス|dark・dragon|dark|
|現行|`s110_080`|衰弱の呪印|dark|dark|
|現行|`s110_086`|ボルテッククロー|thunder|claw → thunder|
|現行|`s110_087`|夜天竜牙|dark|bite → dark|
|現行|`s110_090`|巨岩クラッシュ|normal|earth|
|現行|`s110_092`|オルカアビス|water|water|
|現行|`s110_093`|古森の波動|grass|grass|
|現行|`s110_094`|過負荷の蒼雷|thunder|thunder|
|現行|`s110_095`|アペクスストーム|wind・dragon|wind|
|現行|`s110_096`|コード・アルファ|light|light|
|現行|`s110_097`|総決算の影札|dark|dark|
|旧|`skill_freigal_02`|フレイムクロー|fire|claw → fire|
|旧|`skill_aquaron_01`|水流弾|water|water|
|旧|`skill_aquaron_03`|大波召喚|water|water|
|旧|`skill_highaquaron_01`|水竜弾|water|water|
|旧|`skill_highaquaron_03`|ハイドロスパイラル|water|water|
|旧|`skill_shenhairon_01`|神海の爪|water|claw → water|
|旧|`skill_shenhairon_03`|海王瀑流|water|water|
|旧|`skill_grassbeat_01`|リーフカッター|grass|slashLight → grass|
|旧|`skill_grassbeat_02`|吸収|grass|grass|
|旧|`skill_grassbeat_03`|森の一撃|grass|grass|
|旧|`skill_grassbeat_04`|ポイズンニードル|grass|grass|
|旧|`skill_grassbeat_06`|トキシックガーデン|grass|grass|
|旧|`skill_thornbeat_01`|ソーンホーン|grass|grass|
|旧|`skill_thornbeat_03`|スパイクラッシュ|grass|grass|
|旧|`skill_granbeat_01`|グランホーン|grass|grass|
|旧|`skill_granbeat_03`|ガイアスラッシュ|grass|grass|
|旧|`skill_rikasheef_01`|若葉の突進|grass|grass|
|旧|`skill_rikasheef_03`|リーフスパーク|grass|grass|
|旧|`skill_seralphia_01`|翠翼の突風|grass|grass|
|旧|`skill_seralphia_03`|セラフィックリーフ|grass|grass|
|旧|`skill_nightmare_01`|影打ち|dark|dark|
|旧|`skill_nightmare_02`|呪いの視線|dark|dark|
|旧|`skill_nightmare_03`|闇の波動|dark|dark|
|旧|`skill_volteck_01`|雷つつき|thunder|thunder|
|旧|`skill_volteck_02`|急降下|wind|wind|
|旧|`skill_volteck_03`|雷鳴弾|thunder|thunder|
|旧|`skill_volteck_04`|サンダーボルト|thunder|thunder|
|旧|`skill_volteck_05`|パラライズショック|thunder|thunder|
|旧|`skill_volteck_06`|サンダーストーム|thunder|thunder|
|旧|`skill_volteck_07`|ライトニングチェイン|thunder|thunder|
|旧|`skill_spaquinn_01`|雷撃|thunder|thunder|
|旧|`skill_spaquinn_02`|突風|wind|wind|
|旧|`skill_spaquinn_03`|スパークダイブ|thunder|thunder|
|旧|`skill_voltax_01`|雷嵐|thunder|thunder|
|旧|`skill_voltax_02`|暴風刃|wind|slashLight → wind|
|旧|`skill_voltax_03`|ボルテックストーム|thunder|thunder|
|旧|`skill_voltax_04`|疾風迅雷|thunder・wind|thunder|
|旧|`skill_icegolem_01`|氷の拳|ice|ice|
|旧|`skill_icegolem_03`|凍結クラッシュ|water|water|
|旧|`skill_proto_icegolem_04`|石造拳|normal|earth|
|旧|`skill_proto_icegolem_05`|巨岩クラッシュ|normal|earth|
|旧|`skill_proto_icegolem_01`|氷塊拳|water|water|
|旧|`skill_proto_icegolem_03`|大氷河クラッシュ|water|water|
|旧|`skill_elysia_01`|光雫弾|light|light|
|旧|`skill_elysia_prayer_01`|祈光弾|light|light|
|旧|`skill_hikari_01`|聖光の槍|light|light|
|旧|`skill_hikari_03`|ジャッジメント|light|light|
|旧|`skill_nemes_02`|竜のひっかき|dragon|claw|
|旧|`skill_nemesia_01`|星雲の爪|star|claw|
|旧|`skill_nemesion_01`|星界の爪|star|claw|
|旧|`skill_doom_nemesion_01`|滅星爪|star|claw|
|旧|`skill_suiren_01`|水霊弾|water|water|
|旧|`skill_suiren_03`|水鏡の波紋|water|water|
|旧|`skill_false_dragon_alfa_01`|虚光砲|light|light|
|旧|`skill_false_dragon_alfa_02`|偽神の爪|normal|claw|
|旧|`skill_false_dragon_alfa_03`|コード・アルファ|light|light|
|旧|`skill_morglum_01`|胞子弾|grass|grass|
|旧|`skill_morglum_03`|古森の波動|grass|grass|
|旧|`skill_volmoog_01`|雷爪|thunder|claw → thunder|
|旧|`skill_volmoog_03`|ボルテッククロー|thunder|claw → thunder|
|旧|`skill_gran_volmoog_01`|雷岩砕き|thunder|thunder|
|旧|`skill_gran_volmoog_03`|グランボルトクロー|thunder|claw → thunder|
|旧|`skill_orcana_01`|アクアテイル|water|swing → water|
|旧|`skill_orcana_02`|蒼海の突進|water|water|
|旧|`skill_orcana_03`|クリスタルウェーブ|water|water|
|旧|`skill_orca_stream_01`|ストリームテイル|water|swing → water|
|旧|`skill_orca_stream_02`|蒼流の突撃|water|water|
|旧|`skill_orca_stream_03`|オルカウェーブ|water|water|
|旧|`skill_orca_abyss_01`|アビステイル|water|swing → water|
|旧|`skill_orca_abyss_02`|深海の奔流|water|water|
|旧|`skill_orca_abyss_03`|オルカアビス|water|water|
|旧|`skill_kimeragna_01`|猛毒翔破|wind|wind|
|旧|`skill_sylphin_01`|そよ風のひれ|wind|wind|
|旧|`skill_sylphin_02`|エアスライド|wind|wind|
|旧|`skill_zephyray_01`|ゼファーカッター|wind|slashLight → wind|
|旧|`skill_zephyray_03`|スカイランページ|wind|wind|
|旧|`skill_tempestray_01`|テンペストフィン|wind|wind|
|旧|`skill_tempestray_03`|天嵐大旋回|wind|wind|
|旧|`skill_nocle_01`|影牙|dark|bite → dark|
|旧|`skill_noclaid_01`|ムーンシャドウ|dark|dark|
|旧|`skill_noclaid_02`|夜竜爪|dragon|claw|
|旧|`skill_noxvelg_01`|夜天竜牙|dark|bite → dark|
|旧|`skill_noxvelg_03`|ノクスエクリプス|dark・dragon|dark|
|旧|`skill_luxseed_01`|光芽弾|light|light|
|旧|`skill_luxiard_01`|ルクスホーン|light|light|
|旧|`skill_luxiard_02`|光竜爪|dragon|claw|
|旧|`skill_lux_galdion_01`|守光竜牙|light|bite → light|
|旧|`skill_lux_galdion_03`|ガルディオンレイ|light・dragon|light|
|旧|`skill_kimeragna_apex_01`|猛毒天翔破|wind|wind|
|旧|`skill_kimeragna_apex_02`|混成竜雷|thunder・dragon|thunder|
|旧|`skill_kimeragna_apex_03`|アペクスストーム|wind・dragon|wind|
|旧|`skill_character_brigitte_2_01`|引き槍|thunder|thunder|
|旧|`skill_character_brigitte_2_03`|蓄雷突き|thunder|thunder|
|旧|`skill_character_brigitte_3_01`|放電の楯|thunder|thunder|
|旧|`skill_character_brigitte_3_03`|雷壁の槍陣|thunder|thunder|
|旧|`skill_character_brigitte_4_03`|天雷迎撃|thunder|thunder|
|旧|`skill_character_tobia_2_01`|追い風の封書|wind|wind|
|旧|`skill_character_tobia_2_03`|速達投函|wind|wind|
|旧|`skill_character_tobia_3_01`|峡谷の風便|wind|wind|
|旧|`skill_character_tobia_3_03`|追跡封印便|wind|wind|
|旧|`skill_character_tobia_4_01`|天路の急送|wind|wind|
|旧|`skill_character_tobia_4_03`|最終便の滑空|wind|wind|
|旧|`skill_character_selene_2_01`|水圧診断|water|water|
|旧|`skill_character_selene_2_03`|経絡の水針|water|water|
|旧|`skill_character_selene_3_01`|浄光のメス|light|light|
|旧|`skill_character_selene_3_03`|鎮痛の水環|water|water|
|旧|`skill_character_selene_4_01`|命流採水|water|water|
|旧|`skill_character_selene_4_03`|光脈穿ち|light|light|
|旧|`skill_character_safira_2_03`|砂塵突き|wind|wind|
|旧|`skill_character_safira_3_03`|熱風の穿槍|wind|wind|
|旧|`skill_character_bordo_2_03`|香草の投げ皿|grass|grass|
|旧|`skill_character_bordo_3_01`|煮立つ大鍋|grass|grass|
|旧|`skill_character_bordo_4_01`|仕込み包丁|grass|grass|
|旧|`skill_character_lize_2_03`|黒インクの毒札|dark|dark|
|旧|`skill_character_lize_3_01`|契約の抜け道|dark|dark|
|旧|`skill_character_lize_3_02`|影札の取り立て|dark|dark|
|旧|`skill_character_lize_3_03`|追徴の封印札|dark|dark|
|旧|`skill_character_lize_4_01`|千契の紙吹雪|dark|dark|
|旧|`skill_character_lize_4_03`|総決算の影札|dark|dark|
|旧|`skill_character_regus_2_01`|片刃の牽制|dark|dark|
|旧|`skill_character_regus_2_03`|疼く呪鉄|dark|dark|
|旧|`skill_character_regus_3_01`|血路の返し刃|dark|dark|
|旧|`skill_character_regus_3_03`|呪鎖断ち|dark|dark|
|旧|`skill_character_regus_4_01`|呪紋を断つ刃|dark|dark|
|旧|`skill_character_regus_4_03`|明日を拓く黒刃|dark|dark|
|旧|`skill_character_nico_2_01`|跳雷の円盤|thunder|thunder|
|旧|`skill_character_nico_2_03`|磁縛ワイヤー|thunder|thunder|
|旧|`skill_character_nico_3_01`|逆流コイル|thunder|thunder|
|旧|`skill_character_nico_3_03`|跳雷トラップ|thunder|thunder|
|旧|`skill_character_nico_4_01`|蒼電の投射器|thunder|thunder|
|旧|`skill_character_nico_4_03`|過負荷の蒼雷|thunder|thunder|
|旧|`skill_character_vera_3_02`|影弾掃射|dark|dark|
|旧|`skill_character_vera_4_02`|影裂きミサイル|dark|dark|
|旧|`skill_character_vera_5_02`|夜を裂く誘導弾|dark|dark|

</details>

## 変更ファイル

- `audio/bgm/bgm_battle_doom_nemesion.m4a`
- `audio/bgm/bgm_battle_goddess.m4a`
- `audio/bgm/bgm_battle_light_plain.m4a`
- `audio/bgm/bgm_battle_starry_plain.m4a`
- `audio/se/jingle_defeat.mp3`
- `audio/se/se_battle_buff.mp3`
- `audio/se/se_battle_claw.mp3`
- `audio/se/se_battle_dark.mp3`
- `audio/se/se_battle_debuff.mp3`
- `audio/se/se_battle_earth.mp3`
- `audio/se/se_battle_escape.mp3`
- `audio/se/se_battle_grass.mp3`
- `audio/se/se_battle_ice.mp3`
- `audio/se/se_battle_light.mp3`
- `audio/se/se_battle_thunder.mp3`
- `audio/se/se_battle_water.mp3`
- `audio/se/se_battle_wind.mp3`
- `audio/se/se_status_freeze.mp3`
- `audio/se/se_status_paralysis.mp3`
- `audio/se/se_status_poison.mp3`
- `audio/se/se_status_sleep.mp3`
- `docs/sound-pack-04-verification.md`
- `index.html`
- `js/battle-renewal.js`
- `js/battle-rules.js`
- `js/battle-view.js`
- `js/game-audio-ui.js`
- `js/game-audio.js`
- `js/items.js`
- `js/multi-battle.js`
- `js/notices-data.js`
- `js/update-releases.js`
- `scripts/sound-pack-04-assets.json`
- `scripts/test-game-audio-browser.mjs`
- `scripts/test-game-audio-integration.mjs`
- `scripts/test-game-audio.mjs`
- `scripts/test-pwa-browser.mjs`
- `sound-manifest.json`

## 検査の範囲

- `npm run check:sound` 合格。再生対象68ファイルの復号、音声設定とセーブの分離、再読み込み、デスクトップとPixel 7設定のタイトル出力も検査した。
- `check:syntax`、`check:notices`、`check:battle-items`、`check:battle-items-browser`、`check:battle-flow-b01-b05`、`check:traits`、`check:battle-renewal`、`check:monster-status` は個別に合格。
- 既存のCIと同じ配信用スクリプトの固定版（6d345d8）を参照したローカルのオフライン検査が合格。初期キャッシュへの音声混入なし。全件ダウンロードの中断・再開も確認した。
- ローカルの `npm run check` は漂流記録のテストでランクアップ画面がタップを遮り中断。変更前・変更後とも `npm run check:drift-record` の単独再実行は合格した。全検査の一括合格は未確認。

## 統合・公開時の確認事項

開発用の変更のみ。公開側の検証スクリプトはマニフェストから参照先を列挙し、音声単位で照合する。公開側は変更していない。公開時は該当する開発コミットに対し、マニフェストと音声のコピー、配信後のハッシュ、キャッシュ更新を確認する。公開準備で12月28日付のお知らせと通常の更新記録（20261228.1）を追加した。
