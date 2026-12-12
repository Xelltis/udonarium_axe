import { expect, Locator, Page, test } from '@playwright/test';

import { openFabMenu, openPanel, pointOnScene, takeSeat, waitAppReady } from './helpers';

// The chō-han table draws its scene with three.js, which headless Chromium gives WebGL through
// SwiftShader. The switches are Chromium's own; WebKit refuses to start with them.
test.use({
  launchOptions: [
    async ({ browserName }, use) =>
      use(browserName === 'chromium' ? { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {}),
    { scope: 'worker' },
  ],
});

/** The chō-han panel, opened from the menu unless it is up already. */
async function chohanPanel(page: Page): Promise<Locator> {
  const panel = page.getByTestId('chohan-panel');
  if ((await panel.count()) < 1) await openPanel(page, 'ミニゲーム');
  await expect(panel).toBeVisible();
  return panel;
}

/** Closes the chō-han panel. */
async function closeChohan(page: Page): Promise<void> {
  await page
    .locator('ui-panel')
    .filter({ has: page.getByTestId('chohan-panel') })
    .getByTestId('panel-close')
    .click();
  await expect(page.getByTestId('chohan-panel')).toHaveCount(0);
}

/** Sets the room's ダイスの演出 from the room settings, and closes them. */
async function chooseDiceStage(page: Page, stage: 'off' | 'frame' | 'table' | 'both'): Promise<void> {
  const select = page.getByTestId('dice-stage');
  if ((await select.count()) < 1) await openPanel(page, '部屋設定');
  await select.selectOption(stage);
  await expect(select).toHaveValue(stage);
  await page.locator('ui-panel').filter({ has: select }).getByTestId('panel-close').click();
  await expect(select).toHaveCount(0);
}

test.describe('the chō-han table on one screen', () => {
  // One after another in one worker: each test builds the scene in software the moment the panel opens,
  // and eight of them at once froze every page for longer than a click waits.
  test.describe.configure({ mode: 'default' });

  test.beforeEach(async ({ page }) => {
    await waitAppReady(page);
    await takeSeat(page, 'GM');
  });

  test('a round played on the scene: each press of a side stacks the amount, and the cup calls the round', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const panel = await chohanPanel(page);
    await panel.getByTestId('chohan-shake').click();
    await panel.getByTestId('chohan-enlarge').click();
    await expect(panel.getByTestId('chohan-history')).toHaveCount(0);
    await expect(panel.getByTestId('chohan-stage')).toHaveAttribute('data-drawn', 'true', { timeout: 30_000 });
    const canvas = panel.getByTestId('chohan-stage-scene');

    const han = await pointOnScene(page, canvas, '半（奇数）', { x: [0.55, 0.95], y: [0.4, 0.8] });
    await page.mouse.click(han.x, han.y);
    await page.mouse.click(han.x, han.y);
    await page.mouse.click(han.x, han.y);
    await expect(panel.getByTestId('chohan-amount')).toHaveValue('300');
    await expect(panel.getByTestId('chohan-side-han')).toHaveAttribute('aria-checked', 'true');
    await page.mouse.click(han.x, han.y, { button: 'right' });
    await expect(panel.getByTestId('chohan-amount')).toHaveValue('200');
    await panel.getByTestId('chohan-bet').click();
    await expect(panel.getByTestId('chohan-bet')).toHaveText('張り直す');

    const cup = await pointOnScene(page, canvas, '壺を開ける（勝負）', { x: [0.3, 0.7], y: [0.15, 0.6] });
    await page.mouse.click(cup.x, cup.y);
    await expect(panel.getByTestId('chohan-stage')).toHaveAttribute('data-phase', 'shown');
    await expect(panel.getByTestId('chohan-called')).toBeVisible();
  });

  test('the menu dots the game resources while a round waits for this seat’s bet with the panel closed', async ({
    page,
  }) => {
    const panel = await chohanPanel(page);
    await panel.getByTestId('chohan-shake').click();
    await expect(panel.getByTestId('chohan-bet-form')).toBeVisible();
    await closeChohan(page);

    await openFabMenu(page);
    const resources = page.getByTestId('fab-entry-gameResources');
    await expect(resources.locator('[data-command-mark="notice"]')).toBeVisible();

    const reopened = await chohanPanel(page);
    await expect(resources.locator('[data-command-mark="notice"]')).toHaveCount(0);
    await reopened.getByTestId('chohan-bet').click();
    await expect(reopened.getByTestId('chohan-bet-row-mine')).toBeVisible();
    await closeChohan(page);

    await openFabMenu(page);
    await expect(resources.locator('[data-command-mark="notice"]')).toHaveCount(0);
  });

  test('a room that plays its dice on the table floats the throw over the play table, and takes it down', async ({
    page,
  }) => {
    await chooseDiceStage(page, 'table');
    const panel = await chohanPanel(page);
    await panel.getByTestId('chohan-shake').click();
    await panel.getByTestId('chohan-bet').click();
    await expect(panel.getByTestId('chohan-bet-row-mine')).toBeVisible();
    await expect(page.getByTestId('chohan-table-show')).toHaveCount(0);

    await panel.getByTestId('chohan-call').click();

    const shown = page.getByTestId('chohan-table-show');
    await expect(shown).toBeVisible({ timeout: 15_000 });
    await expect(shown).not.toHaveClass(/opacity-0/, { timeout: 15_000 });
    await expect(panel.getByTestId('chohan-called')).toBeVisible();
    await expect(shown).toHaveCount(0, { timeout: 15_000 });
  });
});
