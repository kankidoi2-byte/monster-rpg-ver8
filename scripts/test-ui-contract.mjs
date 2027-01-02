import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const index = read('index.html');
const save = read('js/save.js');
const data = read('js/data.js');
const dex = read('js/dex.js');
const diagnosticsUi = read('js/diagnostics-ui.js');
const uiCss = read('css/ui-redesign.css');

const errors = [];
const expect = (condition, message) => {
  if (!condition) errors.push(message);
};


const navigationContext=vm.createContext({});
const uiSource=read('js/ui.js');
vm.runInContext(uiSource.slice(uiSource.indexOf('function appNavigationSection('),uiSource.indexOf('function updateAppNavigation(')),navigationContext);
for(const screen of ['gachaHub','itemGacha','characterGacha','skillGacha'])
  expect(navigationContext.appNavigationSection(screen)==='gacha', screen+' must select the gacha navigation');
for(const screen of ['party','partySet','growthHub','fusion','alchemy','evolution'])
  expect(navigationContext.appNavigationSection(screen)==='monsters', screen+' must select monster navigation');
const bottomNav=index.match(/<nav class="app-bottom-nav"[\s\S]*?<\/nav>/)?.[0]||'';
expect([...bottomNav.matchAll(/data-nav="([^"]+)"/g)].map(match=>match[1]).join(',')==='home,monsters,battle,gacha,more','bottom navigation must keep five ordered destinations');
expect((index.match(/data-nav="growth"/g)||[]).length===1,'the tutorial growth target must uniquely identify the roster tab');
expect(!index.includes('‹ ガチャ一覧'),'the adopted view must not return through a removed list');
for(const tab of ['character','skill','item'])expect(index.includes(`data-gacha-tab="${tab}"`),tab+' tab is reachable');

const saveKey = 'mb_v95c';
const gameName='フールズコード';
expect(index.includes(`<title>${gameName}</title>`), 'browser title must use the public game name without a version');
expect(index.includes(`<div class="app-brand">${gameName}</div>`), 'top bar must use the public game name');
expect(read('english/index.html').includes(`｜${gameName}</title>`) && read('english/app.js').includes(gameName), 'English notebook must reference the public game name');
expect(read('life-quest/index.html').includes(`>${gameName}へ</a>`), 'Life Quest must link back under the public game name');
const titleMarkup=(index.match(/<div id="titleScreen"[^>]*>[\s\S]*?<\/div>\s*<header class="app-topbar"/)?.[0]||'').replace(/<!--[\s\S]*?-->/g,'');
expect(titleMarkup.includes('class="title-logo"') && titleMarkup.includes(`alt="${gameName}"`), 'title logo must have the public game name as alt text');
expect(!index.includes('class="title-version"') && !/Ver\s*\d/i.test(titleMarkup), 'title screen must not expose a version badge');
expect(!/document\.title\s*=/.test(read('js/init.js')), 'title initialization must not restore the version');
expect(!index.includes('Ver8.0 Claude'), 'obsolete development attribution must not remain player-visible');
expect(save.includes(`const SAVE_KEY = '${saveKey}'`), `primary save key must keep ${saveKey}`);
expect(save.includes('safeStorageGet(SAVE_KEY)'), `save loader must use protected ${saveKey} access`);
expect(save.includes('safeStorageSet(SAVE_KEY,raw)'), `save writer must use protected ${saveKey} access`);
expect(save.includes("replaceSaveExplicitly(initSave(),[],'reset')"), `save reset must use the protected explicit replacement path for ${saveKey}`);

const starterIds = ['elna_beginner', 'freigal', 'aquaron', 'grassbeat', 'volteck'];
starterIds.forEach(id => expect(data.includes(`id:'${id}'`) || data.includes(`id: '${id}'`), `starter id is missing: ${id}`));
expect(!data.includes("grass:'images/maps/grass.webp'"), 'unused duplicate grass map alias must stay removed');
expect(!data.includes("snow:'images/maps/snow.webp'"), 'unused duplicate snow map alias must stay removed');
expect(data.includes("const INITIAL_PARTY_IDS=Object.freeze(['elna_beginner','freigal','aquaron'])"), 'initial party must exclude Grassbeat and Volteck');
expect(save.includes('INITIAL_PARTY_IDS.forEach(id => addInstance(id, 1, 0))'), 'save initialization must use the shared initial-party definition');

const screenIds = [
  'home', 'gachaHub', 'growthHub', 'moreMenu', 'contractorRank', 'contractorRankRewards', 'contractorTitles', 'notices', 'diagnosticsScreen', 'expedition', 'evolution', 'partySet', 'battleChoices',
  'battleItemSelect', 'contractConfirm', 'battle', 'fusion', 'alchemy',
  'alchemyConfirm', 'alchemyResult', 'shop', 'party',
  'skillEdit', 'typeChart', 'dexHub', 'dex', 'mapDex', 'itemDex'
];
screenIds.forEach(id => {
  const pattern = new RegExp(`<section\\s+id=["']${id}["'][^>]*class=["'][^"']*screen`);
  expect(pattern.test(index), `required screen is missing: #${id}`);
});

const criticalDomIds = [
  'titleScreen', 'currentPartyView', 'partySelectList', 'battleChoiceList',
  'battleMapBanner', 'pName', 'pVis', 'pHpBar', 'pHpTrail', 'pHpText', 'pExpBar',
  'eName', 'eVis', 'eHpBar', 'eHpTrail', 'eHpText', 'commands', 'multiTargetSelect',
  'battleSwitchButton', 'kokoroLinkButton', 'battleSkillButton', 'battleItemButton',
  'battleCommandTitle', 'itemText', 'log', 'battleOutcome', 'next'
];
criticalDomIds.forEach(id => expect(index.includes(`id="${id}"`), `required UI contract is missing: #${id}`));

expect(index.includes('class="title-logo"') && index.includes('class="title-touch"'), 'preserved title artwork hooks are missing');
expect(index.includes('class="app-bottom-nav"'), 'new five-item navigation is missing');
expect(index.includes('class="home-adventure"'), 'new battle-first home entry is missing');
expect(index.includes('id="homeNoticePreview"'), 'home notice preview is missing');
expect(index.includes('id="noticeList"'), 'notice history list is missing');
expect(index.includes('id="contractorRankView"') && index.includes('onclick="showContractorRank()"'), 'dynamic contractor Rank header entry is missing');
expect(index.includes('id="contractorRankContent"') && read('js/ui.js').includes('function renderContractorRank'), 'contractor Rank details UI is missing');
expect(index.includes('id="contractorRankUpOverlay"') && read('js/ui.js').includes('function closeContractorRankUp'), 'contractor Rank-up presentation is missing');
expect(index.includes('id="contractorTitleContent"') && index.includes('onclick="showContractorTitles()"'), 'contractor title menu entry or screen is missing');
expect(read('js/ui.js').includes('function renderContractorTitles') && read('js/ui.js').includes('function setContractorTitle'), 'contractor title equip UI is missing');
const titleAction=uiSource.slice(uiSource.indexOf('function setContractorTitle('),uiSource.indexOf('function contractorRankUpCanPresent('));
expect(/commitSaveMutation\(\(\)=>\{[^}]*equipContractorTitle\(titleId\|\|null\)/.test(titleAction) && titleAction.includes('showCommittedSaveResult('), 'contractor title selection must commit through the shared rollback path before success presentation');
expect(index.includes('称号を1つ選んで飾る(能力は変わらない)') && read('js/ui.js').includes('ランクで能力や機能は変わらない'), 'contractor titles must clearly remain cosmetic only');
expect(index.includes('id="contractorRewardContent"') && read('js/ui.js').includes('function renderContractorRankRewards'), 'contractor Rank reward screen is missing');
expect(read('js/ui.js').includes('function claimContractorRewardUi') && read('js/ui.js').includes('function claimAllContractorRewardsUi'), 'individual and bulk contractor Rank reward actions are missing');
expect(read('js/ui.js').includes('claimContractorRankReward(rank)') && read('js/ui.js').includes('claimAllContractorRankRewards()'), 'contractor Rank reward UI is not wired to the reward engine');
expect(index.includes('class="screen battle-screen"'), 'portrait-first battle screen is missing');
expect(index.includes('class="cmd battle-command-dock"'), 'fixed battle command dock is missing');
expect(index.includes('class="battle-command-pad"'), 'five-way battle command pad is missing');
expect(!index.includes('onclick="askUseContractScroll()">🤝 契約</button>'), 'contract must not remain as an independent battle command');
expect(index.includes('契約書は勝利後に使う'), 'battle item guidance must explain post-battle contracting');
expect(read('js/battle-view.js').includes('function toggleBattleSkillPanel'), 'collapsible battle skill panel is missing');
expect(!read('js/battle-view.js').includes('契約可'), 'battle command must not advertise contracting before victory');
expect(read('js/battle-view.js').includes('function playBattleImpact'), 'battle impact feedback is missing');
expect(read('js/battle-view.js').includes('function showBattleOutcome'), 'battle outcome feedback is missing');
expect(read('js/battle-view.js').includes('function openBattleSwitchPicker'), 'manual battle-switch picker is missing');
expect(read('js/battle-flow.js').includes('function performManualPartySwitch'), 'manual battle-switch turn flow is missing');
expect(read('js/multi-battle.js').includes('function handleMultiTargetKey'), 'accessible multi-target selection is missing');
expect(read('js/multi-battle.js').includes('function setMultiBattleLayout'), 'three-way layout state helper is missing');
expect(read('js/multi-battle.js').includes('multi-enemy-label'), 'three-way enemy labels are missing');
expect(read('css/ui-redesign.css').includes('.battle-screen.is-multi-battle .battle-arena'), 'three-way battle layout state is missing');
expect(read('css/ui-redesign.css').includes('.battle-arena{position:relative;display:flex;flex-direction:column'), 'single and three-way battles must share the vertical battle flow');
expect(read('css/ui-redesign.css').includes('.battle-screen:not(.is-multi-battle) .battle-enemy{order:1}') && read('css/ui-redesign.css').includes('.battle-screen:not(.is-multi-battle) .battle-player{order:2}'), 'single battles must place the enemy above the player');
expect(index.includes('id="singleEnemyBox"') && index.includes('id="singlePlayerBox"'), 'single battle enemy/player panels are missing');
expect(read('js/multi-battle.js').includes('function handleMultiEnemyCard'), 'three-way enemy detail interaction is missing');
expect(read('css/ui-redesign.css').includes('grid-template-columns:repeat(2,minmax(0,1fr))'), 'side-by-side three-way enemy layout is missing');
expect(read('js/battle-flow.js').includes('function huntRecommendationScore'), 'quest recommendation scoring is missing');
expect(read('js/battle-flow.js').includes('hunt-card-details'), 'progressive quest details are missing');
expect(read('js/party.js').includes('roster-icon'), 'five-column roster icons are missing');
expect(dex.includes('monster-dex-card'), 'monster-first dex cards are missing');
expect(dex.includes('function monsterObtainEntries'), 'monster dex acquisition-source renderer is missing');
expect(dex.includes('INITIAL_PARTY_IDS.includes(m.id)'), 'monster dex must derive initial acquisition from the shared initial-party definition');
expect(dex.includes("renderUnitDexDetail(id, 'dexDetail', formatAnimaDexNumber, m=>renderUnitSkillList(m)+renderMonsterObtainSection(m))"), 'monster dex must preserve acquisition sources alongside skill links');
expect(dex.includes('detailSection=renderUnitSkillList'), 'character dex must retain its skill list');
expect(index.includes('タップで出現マップと入手方法'), 'monster dex guidance still describes the removed skill list');
expect(index.includes('onclick="show(\'dexHub\')"') && index.includes('<strong>図鑑</strong>'), 'unified dex hub menu entry is missing');
expect(index.includes('id="dexHubGrid"') && dex.includes('function renderDexHub'), 'dex hub renderer is missing');
expect(index.includes('id="mapDexList"') && dex.includes('function renderMapDex'), 'map dex screen or renderer is missing');
expect(dex.includes('function openMapFromMonsterDex') && dex.includes('function openUnitFromMapDex'), 'monster/map dex cross-links are missing');
expect(save.includes('mapDex:[]') && save.includes('function registerMapDex'), 'map discovery save state is missing');
expect(!index.includes('id="characterDex"') && index.includes('id="animaFilters"'), 'unified dex screen is missing');
expect(dex.includes('formatAnimaDexNumber(m)') && dex.includes('dexRegisteredCount(M)'), 'missing common numbering or registration count');
expect(read('js/items.js').includes('!isContractableUnit(enemy)'), 'single-battle character contract guard is missing');
expect(read('js/items.js').includes('function renderSingleBattleContractPanel'), 'single-battle post-victory contract panel is missing');
expect(read('js/battle-flow.js').includes('renderSingleBattleContractPanel();'), 'single-battle victory must render the contract panel');
expect(read('js/items.js').includes('singleBattleContractAttempted = true'), 'single-battle contract attempts must be limited to one per battle');
const singleContractFlow=read('js/items.js').slice(read('js/items.js').indexOf('async function tryContractWithScroll'),read('js/items.js').indexOf('function tryCatch'));
expect(!singleContractFlow.includes('goNextBattleAfterContract()'), 'a contract result must remain on the battle outcome screen until the player continues');
expect(read('js/multi-battle.js').includes('isContractableUnit(entry.mon)'), 'multi-battle character contract guard is missing');
expect(index.includes('class="panel ui-feature-panel skill-edit-panel"'), 'shared skill-edit feature panel is missing');
expect(read('js/expedition.js').includes('expedition-progress'), 'expedition progress feedback is missing');
expect(read('js/items.js').includes('shop-item-card'), 'shared shop item cards are missing');
expect(index.includes('data-gacha-tab="skill"') && read('js/gacha-ui.js').includes("skillGacha:'skill'"), 'skill-gacha direct tab and legacy route are required');
expect(read('js/skill-gacha.js').includes('function performSkillGacha'), 'skill-gacha draw logic is missing');
expect(read('js/ui.js').includes('function showUiNotice'), 'shared reward notice is missing');
expect(read('js/ui.js').includes('function replayUiMotion'), 'shared UI motion helper is missing');
expect(read('js/battle-view.js').includes('is-revealing'), 'staged battle reward reveal is missing');

expect(index.includes('id="diagnosticsMenuButton"') && index.includes('onclick="showDiagnosticsScreen()"'), 'diagnostics menu entry is missing');
expect(index.includes('id="diagnosticsContent"') && index.includes('aria-live="polite"'), 'diagnostics live region is missing');
expect(index.includes('js/diagnostics-ui.js?v=dev-tools-phase9'), 'diagnostics UI script or cache buster is missing');
['diagnostics.js?v=dev-tools-phase8', 'save.js?v=', 'tutorial.js?v=', 'alchemy.js?v=', 'expedition.js?v='].forEach(script => {
  expect(index.includes(script), `diagnostics provider script is missing: ${script}`);
});
['save.js', 'tutorial.js', 'alchemy.js', 'expedition.js'].forEach(file => {
  const scriptTag = index.match(new RegExp(`<script src="js/${file.replace('.', '\\.') }\\?v=([^"]+)"`));
  expect(Boolean(scriptTag && scriptTag[1].includes('dev-tools-phase8')), `diagnostics provider cache buster is missing: ${file}`);
});
expect(diagnosticsUi.includes('function showDiagnosticsScreen'), 'diagnostics screen controller is missing');
expect(diagnosticsUi.includes('getDiagnosticReport') && diagnosticsUi.includes('formatDiagnosticSummary'), 'diagnostics screen is not wired to the report provider');
expect(diagnosticsUi.includes('replaceChildren'), 'diagnostics screen must replace stale content safely');
['.innerHTML', 'localStorage', 'sessionStorage', 'fetch(', 'XMLHttpRequest', 'WebSocket'].forEach(forbidden => {
  expect(!diagnosticsUi.includes(forbidden), `diagnostics screen must not use ${forbidden}`);
});
expect(uiCss.includes('.diagnostics-grid') && uiCss.includes('@media(max-width:520px)'), 'responsive diagnostics layout is missing');
expect(uiCss.includes('.diagnostics-summary') && uiCss.includes('overflow-wrap:anywhere'), 'diagnostics wrapping safeguards are missing');
expect(read('js/notices-data.js').includes('20260901-diagnostics-export'), 'diagnostics export player notice is missing');

const requiredScripts = [
  'diagnostics.js', 'data.js', 'bootstrap-guard.js', 'core.js', 'kokoro-link.js', 'state.js', 'save.js', 'contractor-rank.js', 'ui.js', 'tutorial.js',
  'skills.js', 'skill-gacha.js', 'dex.js', 'party.js', 'progression.js', 'contract-animation.js', 'items.js', 'alchemy.js',
  'battle-view.js', 'battle-rules.js', 'battle-flow.js', 'expedition.js', 'diagnostics-ui.js', 'init.js'
];
let previousIndex = -1;
requiredScripts.forEach(file => {
  const currentIndex = index.indexOf(`js/${file}`);
  expect(currentIndex >= 0, `required script is missing: ${file}`);
  expect(currentIndex > previousIndex, `script order changed around: ${file}`);
  previousIndex = currentIndex;
});

if (errors.length) {
  console.error(`UI compatibility validation failed (${errors.length} issue(s)):`);
  errors.forEach(error => console.error(`- ${error}`));
  process.exit(1);
}

console.log(`UI compatibility validation passed (${screenIds.length} screens, ${criticalDomIds.length} DOM contracts, ${requiredScripts.length} scripts).`);
