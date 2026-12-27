import { createHash } from 'node:crypto';

import { expect, Page, test } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';

import { drawnPng } from '../png-helpers';
import { becomeGm, closePanels, freeze, prepare, settle, snap } from './fixtures';

/** How wide a cell of the table is, in table pixels. */
const CELL_PX = 50;

/** A frame to stand notes in: a solid edge round a sheet that is half clear. */
const FRAME = drawnPng(240, 160, (x, y) =>
  Math.min(x, y, 239 - x, 159 - y) < 8 ? [10, 122, 106, 255] : [190, 190, 190, 140]
);

interface Place {
  readonly x: number;
  readonly y: number;
}

/** A frame six cells wide and four high, as deep as it is told, wearing its picture on every side. */
function frame({ x, y }: Place, depth: number, picture: string): string {
  return (
    `<terrain location.name="table" location.x="${x * CELL_PX}" location.y="${y * CELL_PX}" posZ="0" mode="3" isLocked="true">` +
    '<data name="terrain">' +
    `<data name="image"><data type="image" name="imageIdentifier"></data><data type="image" name="wall">${picture}</data>` +
    `<data type="image" name="floor">${picture}</data></data>` +
    `<data name="common"><data name="name">枠</data><data name="width">6</data><data name="height">4</data>` +
    `<data name="depth">${depth}</data></data>` +
    '<data name="detail"></data>' +
    '</data></terrain>'
  );
}

/** A note standing up from its foot at a place, half a cell off the floor. */
function note({ x, y }: Place, text: string): string {
  return (
    `<text-note location.name="table" location.x="${x * CELL_PX}" location.y="${y * CELL_PX}" posZ="${CELL_PX / 2}" isUpright="true" isLock="true">` +
    '<data name="text-note">' +
    '<data name="image"><data type="image" name="imageIdentifier"></data></data>' +
    '<data name="common"><data name="width">5</data><data name="height">2.5</data><data name="fontsize">14</data>' +
    `<data name="title">メモ</data><data type="note" name="text" currentValue="${text}">${text}</data></data>` +
    '<data name="detail"></data>' +
    '</data></text-note>'
  );
}

/** Opens a room of one table with the frames and the notes on it, by dropping its save on the page. */
async function openRoom(page: Page, terrains: (picture: string) => string, notes: string): Promise<void> {
  const picture = createHash('sha256').update(FRAME).digest('hex');
  const xml =
    '<room><game-table name="枠のある卓" width="22" height="14" gridSize="50" gridType="0" selected="true">' +
    `${terrains(picture)}</game-table>${notes}</room>`;
  const zip = zipSync({ [`${picture}.png`]: new Uint8Array(FRAME), 'data.xml': strToU8(xml) });
  await page.evaluate((written) => {
    const bytes = Uint8Array.from(atob(written), (char) => char.charCodeAt(0));
    const carried = new DataTransfer();
    carried.items.add(new File([bytes], 'room.zip', { type: 'application/zip' }));
    document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: carried }));
  }, Buffer.from(zip).toString('base64'));
}

/**
 * Notes stood in frames made of blocks: one in the plane of the frame's front, one inside a frame, seen
 * through its half clear front, and one in the plane of a frame with no thickness.
 */
test('notes stood in half clear frames show, in the plane of the frame and behind its front', async ({ page }) => {
  test.setTimeout(240_000);
  await prepare(page);
  await becomeGm(page);
  await closePanels(page);
  await openRoom(
    page,
    (picture) =>
      [frame({ x: 3, y: 8 }, 1, picture), frame({ x: 9.5, y: 8 }, 1, picture), frame({ x: 16, y: 8 }, 0, picture)].join(
        ''
      ),
    note({ x: 6, y: 9 }, '枠の表に立てたメモ') +
      note({ x: 12.5, y: 8.5 }, '枠の中に立てたメモ') +
      note({ x: 19, y: 8 }, '薄い枠に立てたメモ')
  );
  await expect(page.locator('text-note')).toHaveCount(3, { timeout: 30_000 });
  await expect(page.locator('terrain')).toHaveCount(3);
  await page.evaluate(() => window.__axeTable.whenIdle());
  await closePanels(page);
  await freeze(page);
  await settle(page, 400);
  await snap(page, 'half-clear-frame');
});
