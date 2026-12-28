import { expect, Locator, Page, test } from '@playwright/test';

import {
  bringForward,
  chatInput,
  expectChatText,
  openPalette,
  sendMenuEvent,
  tableMenuSpot,
  waitAppReady,
} from './helpers';

/**
 * Whether a widget shows comes from localStorage, so it is set before the page loads to have the bar
 * out. The chat window the room opens with may stand over it, so it is brought in front of it.
 */
async function showHotbar(page: Page) {
  await page.addInitScript(() => {
    const widgets = JSON.parse(localStorage.getItem('ui-widgets') ?? '{}') as object;
    localStorage.setItem('ui-widgets', JSON.stringify({ ...widgets, hotbar: true }));
    localStorage.removeItem('ui-hotbar');
  });
  await waitAppReady(page);
  await expect(page.locator('[data-testid="hotbar"]')).toBeVisible({ timeout: 10000 });
  await bringForward(page.locator('[data-testid="hotbar"]'));
}

function slots(page: Page) {
  return page.locator('[data-testid="hotbar-slot"]');
}

/** Takes hold of something and carries it as a hand does, with the button still down over where it is taken. */
async function carry(page: Page, from: Locator, to: Locator): Promise<void> {
  const [start, end] = [(await from.boundingBox())!, (await to.boundingBox())!];
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 8 });
}

test.describe('the hotbar', () => {
  test.beforeEach(async ({ page }) => {
    await showHotbar(page);
  });

  test('fires a filled slot with its number key, and opens the panel of a menu entry put in a slot when it is pressed', async ({
    page,
  }) => {
    await slots(page).nth(2).click();
    await expect(page.locator('hotbar-slot-editor')).toBeVisible({ timeout: 10000 });
    await page.locator('[data-testid="hotbar-editor-kind"]').selectOption('prefill');
    await page.locator('[data-testid="hotbar-editor-argument"]').fill('走って逃げる');
    await page.locator('[data-testid="hotbar-editor-save"]').click();
    await expect(slots(page).nth(2)).toHaveAttribute('data-filled', 'true');

    await page.locator('#app-table-layer').click({ position: await tableMenuSpot(page) });
    await page.keyboard.press('Digit3');

    await expectChatText(chatInput(page), '走って逃げる');

    await slots(page).nth(3).click();
    await expect(page.locator('hotbar-slot-editor')).toBeVisible({ timeout: 10000 });
    await page.locator('[data-testid="hotbar-editor-kind"]').selectOption('menu');
    await page.locator('[data-testid="hotbar-editor-menu"]').selectOption('jukebox');
    await page.locator('[data-testid="hotbar-editor-save"]').click();
    await expect(slots(page).nth(3)).toHaveAttribute('data-filled', 'true');
    await expect(slots(page).nth(3)).toHaveAttribute('title', 'ジュークボックス');

    await slots(page).nth(3).click();

    await expect(page.locator('jukebox')).toBeVisible({ timeout: 10000 });
  });

  /**
   * The bar kept under the table: a line of a palette is carried to the slot of the reader's choice, run by
   * its key, and moved on to another page, whose number it is held over on the way.
   */
  test('docked in a band, takes a line of a palette carried to it, runs it by its key, and moves it to another page', async ({
    page,
  }) => {
    const bar = page.getByTestId('hotbar');
    await sendMenuEvent(bar);
    await page.locator('context-menu').getByText('下にドッキング', { exact: true }).click();
    await expect(page.getByTestId('hotbar-band')).toBeVisible({ timeout: 10000 });
    const box = (await bar.boundingBox())!;
    expect(box.width).toBeGreaterThan(page.viewportSize()!.width * 0.9);
    expect(box.height).toBeLessThan(60);

    const pane = await openPalette(page);
    await carry(page, pane.getByTestId('palette-line-put').filter({ hasText: '敏捷度判定' }), slots(page).nth(4));
    await expect(page.getByTestId('hotbar-ghost')).toContainText('敏捷度判定');
    await page.mouse.up();
    await expect(slots(page).nth(4).getByTestId('hotbar-slot-name')).toHaveText('敏捷度判定');

    await page.locator('#app-table-layer').click({ position: await tableMenuSpot(page) });
    await page.keyboard.press('Digit5');
    await expect(page.locator('chat-tab chat-message').filter({ hasText: '<BCDice：' }).first()).toBeVisible({
      timeout: 15000,
    });

    const second = page.getByTestId('hotbar-page').nth(1);
    await carry(page, slots(page).nth(4), second);
    await expect(second).toHaveAttribute('aria-current', 'true');
    const first = (await slots(page).nth(0).boundingBox())!;
    await page.mouse.move(first.x + 20, first.y + 20, { steps: 6 });
    await page.mouse.up();
    await expect(slots(page).nth(0).getByTestId('hotbar-slot-name')).toHaveText('敏捷度判定');
  });
});
