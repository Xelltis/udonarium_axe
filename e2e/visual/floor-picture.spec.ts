import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { expect, Page, test } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';

import { pointerOff, putAwayTutorial } from '../helpers';
import {
  becomeGm,
  chooseMenu,
  closeModal,
  closePanels,
  freeze,
  prepare,
  rightClickTable,
  settle,
  settleLazy,
  snap,
} from './fixtures';

/** How wide a cell of the first table is, in table pixels. */
const CELL_PX = 50;

/**
 * A picture to lay on the floor: one of the floors and walls the app is bundled with, never the
 * picture of a piece; its corner at the north-west before it is turned, in cells; its size in cells;
 * its turn in degrees; where it lies among the others; and how opaque it is, out of a hundred.
 */
interface Laying {
  readonly file: string;
  readonly name: string;
  readonly at: { readonly x: number; readonly y: number };
  readonly cells: { readonly width: number; readonly height: number };
  readonly rotate: number;
  readonly zindex: number;
  readonly opacity: number;
}

/**
 * A saved picture laid on the floor, zipped with the picture it lays under the name a save keeps it
 * by, the hash of its bytes, as a room keeps a single thing it is asked to save.
 */
function zipOf(laying: Laying): string {
  const bytes = readFileSync(laying.file);
  const hash = createHash('sha256').update(bytes).digest('hex');
  const xml =
    `<floor-picture rotate="${laying.rotate}" zindex="${laying.zindex}">` +
    '<data name="floor-picture">' +
    `<data name="image"><data type="image" name="imageIdentifier">${hash}</data></data>` +
    '<data name="common">' +
    `<data name="name">${laying.name}</data>` +
    `<data name="width">${laying.cells.width}</data>` +
    `<data name="height">${laying.cells.height}</data>` +
    `<data type="numberResource" currentValue="${laying.opacity}" name="opacity">100</data>` +
    '</data>' +
    '<data name="detail"></data>' +
    '</data>' +
    '</floor-picture>';
  const zip = zipSync({ [`${hash}.webp`]: new Uint8Array(bytes), 'data.xml': strToU8(xml) });
  return Buffer.from(zip).toString('base64');
}

/**
 * Lays a picture on the floor by dropping its save on the table: a thing dropped there lies half a cell
 * up and to the left of where it lands, so it is dropped on the ground half a cell in from its corner.
 */
async function lay(page: Page, laying: Laying): Promise<void> {
  const at = await page.evaluate(({ x, y }) => window.__axeTable.project(x, y, window.__axeTable.groundAt(x, y))!, {
    x: (laying.at.x + 0.5) * CELL_PX,
    y: (laying.at.y + 0.5) * CELL_PX,
  });
  await page.evaluate(
    ({ zip, x, y }) => {
      const bytes = Uint8Array.from(atob(zip), (char) => char.charCodeAt(0));
      const carried = new DataTransfer();
      carried.items.add(new File([bytes], 'floor-picture.zip', { type: 'application/zip' }));
      const drop = { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: carried };
      document.body.dispatchEvent(new DragEvent('drop', drop));
    },
    { zip: zipOf(laying), ...at }
  );
}

/** Lays the pictures one after another, each once the one before has come and is drawn. */
async function layAll(page: Page, layings: readonly Laying[]): Promise<void> {
  for (const [index, laying] of layings.entries()) {
    await lay(page, laying);
    await expect
      .poll(() => page.evaluate(() => window.__axeTable.sceneStats()?.floorPictures ?? 0), { timeout: 30_000 })
      .toBe(index + 1);
  }
}

/**
 * Where the table's menu is opened, in cells: bare board clear of every picture laid here and of the
 * block, so the press reaches the table whichever of them can be pressed.
 */
const BARE_CELL = { x: 24.5, y: 16.5 };

/**
 * Changes the table's settings with the clock held, from the table's menu opened on bare board: shows
 * its grid, and lays its cells out as hexes where asked.
 */
async function setTable(page: Page, options: { hexes: boolean }): Promise<void> {
  const menu = await rightClickBoard(page, BARE_CELL.x * CELL_PX, BARE_CELL.y * CELL_PX);
  await chooseMenu(page, menu, 'テーブル設定');
  const gridType = page.locator('modal select[name="tableGridType"]');
  await settleLazy(page, gridType);
  if (options.hexes) {
    await gridType.selectOption('1');
    await settle(page);
  }
  await page.locator('modal input[name="tableGridShow"]').check({ force: true });
  await settle(page);
  await closeModal(page);
}

