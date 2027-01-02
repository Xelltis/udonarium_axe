import { expect, test } from '@playwright/test';

import { closePanels, openPanel, takeSeat, waitAppReady } from './helpers';

test.describe('the safety signal', () => {
  test('is turned on by the game master, stops the table without a name, and lets it go on', async ({ page }) => {
    await waitAppReady(page);
    await takeSeat(page, 'GM');
    await expect(page.getByTestId('safety-button')).toHaveCount(0);

    await closePanels(page);
    await openPanel(page, '安全の合図');
    const panel = page.locator('safety-panel');
    await panel.getByTestId('safety-on').check();
    await panel.getByTestId('safety-words').fill('虫の大群');
    await panel.getByTestId('safety-add-avoid').click();
    await expect(panel.getByTestId('safety-line')).toHaveText(/虫の大群/);
    await closePanels(page);

    await page.getByTestId('safety-button').click();
    await page.getByTestId('safety-give-stop').click();
    const card = page.getByTestId('safety-card');
    await expect(card).toContainText('いったん止めましょう');
    await page.getByTestId('safety-put-away').click();
    await expect(card).toHaveCount(0);

    await page.getByTestId('safety-button').click();
    await page.getByTestId('safety-resume-later').click();
    await page.getByTestId('safety-button').click();
    await expect(page.getByTestId('safety-resume-later')).toHaveCount(0);
    await page.getByTestId('safety-give-rest').click();
    await expect(page.getByText('続けて出せるのは30秒たってからです')).toBeVisible();
    await expect(card).toHaveCount(0);
  });
});
