import { expect, type Locator, test } from '@playwright/test';

import { closeFabMenu, openSeatDisplay, waitAppReady } from './helpers';

const lettersOf = (of: Locator) => of.evaluate((element) => parseFloat(getComputedStyle(element).fontSize));

test.describe('the size of the words of the screen', () => {
  test('grows in the panels and not over the pieces, and is kept for the next time', async ({ page }) => {
    await waitAppReady(page);
    const label = page.locator('chat-window button[title="アラーム"]');
    const onTable = page.locator('#app-table-layer');
    const usual = await lettersOf(label);
    const usualOnTable = await lettersOf(onTable);

    const size = (await openSeatDisplay(page)).getByTestId('seat-word-size');
    await size.click();
    await size.click();
    await expect(size).toHaveAccessibleName(/特大/);
    await closeFabMenu(page);
    expect(await lettersOf(label)).toBeCloseTo(usual * 1.3);
    expect(await lettersOf(onTable)).toBe(usualOnTable);

    await waitAppReady(page);
    expect(await lettersOf(label)).toBeCloseTo(usual * 1.3);
  });
});
