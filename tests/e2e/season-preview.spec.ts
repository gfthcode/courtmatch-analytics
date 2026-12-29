import { test, expect } from '@playwright/test';

test.beforeEach(async ({page})=>{
  // Deliberately exercise missing images on an isolated site.
  await page.route('https://**/*', route => route.abort());
});

test('only requested archives are fetched and returning to the current season reuses the batch', async ({page})=>{
  const files:string[]=[];
  page.on('request',r=>{
    if(r.url().includes('/data/'))files.push(new URL(r.url()).pathname.split('/').at(-1)!);
  });
  await page.goto('players/201939?season=2026-27',{waitUntil:'domcontentloaded'});
  await page.locator('button.scout-launcher').first().click();
  const input=page.locator('#scout-question');
  const query=async (text:string)=>{
    await input.fill(text);
    await input.press('Enter');
  };
  const chat=page.getByRole('dialog').last();
  await query('Stephen Curry last 5 games');
  await expect(chat).toContainText('29.0 PPG');
  expect(files.filter(f=>/^(daily|matchups)\.json$/.test(f))).toEqual([]);
  expect(files.filter(f=>f==='manifest.json')).toHaveLength(1);
  await query('Stephen Curry 2025–26 last 5 games');
  await expect(chat).toContainText('20.8 PPG');
  expect(files).toContain('daily.json');
  await query('defense top 5 2024-25 playoffs');
  await expect(chat).toContainText('2024-25 playoffs · minimum 25 aggregated defensive possessions');
  expect(files).toContain('tracking-2025-playoffs.json.gz');
  const before=files.length;
  await query('Stephen Curry 2026-27 last 5 games');
  await expect(chat.getByText(/29\.0 PPG/)).toHaveCount(2);
  expect(files).toHaveLength(before);
  expect(files).not.toContain('matchups.json');
});

test('daily archive selection and empty dates never borrow another result',async({page})=>{
  await page.goto('daily/');
  const season=page.locator('main select').first();
  await expect(season).toHaveValue('2026-27');
  await season.selectOption('2025-26');
  await expect(season).toHaveValue('2025-26');
  await expect(page.locator('tbody tr').first()).toBeVisible();
  await page.goto('daily/?season=2026-27&date=2026-12-24');
  await expect(page.locator('main')).toContainText('2026-12-24');
  await expect(page.locator('main tbody tr')).toHaveCount(0);
});

test('Chinese matchup downloads, game shot drill-down and different injury feeds', async ({page})=>{
  await page.addInitScript(()=>localStorage.setItem('cm-language','zh'));
  await page.goto('matchup/player/?leftPlayer=201939&rightPlayer=1642377');
  for(const [name,ext] of [[/保存对位卡/,'.png'], [/CSV/,'.csv']] as const){
    const downloading=page.waitForEvent('download');
    await page.locator('main').getByRole('button',{name}).first().click();
    const file=await downloading;
    expect(file.suggestedFilename()).toContain(ext);
    expect(await file.failure()).toBeNull();
  }
  await page.goto('game/?id=380');
  const points=page.locator('main svg[aria-label="投篮图"] circle[stroke-width=".24"]');
  await expect(points).toHaveCount(180);
  await page.locator('main .sl-tabs button').nth(1).click();
  await expect(points).toHaveCount(48);
  await page.locator('main .sl-pair select').first().selectOption({index:1});
  await expect(points).toHaveCount(15);
  await page.reload();
  await expect(points).toHaveCount(15);
  await page.goto('injury/');
  await expect(page.locator('tbody tr')).toHaveCount(84);
  await page.getByRole('button',{name:'ESPN 预计复出'}).click();
  await expect(page.locator('tbody tr')).toHaveCount(111);
});

test('partial team leaders are shown only on the approved lineup page',async({page})=>{
  await page.goto('lineups/?team=DAL');
  await expect(page.locator('main')).toContainText('28 / 29 games with verified possessions');
  await expect(page.locator('main a[href*="game?id=142"]')).toHaveCount(1);
  await page.getByRole('button',{name:'NBA partial leaderboard'}).click();
  await expect(page).toHaveURL(/scope=source/);
  await expect(page.locator('main')).toContainText('73');
  await expect(page.locator('tbody tr').first()).toBeVisible();
  for(const path of ['onoff','teammates','duo']){
    await page.goto(path+'/?team=DAL&scope=source');
    await expect(page.locator('main')).toContainText(/six.player/i);
    await expect(page.locator('main tbody tr')).toHaveCount(0);
    await page.getByRole('button',{name:'Verified games'}).click();
    await expect(page.locator('main')).toContainText('28 / 29 games with verified possessions');
    await expect(page.locator('main tbody tr').first()).toBeVisible();
  }
});

