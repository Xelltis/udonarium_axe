import { expect, test } from '@playwright/test';

import { spotOnPiece, waitAppReady } from './helpers';

test.describe('the things to do with a piece from its detail', () => {
  test('steps its HP from the detail, opens its buffs from there, and opens its own menu for the rest', async ({
    page,
  }) => {
    await waitAppReady(page);
    const piece = page.locator('game-character').filter({ hasText: 'キャラクターB' }).first();
    const over = await spotOnPiece(piece);
    await page.mouse.move(over.x, over.y);
    await page.mouse.move(over.x + 2, over.y + 2);
    const detail = page.locator('overview-panel');
    await expect(detail.getByTestId('overview-actions')).toBeVisible({ timeout: 5000 });

    const hp = detail.locator('input[name="data-current-value"]').first();
    const before = Number(await hp.inputValue());
    await detail.getByTestId('overview-resource-down').first().click();
    await detail.getByTestId('overview-resource-down').first().click();
    await expect(hp).toHaveValue(String(before - 2));
    await detail.getByTestId('overview-resource-up').first().click();
    await expect(hp).toHaveValue(String(before - 1));

    await detail.getByTestId('overview-action-buff').click();
    await expect(page.locator('game-character-buff-view')).toBeVisible({ timeout: 10000 });

    await page.mouse.move(over.x, over.y);
    await page.mouse.move(over.x + 2, over.y + 2);
    await expect(detail.getByTestId('overview-actions')).toBeVisible({ timeout: 5000 });
    await detail.getByTestId('overview-action-menu').click();
    await expect(page.locator('context-menu').getByText('チャットパレットを表示')).toBeVisible({ timeout: 5000 });
  });
});
