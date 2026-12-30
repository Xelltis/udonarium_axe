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

  test('opens the list of dice bots of a chat window taken out into one beside its field, and keeps it there as it is narrowed', async ({
    page,
  }) => {
    await waitAppReady(page);
    const chat = page.locator('ui-panel', { has: page.locator('chat-window') });
    const [window] = await Promise.all([
      page.waitForEvent('popup'),
      chat.getByTestId('panel-control-open_in_new').click(),
    ]);
    const field = window.locator('chat-window ng-select[name="game-type"]');
    const list = window.locator('ng-dropdown-panel');
    /** How far the left edge of the list is from that of its field, and the list from the field up or down. */
    const apart = async () => {
      const [at, by] = [(await list.boundingBox())!, (await field.boundingBox())!];
      return Math.max(Math.abs(at.x - by.x), at.y - (by.y + by.height), by.y - (at.y + at.height));
    };

    await field.click({ timeout: 10000 });
    await expect(list.getByRole('option').nth(3)).toBeVisible();
    await expect.poll(apart).toBeLessThan(3);

    await window.keyboard.type('magius');
    await expect(list.getByRole('option')).toHaveCount(2);
    await expect.poll(apart).toBeLessThan(3);

    await list.getByRole('option', { name: 'MAGIUS', exact: true }).click();
    await expect(field).toContainText('MAGIUS');
  });
});