test('a mismatched report fails closed and can recover after reload', async({page})=>{
  await page.route('**/season-wire.json*',r=>r.fulfill({status:200,contentType:'application/json',body:'{"official":[]}' }));
  await page.goto('injury/');
  await expect(page.getByRole('alert')).toContainText('version mismatch');
  await expect(page.locator('main tbody tr')).toHaveCount(0);
  await page.unroute('**/season-wire.json*');
  await page.getByRole('button',{name:'Reload'}).click();
  await expect(page.locator('main tbody tr')).toHaveCount(84);
});

test('missing events retain checked box score only',async({page})=>{
  await page.route('**/events/380.json*',r=>r.abort());
  await page.goto('game/?id=380');
  await expect(page.locator('main')).toContainText('failed validation');
  await expect(page.locator('.sl-score')).toContainText('121 – 118');
  await expect(page.locator('main svg circle')).toHaveCount(0);
  await page.goto('game/?id=99999');
  await expect(page.locator('main')).toContainText('No verified final');
});

test('invalid identities never fall through to a demo dataset',async({page})=>{
  await page.route('**/players.json*',r=>r.fulfill({status:200,contentType:'application/json',body:'[]'}));
  await page.goto('players/');
  await expect(page.locator('main [role=alert]')).toContainText('Data is temporarily unavailable');
  await expect(page.locator('main tbody tr')).toHaveCount(0);
  await page.unroute('**/players.json*');
  await page.locator('main').getByRole('button',{name:'Retry',exact:true}).click();
  await expect(page.locator('main tbody tr').first()).toBeVisible();
});

