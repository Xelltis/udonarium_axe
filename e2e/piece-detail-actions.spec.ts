import { expect, test } from '@playwright/test';

import { rightClickPiece, spotOnPiece, waitAppReady } from './helpers';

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

  test('shows the whole name of a resource with a long name, beside the box of what is left and its steps', async ({
    page,
  }) => {
    await waitAppReady(page);
    const piece = page.locator('game-character').filter({ hasText: 'キャラクターB' }).first();
    await rightClickPiece(piece);
    await page.locator('context-menu').getByText('詳細を表示').click();
    const sheet = page.locator('game-character-sheet');
    await expect(sheet).toBeVisible({ timeout: 10000 });
    await sheet.getByRole('button', { name: 'edit', exact: true }).first().click();
    const names = sheet.locator('input[name="data-elm-name"]');
    await expect(names.first()).toBeVisible();
    const values = await names.evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));
    const hp = names.nth(values.indexOf('HP'));
    await hp.fill('インスピレーション');
    await hp.press('Tab');
    await sheet.getByTitle('ポップアップ表示').first().click();
    await sheet.getByRole('button', { name: 'edit_off', exact: true }).first().click();
    await page
      .locator('ui-panel', { has: sheet })
      .locator('button:has(i:text-is("close"))')
      .last()
      .dispatchEvent('click');
    await expect(sheet).toHaveCount(0);

    const over = await spotOnPiece(piece);
    await page.mouse.move(over.x, over.y);
    await page.mouse.move(over.x + 2, over.y + 2);
    const detail = page.locator('overview-panel');
    await expect(detail.getByTestId('overview-resource-down').first()).toBeVisible({ timeout: 5000 });
    const name = detail.getByText('インスピレーション', { exact: true });
    await expect(name).toBeVisible();
    const drawn = await name.evaluate((cell) => ({
      cut: cell.scrollWidth > cell.clientWidth,
      lines: Math.round(cell.getBoundingClientRect().height / parseFloat(getComputedStyle(cell).lineHeight)),
    }));
    expect(drawn).toEqual({ cut: false, lines: expect.any(Number) });
    expect(drawn.lines).toBeLessThanOrEqual(2);
  });
});
