import { expect, Page, test } from '@playwright/test';

import { chatInput, panelAtRest, waitAppReady } from './helpers';

/**
 * Has the browser open the app for the first time, to be welcomed, the first time the page loads and
 * not when it loads again. Call before the page is opened.
 */
async function firstTimeHere(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('e2e-guide-forgotten')) return;
    localStorage.removeItem('ui-feature-guide-seen');
    sessionStorage.setItem('e2e-guide-forgotten', '1');
  });
}

test.describe('the guide to the features', () => {
  test('is opened at the first steps from the welcome of a browser new to it, finds a feature and opens it, and stays away after', async ({
    page,
  }) => {
    await firstTimeHere(page);
    await waitAppReady(page);
    await expect(page.getByTestId('welcome-head')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('feature-guide-panel')).toHaveCount(0);
    await page.getByTestId('welcome-first-steps').click();
    const guide = page.locator('feature-guide-panel');
    await expect(guide).toBeVisible({ timeout: 10000 });
    await panelAtRest(guide);
    await expect(page.getByTestId('welcome-head')).toHaveCount(0);
    const connection = page.getByTestId('ui-panel').filter({ has: page.locator('peer-menu') });
    await expect(connection).toBeVisible();
    await panelAtRest(connection);
    const above = (await connection.boundingBox())!;
    const below = (await page.getByTestId('ui-panel').filter({ has: guide }).boundingBox())!;
    expect(below.y).toBeGreaterThanOrEqual(above.y + above.height);

    await guide.getByTestId('feature-guide-search').fill('いんべんとり');
    await expect(guide.locator('[data-feature="notes"]')).toHaveCount(0);
    await guide.getByTestId('feature-guide-run-inventory').click();
    await expect(page.locator('game-object-inventory')).toBeVisible({ timeout: 10000 });

    await waitAppReady(page);
    await expect(chatInput(page)).toBeVisible();
    await expect(page.locator('feature-guide-panel')).toHaveCount(0);
    await expect(page.locator('peer-menu')).toBeVisible();
  });

  test('lets a browser new to it start at once from the welcome, the connection panel and the chat in sight, with no guide over the chat and nothing docked', async ({
    page,
  }) => {
    await firstTimeHere(page);
    await waitAppReady(page);
    await expect(page.getByTestId('welcome-head')).toBeVisible({ timeout: 10000 });

    await page.getByTestId('welcome-start').click();

    await expect(page.getByTestId('welcome-head')).toHaveCount(0);
    const connection = page.getByTestId('ui-panel').filter({ has: page.locator('peer-menu') });
    await expect(connection).toBeVisible();
    await panelAtRest(connection);
    await chatInput(page).click();
    await expect(page.locator('feature-guide-panel')).toHaveCount(0);
    await expect(page.locator('[data-panel-docked]')).toHaveCount(0);
  });

  test('heads the guide with the first steps of the seat: a step is marked by hand, its place is lit, and the list is put away and brought back', async ({
    page,
  }) => {
    await firstTimeHere(page);
    await waitAppReady(page);
    await page.getByTestId('welcome-first-steps').click();
    const guide = page.locator('feature-guide-panel');
    await expect(guide).toBeVisible({ timeout: 10000 });
    await panelAtRest(guide);
    const steps = guide.getByTestId('first-steps');
    await expect(steps.getByTestId('first-steps-heading')).toHaveText('PLのはじめの手順');
    await expect(steps.getByTestId('first-steps-progress')).toHaveText('0／5');

    await steps.getByTestId('first-step-dice').getByRole('checkbox').check();
    await expect(steps.getByTestId('first-steps-progress')).toHaveText('1／5');

    await steps.getByTestId('first-step-name').getByTestId('first-step-place').click();
    await expect(page.getByTestId('place-spotlight-words')).toHaveText('ここにあります');
    await expect(page.locator('[data-spot="fab:peerMenu"]')).toBeVisible();

    await steps.getByTestId('first-steps-hide').click();
    await expect(steps).toHaveCount(0);
    await guide.getByTestId('first-steps-show').click();
    await expect(steps.getByTestId('first-steps-progress')).toHaveText('1／5');
  });

  test('is searched from the middle of typing in chat, opens what has a menu and shows the way to what has none', async ({
    page,
  }) => {
    await waitAppReady(page);
    await chatInput(page).click();

    await page.keyboard.press('Control+k');
    const box = page.getByTestId('feature-search-box');
    await expect(box).toBeFocused();
    await box.fill('ジュークボックス');
    await expect(page.getByTestId('feature-search-enter')).toContainText('ジュークボックス');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('feature-search')).toHaveCount(0);
    await expect(page.locator('jukebox')).toBeVisible({ timeout: 10000 });

    await page.keyboard.press('Control+k');
    await page.getByTestId('feature-search-box').fill('共有メモ');
    await expect(page.getByTestId('feature-search-enter')).toContainText('機能ガイドで見る');
    await page.keyboard.press('Enter');

    const notes = page.locator('feature-guide-panel [data-feature="notes"]');
    await expect(notes).toBeInViewport({ timeout: 10000 });
    await expect(notes.getByTestId('feature-guide-way')).toContainText('共有メモを作成');
  });

  test('shows where a feature is kept: the shut menu opens on the small menu it is in, and the entry lit opens it', async ({
    page,
  }) => {
    await waitAppReady(page);
    await page.getByTestId('fab-toggle').click();
    await expect(page.getByTestId('fab-toggle')).toHaveAttribute('aria-expanded', 'false');

    await page.keyboard.press('Control+k');
    await page.getByTestId('feature-search-box').fill('ジュークボックス');
    await page.getByTestId('feature-search-place').first().click();
    await expect(page.getByTestId('feature-search')).toHaveCount(0);

    const lit = page.locator('[data-spot="fab:jukebox"]');
    await expect(lit).toBeVisible();
    await expect(page.getByTestId('place-spotlight-words')).toHaveText('ここにあります');
    const ring = await page.getByTestId('place-spotlight').boundingBox();
    const entry = await lit.boundingBox();
    expect(ring!.x).toBeLessThan(entry!.x);
    expect(ring!.x + ring!.width).toBeGreaterThan(entry!.x + entry!.width);

    await lit.click();
    await expect(page.getByTestId('place-spotlight')).toHaveCount(0);
    await expect(page.locator('jukebox')).toBeVisible({ timeout: 10000 });
  });
});