test('all teams have separate buttons and correct anchors on mobile and desktop',async({page})=>{
  await page.goto('team/');
  for(const width of [390,320,1320]) {
    await page.setViewportSize({width,height:840});
    const plot=page.locator('.sl-team-plot');
    await expect(plot.locator('button')).toHaveCount(30);
    await expect(plot.locator('circle')).toHaveCount(30);
    await expect.poll(async()=>plot.evaluate(el=>{
      const rects=Array.from(el.querySelectorAll('button'),b=>b.getBoundingClientRect());
      const bounds=el.getBoundingClientRect();
      return rects.some((b,i)=>b.left<bounds.left||b.right>bounds.right||b.top<bounds.top||b.bottom>bounds.bottom||
        rects.slice(i+1).some(c=>b.left<c.right&&b.right>c.left&&b.top<c.bottom&&b.bottom>c.top));
    })).toBe(false);
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.locator('.sl-team-plot button').first().click();
  await expect(page).toHaveURL(/focus=\d+/);
});

test('reported salaries, team charges and tax assumptions remain separate',async({page})=>{
  await page.goto('salary/?team=DAL');
  const main=page.locator('main');
  await expect(main).toContainText('188,066,094');
  await expect(main).toContainText('189,066,094');
  await expect(main.getByLabel('Assumed taxable payroll')).toHaveValue('');
  await expect(main.locator('.sl-pay-leaders button')).toHaveCount(29);
  await main.getByRole('button',{name:'Next season',exact:true}).click();
  await expect(page).toHaveURL(/rank=next/);
  const next=main.getByRole('button',{name:'Next season',exact:true});
  await expect(next).toHaveAttribute('aria-pressed','true');
  await expect(next).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/rank=tax/);
  await main.getByLabel('Assumed taxable payroll').fill('201428000');
  await expect(main).toContainText('Estimated tax $1,000,000');
  await main.getByRole('button',{name:'Repeater',exact:true}).click();
  await expect(main).toContainText('Estimated tax $3,000,000');
  await page.goto('salary/compare/?q=Kevin%20Porter');
  const picks=page.locator('#salary-fields .sl-pick');
  await expect(picks).toHaveCount(2);
  await expect(page.locator('#salary-fields')).toContainText('7,822,469');
  await picks.first().click();
  await expect(picks.last()).toBeDisabled();
  await main.getByLabel('Search player').fill('Stephen Curry');
  await picks.first().click();
  await expect(main.locator('.sl-table').first().locator('tbody tr')).toHaveCount(2);
  await main.getByLabel('Search player').fill('');
  await page.locator('#salary-fields .sl-year').nth(1).click();
  await expect(page.locator('#salary-fields .sl-year').nth(1)).toHaveText(/2027–28 ↓/);
  await main.getByRole('button',{name:'League percentiles'}).click();
  await expect(page).toHaveURL(/scope=team/);
});
test('report dates, pending teams and third-party fantasy filters are independent',async({page})=>{
  await page.goto('injury/');
  const main=page.locator('main');
  await expect(main).toContainText('Awaiting a team report');
  await expect(main.locator('tbody tr')).toHaveCount(84);
  await main.getByRole('combobox',{name:'Reason',exact:true}).selectOption('injury');
  await expect(main.locator('tbody tr')).toHaveCount(69);
  await main.getByLabel('Game date · ET').selectOption('2026-12-27');
  await expect(main).toContainText('24 teams');
  await expect(main).toContainText('Availability is unknown');
  await expect(main).not.toContainText('Out in selection');
  await expect(main.locator('tbody tr')).toHaveCount(0);
  await main.getByRole('button',{name:'Previous snapshot'}).click();
  await expect(main.locator('tbody tr')).toHaveCount(113);
  await main.getByLabel('Game date · ET').selectOption('2026-12-25');
  await expect(main.locator('tbody tr')).toHaveCount(38);
  await expect(main).not.toContainText('Awaiting a team report');
  await main.getByLabel('Game date · ET').selectOption('2026-12-26');
  await expect(main.locator('tbody tr')).toHaveCount(75);
  await main.getByRole('button',{name:'ESPN return estimates'}).click();
  await main.getByLabel('ESPN designation').selectOption('OFS');
  await expect(main.locator('tbody tr')).toHaveCount(5);
  await main.locator('.sl-wire-teams button').first().click();
  await expect(page).toHaveURL(/team=/);
  await main.getByRole('button',{name:'Reset',exact:true}).click();
  await expect(main.locator('tbody tr')).toHaveCount(111);
});
test('shot filters, on/off details and chart downloads retain selected scope',async({page})=>{
  await page.goto('game/?id=380');
  const main=page.locator('main');
  await main.getByLabel('Shot value').selectOption('3');
  await main.getByLabel('Show markers').selectOption('made');
  await expect(main.locator('.sl-shot-map')).toHaveCount(2);
  await expect(main.locator('.sl-shot-map circle[stroke-width=".24"]')).toHaveCount(32);
  await expect(main.locator('.sl-shots h2')).toContainText('32 / 79 · 40.5%');
  await main.getByText('Single-game on / off',{exact:true}).click();
  await expect(main).toContainText('On · Offense');
  for(const [path,name] of [['','flow'],['player/scatter/?team=LAL&pin=1629029','scatter']]){
    if(path)await page.goto(path);
    if(path)await expect(main.locator('svg circle[r="9"]')).toHaveCount(1);
    const save=page.waitForEvent('download');
    await main.getByRole('button',{name:'Save chart · PNG'}).click();
    const file=await save;
    expect(file.suggestedFilename()).toContain(name);
    expect(await file.failure()).toBeNull();
    const fileBytes=await (await file.createReadStream()).toArray();
    expect(Buffer.concat(fileBytes).length).toBeGreaterThan(5000);
  }
});
test('eight daily leaders, paired sort, lineup totals and teammate direction',async({page})=>{
  await page.goto('daily/?date=2026-12-23');
  await expect(page.locator('main .daily-grid article')).toHaveCount(8);
  await page.goto('lineups/?team=DEN');
  await expect(page.getByLabel('Minimum minutes')).toHaveValue('20');
  await expect(page.locator('main')).toContainText('Selected minutes');
  await page.getByText('Include / exclude players',{exact:false}).first().click();
  await page.locator('main details .sl-tabs button').first().click();
  await expect(page).toHaveURL(/with=/);
  await page.getByRole('button',{name:'Swap on / off'}).click();
  await expect(page).toHaveURL(/without=/);
  await page.goto('duo/?team=DEN&min=75');
  await page.getByLabel('Order by').selectOption('def');
  await expect(page).toHaveURL(/order=def/);
  await expect(page.locator('main')).toContainText('Last');
  await page.goto('teammates/?team=DEN');
  await page.getByRole('button',{name:/How teammates change/}).click();
  await expect(page).toHaveURL(/direction=reverse/);
  await expect(page.locator('main thead')).toContainText('Shared %');
});

