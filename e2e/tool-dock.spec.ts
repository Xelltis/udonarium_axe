import { expect, Locator, Page, test } from '@playwright/test';

import { closeFabMenu, dragDockEdge, panelAtRest, takeSeat, waitAppReady } from './helpers';

/**
 * How far the island an edge is drawn as stands in from the edges of the screen, and the table in from
 * the island, in px.
 */
const ISLAND_GAP = 8;

/** Where the island an edge is drawn as stands, the tools docked there standing on it. */
async function islandAt(page: Page, side: 'left' | 'right' | 'top' | 'bottom'): Promise<Box> {
  return (await page.locator(`[data-testid="panel-dock-island"][data-side="${side}"]`).boundingBox())!;
}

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

/** Opens the app, taking the seat of the game master first where asked, with the menu closed. */
async function settleIn(page: Page, asGameMaster = false): Promise<void> {
  await waitAppReady(page);
  if (asGameMaster) {
    await takeSeat(page, 'GM');
    await expect(page.locator('gm-toolbar [data-testid="gm-toolbar-fold"]')).toBeVisible({ timeout: 10000 });
  }
  await closeFabMenu(page);
}

/**
 * Closes the chat window the room opens with. It floats over the left and the foot of the screen, and
 * a window that floats stands in front of whatever is docked under it.
 */
async function closeChat(page: Page): Promise<void> {
  const chat = page.locator('[data-testid="ui-panel"]', { has: page.locator('[data-chat-input]') });
  await chat.getByTestId('panel-close').first().dispatchEvent('click');
  await expect(chat).toHaveCount(0);
}

/**
 * Presses what is drawn at the middle of a thing, as a hand would, once the thing is what a press
 * there finds. A locator's own click brings the thing into view first, scrolling a frame that cuts it
 * off, which a hand never does. A tool is stood where it is docked at once, and drawn as docked a
 * frame later, so the thing may be found somewhere else, or not yet to be pressed, until then.
 */
