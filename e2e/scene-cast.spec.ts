import { expect, type Page, test } from '@playwright/test';

import {
  closeFabMenu,
  closePanels,
  openPanel,
  openTableContextMenu,
  pointerOff,
  revealMenuEntry,
  rightClickPiece,
  takeSeat,
  waitAppReady,
} from './helpers';
import { piece, placeOf } from './see-through-helpers';
import { standBack, whenDrawn } from './table-face-helpers';

const chatLine = (page: Page, text: string) => page.locator('chat-tab chat-message').filter({ hasText: text });

/**
 * Sends a piece off to the bench or brings it into the scene, from its own menu, and answers where it
 * stands once it has gone there. Leaves the pointer off the table.
 */
async function choose(page: Page, name: string, entry: '登場する' | '控えに戻る'): Promise<string> {
  const chosen = piece(page, name);
  const before = await placeOf(chosen);
  await rightClickPiece(chosen);
  await page.locator('context-menu').getByText(entry, { exact: true }).click();
  await expect.poll(() => placeOf(chosen)).not.toBe(before);
  await pointerOff(page);
  return placeOf(chosen);
}

/** Opens the room as the game master, with a bench for the characters on its table. */
async function withBench(page: Page): Promise<void> {
  await waitAppReady(page);
  await takeSeat(page, 'GM');
  await closeFabMenu(page);
  await closePanels(page);

  const menu = await openTableContextMenu(page);
  await (await revealMenuEntry(page, menu, 'キャラクター置き場を作成')).hover();
  await menu.getByText('控え', { exact: true }).click();
  await expect(page.getByTestId('cast-place-tag')).toHaveText('控え');
  await standBack(page);
}

test('a scene brings back who was in it and sends the rest to the bench, and its notice puts them back', async ({
  page,
}) => {
  await withBench(page);

  const first = piece(page, 'キャラクターA');
  const second = piece(page, 'キャラクターB');
  const stood = await placeOf(first);
  const firstSeat = await choose(page, 'キャラクターB', '控えに戻る');
  await openPanel(page, 'チャット');
  await expect(chatLine(page, 'キャラクターBが退場しました')).toHaveCount(1);

  await openPanel(page, 'シーン');
  const panel = page.getByTestId('scene-panel');
  await panel.getByTestId('scene-create').click();
  await expect(panel.getByTestId('scene-cast-person').filter({ hasText: 'キャラクターA' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(panel.getByTestId('scene-cast-person').filter({ hasText: 'キャラクターB' })).toHaveAttribute(
    'aria-pressed',
    'false'
  );
  await closePanels(page);

  await choose(page, 'キャラクターA', '控えに戻る');
  const away = [firstSeat, await choose(page, 'キャラクターB', '登場する')];
  await expect.poll(() => placeOf(first)).toBe(firstSeat);

  await openPanel(page, 'チャット');
  await expect(chatLine(page, 'キャラクターAが退場しました')).toHaveCount(1);
  await expect(chatLine(page, 'キャラクターBが登場しました')).toHaveCount(1);

  await openPanel(page, 'シーン');
  await panel.getByTestId('scene-row-apply').click();
  await expect.poll(() => placeOf(first)).toBe(stood);
  await expect.poll(() => placeOf(second)).toBe(firstSeat);

  await page.getByTestId('snackbar').getByTestId('snackbar-action').click();
  await expect.poll(async () => [await placeOf(first), await placeOf(second)]).toEqual(away);
});

test('those sent to the bench are taken back one by one, though the bench closed up behind one of them', async ({
  page,
}) => {
  await withBench(page);
  const first = piece(page, 'キャラクターA');
  const second = piece(page, 'キャラクターB');
  const stood = [await placeOf(first), await placeOf(second)];
  const firstSeat = await choose(page, 'キャラクターB', '控えに戻る');
  await choose(page, 'キャラクターA', '控えに戻る');
  await choose(page, 'キャラクターB', '登場する');
  await expect.poll(() => placeOf(first)).toBe(firstSeat);

  await page.keyboard.press('Control+z');
  await expect.poll(() => placeOf(second)).not.toBe(stood[1]);
  await page.keyboard.press('Control+z');
  await expect.poll(() => placeOf(first)).toBe(stood[0]);
  await page.keyboard.press('Control+z');
  await expect.poll(() => placeOf(second)).toBe(stood[1]);
});

test('a bench set on every table stays in view, with who waits on it, as the game master turns to another table', async ({
  page,
}) => {
  await withBench(page);
  const first = piece(page, 'キャラクターA');
  const seat = await choose(page, 'キャラクターA', '控えに戻る');

  await rightClickPiece(page.locator('white-board').filter({ has: page.getByTestId('cast-place-tag') }));
  await page.locator('context-menu').getByText('置き場の設定', { exact: true }).click();
  await page.getByTestId('cast-place-every-table').check();
  await closePanels(page);

  await openPanel(page, 'テーブル設定');
  await page.locator('button[title="新しいテーブルを作る"]').click();
  await expect(page.locator('game-table-setting [role="option"][aria-selected="true"]')).toContainText(
    '白紙のテーブル'
  );
  await closePanels(page);
  await whenDrawn(page);

  await expect(page.getByTestId('cast-place-tag')).toHaveText('控え');
  await expect(first).toHaveCount(1);
  expect(await placeOf(first)).toBe(seat);
});