test('Dec 25 finals, non-player heaves and period selection stay separate',async({page})=>{
  await page.goto('daily/?date=2026-12-25');
  await expect(page.locator('main tbody tr')).toHaveCount(113);
  await page.goto('game/?id=14');
  const teamOnly=page.locator('.sl-team-heaves');
  await expect(teamOnly).toContainText('42 ft');
  await expect(page.locator('main .sl-shots svg circle[stroke-width=".24"]')).toHaveCount(177);
  await page.locator('main .sl-tabs button').nth(1).click();
  await expect(teamOnly).toHaveCount(0);
});

test('per 100 uses compatible box scores and possessions, including in CSV',async({page})=>{
  await page.goto('players/?q=Stephen+Curry&category=per100');
  const row=page.locator('main .player-stats-table tbody tr');
  await expect(row).toHaveCount(1);
  await expect(row.locator('td').nth(4)).toContainText('49.7');
  await expect(page.locator('main')).toContainText('2026-12-25');
  await expect(page.locator('main')).toContainText('2026-12-23');
  const save=page.waitForEvent('download');
  await page.locator('.player-stats-download').click();
  const chunks=await (await (await save).createReadStream()).toArray();
  expect(Buffer.concat(chunks).toString('utf8')).toContain('"per100","2026-12-25","2026-12-23","17","993","49.7"');
  await page.goto('players/?q=Stephen+Curry&category=total');
  await expect(row.locator('td').nth(4)).toContainText('517.0');
  await page.goto('players/?q=Reece+Beekman&category=per100');
  await expect(row.locator('td').nth(4)).toHaveText('—');
});

test('official amended shot chart loads with two team heaves and verified shooter',async({page})=>{
  await page.goto('game/?id=118');
  const shots=page.locator('.sl-shots');
  await expect(shots.locator('a')).toHaveAttribute('href','https://www.nba.com/game/mem-vs-sac-0022600118/play-by-play');
  await expect(shots.locator('circle[stroke-width=".24"]')).toHaveCount(191);
  await expect(shots.locator('.sl-team-heaves div')).toHaveCount(2);
  await shots.locator('select').first().selectOption('1642907');
  await expect(shots.locator('circle[stroke-width=".24"]')).toHaveCount(13);
  await expect(shots.locator('circle[stroke-width=".24"] title').first()).toContainText('Cedric Coward');
});

test('the tracking date is independent from verified box scores',async({page})=>{
  await page.goto('matchups/?season=2026-27&type=regular');
  const note=page.locator('.mt-meta');
  await expect(note).toContainText('2026-12-18');
  await expect(note).toContainText('Box scores through 2026-12-25');
  await expect(page.locator('#tracking-notes')).toContainText('457 games');
  await note.locator('a[href*="daily"]').click();
  await expect(page.locator('main tbody tr')).toHaveCount(113);
  await page.goto('rankings/?season=2026-27&type=regular');
  await expect(page.locator('main .data-method-note')).toContainText('player stats through 2026-12-25');
  await page.goto('matchups/?season=2025-26&type=playoffs');
  await expect(page.locator('.mt-meta')).toContainText('2026-11-20');
  await expect(page.locator('.mt-meta a[href*="daily"]')).toHaveCount(0);
});

test('Chinese table, team search, player roles, exported values and coverage agree', async ({page})=>{
  await page.addInitScript(()=>localStorage.setItem('cm-language','zh'));
  await page.goto('players/?q=勇士');
  const banner=page.locator('.data-strip').first();
  await expect(banner).toContainText('505 位球员');
  await expect(banner).toContainText('457 场完赛');
  await expect(banner).toContainText('2026-12-23');
  const row=page.locator('main .player-stats-table tbody tr').filter({hasText:'Stephen Curry'});
  await expect(row).toContainText('勇士');
  await expect(row).toContainText('后卫');
  const save=page.waitForEvent('download');
  await page.locator('.player-stats-download').click();
  const chunks=await (await (await save).createReadStream()).toArray();
  expect(Buffer.concat(chunks).toString('utf8')).toContain('"Stephen Curry","勇士","后卫"');
  await page.goto('daily/?date=2026-12-25&q=勇士');
  await expect(banner).toContainText('2026-12-25');
  await expect(banner).not.toContainText('2026-12-23');
  await expect(page.locator('main tbody')).toContainText('Stephen Curry');
  await page.goto('rankings/');
  await expect(page.locator('main .data-method-note')).toContainText('499');
  await expect(page.locator('main option[value="G"]').first()).toHaveText('后卫');
});

