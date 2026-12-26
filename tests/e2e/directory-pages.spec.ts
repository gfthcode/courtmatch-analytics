import { expect, test } from '@playwright/test';

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('cm-language', 'zh'));
});

test('player and team directories expose real routes', async ({ page }) => {
  await page.goto('players/');
  await expect(page.getByRole('heading', { name: 'NBA 球员统计榜' })).toBeVisible();
  await page.getByRole('link', { name: /Stephen Curry|斯蒂芬/ }).first().click();
  await expect(page).toHaveURL(/\/players\/201939\/?\?[^#]*season=2026-27/);
  await page.goto('teams/');
  await expect(page.getByRole('heading', { name: '球队数据' })).toBeVisible();
  await page.getByRole('link', { name: /查看球队详情/ }).first().click();
  await expect(page).toHaveURL(/\/teams\/\d+\/?\?[^#]*season=2026-27/);
});
