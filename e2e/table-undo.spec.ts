import { expect, Locator, Page, test } from '@playwright/test';

import {
  becomeGm,
  chatInput,
  clickIntoEditor,
  closeFabMenu,
  closePanels,
  dragAndLeave,
  expectChatText,
  openFabGroup,
  openGroundAt,
  revealMenuEntry,
  rightClickPiece,
  speakAs,
  spotOnPiece,
  waitAppReady,
} from './helpers';
import { createNote, made, takeAway } from './piece-helpers';
import { pinnedPiece, placeOf, settle } from './see-through-helpers';

/**
 * Taking back what one did on the table and making it again, from the keys, the menu and the notice
 * under the table.
 */

function notice(page: Page): Locator {
  return page.getByTestId('snackbar');
}

/** Drags a piece by a number of pixels across the page, and answers where that leaves it on the table. */
async function dragBy(page: Page, piece: Locator, x: number, y: number): Promise<string> {
  const before = await placeOf(piece);
  const from = await spotOnPiece(piece);
  await dragAndLeave(page, from, { x: from.x + x, y: from.y + y });
  await expect.poll(() => placeOf(piece)).not.toBe(before);
  await settle(piece);
  return placeOf(piece);
}

/** Chooses an entry of a piece's menu, wherever in the menu it is gathered. */
async function choose(page: Page, piece: Locator, entry: string): Promise<void> {
  await rightClickPiece(piece);
  const menu = page.locator('context-menu');
  await expect(menu.locator('li').first()).toBeVisible();
  await (await revealMenuEntry(page, menu, entry)).click();
}

/** What the gauge of a piece's HP reads. */
function hitPoints(piece: Locator): Locator {
  return piece.getByTestId('piece-gauge').first();
}

test.describe('taking back what was done on the table', () => {
  test.beforeEach(async ({ page }) => {
    await waitAppReady(page);
    await becomeGm(page);
    await closeFabMenu(page);
  });

  test('goes back through the moves of a piece one at a time, and forward again', async ({ page }) => {
    await closePanels(page);
    const piece = await pinnedPiece(page, 'キャラクターA');
    await settle(piece);
    const places = [await placeOf(piece)];
    for (const [x, y] of [
      [140, 0],
      [0, 90],
      [-140, 0],
    ]) {
      places.push(await dragBy(page, piece, x, y));
    }

    for (const place of [places[2], places[1], places[0]]) {
      await page.keyboard.press('Control+z');
      await expect.poll(() => placeOf(piece)).toBe(place);
    }
    await expect(notice(page)).toContainText('「キャラクターA」の移動を元に戻しました');
    await page.keyboard.press('Control+z');
    await expect(notice(page)).toContainText('元に戻せる操作はありません');
    expect(await placeOf(piece)).toBe(places[0]);

    for (const place of places.slice(1)) {
      await page.keyboard.press('Control+Shift+z');
      await expect.poll(() => placeOf(piece)).toBe(place);
    }

    const entry = (await openFabGroup(page, 'table')).getByTestId('table-undo');
    await expect(entry).toHaveAttribute('aria-label', '元に戻す：「キャラクターA」の移動');
    await entry.click();
    await expect.poll(() => placeOf(piece)).toBe(places[2]);
  });

  test('brings back a note deleted by mistake from the notice of it, where it lay and as it was written', async ({
    page,
  }) => {
    await closePanels(page);
    const identifier = await made(page, { tag: 'text-note', create: createNote, shapes: 2 });
    const note = page.locator(`text-note[data-object-id="${identifier}"]`);
    const [place, written] = [await placeOf(note), await note.textContent()];

    await takeAway(page, 'text-note', identifier, '削除する');
    await expect(notice(page)).toContainText('を消しました');
    await notice(page).getByTestId('snackbar-action').click();

    await expect(note).toHaveCount(1);
    expect([await placeOf(note), await note.textContent()]).toEqual([place, written]);
  });

  test('puts back what a line of chat took, leaving the line and telling the room, and leaves the table alone while one is being written', async ({
    page,
  }) => {
    const piece = await pinnedPiece(page, 'キャラクターA');
    const full = (await hitPoints(piece).textContent())!;
    await speakAs(page, 'キャラクターA', ':HP-5');
    await expect(hitPoints(piece)).not.toHaveText(full);
    const hurt = (await hitPoints(piece).textContent())!;

    const input = chatInput(page).first();
    await clickIntoEditor(input);
    await page.keyboard.type('いた');
    await page.keyboard.press('Control+z');
    await expect(hitPoints(piece)).toHaveText(hurt);
    await input.fill('いたい');
    await input.press('Enter');
    await expectChatText(input, '');

    await page.keyboard.press('Control+z');
    await expect(hitPoints(piece)).toHaveText(full);
    const said = page.locator('chat-window chat-message');
    await expect(said.filter({ hasText: 'いたい' })).toHaveCount(1);
    await expect(said.filter({ hasText: 'HP' }).last()).toBeVisible();
  });

  test('takes a mount and its rider back together', async ({ page }) => {
    await closePanels(page);
    const rider = await pinnedPiece(page, 'キャラクターA');
    const mount = await pinnedPiece(page, 'キャラクターB');
    await settle(mount);
    await dragAndLeave(page, await spotOnPiece(mount), await openGroundAt(page));
    await settle(mount);
    await choose(page, mount, '乗り物にする');
    await settle(rider);
    await dragAndLeave(page, await spotOnPiece(rider), await spotOnPiece(mount));
    await settle(rider);
    await choose(page, rider, 'キャラクターB に乗る');
    await expect(mount.getByTestId('piece-riders').first()).toContainText('1');
    await settle(mount);
    const before = [await placeOf(rider), await placeOf(mount)];

    await dragBy(page, mount, -140, 0);
    expect(await placeOf(rider)).not.toBe(before[0]);
    await page.keyboard.press('Control+z');
    await expect.poll(async () => [await placeOf(rider), await placeOf(mount)]).toEqual(before);
  });
});
