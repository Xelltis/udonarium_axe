import { expect, Locator, Page, test } from '@playwright/test';

import { closeFabMenu, waitAppReady } from './helpers';

/** Takes hold of a tool at a point of it, carries it to a point near an edge of the screen, and lets it go there. */
async function carryTo(page: Page, grip: Locator, to: { x: number; y: number }): Promise<void> {
  const box = (await grip.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 120, to.y + 60, { steps: 12 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await expect(page.getByTestId('panel-dock-band')).toBeVisible();
  await page.mouse.up();
}

/** Puts away the connection panel the room opens with, taking the seat of the game master first where asked. */
async function settleIn(page: Page, asGameMaster = false): Promise<void> {
  await waitAppReady(page);
  const connection = page.locator('ui-panel', { has: page.locator('peer-menu') });
  if (asGameMaster) {
    await connection.getByRole('button', { name: /^\s*GM\s*$/ }).click();
    await expect(page.locator('gm-toolbar [data-testid="gm-toolbar-fold"]')).toBeVisible({ timeout: 10000 });
  }
  await connection.getByTestId('panel-close').dispatchEvent('click');
  await closeFabMenu(page);
}

test.describe('the tools floating over the table', () => {
  test('leave a toolbar where a hand carries it, short of any edge', async ({ page }) => {
    await settleIn(page, true);
    const bar = page.locator('gm-toolbar .npc-bar-dropzone');
    const from = (await bar.boundingBox())!;

    const grip = (await bar.getByText('GMツール').boundingBox())!;
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + 60, grip.y + 200, { steps: 12 });
    await page.mouse.up();

    await expect.poll(async () => (await bar.boundingBox())?.y).toBeGreaterThan(from.y + 150);
    await page.waitForTimeout(500);
    expect((await bar.boundingBox())!.y).toBeGreaterThan(from.y + 150);
  });
});

test.describe('docking a tool at an edge of the screen', () => {
  test('docks the GM toolbar in a band across the top, the table under it, and puts it back from its right click', async ({
    page,
  }) => {
    await settleIn(page, true);
    const bar = page.locator('gm-toolbar .npc-bar-dropzone');
    const table = page.locator('#app-table-layer');
    const floating = (await bar.boundingBox())!;

    await carryTo(page, bar.getByText('GMツール'), { x: 640, y: 2 });

    await expect.poll(async () => (await bar.boundingBox())?.y).toBe(0);
    const docked = (await bar.boundingBox())!;
    expect(docked.width).toBe(page.viewportSize()!.width);
    await expect.poll(async () => (await table.boundingBox())?.y).toBeCloseTo(docked.height, 0);

    await bar.getByText('GMツール').click({ button: 'right' });
    await page.locator('context-menu').getByText('ドッキング解除').click();

    await expect.poll(async () => (await bar.boundingBox())?.y).toBeCloseTo(floating.y, 0);
    expect((await bar.boundingBox())!.width).toBeCloseTo(floating.width, 0);
    await expect.poll(async () => (await table.boundingBox())?.y).toBe(0);
  });

  test('docks the menu button down a column at the left with its list out, and pulls it off by a drag', async ({
    page,
  }) => {
    await settleIn(page);
    const menu = page.getByTestId('fab-menu');
    const button = page.getByTestId('fab-toggle');
    const table = page.locator('#app-table-layer');

    await carryTo(page, button, { x: 4, y: 400 });

    await expect.poll(async () => (await menu.boundingBox())?.x).toBe(0);
    await expect(page.getByTestId('fab-entry-media')).toBeVisible();
    const column = (await menu.boundingBox())!;
    await expect.poll(async () => (await table.boundingBox())?.x).toBeCloseTo(column.width, 0);

    await button.click();
    await expect(page.getByTestId('fab-entry-media')).toBeVisible();

    const grip = (await button.boundingBox())!;
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + 300, grip.y + 200, { steps: 12 });
    await page.mouse.up();

    await expect.poll(async () => (await table.boundingBox())?.x).toBe(0);
    await expect.poll(async () => (await menu.boundingBox())?.x).toBeGreaterThan(100);
  });
});