test('team style data dates and news snapshot use the upstream times',async({page})=>{
  await page.goto('team/pk/');
  const styles=await (await page.request.get('data/season-styles.json')).json();
  await expect(page.locator('.team-playtype-header')).toContainText(styles.teamUpdated.slice(0,10));
  await page.goto('news/');
  await expect(page.locator('.news-source-note')).toContainText('ESPN NBA snapshot');
  await expect(page.locator('.news-source-note')).toContainText('2026');
  const stamp=await page.locator('.news-source-note small').innerText();
  await page.route('**/data/news.json*',route=>route.fulfill({json:{articles:[{id:'1',url:'https://www.espn.com/',title:'Unverified story'}]}}));
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await expect(page.locator('main')).toContainText('Showing the last saved feed');
  await expect(page.locator('.news-source-note small')).toHaveText(stamp);
  await expect(page.locator('main')).not.toContainText('Unverified story');
});

test('ranking sources and sample notes use the full phone width in both languages', async ({page}) => {
  for (const locale of ['en', 'zh']) {
    await page.setViewportSize({width:390, height:844});
    await page.goto('rankings/');
    await page.evaluate(value => localStorage.setItem('cm-language', value), locale);
    await page.reload();
    const note = page.locator('main .data-method-note');
    await expect(note.locator('a')).toBeVisible();
    await expect(note).toContainText(locale === 'zh' ? '对位追踪快照' : 'NBA tracking snapshot');
    for (const width of [320, 390, 720]) {
      await page.setViewportSize({width, height:844});
      const sizes = await note.evaluate(el => ({
        widths: Array.from(el.children, child => child.getBoundingClientRect().width / el.clientWidth),
        overflow: document.documentElement.scrollWidth - innerWidth,
      }));
      expect(sizes.overflow).toBeLessThanOrEqual(0);
      expect(Math.min(...sizes.widths)).toBeGreaterThan(0.85);
    }
    await page.setViewportSize({width:1360, height:900});
    await expect.poll(() => note.evaluate(el => el.children[0].getBoundingClientRect().top ===
      el.children[1].getBoundingClientRect().top)).toBe(true);
  }
});

test('Agent leaves the phone ranking slider and all five navigation targets usable', async ({page}) => {
  for (const lang of ['en', 'zh']) {
    await page.addInitScript(locale => localStorage.setItem('cm-language', locale), lang);
    await page.goto('rankings/');
    const slider = page.locator('input.possessions-slider').first();
    const agent = page.locator('button.scout-launcher');
    await expect(slider).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', new RegExp('^' + lang));
    for (const width of [320, 390, 800]) {
      await page.setViewportSize({width, height:844});
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(page.locator('.bottom-nav a')).toHaveCount(5);
      await expect.poll(() => page.evaluate(() => {
        const nav = document.querySelector('.bottom-nav')!.getBoundingClientRect();
        const button = document.querySelector('button.scout-launcher')!.getBoundingClientRect();
        const links = Array.from(document.querySelectorAll('.bottom-nav a'));
        const visible = links.every(a => {
          const rect = a.getBoundingClientRect();
          return rect.width >= 44 && rect.right <= button.left && a.scrollWidth <= a.clientWidth;
        });
        return visible && button.width >= 44 && button.height >= 44 && button.top >= nav.top &&
          button.right <= innerWidth && button.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth;
      })).toBe(true);
      if (width === 390) {
        const hit = await slider.evaluate(el => {
          const r = el.getBoundingClientRect();
          return [.1, .5, .85].every(x => document.elementFromPoint(r.x + r.width * x, r.y + r.height / 2) === el);
        });
        expect(hit).toBe(true);
        const box = (await slider.boundingBox())!;
        const before = await slider.inputValue();
        await page.mouse.click(box.x + box.width * .85, box.y + box.height / 2);
        await expect(slider).not.toHaveValue(before);
        await expect(page).toHaveURL(/minPossessions=/);
        await expect(page.locator('#scout-question')).toHaveCount(0);
      }
    }
    await page.setViewportSize({width:390,height:844});
    await agent.click();
    await expect(page.locator('#scout-question')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#scout-question')).not.toBeVisible();
    await page.setViewportSize({width:1360, height:900});
    await expect(page.locator('.bottom-nav')).toBeHidden();
    await expect(agent.locator('span')).toBeVisible();
  }
});
