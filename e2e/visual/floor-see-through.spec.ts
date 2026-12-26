import { crc32, deflateSync } from 'node:zlib';

import { expect, Page, test } from '@playwright/test';

import { putAwayTutorial, sendMenuEvent } from '../helpers';
import {
  becomeGm,
  chooseMenu,
  closeModal,
  closePanels,
  freeze,
  openTableSetting,
  prepare,
  pressMenu,
  rightClickTable,
  settle,
  settleLazy,
  snap,
} from './fixtures';

/** How wide a cell of the first table is, in table pixels. */
const CELL_PX = 50;

/** A PNG of a picture, each pixel as the colour and the clearness given for it. */
function png(width: number, height: number, pixel: (x: number, y: number) => readonly number[]): Buffer {
  const rows = Buffer.alloc((width * 4 + 1) * height);
  let at = 0;
  for (let y = 0; y < height; y++) {
    rows[at++] = 0;
    for (let x = 0; x < width; x++) {
      for (const channel of pixel(x, y)) rows[at++] = channel;
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const check = Buffer.alloc(4);
    check.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([length, body, check]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A floor picture of stone over its upper half, and wholly clear over its lower half. */
function halfClearFloor(): Buffer {
  return png(160, 100, (x, y) => {
    if (y >= 50) return [0, 0, 0, 0];
    return (Math.floor(x / 10) + Math.floor(y / 10)) % 2 === 0 ? [122, 110, 92, 255] : [96, 86, 72, 255];
  });
}

/** A right click on the table at a point of the board, as the table's layer is placed on the page. */
async function rightClickBoard(page: Page, x: number, y: number) {
  const on = await page.evaluate(({ x, y }) => window.__axeTable.project(x, y, 0)!, { x, y });
  const layer = (await page.locator('#app-table-layer').boundingBox())!;
  return rightClickTable(page, { x: on.x - layer.x, y: on.y - layer.y });
}

/** Ticks or clears the table's setting that shows what is under the floor through its clear parts. */
async function seeUnderFloor(page: Page, on: boolean): Promise<void> {
  await openTableSetting(page);
  const box = page.getByTestId('table-sees-under-floor');
  if (on) await box.check({ force: true });
  else await box.uncheck({ force: true });
  await settle(page);
  await closeModal(page);
  await settle(page, 400);
}

/**
 * A door sunk under a floor whose picture is clear over its lower half: seen going down through the
 * clear part where the table shows what is under its floor, and hidden by the floor as before where
 * it does not.
 */
test('a floor clear in part shows the door sunk under it only where the table asks', async ({ page }) => {
  test.setTimeout(240_000);
  await prepare(page);
  await becomeGm(page);
  await closePanels(page);
  await putAwayTutorial(page);
  await freeze(page);

  await openTableSetting(page);
  await page.locator('modal ui-image-picker-tile').first().locator('img, button').first().dispatchEvent('click');
  const upload = page.locator('modal input[type="file"][accept^="image"]');
  await settleLazy(page, upload);
  await upload.setInputFiles({ name: 'half-clear.png', mimeType: 'image/png', buffer: halfClearFloor() });
  await expect(page.locator('modal')).toHaveCount(1, { timeout: 15_000 });
  await settle(page, 400);
  await closeModal(page);

  const menu = await rightClickBoard(page, 26.5 * CELL_PX, 16.5 * CELL_PX);
  await chooseMenu(page, menu, '地形を作成');
  const door = page.locator('terrain').last();
  await expect(door).toBeAttached();
  await settle(page, 400);

  await sendMenuEvent(door);
  await settle(page, 400);
  const styles = page.locator('context-menu');
  await styles.getByText('扉の開き方', { exact: true }).first().hover({ force: true });
  await settle(page, 400);
  await pressMenu(page, styles, '下へ沈む');
  await settle(page, 400);
  await sendMenuEvent(door);
  await settle(page, 400);
  await pressMenu(page, page.locator('context-menu'), '扉を開く');
  await settle(page, 3000);

  await seeUnderFloor(page, true);
  await snap(page, 'floor-see-through');

  await seeUnderFloor(page, false);
  await snap(page, 'floor-see-through-off');
});