async function pressWhereDrawn(page: Page, target: Locator): Promise<void> {
  await expect
    .poll(() =>
      target.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const found = element.ownerDocument.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return found !== null && element.contains(found);
      })
    )
    .toBe(true);
  const box = (await target.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

/** Whether two boxes on the screen come over one another. */
function overlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

type Box = { x: number; y: number; width: number; height: number };

/** How far down the screen a box reaches; 0 for one not drawn. */
function bottomOf(box: Box | null): number {
  return box ? box.y + box.height : 0;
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

  test('keep within the table and off one another and the menu button once a wide panel is docked beside it', async ({
    page,
  }) => {
    await settleIn(page, true);
    const chat = page.locator('[data-testid="ui-panel"]', { has: page.locator('[data-chat-input]') });
    const grip = (await chat.getByTestId('panel-titlebar').first().boundingBox())!;
    await page.mouse.move(grip.x + 40, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(page.viewportSize()!.width - 120, 400, { steps: 12 });
    await page.mouse.move(page.viewportSize()!.width - 4, 400, { steps: 4 });
    await expect(page.getByTestId('panel-dock-band')).toBeVisible();
    await page.mouse.up();

    await dragDockEdge(page, 'right', { x: 560, y: 400 });
    const table = page.locator('#app-table-layer');
    await expect.poll(async () => (await table.boundingBox())?.width).toBeCloseTo(560, -1);

    const bar = page.locator('gm-toolbar .npc-bar-dropzone');
    const menu = page.getByTestId('fab-menu');
    const player = page.locator('mini-jukebox [data-table-fit]');
    await expect
      .poll(async () => (await bar.boundingBox())!.x + (await bar.boundingBox())!.width)
      .toBeLessThanOrEqual(560);
    await expect.poll(async () => overlap((await bar.boundingBox())!, (await menu.boundingBox())!)).toBe(false);
    if (await player.isVisible()) {
      await expect.poll(async () => overlap((await bar.boundingBox())!, (await player.boundingBox())!)).toBe(false);
    }
  });
});

test.describe('docking a tool at an edge of the screen', () => {
  test('docks the GM toolbar in a band at the top at its own width, the table under it, and puts it back from its right click', async ({
    page,
  }) => {
    await settleIn(page, true);
    const bar = page.locator('gm-toolbar .npc-bar-dropzone');
    const table = page.locator('#app-table-layer');
    const floating = (await bar.boundingBox())!;

    await carryTo(page, bar.getByText('GMツール'), { x: 640, y: 2 });

    await expect.poll(async () => (await bar.boundingBox())?.y).toBe(ISLAND_GAP);
    const docked = (await bar.boundingBox())!;
    const island = await islandAt(page, 'top');
    expect(docked.x).toBeGreaterThanOrEqual(island.x);
    expect(docked.x + docked.width).toBeLessThanOrEqual(island.x + island.width);
    expect(docked.width).toBeCloseTo(Math.min(floating.width, page.viewportSize()!.width), 0);
    await expect.poll(async () => (await table.boundingBox())?.y).toBeCloseTo(island.height + 2 * ISLAND_GAP, 0);

    await bar.getByText('GMツール').click({ button: 'right' });
    await page.locator('context-menu').getByText('ドッキング解除').click();

    await expect.poll(async () => (await bar.boundingBox())?.y).toBeCloseTo(floating.y, 0);
    expect((await bar.boundingBox())!.width).toBeCloseTo(floating.width, 0);
    await expect.poll(async () => (await table.boundingBox())?.y).toBe(0);
  });

  test('docks the GM toolbar in a band at the bottom from its right click, and opens its list of personas onto the screen', async ({
    page,
  }) => {
    await settleIn(page, true);
    await closeChat(page);
    const bar = page.locator('gm-toolbar .npc-bar-dropzone');
    const height = page.viewportSize()!.height;

    await bar.getByText('GMツール').click({ button: 'right' });
    await page.locator('context-menu').getByText('下にドッキング', { exact: true }).click();
    await expect.poll(async () => bottomOf(await bar.boundingBox())).toBeCloseTo(height - ISLAND_GAP, 0);

    await page.locator('gm-toolbar button[title="ペルソナ（プレイヤー視点でレビュー）"]').click();
    const personas = page.locator('gm-toolbar .persona-dropdown');
    await expect.poll(async () => bottomOf(await personas.boundingBox())).toBeLessThanOrEqual(height);
    await pressWhereDrawn(page, page.locator('gm-toolbar [data-testid="persona-guest"]'));
    await expect(page.locator('gm-toolbar').getByText('見学', { exact: true })).toBeVisible({ timeout: 5000 });
  });

  test('docks the menu button down a column at the left with its list out, opens a small menu of it beside the column over a panel floating there, offers the way off from its head, and pulls it off by a drag', async ({
    page,
  }) => {
    await settleIn(page);
    await closeChat(page);
    const menu = page.getByTestId('fab-menu');
    const button = page.getByTestId('fab-toggle');
    const table = page.locator('#app-table-layer');

    await carryTo(page, button, { x: 4, y: 400 });

    await expect.poll(async () => (await menu.boundingBox())?.x).toBe(ISLAND_GAP);
    await expect(page.getByTestId('fab-entry-media')).toBeVisible();
    const column = await islandAt(page, 'left');
    await expect.poll(async () => (await table.boundingBox())?.x).toBeCloseTo(column.x + column.width + ISLAND_GAP, 0);

    await page.getByTestId('fab-entry-media').click();
    const small = page.getByTestId('fab-submenu-media');
    await expect.poll(async () => (await small.boundingBox())?.x).toBeGreaterThanOrEqual(column.x + column.width);
    const opened = (await small.boundingBox())!;
    await pressWhereDrawn(page, small.getByTestId('fab-entry-jukebox'));
    const jukebox = page.locator('jukebox');
    await expect(jukebox).toBeVisible({ timeout: 10000 });
    await expect(small).toHaveCount(0);

    const player = page.locator('[data-testid="ui-panel"]', { has: jukebox });
    await panelAtRest(player);
    const bar = (await player.getByTestId('panel-titlebar').first().boundingBox())!;
    await page.mouse.move(bar.x + 40, bar.y + bar.height / 2);
    await page.mouse.down();
    await page.mouse.move(opened.x + 40, opened.y + bar.height / 2, { steps: 8 });
    await page.mouse.up();
    await panelAtRest(player);
    expect(overlap((await player.boundingBox())!, opened)).toBe(true);
    await page.getByTestId('fab-entry-media').click();
    await expect(small).toBeVisible();
    await pressWhereDrawn(page, small.getByTestId('fab-entry-jukebox'));
    await expect(jukebox).toHaveCount(0);

    await button.click();
    await expect(page.getByTestId('fab-entry-media')).toBeVisible();
    const offered = page.locator('context-menu');
    await expect(offered.getByText('ドッキング解除')).toBeVisible();
    await page.mouse.click(column.x + column.width + 300, 300);
    await expect(offered).toHaveCount(0);

    const grip = (await button.boundingBox())!;
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + 300, grip.y + 200, { steps: 12 });
    await page.mouse.up();

    await expect.poll(async () => (await table.boundingBox())?.x).toBe(0);
    await expect.poll(async () => (await menu.boundingBox())?.x).toBeGreaterThan(100);
  });

  test('opens a small menu of the menu docked down a column whole within a window too low for the column, its last button pressed', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 560 });
    await settleIn(page);
    await closeChat(page);
    const menu = page.getByTestId('fab-menu');

    await carryTo(page, page.getByTestId('fab-toggle'), { x: 4, y: 300 });
    await expect.poll(async () => (await menu.boundingBox())?.x).toBe(ISLAND_GAP);

    await pressWhereDrawn(page, page.getByTestId('fab-entry-display'));
    const small = page.getByTestId('fab-submenu-display');
    await expect(small).toHaveAttribute('data-rows', /^\d+$/);
    const opened = (await small.boundingBox())!;
    expect(opened.y).toBeGreaterThanOrEqual(0);
    expect(opened.y + opened.height).toBeLessThanOrEqual(560);

    await pressWhereDrawn(page, small.getByTestId('fab-panel-layouts'));
    await expect(page.getByTestId('panel-layout-panel')).toBeVisible({ timeout: 10000 });
  });

  test('docks the menu button across a band at the bottom from its right click, and opens a small menu of it over the band', async ({
    page,
  }) => {
    await settleIn(page);
    await closeChat(page);
    const menu = page.getByTestId('fab-menu');
    const height = page.viewportSize()!.height;

    await page.getByTestId('fab-toggle').click({ button: 'right' });
    await page.locator('context-menu').getByText('下にドッキング', { exact: true }).click();

    await expect.poll(async () => bottomOf(await menu.boundingBox())).toBeCloseTo(height - ISLAND_GAP, 0);
    const band = await islandAt(page, 'bottom');

    await page.getByTestId('fab-entry-media').click();
    const small = page.getByTestId('fab-submenu-media');
    await expect.poll(async () => bottomOf(await small.boundingBox())).toBeLessThanOrEqual(band.y);
    await pressWhereDrawn(page, small.getByTestId('fab-entry-jukebox'));
    await expect(page.locator('jukebox')).toBeVisible({ timeout: 10000 });
  });
});
