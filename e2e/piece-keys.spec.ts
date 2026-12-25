import { expect, test } from '@playwright/test';

import { chatInput, clickIntoEditor, spotOnPiece, waitAppReady } from './helpers';
import { piece, placeOf } from './see-through-helpers';

test.describe('walking a piece by keys', () => {
  test('takes the piece picked a cell at a time, back at once, and stays put while a line is typed', async ({
    page,
  }) => {
    await waitAppReady(page);
    const walker = piece(page, 'キャラクターB');
    const began = await placeOf(walker);
    const spot = await spotOnPiece(walker);
    await page.mouse.click(spot.x, spot.y);

    await page.keyboard.press('s');
    await expect.poll(() => placeOf(walker)).not.toBe(began);
    const near = await placeOf(walker);
    await page.keyboard.press('s');
    await expect.poll(() => placeOf(walker)).not.toBe(near);

    await page.keyboard.press('Control+z');
    await expect.poll(() => placeOf(walker)).toBe(began);

    const line = chatInput(page.locator('chat-window'));
    await clickIntoEditor(line);
    await page.keyboard.type('wasd');
    await expect(line).toHaveText('wasd');
    expect(await placeOf(walker)).toBe(began);
  });
});
