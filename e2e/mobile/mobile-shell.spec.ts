import { expect, Page, test } from '@playwright/test';

import { waitMobileReady } from '../helpers';

async function openMobileMenu(page: Page) {
  const menuButton = page.locator('mobile-shell nav button').last();
  await menuButton.click();
  await expect(menuButton).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('mobile-shell li').first()).toBeVisible();
}

test.describe('the phone shell', () => {
  test.beforeEach(async ({ page }) => {
    await waitMobileReady(page);
  });

  test('turns on the phone layout, with the table and the chat stacked, and keeps it in landscape', async ({
    page,
  }) => {
    await expect(page.locator('body')).toHaveClass(/mobile-layout/);
    await expect(page.locator('[data-testid="fab-menu"]')).toHaveCount(0);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBe(0);

    await page.setViewportSize({ width: 840, height: 390 });

    await expect(page.locator('body')).toHaveClass(/mobile-layout/);
    await expect(page.locator('mobile-shell nav')).toBeVisible();
  });

  test('opens a panel full screen and closes it, and opens the sound settings from the menu', async ({ page }) => {
    await openMobileMenu(page);
    await page.locator('mobile-shell li button').filter({ hasText: '接続' }).first().click();

    const panel = page.getByTestId('ui-panel').last();
    const viewport = page.viewportSize();
    await expect
      .poll(async () => (await panel.boundingBox())?.width ?? 0)
      .toBeGreaterThanOrEqual((viewport?.width ?? 0) - 1);

    await page.getByTestId('panel-close').last().click();
    await expect(page.locator('ui-panel')).toHaveCount(0);

    await openMobileMenu(page);
    await page.locator('mobile-shell li button').filter({ hasText: '音の設定' }).first().click();

    const sound = page.locator('sound-settings-panel');
    await expect(sound).toBeVisible({ timeout: 10000 });
    await expect(sound.locator('input[name="handling-volume"]')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBe(0);
  });

  test('looks at the table another way from the window its menu names, all three ways in reach of a finger', async ({
    page,
  }) => {
    const lean = () => page.evaluate(() => Math.round(window.__axeTable.camera()?.rotateX ?? Number.NaN));
    expect(await lean()).toBeGreaterThan(20);
    await openMobileMenu(page);
    await page.locator('mobile-shell li button').filter({ hasText: '画面の見かた' }).first().click();

    const panel = page.getByTestId('seat-view-panel');
    for (const view of ['perspective', 'tabletop', 'flat']) {
      await expect(panel.getByTestId(`seat-view-${view}`)).toBeInViewport({ ratio: 1 });
    }
    await panel.getByTestId('seat-view-flat').click();
    await expect.poll(lean).toBe(0);
    await expect(panel.getByTestId('seat-view-state')).toBeInViewport({ ratio: 1 });

    await page.getByTestId('panel-close').last().click();
    await openMobileMenu(page);
    await page.getByTestId('seat-view-switch-follow').click();
    await expect.poll(lean).toBeGreaterThan(20);
    await expect(page.locator('mobile-shell nav button').last()).toHaveAttribute('aria-expanded', 'false');
  });
});
