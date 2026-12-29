import { readFileSync } from 'node:fs';

import { expect, type Page, test } from '@playwright/test';

import { closePanels, openPanel, waitAppReady } from './helpers';

const LIST = 'https://xelltis.github.io/udonarium_axe/scenarios/';
const HERE = 'website/public/scenarios/';
const PLACE = 'https://someone.example/table.zip';
const ANY_SITE = { 'access-control-allow-origin': '*' };

const pieces = (page: Page, name: string) => page.locator('game-character').filter({ hasText: name });

/** Answers for the site of the list from this checkout, which is what goes up on it. */
async function serveList(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.route(`${LIST}**`, async (route) => {
    const name = route.request().url().slice(LIST.length);
    asked.push(name);
    await route.fulfill({ headers: ANY_SITE, body: readFileSync(HERE + name) });
  });
  return asked;
}

test.describe('scenarios handed round', () => {
  test('starts one found on the list as its game master, and puts the table from before back', async ({ page }) => {
    const asked = await serveList(page);
    await waitAppReady(page);
    await closePanels(page);
    const before = await page.locator('game-character').count();
    expect(asked).toEqual([]);

    await openPanel(page, 'シナリオを探す');
    await page.getByTestId('scenario-list-players').selectOption({ label: '1人' });
    const entries = page.getByTestId('scenario-list-entry');
    await expect(entries).toHaveCount(1);
    await entries.getByTestId('scenario-list-open').click();

    const door = page.getByTestId('scenario-door');
    await expect(door.getByTestId('scenario-door-name')).toHaveText('塔の主は留守', { timeout: 15000 });
    await expect(door.getByTestId('scenario-door-changed')).toHaveCount(0);
    await door.getByTestId('scenario-door-start').click();

    const steps = page.getByTestId('scenario-steps');
    await expect(steps).toBeVisible({ timeout: 30000 });
    await expect(pieces(page, '使い魔の猫クロミツ')).toHaveCount(1);
    await expect(pieces(page, '塔の守り手')).toHaveCount(0);
    await steps.getByTestId('scenario-step-read').click();
    await expect(page.locator('scenario-text-panel').getByText('0 はじめに（GM用）')).toBeVisible({ timeout: 10000 });

    await steps.getByTestId('scenario-steps-put-back').click();
    await page.locator('confirm-dialog').getByRole('button', { name: '前の卓に戻す' }).click();
    await expect(steps).toHaveCount(0, { timeout: 30000 });
    await expect(page.locator('game-character')).toHaveCount(before);
    await expect(pieces(page, '使い魔の猫クロミツ')).toHaveCount(0);
  });

  test('writes a room out, makes its link, and starts it from the link with nothing said in it', async ({ page }) => {
    await waitAppReady(page);
    await closePanels(page);
    await openPanel(page, '接続');
    await page.getByRole('button', { name: 'GM', exact: true }).click();
    await closePanels(page);

    await openPanel(page, 'シナリオの部品（書き出す・足す）');
    await page.getByTestId('scenario-pack-tab-round').click();
    await page.getByTestId('hand-round-title').fill('金曜の卓');
    const downloading = page.waitForEvent('download');
    await page.getByTestId('hand-round-save').click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe('金曜の卓.zip');
    const zip = readFileSync(await download.path());

    // Somewhere no page of another site may read is told apart before a link is given for it.
    await page.getByTestId('hand-round-place').fill('https://github.com/a/b/releases/download/v1/a.zip');
    await page.getByTestId('hand-round-try').click();
    await expect(page.getByTestId('hand-round-problem')).toContainText('Releases');

    let fetched = 0;
    await page.route(PLACE, async (route) => {
      fetched++;
      await route.fulfill({ headers: ANY_SITE, contentType: 'application/zip', body: zip });
    });
    await page.getByTestId('hand-round-place').fill(PLACE);
    await page.getByTestId('hand-round-try').click();
    const link = (await page.getByTestId('hand-round-link').textContent({ timeout: 10000 }))!.trim();
    expect(fetched).toBe(1);

    await page.goto('about:blank');
    await page.goto(link);
    await expect(page.getByTestId('scenario-door-site')).toContainText('someone.example', { timeout: 60000 });
    expect(fetched).toBe(1);
    await page.getByTestId('scenario-door-look').click();
    await expect(page.getByTestId('scenario-door-name')).toHaveText('金曜の卓');
    await page.getByTestId('scenario-door-start').click();
    await expect(page.getByTestId('scenario-steps')).toBeVisible({ timeout: 30000 });
    expect(new URL(page.url()).hash).toBe('');
  });
});
