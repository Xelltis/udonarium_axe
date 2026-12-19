import { expect, Locator, Page, test } from '@playwright/test';

import {
  chatInput,
  closeFabMenu,
  dragDockEdge,
  expectChatText,
  openPanel,
  openPanelFrom,
  openSeatDisplay,
  panelAtRest,
  undockPanel,
  waitAppReady,
  whenAppReady,
} from './helpers';

/**
 * How far the island an edge is drawn as stands in from the edges of the screen and from the islands
 * beside it, and the table in from the island, in px.
 */
const ISLAND_GAP = 8;

/** The frame of the panel a component stands in. */
function frameOf(page: Page, selector: string): Locator {
  return page.locator('[data-testid="ui-panel"]', { has: page.locator(selector) });
}

/**
 * Carries a frame by its bar, taken near its left edge once it has come to rest, to a point near an
 * edge of the screen, and lets it go there. A frame floating where a column was just docked moves off it.
 */
async function carryTo(page: Page, frame: Locator, to: { x: number; y: number }): Promise<void> {
  await panelAtRest(frame);
  const grip = (await frame.getByTestId('panel-titlebar').first().boundingBox())!;
  await page.mouse.move(grip.x + 40, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 120, to.y, { steps: 12 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await expect(page.getByTestId('panel-dock-band')).toBeVisible();
  await page.mouse.up();
}

test.describe('docking a panel at an edge of the screen', () => {
  test.beforeEach(async ({ page }) => {
    await waitAppReady(page);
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

    await expect.poll(async () => (await panel.boundingBox())?.x).toBe(ISLAND_GAP);
    const docked = (await panel.boundingBox())!;
    expect(docked.height).toBe(page.viewportSize()!.height - 2 * ISLAND_GAP);
    await expect.poll(async () => (await table.boundingBox())?.x).toBeCloseTo(docked.width + 2 * ISLAND_GAP, 0);
    await expect(band).toHaveCount(0);

    await undockPanel(panel);

    await expect.poll(async () => (await panel.boundingBox())?.x).toBeCloseTo(floating.x, 0);
    expect((await panel.boundingBox())!.width).toBeCloseTo(floating.width, 0);
    await expect.poll(async () => (await table.boundingBox())?.x).toBe(0);
  });

  test('docks panels one under another in a column where each is let go of, sharing it evenly, a line between each two shared out by a drag, and gives the rest all of it as one comes off', async ({
    page,
  }) => {
    await openPanel(page, 'テーブル設定');
    await openPanel(page, 'インベントリ');
    await closeFabMenu(page);
    const setting = frameOf(page, 'game-table-setting');
    const inventory = frameOf(page, 'game-object-inventory');
    const chat = frameOf(page, 'chat-window');
    const height = page.viewportSize()!.height;
    const span = height - 2 * ISLAND_GAP;
    const third = Math.round(span / 3);

    await carryTo(page, inventory, { x: 4, y: 200 });
    await expect.poll(async () => (await inventory.boundingBox())?.height).toBe(span);
    await carryTo(page, setting, { x: 4, y: height - 100 });
    await carryTo(page, chat, { x: 4, y: height / 2 });

    await expect.poll(async () => (await chat.boundingBox())?.y).toBeCloseTo(ISLAND_GAP + third, 0);
    expect((await inventory.boundingBox())!.y).toBe(ISLAND_GAP);
    await expect
      .poll(async () => (await setting.boundingBox())?.y)
      .toBeCloseTo(ISLAND_GAP + Math.round((2 * span) / 3), 0);
    const lowest = (await setting.boundingBox())!.y;
    const lines = page.getByTestId('panel-dock-split');
    await expect(lines).toHaveCount(2);

    const line = (await lines.first().boundingBox())!;
    await page.mouse.move(line.x + line.width / 2, line.y + line.height / 2);
    await page.mouse.down();
    await page.mouse.move(line.x + line.width / 2, line.y + line.height / 2 - 100, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await inventory.boundingBox())?.height).toBeCloseTo(third - 100, 0);
    await expect.poll(async () => (await chat.boundingBox())?.y).toBeCloseTo(ISLAND_GAP + third - 100, 0);
    expect((await setting.boundingBox())!.y).toBe(lowest);

    await undockPanel(chat);

    await expect.poll(async () => (await setting.boundingBox())?.y).toBeCloseTo(height / 2, 0);
    await expect(lines).toHaveCount(1);
  });

  test('shows the list of the tables or the detail of one in a column made narrow, and both side by side once it floats again', async ({
    page,
  }) => {
    await frameOf(page, 'chat-window').getByTestId('panel-close').dispatchEvent('click');
    await openPanel(page, 'テーブル設定');
    await closeFabMenu(page);
    const setting = frameOf(page, 'game-table-setting');
    const list = setting.getByTestId('list-detail-list');
    const detail = setting.getByTestId('list-detail-detail');
    const back = setting.getByTestId('list-detail-back');

    await carryTo(page, setting, { x: 4, y: 300 });
    await expect.poll(async () => (await setting.boundingBox())?.x).toBe(ISLAND_GAP);
    await dragDockEdge(page, 'left', { x: 200, y: 400 });
    await expect.poll(async () => (await setting.boundingBox())?.width).toBeCloseTo(200, -1);

    await expect(list).toBeVisible();
    await expect(detail).toBeHidden();

    await list.getByRole('option').first().click();

    await expect(detail).toBeVisible();
    await expect(list).toBeHidden();
    await expect(setting.getByTestId('table-cell-size-range')).toBeVisible();

    await back.click();

    await expect(list).toBeVisible();
    await expect(detail).toBeHidden();

    await undockPanel(setting);

    await expect(list).toBeVisible();
    await expect(detail).toBeVisible();
    await expect(back).toBeHidden();
  });

  test('docks a panel carried to the bottom edge under the table, as high as it floated, and gives the table its height back once it comes off', async ({
    page,
  }) => {
    await openPanel(page, 'テーブル設定');
    await closeFabMenu(page);
    const setting = frameOf(page, 'game-table-setting');
    const table = page.locator('#app-table-layer');
    const screen = page.viewportSize()!;
    const floating = (await setting.boundingBox())!;

    await carryTo(page, setting, { x: screen.width / 2, y: screen.height - 4 });

    const high = Math.min(Math.max(floating.height, 120), Math.floor(screen.height / 2));
    await expect.poll(async () => (await setting.boundingBox())?.y).toBeCloseTo(screen.height - ISLAND_GAP - high, 0);
    const docked = (await setting.boundingBox())!;
    expect(docked.x).toBe(ISLAND_GAP);
    expect(docked.width).toBe(screen.width - 2 * ISLAND_GAP);
    await expect
      .poll(async () => (await table.boundingBox())?.height)
      .toBeCloseTo(screen.height - high - 2 * ISLAND_GAP, 0);

    await undockPanel(setting);

    await expect.poll(async () => (await setting.boundingBox())?.y).toBeCloseTo(floating.y, 0);
    await expect.poll(async () => (await table.boundingBox())?.height).toBe(screen.height);
  });

  test('docks a panel at the top between the columns at the sides, and stands a second carried there beside it, the two sharing the band across', async ({
    page,
  }) => {
    await openPanel(page, 'テーブル設定');
    await closeFabMenu(page);
    const setting = frameOf(page, 'game-table-setting');
    const chat = frameOf(page, 'chat-window');
    const table = page.locator('#app-table-layer');
    const screen = page.viewportSize()!;

    await carryTo(page, setting, { x: 4, y: 300 });
    await expect.poll(async () => (await setting.boundingBox())?.x).toBe(ISLAND_GAP);
    const column = (await setting.boundingBox())!;
    await carryTo(page, chat, { x: screen.width / 2, y: 2 });

    await expect.poll(async () => (await chat.boundingBox())?.y).toBe(ISLAND_GAP);
    const band = (await chat.boundingBox())!;
    expect(band.x).toBeCloseTo(column.width + 2 * ISLAND_GAP, 0);
    expect(band.width).toBeCloseTo(screen.width - column.width - 3 * ISLAND_GAP, 0);
    await expect.poll(async () => (await table.boundingBox())?.y).toBeCloseTo(band.height + 2 * ISLAND_GAP, 0);
    expect((await setting.boundingBox())!.height).toBe(screen.height - 2 * ISLAND_GAP);

    await undockPanel(setting);
    await carryTo(page, setting, { x: screen.width - 200, y: 2 });

    await expect.poll(async () => (await setting.boundingBox())?.y).toBe(ISLAND_GAP);
    await expect
      .poll(async () => {
        const box = await setting.boundingBox();
        return box ? box.x + box.width : null;
      })
      .toBeCloseTo(screen.width - ISLAND_GAP, 0);
    await expect
      .poll(async () => (await chat.boundingBox())?.width)
      .toBeCloseTo(Math.round((screen.width - 2 * ISLAND_GAP) / 2), 0);
    const left = (await chat.boundingBox())!;
    const right = (await setting.boundingBox())!;
    expect(left.x).toBe(ISLAND_GAP);
    expect(right.x).toBeCloseTo(left.x + left.width, 0);
    expect(right.x + right.width).toBeCloseTo(screen.width - ISLAND_GAP, 0);
    expect(right.height).toBeCloseTo(left.height, 0);
    await expect(page.getByTestId('panel-dock-split')).toHaveCount(1);
  });

  test('marks every edge a panel may be docked at once it is taken hold of, and docks it at the top let go of on the mark there', async ({
    page,
  }) => {
    await openPanel(page, 'テーブル設定');
    await closeFabMenu(page);
    const setting = frameOf(page, 'game-table-setting');
    const marks = page.getByTestId('panel-dock-mark');
    const grip = (await setting.getByTestId('panel-titlebar').boundingBox())!;

    await expect(marks).toHaveCount(0);
    await page.mouse.move(grip.x + 40, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + 80, grip.y + grip.height / 2 + 40, { steps: 6 });
    await expect(marks).toHaveCount(4);
    const top = (await page.locator('[data-testid="panel-dock-mark"][data-side="top"]').boundingBox())!;
    await page.mouse.move(top.x + top.width / 2, top.y + top.height / 2, { steps: 12 });
    await expect(page.locator('[data-testid="panel-dock-mark"][data-side="top"]')).toHaveAttribute('data-aimed', '');
    await expect(page.getByTestId('panel-dock-band')).toBeVisible();
    await page.mouse.up();

    await expect.poll(async () => (await setting.boundingBox())?.y).toBe(ISLAND_GAP);
    expect((await setting.boundingBox())!.width).toBe(page.viewportSize()!.width - 2 * ISLAND_GAP);
    await expect(marks).toHaveCount(0);
  });

  test('docks a panel at the edge chosen from the menu of its bar, and takes it off again from the same menu, without carrying it', async ({
    page,
  }) => {
    await openPanel(page, 'テーブル設定');
    await closeFabMenu(page);
    const setting = frameOf(page, 'game-table-setting');
    const bar = setting.getByTestId('panel-titlebar');
    const menu = page.locator('context-menu');
    const floating = (await setting.boundingBox())!;

    await bar.click({ button: 'right', position: { x: 60, y: 10 } });
    await expect(menu.getByText('上にドッキング', { exact: true })).toBeVisible();
    await menu.getByText('左にドッキング', { exact: true }).click();

    await expect.poll(async () => (await setting.boundingBox())?.x).toBe(ISLAND_GAP);
    expect((await setting.boundingBox())!.height).toBe(page.viewportSize()!.height - 2 * ISLAND_GAP);

    await bar.click({ button: 'right', position: { x: 60, y: 10 } });
    await expect(menu.getByText('左にドッキング', { exact: true })).toHaveCount(0);
    await menu.getByText('ドッキング解除', { exact: true }).click();

    await expect.poll(async () => (await setting.boundingBox())?.x).toBeCloseTo(floating.x, 0);
  });

  test('puts the column of the chat away to a strip with one press and brings it out with one, keeping what was being typed', async ({
    page,
  }) => {
    const chat = frameOf(page, 'chat-window');
    const table = page.locator('#app-table-layer');
    await carryTo(page, chat, { x: 4, y: 300 });
    await expect.poll(async () => (await chat.boundingBox())?.x).toBe(ISLAND_GAP);
    const docked = (await chat.boundingBox())!;
    const input = chatInput(chat);
    await input.fill('畳む前に書いていた文');
    await expectChatText(input, '畳む前に書いていた文');

    await page.locator('[data-testid="panel-dock-stow"][data-side="left"]').click();

    const strip = page.locator('[data-testid="panel-dock-strip"][data-side="left"]');
    await expect(strip).toBeVisible();
    await expect(strip.getByTestId('panel-dock-strip-name')).toContainText(['チャット']);
    await expect(chat).toBeHidden();
    await expect.poll(async () => (await table.boundingBox())?.x).toBe(24 + 2 * ISLAND_GAP);

    await strip.click();

    await expect(strip).toHaveCount(0);
    await expect(chat).toBeVisible();
    expect(await chat.boundingBox()).toEqual(docked);
    await expect.poll(async () => (await table.boundingBox())?.x).toBeCloseTo(docked.width + 2 * ISLAND_GAP, 0);
    await expectChatText(input, '畳む前に書いていた文');
  });

  test('keeps a panel docked in an arrangement of the panels, and docks it there again as the arrangement is brought back', async ({
    page,
  }) => {
    await openPanel(page, 'テーブル設定');
    await closeFabMenu(page);
    const setting = frameOf(page, 'game-table-setting');
    const table = page.locator('#app-table-layer');
    await carryTo(page, setting, { x: 4, y: 300 });
    await expect.poll(async () => (await setting.boundingBox())?.x).toBe(ISLAND_GAP);
    const docked = (await setting.boundingBox())!;

    const display = await openSeatDisplay(page);
    await openPanelFrom(page, display.getByTestId('fab-panel-layouts'));
    await closeFabMenu(page);
    const layouts = page.getByTestId('panel-layout-panel');
    await panelAtRest(frameOf(page, 'panel-layout-panel'));
    await layouts.getByTestId('panel-layout-keep').click();
    await expect(layouts.getByTestId('panel-layout-row')).toHaveCount(1);

    await undockPanel(setting);
    await expect.poll(async () => (await table.boundingBox())?.x).toBe(0);
    await (await openSeatDisplay(page)).getByTestId('fab-panel-layouts').click();
    await closeFabMenu(page);

    await layouts.getByTestId('panel-layout-apply').click();

    await expect.poll(async () => (await setting.boundingBox())?.x).toBe(ISLAND_GAP);
    expect((await setting.boundingBox())!.width).toBeCloseTo(docked.width, 0);
    expect((await setting.boundingBox())!.height).toBe(page.viewportSize()!.height - 2 * ISLAND_GAP);
    await expect.poll(async () => (await table.boundingBox())?.x).toBeCloseTo(docked.width + 2 * ISLAND_GAP, 0);
  });

  test('docks the chat again where it was docked once the page is loaded afresh, and leaves it afloat once it was taken off', async ({
    page,
  }) => {
    const chat = frameOf(page, 'chat-window');
    const width = page.viewportSize()!.width;
    const rightEdge = async () => {
      const box = await chat.boundingBox();
      return box ? box.x + box.width : null;
    };
    const loadAfresh = async () => {
      await page.reload();
      await whenAppReady(page);
      await closeFabMenu(page);
    };

    await carryTo(page, chat, { x: width - 4, y: 300 });
    await expect.poll(rightEdge).toBe(width - ISLAND_GAP);
    await expect(chat.getByTestId('docked-tool-head')).toBeVisible();
    const docked = (await chat.boundingBox())!;

    await loadAfresh();

    await expect.poll(rightEdge).toBe(width - ISLAND_GAP);
    expect((await chat.boundingBox())!.width).toBeCloseTo(docked.width, 0);
    expect((await chat.boundingBox())!.height).toBe(page.viewportSize()!.height - 2 * ISLAND_GAP);

    await undockPanel(chat);
    await expect(chat.getByTestId('docked-tool-head')).toHaveCount(0);
    await loadAfresh();

    await expect(chat.getByTestId('docked-tool-head')).toHaveCount(0);
    expect(await rightEdge()).toBeLessThan(width - ISLAND_GAP);
  });
});
