import { expect, Page, test } from '@playwright/test';

import { waitAppReady } from './helpers';

/**
 * Has the browser open the app as one that has kept nothing of the menu, which then starts out as the
 * sheet pinned beside its button; the suite otherwise leaves it out and narrow.
 */
async function neverHadTheMenuOut(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('e2e-menu-forgotten')) return;
    localStorage.removeItem('ui-menu-state');
    localStorage.removeItem('ui-menu-recent');
    sessionStorage.setItem('e2e-menu-forgotten', '1');
  });
}

/** How long a place is looked for once it is lit: the light goes out by itself after five seconds. */
const WHILE_LIT_MS = 4000;

test.describe('the menu as a sheet that names everything', () => {
  test('stands out pinned beside the button at first, opens a panel from a small menu opened in place and stays out, lists it as used last, and is put away at the button', async ({
    page,
  }) => {
    await neverHadTheMenuOut(page);
    await waitAppReady(page);
    const button = page.getByTestId('fab-toggle');
    const sheet = page.getByTestId('menu-sheet');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(sheet).toBeVisible({ timeout: 10000 });
    await expect(sheet.getByTestId('menu-sheet-favorites')).toContainText('接続');

    await sheet.getByTestId('fab-entry-media').click();
    await sheet.locator('[data-spot="fab:jukebox"]').click();
    await expect(page.locator('jukebox')).toBeVisible({ timeout: 10000 });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId('menu-sheet-recent')).toContainText('ジュークボックス');

    await button.click();
    await expect(sheet).toHaveCount(0);
    await expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  test('opens the guide on one scene, turns into the narrow column and back, and starts the way it was left', async ({
    page,
  }) => {
    await neverHadTheMenuOut(page);
    await waitAppReady(page);
    const sheet = page.getByTestId('menu-sheet');
    await sheet.getByTestId('menu-sheet-section-chat').click();
    const guide = page.locator('feature-guide-panel');
    await expect(guide).toBeVisible({ timeout: 10000 });
    await expect(guide.locator('[data-feature="chatSyntax"]')).toBeVisible();
    await expect(guide.locator('[data-feature="jukebox"]')).toHaveCount(0);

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

  test('is searched from its own search, staying out while pinned, and lights the row of what was looked for', async ({
    page,
  }) => {
    await neverHadTheMenuOut(page);
    await waitAppReady(page);
    const sheet = page.getByTestId('menu-sheet');

    await sheet.getByTestId('menu-sheet-search').click();
    await expect(page.getByTestId('feature-search-box')).toBeFocused();
    await expect(sheet).toBeVisible();
    await page.keyboard.type('接続');
    await page.locator('[data-feature="rooms"]').getByTestId('feature-search-place').click();

    const row = sheet.locator('[data-spot="fab:peerMenu"]');
    await expect
      .poll(
        async () => {
          const ring = await page.getByTestId('place-spotlight').boundingBox();
          const lit = await row.boundingBox();
          if (!ring || !lit) return 'not drawn';
          const holds =
            ring.x <= lit.x &&
            ring.y <= lit.y &&
            ring.x + ring.width >= lit.x + lit.width &&
            ring.y + ring.height >= lit.y + lit.height;
          return holds ? 'round the row' : `ring ${JSON.stringify(ring)} row ${JSON.stringify(lit)}`;
        },
        { timeout: WHILE_LIT_MS }
      )
      .toBe('round the row');
  });
});
