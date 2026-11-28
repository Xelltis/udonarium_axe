import { expect, Page, test } from '@playwright/test';

import { waitAppReady } from './helpers';

/** Has the browser open the app as one that has never had the menu out, which the suite otherwise leaves out and narrow. */
async function neverHadTheMenuOut(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('e2e-menu-forgotten')) return;
    localStorage.removeItem('ui-menu-state');
    localStorage.removeItem('ui-menu-recent');
    sessionStorage.setItem('e2e-menu-forgotten', '1');
  });
}

test.describe('the menu as a sheet that names everything', () => {
  test('comes out from the button, opens a panel from a small menu opened in place, and lists it as used last', async ({
    page,
  }) => {
    await neverHadTheMenuOut(page);
    await waitAppReady(page);
    const button = page.getByTestId('fab-toggle');
    await expect(button).toHaveAttribute('aria-expanded', 'false');

    await button.click();
    const sheet = page.getByTestId('menu-sheet');
    await expect(sheet).toBeVisible({ timeout: 10000 });
    await expect(sheet.getByTestId('menu-sheet-favorites')).toContainText('接続');

    await sheet.getByTestId('fab-entry-media').click();
    await sheet.locator('[data-spot="fab:jukebox"]').click();
    await expect(page.locator('jukebox')).toBeVisible({ timeout: 10000 });
    await expect(sheet).toHaveCount(0);

    await button.click();
    await expect(sheet.getByTestId('menu-sheet-recent')).toContainText('ジュークボックス');
  });

  test('opens the guide on one scene, turns into the narrow column and back, and starts the way it was left', async ({
    page,
  }) => {
    await neverHadTheMenuOut(page);
    await waitAppReady(page);
    const button = page.getByTestId('fab-toggle');
    await button.click();
    const sheet = page.getByTestId('menu-sheet');
    await sheet.getByTestId('menu-sheet-section-chat').click();
    const guide = page.locator('feature-guide-panel');
    await expect(guide).toBeVisible({ timeout: 10000 });
    await expect(guide.locator('[data-feature="chatSyntax"]')).toBeVisible();
    await expect(guide.locator('[data-feature="jukebox"]')).toHaveCount(0);

    await button.click();
    await sheet.getByTestId('menu-sheet-narrow').click();
    await expect(sheet).toHaveCount(0);
    const column = page.getByTestId('fab-menu').locator('nav');
    await expect(column.getByTestId('fab-entry-media')).toBeVisible();

    await waitAppReady(page);
    await expect(page.getByTestId('fab-menu').locator('nav').getByTestId('fab-entry-media')).toBeVisible();
    await expect(page.getByTestId('fab-toggle')).toHaveAttribute('aria-expanded', 'true');

    await page.getByTestId('fab-toggle').click({ button: 'right' });
    await page.locator('context-menu').getByText('広げる（名前つきのメニュー）').click();
    await expect(page.getByTestId('menu-sheet')).toBeVisible({ timeout: 10000 });
  });

  test('is searched from its own search, gets the keys back when the search is put away, and lights the row looked for', async ({
    page,
  }) => {
    await neverHadTheMenuOut(page);
    await waitAppReady(page);
    const button = page.getByTestId('fab-toggle');
    const sheet = page.getByTestId('menu-sheet');
    await button.click();

    await sheet.getByTestId('menu-sheet-search').click();
    await expect(page.getByTestId('feature-search-box')).toBeFocused();
    await expect(sheet).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('feature-search')).toHaveCount(0);
    await expect(button).toBeFocused();

    await page.keyboard.press('Enter');
    await sheet.getByTestId('menu-sheet-search').click();
    await page.keyboard.type('接続');
    await page.locator('[data-feature="rooms"]').getByTestId('feature-search-place').click();

    const row = sheet.locator('[data-spot="fab:peerMenu"]');
    await expect(row).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('place-spotlight-words')).toHaveText('ここにあります');
    await expect
      .poll(async () => {
        const ring = await page.getByTestId('place-spotlight').boundingBox();
        const lit = await row.boundingBox();
        if (!ring || !lit) return 'not drawn';
        const holds =
          ring.x <= lit.x &&
          ring.y <= lit.y &&
          ring.x + ring.width >= lit.x + lit.width &&
          ring.y + ring.height >= lit.y + lit.height;
        return holds ? 'round the row' : `ring ${JSON.stringify(ring)} row ${JSON.stringify(lit)}`;
      })
      .toBe('round the row');
  });
});
