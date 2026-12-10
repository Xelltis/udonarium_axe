import { expect, test } from '@playwright/test';

import { panelAtRest, waitMobileShell } from '../helpers';

/** A phone opening the app for the first time is welcomed from the foot of its screen, the table seen above. */
test.describe('the welcome on a phone', () => {
  test('rises from the foot of the screen with the table seen above it, starts at once, and stays away after', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('e2e-welcomed')) return;
      localStorage.removeItem('ui-feature-guide-seen');
      sessionStorage.setItem('e2e-welcomed', '1');
    });
    await waitMobileShell(page);
    const welcome = page.getByTestId('ui-panel').filter({ has: page.getByTestId('welcome-head') });
    await expect(welcome).toBeVisible({ timeout: 10000 });
    await panelAtRest(welcome);
    const box = (await welcome.boundingBox())!;
    const screen = page.viewportSize()!;
    expect(box.y).toBeGreaterThan(screen.height * 0.2);
    expect(box.width).toBeCloseTo(screen.width, 0);

    await page.getByTestId('welcome-start').tap();
    await expect(welcome).toHaveCount(0);

    await waitMobileShell(page);
    await expect(page.locator('mobile-shell nav')).toBeVisible();
    await expect(page.getByTestId('welcome-head')).toHaveCount(0);
    await expect(page.getByTestId('ui-panel')).toHaveCount(0);
  });
});
