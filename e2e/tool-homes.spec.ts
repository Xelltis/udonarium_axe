import { expect, Page, test } from '@playwright/test';

import { waitAppReady, whenAppReady } from './helpers';

/**
 * Has the page open as in a browser that has given no tool its first place, as one opening the app
 * for the first time does; the suite's browsers have given every tool one (see playwright.config.ts).
 * Only the first load is so: the page loaded again keeps what the first wrote.
 */
async function asNewBrowser(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('e2e-tools-unsettled')) return;
    localStorage.removeItem('ui-tools-settled');
    sessionStorage.setItem('e2e-tools-unsettled', '1');
  });
}

test.describe('the tools as the app is first opened', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test('stand docked at their own edges, and one taken off its edge still floats once the app is opened again', async ({
    page,
  }) => {
    await asNewBrowser(page);
    await waitAppReady(page);
    const menu = page.getByTestId('fab-menu');
    const player = page.locator('mini-jukebox .player');

    await expect(menu).toHaveAttribute('data-docked-tool', 'left');
    await expect(player).toHaveAttribute('data-docked-tool', 'right');
    await expect(page.locator('[data-docked-tool="top"]')).toHaveCount(1);

    await player.getByTestId('docked-tool-menu').click();
    await page.locator('context-menu').getByText('ドッキング解除', { exact: true }).click();
    await expect(player).not.toHaveAttribute('data-docked-tool');

    await page.reload();
    await whenAppReady(page);

    await expect(menu).toHaveAttribute('data-docked-tool', 'left');
    await expect(player).toBeVisible();
    await expect(player).not.toHaveAttribute('data-docked-tool');
  });
});