/** A right click on the table at a point of the board, as the table's layer is placed on the page. */
async function rightClickBoard(page: Page, x: number, y: number) {
  const on = await page.evaluate(({ x, y }) => window.__axeTable.project(x, y, window.__axeTable.groundAt(x, y))!, {
    x,
    y,
  });
  const layer = (await page.locator('#app-table-layer').boundingBox())!;
  return rightClickTable(page, { x: on.x - layer.x, y: on.y - layer.y });
}

const STONE: Laying = {
  file: 'src/assets/images/tiles/stone_tile.webp',
  name: '石畳',
  at: { x: 6, y: 15 },
  cells: { width: 6, height: 4 },
  rotate: 0,
  zindex: 1,
  opacity: 100,
};

const PLANKS: Laying = {
  file: 'src/assets/images/tiles/wood_plank.webp',
  name: '床板',
  at: { x: 9, y: 16 },
  cells: { width: 4, height: 3 },
  rotate: 30,
  zindex: 2,
  opacity: 70,
};

const BRICK: Laying = {
  file: 'src/assets/images/walls/wall_brick.webp',
  name: '煉瓦',
  at: { x: 16, y: 18 },
  cells: { width: 5, height: 3 },
  rotate: 0,
  zindex: 0,
  opacity: 100,
};

/**
 * Pictures laid on the floor of a square board: over the board's own picture and under its grid, one
 * turned and seen through lying over another, one past the board's edge cut to it, all following a
 * ridge raised across them, and a block standing on them throwing its shadow over them.
 */
test('pictures laid on the floor lie on the board under the grid, over one another and over the ground', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await prepare(page);
  await becomeGm(page);
  await closePanels(page);
  await putAwayTutorial(page);
  await layAll(page, [STONE, PLANKS, BRICK]);

  await page.getByTestId('toolbar-ground-brush').click();
  await expect(page.getByTestId('ground-brush-band')).toBeVisible();
  const ridge = await page.evaluate(() => ({
    from: window.__axeTable.project(7 * 50, 17 * 50, 0)!,
    to: window.__axeTable.project(16 * 50, 17 * 50, 0)!,
  }));
  for (let stroke = 0; stroke < 3; stroke++) {
    await page.mouse.move(ridge.from.x, ridge.from.y);
    await page.mouse.down();
    await page.mouse.move(ridge.to.x, ridge.to.y, { steps: 16 });
    await page.mouse.up();
    await pointerOff(page);
  }
  await page.getByTestId('ground-brush-close').click();
  await expect(page.getByTestId('ground-brush-band')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__axeTable.groundAt(11 * 50, 17 * 50))).toBeGreaterThan(0);
  await page.evaluate(() => window.__axeTable.whenIdle());
  await freeze(page);

  const menu = await rightClickBoard(page, 14.5 * CELL_PX, 19.5 * CELL_PX);
  await chooseMenu(page, menu, '地形を作成');
  await expect(page.locator('terrain').last()).toBeAttached();
  await settle(page, 400);
  await setTable(page, { hexes: false });
  await closePanels(page);
  await settle(page, 400);

  expect(await page.evaluate(() => window.__axeTable.sceneStats()?.floorPictures)).toBe(3);
  await snap(page, 'floor-picture');
});

/**
 * Pictures laid on the floor of a board of hexes: one past the board's edge cut to the cells along
 * it, which a board of flat-topped hexes as many columns across draws narrower than squares, and one
 * turned among the cells, the grid over both.
 */
test('pictures laid on the floor of a hex board are cut to its cells', async ({ page }) => {
  test.setTimeout(240_000);
  await prepare(page);
  await becomeGm(page);
  await closePanels(page);
  await putAwayTutorial(page);
  await layAll(page, [
    { ...BRICK, at: { x: 16, y: 18 } },
    { ...PLANKS, at: { x: 22, y: 8 }, rotate: 45, opacity: 100 },
  ]);
  await freeze(page);

  await setTable(page, { hexes: true });
  await closePanels(page);
  await settle(page, 400);

  expect(await page.evaluate(() => window.__axeTable.sceneStats()?.floorPictures)).toBe(2);
  await snap(page, 'floor-picture-hex');
});
