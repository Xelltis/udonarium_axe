import { expect, test } from '@playwright/test';

import { closeFabMenu, openPanel, waitAppReady } from './helpers';

test.describe('a window a panel was taken out into', () => {
  test('takes a panel from the table in as a tab, and sends both back to the table once it is shut', async ({
    page,
  }) => {
    await waitAppReady(page);
    await openPanel(page, 'インベントリ');
    await closeFabMenu(page);
    const inventory = page.locator('ui-panel', { has: page.locator('game-object-inventory') });

    const [window] = await Promise.all([
      page.waitForEvent('popup'),
      inventory.getByTestId('panel-control-open_in_new').click(),
    ]);
    await expect(window.locator('game-object-inventory')).toBeAttached({ timeout: 10000 });
    await expect(inventory).toHaveCount(0);

    await openPanel(page, 'テーブル設定');
    await closeFabMenu(page);
    const tableSetting = page.locator('ui-panel', { has: page.locator('game-table-setting') });
    await tableSetting.getByTestId('panel-control-add_to_queue').click();

    await expect(window.locator('game-table-setting')).toBeAttached({ timeout: 10000 });
    await expect(window.locator('[role="tab"]')).toHaveCount(2);
    await expect(tableSetting).toHaveCount(0);

    await window.close();

    await expect(inventory).toHaveCount(1, { timeout: 10000 });
    await expect(tableSetting).toHaveCount(1);
  });
});
