import { expect, Page, test } from '@playwright/test';

import { openSeatWidgets, waitAppReady } from './helpers';

/**
 * The small always-on pieces are toggled from the FAB, in a menu of their own.
 *
 * Their host elements stay in the DOM with no box of their own, so whether a
 * widget is showing is a question about its content, not about the host.
 */
test.describe('widgets', () => {
  /** Shows or hides a widget from the widget menu, and closes it again so it covers nothing. */
  async function toggleWidget(page: Page, key: string) {
    const widgets = await openSeatWidgets(page);
    await widgets.getByTestId(`seat-widget-${key}`).click();
    await page.keyboard.press('Escape');
    await expect(widgets).toBeHidden();
  }

  test.beforeEach(async ({ page }) => {
    await waitAppReady(page);
    await expect(page.locator('pl-toolbar [aria-label="所有キャラクター一覧"]')).toBeVisible({ timeout: 10000 });
  });

  test('shows and hides the player tools from the widgets small menu, and keeps them hidden after a reload', async ({
    page,
  }) => {
    const toolbar = page.locator('pl-toolbar .pl-toolbar');
    await expect(toolbar).toBeVisible();

    await toggleWidget(page, 'plToolbar');
    await expect(toolbar).toHaveCount(0);

    await page.reload();
    await waitAppReady(page);
    const widgets = await openSeatWidgets(page);
    await expect(widgets.getByTestId('seat-widget-plToolbar')).toHaveAttribute('aria-pressed', 'false');
    await expect(toolbar).toHaveCount(0);

    await widgets.getByTestId('seat-widget-plToolbar').click();
    await expect(toolbar).toBeVisible();
  });
});
