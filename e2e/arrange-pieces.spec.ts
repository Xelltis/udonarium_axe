import { expect, Locator, Page, test } from '@playwright/test';

import { closeFabMenu, closePanels, openTableContextMenu, pointerOff, spotOnPiece, waitAppReady } from './helpers';
import { Box, boxesOf, openBoardAt, settled } from './piece-helpers';
import { piece } from './see-through-helpers';

/** Where the canvas draws a piece, as the boxes round the shapes it is picked by, once it stands still. */
async function drawnAt(page: Page, of: Locator): Promise<Box[]> {
  const identifier = (await of.getAttribute('data-object-id'))!;
  await settled(page, identifier);
  return boxesOf(page, identifier);
}

/** The foot of a piece on the page: the middle of the bottom of the lowest box it is drawn with. */
function footOf(boxes: Box[]): { x: number; y: number } {
  const lowest = boxes.reduce((low, box) => (box.y + box.height > low.y + low.height ? box : low));
  return { x: lowest.x + lowest.width / 2, y: lowest.y + lowest.height };
}

/** Where the middle of a cell of the sample room's table, counted from its corner, falls on the page. */
function cellMiddleOnPage(page: Page, column: number, row: number): Promise<{ x: number; y: number }> {
  return page.evaluate(([x, y]) => window.__axeTable.project(x, y, 0)!, [(column + 0.5) * 50, (row + 0.5) * 50]);
}

/** The part of a piece that is marked while the piece is chosen. */
function chosenMarkOf(of: Locator): Locator {
  return of.locator('.app-selected');
}

/** Presses a piece with Ctrl held, which adds it to the pieces chosen. */
async function addToChosen(page: Page, of: Locator): Promise<void> {
  const spot = await spotOnPiece(of);
  await page.keyboard.down('Control');
  await page.mouse.click(spot.x, spot.y);
  await page.keyboard.up('Control');
  await expect(chosenMarkOf(of)).toHaveCount(1, { timeout: 5000 });
}

test.describe('lining up pieces', () => {
  test.beforeEach(async ({ page }) => {
    await waitAppReady(page);
    await closeFabMenu(page);
    await closePanels(page);
  });

  test('lines up the pieces chosen in a row from the cell pressed, and puts them back from the notice', async ({
    page,
  }) => {
    const first = piece(page, 'キャラクターA');
    const second = piece(page, 'キャラクターB');
    const before = [await drawnAt(page, first), await drawnAt(page, second)];

    await addToChosen(page, first);
    await addToChosen(page, second);
    await pointerOff(page);

    const menu = await openTableContextMenu(page, await openBoardAt(page));
    await menu.getByText('コマを並べる', { exact: true }).hover();
    await menu.getByText('選んだ2体をここから並べる', { exact: true }).click();

    const notice = page.getByTestId('snackbar');
    await expect(notice).toContainText('2体を並べました');
    const lined = [await drawnAt(page, first), await drawnAt(page, second)];
    expect(lined).not.toEqual(before);
    const [left, right] = lined.map(footOf).sort((a, b) => a.x - b.x);
    const [pressed, next] = [await cellMiddleOnPage(page, 13, 16), await cellMiddleOnPage(page, 14, 16)];
    expect(Math.abs(right.x - left.x - (next.x - pressed.x))).toBeLessThan(3);
    expect(Math.abs(right.y - left.y - (next.y - pressed.y))).toBeLessThan(3);
    await expect(chosenMarkOf(first)).toHaveCount(1);
    await expect(chosenMarkOf(second)).toHaveCount(1);

    await notice.getByTestId('snackbar-action').click();
    await expect(notice).toContainText('移動を元に戻しました');
    const back = [await drawnAt(page, first), await drawnAt(page, second)];
    for (const [i, boxes] of back.entries()) {
      expect(footOf(boxes).x).toBeCloseTo(footOf(before[i]).x, 0);
      expect(footOf(boxes).y).toBeCloseTo(footOf(before[i]).y, 0);
    }
  });
});
