import { expect, test } from '@playwright/test';

import { connectionPanel, openSeatDisplay, waitAppReady, whenAppReady } from './helpers';

test.describe('the language of the screen', () => {
  test('is picked by its own name, changes the panels that are open, and is kept as the page loads again', async ({
    page,
  }) => {
    await waitAppReady(page);
    const panel = (await connectionPanel(page)).locator('peer-menu');
    await expect(panel).toContainText('ニックネーム');

    await (await openSeatDisplay(page)).getByTestId('seat-lang').click();
    const menu = page.locator('context-menu').last();
    await expect(menu.locator('li')).toHaveText([/日本語/, /English/, /한국어/, /简体中文/, /繁體中文/]);
    await menu.locator('li').filter({ hasText: '繁體中文' }).click();

    await expect(panel).toContainText('暱稱', { timeout: 10000 });
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hant');

    await page.reload();
    await whenAppReady(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hant');
    await expect(page.getByRole('button', { name: '發送' }).first()).toBeVisible();
  });
});
