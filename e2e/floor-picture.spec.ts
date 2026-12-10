import { expect, Locator, Page, test } from '@playwright/test';

import {
  becomeGm,
  closePanels,
  idle,
  openTableContextMenu,
  putAwayTutorial,
  revealMenuEntry,
  waitAppReady,
  whenTableIdle,
} from './helpers';
import { solidPng } from './png-helpers';

/**
 * A picture laid on the floor, worked through the page and picking alone on a table drawn nowhere: laid
 * from the table's menu with a picture chosen, dragged over the floor, opened by a right click, passed
 * through to the table once it is locked, and taken in by a marquee.
 */

type Point = { x: number; y: number };

/**
 * Points of the sample room's table, in cells, on the level open ground east of and below the stage the
 * pieces stand on.
 */
const OPEN_CELLS: readonly Point[] = [
  { x: 24.5, y: 8 },
  { x: 16, y: 17 },
  { x: 10, y: 16.5 },
];

/**
 * The points about its middle, in table pixels, that a picture laid there covers and is dragged over:
 * its corners and the middles of its sides, as it lies and two cells east.
 */
const PICTURE_SPAN: readonly Point[] = [-100, 0, 100, 200].flatMap((x) => [-50, 0, 50].map((y) => ({ x, y })));

/** How wide a cell of the sample room's table is, in table pixels; a picture let go lies on its lines. */
const CELL_PX = 50;

/** How long a press on the bare table is held before it opens a marquee, a little past the table's own wait. */
const LONG_PRESS_MS = 500;

/** Where a point of the board, in table pixels, is drawn on the page. */
async function onPage(page: Page, x: number, y: number): Promise<Point> {
  const point = await page.evaluate(({ x, y }) => window.__axeTable.project(x, y, 0), { x, y });
  expect(point).not.toBeNull();
  return point!;
}

/** Whether a point of the page is the bare table, with nothing on it to picking or to the page. */
function isBare(page: Page, at: Point): Promise<boolean> {
  return page.evaluate(({ x, y }) => {
    const front = document.elementFromPoint(x, y);
    return (
      !!front &&
      !!front.closest('#app-table-layer') &&
      !front.closest('[data-object-id], ui-panel') &&
      window.__axeTable.pickAt(x, y) === null
    );
  }, at);
}

/**
 * A point of the board, in table pixels, a picture may be laid with its middle on: the ground under all
 * it covers and is dragged over is level, and bare to picking and to the page.
 */
async function openGround(page: Page): Promise<Point> {
  for (const cell of OPEN_CELLS) {
    const middle = { x: cell.x * CELL_PX, y: cell.y * CELL_PX };
    if (await isOpenAround(page, middle)) return middle;
  }
  throw new Error('no open ground on the table');
}

/** Whether the ground is level and bare under every point a picture laid with its middle at a point covers and is dragged over. */
async function isOpenAround(page: Page, middle: Point): Promise<boolean> {
  for (const step of PICTURE_SPAN) {
    const at = { x: middle.x + step.x, y: middle.y + step.y };
    if ((await page.evaluate(({ x, y }) => window.__axeTable.groundAt(x, y), at)) !== 0) return false;
    if (!(await isBare(page, await onPage(page, at.x, at.y)))) return false;
  }
  return true;
}

/** The element a picture laid on the floor is moved by, where it says where it lies. */
function movableOf(page: Page): Locator {
  return page.locator('floor-picture [data-hud-box]');
}

/** Where the picture laid on the floor lies, its corner at the north-west in table pixels. */
async function cornerOf(page: Page): Promise<Point> {
  const [x, y] = ((await movableOf(page).getAttribute('data-location')) ?? '').split(',').map(Number);
  return { x, y };
}

/**
 * How many table pixels a pixel of the screen spans about a point of the board, the more of across
 * and down and never less than one: the camera looks down at a slant, so the further a point lies
 * from it, the more of the board a pixel of the screen covers.
 */
async function pixelAbout(page: Page, at: Point): Promise<number> {
  const here = await onPage(page, at.x, at.y);
  const spans: number[] = [];
  for (const step of [
    { x: CELL_PX, y: 0 },
    { x: 0, y: CELL_PX },
  ]) {
    const there = await onPage(page, at.x + step.x, at.y + step.y);
    spans.push(CELL_PX / Math.hypot(there.x - here.x, there.y - here.y));
  }
  return Math.max(1, ...spans);
}

/**
 * Checks a point of the board against the one looked for, within what a pixel of the screen spans
 * there either way (see `pixelAbout`): the page is pressed at a whole pixel of the screen, and the
 * point of the board under it is read back short of the one projected there by the part of a pixel
 * it was moved.
 */
function expectWithinAPixel(point: Point, wanted: Point, pixel = 1): void {
  expect(Math.abs(point.x - wanted.x)).toBeLessThanOrEqual(Math.ceil(pixel));
  expect(Math.abs(point.y - wanted.y)).toBeLessThanOrEqual(Math.ceil(pixel));
}

