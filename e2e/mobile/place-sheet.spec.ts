import { expect, test } from '@playwright/test';

import { waitMobileReady } from '../helpers';

test.describe('placing things from a phone', () => {
  test('brings the things to place up from the menu, and puts a coin where the table is pressed', async ({ page }) => {
    await waitMobileReady(page);
    const coins = await page.locator('coin').count();

    const menuButton = page.locator('mobile-shell nav button').last();
    await menuButton.click();
    await expect(menuButton).toHaveAttribute('aria-expanded', 'true');
    await page.locator('mobile-shell li button').filter({ hasText: '置く' }).first().click();

    const sheet = page.getByTestId('place-sheet');
    await expect(sheet).toBeVisible({ timeout: 10000 });
    await sheet.getByTestId('place-tile-coin').click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByTestId('place-band')).toContainText('「コイン」を置く場所を押してください');

    const table = (await page.locator('#app-table-layer').boundingBox())!;
    await page.mouse.click(table.x + table.width / 2, table.y + table.height / 2);

    await expect(page.locator('coin')).toHaveCount(coins + 1, { timeout: 10000 });
    await expect(page.getByTestId('place-band')).toHaveCount(0);
  });
});
