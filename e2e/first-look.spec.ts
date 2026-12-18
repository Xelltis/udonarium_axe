import { expect, Page, test } from '@playwright/test';

import { panelAtRest, waitAppReady } from './helpers';

/**
 * Has the page open as in a browser that has kept nothing of the menu, as one opening the app for the
 * first time does; the suite's browsers keep it as the narrow column of marks (see
 * playwright.config.ts). Only the first load is so.
 */
async function menuAsItComes(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('e2e-menu-forgotten')) return;
    localStorage.removeItem('ui-menu-state');
    sessionStorage.setItem('e2e-menu-forgotten', '1');
  });
}

for (const size of [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
]) {
  test.describe(`the screen as the app is opened again at ${size.width}×${size.height}`, () => {
    test.use({ viewport: size });

    test('stands the menu named out beside its button, the connection panel above the chat beside it and the tools afloat', async ({
      page,
    }) => {
      await menuAsItComes(page);
      await waitAppReady(page);
      const connection = page.getByTestId('ui-panel').filter({ has: page.locator('peer-menu') });
      const chat = page.getByTestId('ui-panel').filter({ has: page.locator('chat-window') });
      await panelAtRest(connection);
      await panelAtRest(chat);

      await expect(page.getByTestId('menu-sheet-favorites')).toBeVisible();
      await expect(page.locator('[data-docked-tool]')).toHaveCount(0);
      await expect(page.locator('[data-panel-docked]')).toHaveCount(0);
      const above = (await connection.boundingBox())!;
      const below = (await chat.boundingBox())!;
      expect(below.y).toBeGreaterThanOrEqual(above.y + above.height);
    });
  });
}
