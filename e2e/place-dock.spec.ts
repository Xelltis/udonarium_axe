import { expect, Page, test } from '@playwright/test';

import { openTableContextMenu, tableMenuSpot, waitAppReady } from './helpers';

/** Has the browser open the app with the dock of things to place out, which the suite otherwise hides. */
async function withTheDockOut(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const widgets = JSON.parse(localStorage.getItem('ui-widgets') ?? '{}') as object;
    localStorage.setItem('ui-widgets', JSON.stringify({ ...widgets, placeDock: true }));
  });
}

/** Where a spot of the table's layer is on the page. */
async function onThePage(page: Page, spot: { x: number; y: number }): Promise<{ x: number; y: number }> {
  const layer = (await page.locator('#app-table-layer').boundingBox())!;
  return { x: layer.x + spot.x, y: layer.y + spot.y };
}

test.describe('the dock of things to place', () => {
  test('puts a note on the table by carrying its tile there, and a coin by pressing its tile and then the table', async ({
    page,
  }) => {
    await withTheDockOut(page);
    await waitAppReady(page);
    const dock = page.getByTestId('place-dock');
    await expect(dock).toBeVisible({ timeout: 10000 });
    const ground = await onThePage(page, await tableMenuSpot(page));

    const notes = await page.locator('text-note').count();
    const tile = (await dock.getByTestId('place-tile-note').boundingBox())!;
    await page.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2);
    await page.mouse.down();
    await page.mouse.move(ground.x + 40, ground.y, { steps: 6 });
    await expect(page.getByTestId('place-carried')).toContainText('共有メモ');
    await page.mouse.move(ground.x, ground.y, { steps: 2 });
    await page.mouse.up();
    await expect(page.locator('text-note')).toHaveCount(notes + 1, { timeout: 10000 });
    await expect(page.getByTestId('place-band')).toHaveCount(0);

    const coins = await page.locator('coin').count();
    await dock.getByTestId('place-tile-coin').click();
    await expect(page.getByTestId('place-band')).toContainText('「コイン」を置く場所を押してください');
    await page.mouse.click(ground.x, ground.y);
    await expect(page.locator('coin')).toHaveCount(coins + 1, { timeout: 10000 });
    await expect(page.getByTestId('place-band')).toHaveCount(0);
  });

  test('lists the kinds of a die to be placed one at a time, lets go on Escape, and leaves the table’s own menu as it was', async ({
    page,
  }) => {
    await withTheDockOut(page);
    await waitAppReady(page);
    const dock = page.getByTestId('place-dock');
    await expect(dock).toBeVisible({ timeout: 10000 });
    const dice = await page.locator('dice-symbol').count();

    await dock.getByTestId('place-tile-dice').click();
    await dock.getByTestId('place-tile-dice-1').click();
    await expect(page.getByTestId('place-band')).toContainText('D6');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('place-band')).toHaveCount(0);
    await expect(page.locator('dice-symbol')).toHaveCount(dice);

    await dock.getByTestId('place-kind-back').click();
    await expect(dock.getByTestId('place-tile-note')).toBeVisible();

    const menu = await openTableContextMenu(page);
    await expect(menu.getByText('共有メモを作成')).toBeVisible();
    await expect(menu.getByText('画像タグから山札を作成')).toBeAttached();
  });
});
