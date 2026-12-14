// Exercise the mobile hit targets with touch input and an isolated finale save.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright';

const server = spawn(process.execPath, ['scripts/dev-server.mjs', '--port', '0']);
let browser;
try {
  const [address] = await once(server.stdout, 'data');
  const origin = 'http://' + address.toString().match(/127\.0\.0\.1:\d+/)[0];
  browser = await chromium.launch({executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
  for (const [width, height] of [[360, 640], [390, 844], [412, 915]]) {
    const context = await browser.newContext({viewport: {width, height}, isMobile: true,
      hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block'});
    await context.route('**/*', route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort());
    const page = await context.newPage();
    await page.goto(origin + '/?legacy=1');
    await page.locator('#titleScreen').dblclick();
    await page.locator('#titleScreen').waitFor({state: 'detached'});
    await page.evaluate(() => {
      clearTutorialUi();
      save = initSave();
      save.progress.tutorial = tutorialSaveDefaults({legacy: true});
      for (const id of TUTORIAL_GUIDE_IDS) save.progress.tutorial.guides[id] = true;
      for (const episode of prologuePart2Episodes()) {
        Object.assign(prologuePart2WritableEpisode(episode.id), {completed: true, rewardClaimed: true});
      }
      save.prologuePart2.completed = true;
      save.party = ['freigal', 'aquaron', 'elna_beginner'].map(id => addInstance(id, 25).uid);
      save.worldMap = normalizeWorldMapState(save.worldMap);
      save.worldMap.guides.map_intro = true;
      show('home');
    });
    for (const title of ['キャラクターガチャ', '地上との往復']) {
      const button = page.getByRole('button', {name: title + 'を詳しく聞く', exact: true});
      const box = await button.boundingBox();
      assert(box.width >= 44 && box.height >= 44);
      const points = [[box.width / 2, box.height / 2], [6, 6], [box.width - 6, 6],
        [6, box.height - 6], [box.width - 6, box.height - 6]];
      for (const [x, y] of points) {
        await page.touchscreen.tap(box.x + x, box.y + y);
        const dialog = page.locator('#prologuePart2Optional[open]');
        assert.equal(await dialog.locator('h2').innerText(), title);
        assert((await dialog.locator('.story-scene-text').innerText()).trim());
        await dialog.getByRole('button', {name: 'スキップ・閉じる'}).tap();
      }
    }
    await page.locator('#homeBannerDots button').nth(2).tap();
    await page.locator('#homeBannerTrack button[aria-hidden=false]').tap();
    await page.locator('#notices.active').waitFor();
    await page.evaluate(() => show('contractorRank'));
    const times = page.locator('.contractor-exp-history small');
    assert(await times.count() > 0, 'expected EXP history after registering the fixture party');
    assert(await times.evaluateAll(items => items.every(el => parseFloat(getComputedStyle(el).fontSize) >= 10)));
    // Map registration can award EXP. Dismiss any rank-up before testing the map targets.
    await page.addLocatorHandler(page.locator('#contractorRankUpOverlay:not(.hidden)'), async () => {
      await page.locator('#contractorRankUpOverlay button').first().tap();
    });
    await page.evaluate(() => { openBattleHub(); showWorldMapOverview(); });
    const list = page.getByRole('button', {name: 'プロトピアの行き先一覧'});
    const coins = await page.locator('.app-resource').boundingBox();
    assert(coins.x + coins.width <= (await list.boundingBox()).x, 'map list overlaps coins');
    await page.locator('.wm-pin [data-wm-place=snow_mountain]').tap();
    await page.locator('.wm-sheet h2').filter({hasText: 'ニヴェル山'}).waitFor();
    const mapChip = page.locator('#gBlessChip');
    const chip = await mapChip.boundingBox();
    assert(chip.width >= 44 && chip.height >= 44);
    assert(await mapChip.evaluate(el => parseFloat(getComputedStyle(el).fontSize) >= 10));
    await mapChip.tap();
    await page.locator('#gBlessDialog[open]').waitFor();
    // Start from a real integrity mismatch in this disposable context. Opening
    // the notice must leave the original bytes intact and home targets reachable.
    const originals = await page.evaluate(() => {
      document.getElementById('gBlessDialog').close();
      show('home');
      if (!saveGame()) throw Error('fixture save failed');
      const key = MonsterProfiles.key(SAVE_KEY);
      const backup = localStorage.getItem(key);
      const changed = JSON.parse(backup);
      changed.coins += 1;
      const primary = JSON.stringify(changed);
      localStorage.setItem(key, primary);
      localStorage.setItem(key + '_lastKnownGood', backup);
      return {key, primary, backup};
    });
    page.on('dialog', dialog => dialog.dismiss());
    await page.reload();
    const title = page.locator('#titleScreen');
    await title.dblclick();
    await title.waitFor({state: 'detached'});
    await page.locator('#saveHoldBanner summary').tap();
    await page.waitForFunction(() => {
      const notice = document.getElementById('saveHoldBanner');
      return notice.querySelector('details').open &&
        Math.abs(parseFloat(document.body.style.getPropertyValue('--save-hold-height')) - notice.offsetHeight) <= 1;
    });
    // Compare document-space boxes independently of clip/scroll position.
    const layout = await page.evaluate(() => {
      const box = id => document.getElementById(id).getBoundingClientRect();
      return {newsBottom: box('homeNewsAndTalks').bottom, nameTop: box('homeNamePlate').top,
        linksBottom: box('homeSideLinks').bottom, actionsTop: box('homeActions').top};
    });
    assert(layout.nameTop >= layout.newsBottom && layout.actionsTop >= layout.linksBottom,
      'open recovery notice overlaps home controls: ' + JSON.stringify(layout));
    const targets = page.locator('#homeBannerTrack button[aria-hidden=false], ' +
      '#home [data-prologue-part2-optional-entry] button, #homeSideLinks button, #homeNamePlate, #homeActions button');
    for (const target of await targets.all()) {
      await target.evaluate(el => el.scrollIntoView({block:'center', behavior:'instant'}));
      assert(await target.evaluate(el => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      }), 'covered home action: ' + await target.innerText());
    }
    assert.deepEqual(await page.evaluate(key => [localStorage.getItem(key),localStorage.getItem(key + '_lastKnownGood')],
      originals.key), [originals.primary,originals.backup]);
    await context.close();
    console.log('PASS mobile home conversations, banner, snow and G-BLESS at', width, height);
  }
} finally {
  await browser?.close();
  server.kill();
}
