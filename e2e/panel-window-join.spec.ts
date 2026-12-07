import { expect, test } from '@playwright/test';

import { chatInput, closeFabMenu, openPanel, waitAppReady } from './helpers';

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

  test('opens the stamps of a chat window taken out into one over their button there, and puts the one picked in its input', async ({
    page,
  }) => {
    await waitAppReady(page);
    const chat = page.locator('ui-panel', { has: page.locator('chat-window') });

    const [window] = await Promise.all([
      page.waitForEvent('popup'),
      chat.getByTestId('panel-control-open_in_new').click(),
    ]);
    const input = chatInput(window);
    await expect(input).toBeVisible({ timeout: 10000 });

    await window.locator('chat-window [data-testid="chat-input-stamp"]').click();
    const picker = window.getByTestId('stamp-picker');
    await expect(picker).toBeVisible();
    await expect(page.getByTestId('stamp-picker')).toHaveCount(0);
    await picker.getByTestId('stamp-picker-tab-seal').click();
    await picker.getByTestId('stamp-picker-choice-seal:ok').click();

    await expect(picker).toHaveCount(0);
    await expect(input.locator('[data-chip="stamp"][data-stamp-id="seal:ok"]')).toHaveCount(1);
  });
});
