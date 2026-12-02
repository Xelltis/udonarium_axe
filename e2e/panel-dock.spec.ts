import { expect, Locator, Page, test } from '@playwright/test';

import { closeFabMenu, openPanel, openPanelFrom, openSeatDisplay, panelAtRest, waitAppReady } from './helpers';

/** The frame of the panel a component stands in. */
function frameOf(page: Page, selector: string): Locator {
  return page.locator('[data-testid="ui-panel"]', { has: page.locator(selector) });
}

/** Carries a frame by its bar, taken near its left edge, to a point near an edge of the screen, and lets it go there. */
async function carryTo(page: Page, frame: Locator, to: { x: number; y: number }): Promise<void> {
  const grip = (await frame.getByTestId('panel-titlebar').first().boundingBox())!;
  await page.mouse.move(grip.x + 40, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 120, to.y, { steps: 12 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await expect(page.getByTestId('panel-dock-band')).toBeVisible();
  await page.mouse.up();
}

test.describe('docking a panel at a side of the screen', () => {
  test.beforeEach(async ({ page }) => {
    await waitAppReady(page);
    await page
      .locator('ui-panel', { has: page.locator('peer-menu') })
      .getByTestId('panel-close')
      .dispatchEvent('click');
    await closeFabMenu(page);
  });

  test('docks a panel carried by its bar to the left edge beside the table, and puts it back where it floated', async ({
    page,
  }) => {
    await openPanel(page, 'テーブル設定');
    const panel = page.locator('[data-testid="ui-panel"]', { has: page.locator('game-table-setting') });
    const table = page.locator('#app-table-layer');
    const band = page.getByTestId('panel-dock-band');
    const floating = (await panel.boundingBox())!;
    const grip = (await panel.getByTestId('panel-titlebar').boundingBox())!;

    await page.mouse.move(grip.x + 40, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(120, 300, { steps: 12 });
    await expect(band).toHaveCount(0);
    await page.mouse.move(4, 300, { steps: 4 });
    await expect(band).toBeVisible();
    await page.mouse.up();

    await expect.poll(async () => (await panel.boundingBox())?.x).toBe(0);
    const docked = (await panel.boundingBox())!;
    expect(docked.height).toBe(page.viewportSize()!.height);
    await expect.poll(async () => (await table.boundingBox())?.x).toBeCloseTo(docked.width, 0);
    await expect(band).toHaveCount(0);

    await panel.getByTestId('panel-undock').click();

    await expect.poll(async () => (await panel.boundingBox())?.x).toBeCloseTo(floating.x, 0);
    expect((await panel.boundingBox())!.width).toBeCloseTo(floating.width, 0);
    await expect.poll(async () => (await table.boundingBox())?.x).toBe(0);
  });

  test('docks a second panel under the first, the two sharing the column, and gives the first all of it once the second comes off', async ({
    page,
  }) => {
    await openPanel(page, 'テーブル設定');
    await closeFabMenu(page);
    const setting = frameOf(page, 'game-table-setting');
    const chat = frameOf(page, 'chat-window');
    const height = page.viewportSize()!.height;

    await carryTo(page, setting, { x: 4, y: 200 });
    await expect.poll(async () => (await setting.boundingBox())?.height).toBe(height);
    await carryTo(page, chat, { x: 4, y: height - 100 });

    await expect.poll(async () => (await chat.boundingBox())?.y).toBeCloseTo(height / 2, 0);
    expect((await setting.boundingBox())!.height).toBeCloseTo(height / 2, 0);
    await expect(page.getByTestId('panel-dock-split')).toHaveCount(1);

    await chat.getByTestId('panel-undock').click();

    await expect.poll(async () => (await setting.boundingBox())?.height).toBe(height);
    await expect(page.getByTestId('panel-dock-split')).toHaveCount(0);
  });

  test('keeps a panel docked in an arrangement of the panels, and docks it there again as the arrangement is brought back', async ({
    page,
  }) => {
    await openPanel(page, 'テーブル設定');
    await closeFabMenu(page);
    const setting = frameOf(page, 'game-table-setting');
    const table = page.locator('#app-table-layer');
    await carryTo(page, setting, { x: 4, y: 300 });
    await expect.poll(async () => (await setting.boundingBox())?.x).toBe(0);
    const docked = (await setting.boundingBox())!;

    const display = await openSeatDisplay(page);
    await openPanelFrom(page, display.getByTestId('fab-panel-layouts'));
    await closeFabMenu(page);
    const layouts = page.getByTestId('panel-layout-panel');
    await panelAtRest(frameOf(page, 'panel-layout-panel'));
    await layouts.getByTestId('panel-layout-keep').click();
    await expect(layouts.getByTestId('panel-layout-row')).toHaveCount(1);

    await setting.getByTestId('panel-undock').click();
    await expect.poll(async () => (await table.boundingBox())?.x).toBe(0);

    await layouts.getByTestId('panel-layout-apply').click();

    await expect.poll(async () => (await setting.boundingBox())?.x).toBe(0);
    expect((await setting.boundingBox())!.width).toBeCloseTo(docked.width, 0);
    expect((await setting.boundingBox())!.height).toBe(page.viewportSize()!.height);
    await expect.poll(async () => (await table.boundingBox())?.x).toBeCloseTo(docked.width, 0);
  });
});
