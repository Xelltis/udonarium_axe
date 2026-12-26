import { expect, type Page, test } from '@playwright/test';

import { closePanels, openGroundAt, openPanel, rightClickPiece, spotOnPiece, waitAppReady } from './helpers';

const PIECE = 'キャラクターB';

const pieces = (page: Page) => page.locator('game-character').filter({ hasText: PIECE });

/** Opens the app afresh in the same tab: another room, with nothing left of the one before but what the browser keeps. */
async function enterAnotherRoom(page: Page): Promise<number> {
  await waitAppReady(page);
  await closePanels(page);
  return pieces(page).count();
}

test.describe('this browser’s own shelf', () => {
  test('takes a piece put on it in one room out in another, as many times as it is wanted', async ({ page }) => {
    await waitAppReady(page);
    await rightClickPiece(pieces(page).first());
    await page.locator('context-menu').getByText('棚に入れる', { exact: true }).click();
    await expect(page.getByText(`「${PIECE}」を棚に入れました`)).toBeVisible({ timeout: 10000 });

    const before = await enterAnotherRoom(page);
    await openPanel(page, '自分の棚');
    const shelf = page.locator('shelf-panel');
    await shelf.getByTestId('shelf-card').filter({ hasText: PIECE }).click();

    for (const count of [before + 1, before + 2]) {
      await shelf.getByTestId('shelf-bring-out').click();
      await expect(page.getByTestId('place-band')).toBeVisible();
      const ground = await openGroundAt(page);
      await page.mouse.click(ground.x, ground.y);
      await expect(pieces(page)).toHaveCount(count, { timeout: 10000 });
    }
    await expect(shelf.getByTestId('shelf-card')).toHaveCount(1);
  });

  test('pastes a piece copied in one room into another with the keys, and takes it back', async ({ page }) => {
    await waitAppReady(page);
    await closePanels(page);
    const spot = await spotOnPiece(pieces(page).first());
    await page.mouse.click(spot.x, spot.y);
    await page.keyboard.press('Control+c');
    await expect(page.getByText(`「${PIECE}」をコピーしました`)).toBeVisible({ timeout: 10000 });

    const before = await enterAnotherRoom(page);
    const ground = await openGroundAt(page);
    await page.mouse.move(ground.x, ground.y);
    await page.keyboard.press('Control+v');
    await expect(pieces(page)).toHaveCount(before + 1, { timeout: 10000 });

    await page.keyboard.press('Control+z');
    await expect(pieces(page)).toHaveCount(before);
  });
});