/** Lays a picture four cells by two on the floor with its middle at a point of the board, from the table's menu. */
async function layPicture(page: Page, middle: Point): Promise<string> {
  const layer = (await page.locator('#app-table-layer').boundingBox())!;
  const at = await onPage(page, middle.x, middle.y);
  const menu = await openTableContextMenu(page, { x: at.x - layer.x, y: at.y - layer.y });
  await (await revealMenuEntry(page, menu, '敷き絵を作成')).click();
  const picker = page.locator('file-selector');
  await expect(picker).toBeVisible({ timeout: 10000 });
  await picker
    .locator('input[type="file"]')
    .setInputFiles({ name: 'floor-map.png', mimeType: 'image/png', buffer: solidPng(400, 200, [90, 120, 160]) });
  await expect(picker).toHaveCount(0, { timeout: 15000 });
  await expect(page.locator('floor-picture')).toHaveCount(1, { timeout: 10000 });
  await whenTableIdle(page);
  return (await page.locator('floor-picture').getAttribute('data-object-id'))!;
}

test.describe('a picture laid on the floor, on a table drawn nowhere', () => {
  test.beforeEach(async ({ page }) => {
    await waitAppReady(page);
    await putAwayTutorial(page);
    await becomeGm(page);
    await closePanels(page);
    await idle(page);
  });

  test('is laid where the table’s menu was opened, dragged over the floor and opened by a right click', async ({
    page,
  }) => {
    const middle = await openGround(page);
    const id = await layPicture(page, middle);
    const laid = await cornerOf(page);
    expectWithinAPixel(laid, { x: middle.x - 100, y: middle.y - 50 }, await pixelAbout(page, middle));

    const from = await onPage(page, middle.x, middle.y);
    expect(await page.evaluate(({ x, y }) => window.__axeTable.pressedAt(x, y), from)).toBe(id);
    const to = await onPage(page, middle.x + 100, middle.y);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => (await cornerOf(page)).x).toBeGreaterThan(middle.x - 100 + 60);
    expect((await cornerOf(page)).y).toBe(Math.round(laid.y / CELL_PX) * CELL_PX);

    await whenTableIdle(page);
    const moved = await onPage(page, middle.x + 100, middle.y);
    await page.mouse.click(moved.x, moved.y, { button: 'right' });
    const menu = page.locator('context-menu');
    await expect(menu.getByText('敷き絵を編集')).toBeVisible({ timeout: 5000 });
  });

  test('once locked, leaves a press to the table, and the table’s menu lets it go', async ({ page }) => {
    const middle = await openGround(page);
    const id = await layPicture(page, middle);
    const at = await onPage(page, middle.x, middle.y);

    await page.mouse.click(at.x, at.y, { button: 'right' });
    const menu = page.locator('context-menu');
    await (await revealMenuEntry(page, menu, '固定する')).click();
    await expect(page.locator('floor-picture')).toHaveCount(0, { timeout: 5000 });
    expect(await page.evaluate(({ x, y }) => window.__axeTable.pressedAt(x, y), at)).toBeNull();

    const view = await page.evaluate(() => window.__axeTable.camera());
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + 80, at.y + 40, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => page.evaluate(() => window.__axeTable.camera())).not.toEqual(view);

    await whenTableIdle(page);
    const again = await onPage(page, middle.x, middle.y);
    await page.mouse.click(again.x, again.y, { button: 'right' });
    await expect(menu.getByText('キャラクターを作成')).toBeVisible({ timeout: 5000 });
    await (await revealMenuEntry(page, menu, '敷き絵: floor-map')).hover();
    await (await revealMenuEntry(page, menu, '固定解除')).click();
    await expect(page.locator('floor-picture')).toHaveCount(1, { timeout: 5000 });
    await whenTableIdle(page);
    expect(await page.evaluate(({ x, y }) => window.__axeTable.pressedAt(x, y), again)).toBe(id);
  });

  test('is taken in by a marquee drawn over its middle', async ({ page }) => {
    const middle = await openGround(page);
    await layPicture(page, middle);
    let corner: Point | null = null;
    let across: Point | null = null;
    for (const [dx, dy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const at = await onPage(page, middle.x + dx * 150, middle.y + dy * 90);
      if (!(await isBare(page, at))) continue;
      corner = at;
      across = await onPage(page, middle.x - dx * 20, middle.y - dy * 20);
      break;
    }
    expect(corner, 'bare table beside the picture to start a marquee on').not.toBeNull();

    await page.mouse.move(corner!.x, corner!.y);
    await page.mouse.down();
    await page.waitForTimeout(LONG_PRESS_MS);
    await page.mouse.move(across!.x, across!.y, { steps: 8 });
    await page.mouse.up();

    await expect(movableOf(page)).toHaveClass(/app-selected/, { timeout: 5000 });
  });
});
