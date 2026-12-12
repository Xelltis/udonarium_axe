import { expect, Locator, Page, test } from '@playwright/test';

import { openFabMenu, openPanel, pointOnScene, takeSeat, waitAppReady } from './helpers';

// The sic bo table draws its scene with three.js, which headless Chromium gives WebGL through
// SwiftShader. The switches are Chromium's own; WebKit refuses to start with them.
test.use({
  launchOptions: [
    async ({ browserName }, use) =>
      use(browserName === 'chromium' ? { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {}),
    { scope: 'worker' },
  ],
});

/** The minigames panel as it floats, opened from the menu unless it is up already. */
async function minigamePanel(page: Page): Promise<Locator> {
  const panel = page.getByTestId('ui-panel').filter({ has: page.getByTestId('minigame-panel') });
  if ((await panel.count()) < 1) await openPanel(page, 'ミニゲーム');
  await expect(panel).toBeVisible();
  return panel;
}

/** The sic bo table, switched to in the minigames panel. */
async function sicboPanel(page: Page): Promise<Locator> {
  const panel = await minigamePanel(page);
  await panel.getByTestId('minigame-tab-sicbo').click();
  const sicbo = page.getByTestId('sicbo-panel');
  await expect(sicbo).toBeVisible();
  return sicbo;
}

/** How wide a floating panel is laid out, read apart from the scale it opens with. */
function widthOf(panel: Locator): Promise<number> {
  return panel.evaluate((element: HTMLElement) => element.offsetWidth);
}

/** Closes the minigames panel. */
async function closeMinigames(page: Page): Promise<void> {
  await (await minigamePanel(page)).getByTestId('panel-close').click();
  await expect(page.getByTestId('minigame-panel')).toHaveCount(0);
}

/** Lays one chip of the chosen value on each spot named, in turn. */
async function lay(panel: Locator, chip: number, spots: readonly string[]): Promise<void> {
  await panel.getByTestId(`sicbo-chip-${chip}`).click();
  for (const spot of spots) await panel.getByTestId(`sicbo-spot-${spot}`).click();
}

/** The points a panel shows as held, its separators left out. */
async function pointsOf(panel: Locator): Promise<number> {
  const text = await panel.getByTestId('sicbo-points').locator('span').first().innerText();
  return Number(text.replace(/[^\d-]/g, ''));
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

test.describe('the sic bo table on one screen', () => {
  // One after another in one worker: each test builds the scene in software the moment the panel opens,
  // and eight of them at once froze every page for longer than a click waits.
  test.describe.configure({ mode: 'default' });

  test.beforeEach(async ({ page }) => {
    await waitAppReady(page);
    await takeSeat(page, 'GM');
  });

  test('switching to 大小 widens the minigames panel to fit the board, and switching back gives the width it had', async ({
    page,
  }) => {
    const panel = await minigamePanel(page);
    await expect(page.getByTestId('chohan-panel')).toBeVisible();
    const narrow = await widthOf(panel);
    expect(narrow).toBeLessThan(1000);

    await sicboPanel(page);
    await expect.poll(() => widthOf(panel)).toBeGreaterThanOrEqual(1000);
    await expect(page.getByTestId('sicbo-board')).toBeVisible();

    await panel.getByTestId('minigame-tab-chohan').click();
    await expect(page.getByTestId('chohan-panel')).toBeVisible();
    await expect.poll(() => widthOf(panel)).toBe(narrow);
  });

  test('a round on one screen: chips laid on the board are bet with 張る, and the throw pays them by the table of odds', async ({
    page,
  }) => {
    const panel = await sicboPanel(page);
    await panel.getByTestId('sicbo-shake').click();
    await expect(panel.getByTestId('sicbo-bet')).toBeVisible();
    const before = await pointsOf(panel);

    await lay(panel, 100, ['small', 'big']);
    await expect(panel.getByTestId('sicbo-total')).toContainText('200');
    await panel.getByTestId('sicbo-bet').click();
    await expect(panel.getByTestId('sicbo-bet-row-mine')).toBeVisible();

    await panel.getByTestId('sicbo-call').click();

    const called = panel.getByTestId('sicbo-called');
    await expect(called).toBeVisible({ timeout: 15_000 });
    await expect(panel.getByTestId('sicbo-my-result')).toBeVisible();
    const triple = (await called.innerText()).includes('ゾロ目');
    await expect.poll(() => pointsOf(panel)).toBe(triple ? before - 200 : before);
    await expect(panel.getByTestId('sicbo-shake')).toBeVisible();
  });

  test('a round played on the scene spread over the panel: its spots take chips, and the dish calls the round', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const panel = await sicboPanel(page);
    await panel.getByTestId('sicbo-shake').click();
    await panel.getByTestId('sicbo-enlarge').click();
    await expect(panel.getByTestId('sicbo-board')).toHaveCount(0);
    await expect(panel.getByTestId('sicbo-stage')).toHaveAttribute('data-drawn', 'true', { timeout: 30_000 });
    await panel.getByTestId('sicbo-chip-50').click();
    const canvas = panel.getByTestId('sicbo-stage-scene');

    const big = await pointOnScene(page, canvas, '大', { x: [0.72, 0.96], y: [0.35, 0.8] });
    await page.mouse.click(big.x, big.y);
    await page.mouse.click(big.x, big.y);
    await expect(panel.getByTestId('sicbo-strip-draft')).toHaveText('下書き：大に+100');
    await page.mouse.click(big.x, big.y, { button: 'right' });
    await expect(panel.getByTestId('sicbo-strip-draft')).toHaveText('下書き：大に+50');
    await panel.getByTestId('sicbo-bet').click();
    await expect(panel.getByTestId('sicbo-strip-draft')).toHaveText('張り：1か所に50');

    const dish = await pointOnScene(page, canvas, '器を開ける（勝負）', { x: [0.3, 0.7], y: [0.05, 0.5] });
    await page.mouse.click(dish.x, dish.y);
    await expect(panel.getByTestId('sicbo-stage')).toHaveAttribute('data-phase', 'shown');
    await panel.getByTestId('sicbo-open-board').click();
    await expect(panel.getByTestId('sicbo-my-result')).toBeVisible();
  });

  test('a room that plays its dice on the table floats the throw over the play table, and takes it down', async ({
    page,
  }) => {
    await chooseDiceStage(page, 'table');
    const panel = await sicboPanel(page);
    await panel.getByTestId('sicbo-shake').click();
    await lay(panel, 50, ['odd']);
    await panel.getByTestId('sicbo-bet').click();
    await expect(panel.getByTestId('sicbo-bet-row-mine')).toBeVisible();
    await expect(page.getByTestId('sicbo-table-show')).toHaveCount(0);

    await panel.getByTestId('sicbo-call').click();

    const shown = page.getByTestId('sicbo-table-show');
    await expect(shown).toBeVisible({ timeout: 15_000 });
    await expect(shown).not.toHaveClass(/opacity-0/, { timeout: 15_000 });
    await expect(panel.getByTestId('sicbo-called')).toBeVisible();
    await expect(shown).toHaveCount(0, { timeout: 15_000 });
  });

  test('a round of 大小 waiting for this seat’s bet dots its tab beside 丁半, and the menu once the panel is closed', async ({
    page,
  }) => {
    const panel = await minigamePanel(page);
    await sicboPanel(page);
    await panel.getByTestId('sicbo-shake').click();
    await expect(panel.getByTestId('sicbo-bet')).toBeVisible();

    await panel.getByTestId('minigame-tab-chohan').click();
    await expect(panel.getByTestId('minigame-tab-notice-sicbo')).toBeVisible();
    await closeMinigames(page);

    await openFabMenu(page);
    const resources = page.getByTestId('fab-entry-gameResources');
    await expect(resources.locator('[data-command-mark="notice"]')).toBeVisible();

    const sicbo = await sicboPanel(page);
    await lay(sicbo, 10, ['even']);
    await sicbo.getByTestId('sicbo-bet').click();
    await expect(sicbo.getByTestId('sicbo-bet-row-mine')).toBeVisible();
    await (await minigamePanel(page)).getByTestId('minigame-tab-chohan').click();
    await expect(page.getByTestId('minigame-tab-notice-sicbo')).toHaveCount(0);
    await closeMinigames(page);

    await openFabMenu(page);
    await expect(resources.locator('[data-command-mark="notice"]')).toHaveCount(0);
  });
});
