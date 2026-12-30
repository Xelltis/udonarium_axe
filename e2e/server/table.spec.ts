import { Page } from '@playwright/test';

import {
  markTarget,
  openPanel,
  openTableContextMenu,
  revealMenuEntry,
  rightClickPiece,
  sendMenuEvent,
  speakAs,
} from '../helpers';
import { chatTabText, createRoom, expect, joinRoom, leaveAll, openSeat, say, test, uniqueName } from './room-server';

// What happens on the table of a room on the room server: dice the server rolls, and what it keeps
// back from those who may not see it.

/**
 * The file name of the picture a card shows on this page, such as `z02.webp` for a back, as the table
 * draws it on its canvas; empty while no card is drawn.
 */
async function cardPicture(page: Page): Promise<string> {
  const identifier = await page.locator('card').first().getAttribute('data-object-id');
  if (!identifier) return '';
  const picture = await page.evaluate(
    (id) => window.__axeTable?.spritesOf(id).find((sprite) => sprite.picture !== null)?.picture ?? '',
    identifier
  );
  return picture.split('/').pop() ?? '';
}

/** Opens a card's context menu on this page. */
async function openCardMenu(page: Page) {
  await sendMenuEvent(page.locator('card').first());
  const menu = page.locator('context-menu');
  await expect(menu.locator('li').first()).toBeVisible({ timeout: 5_000 });
  return menu;
}

const BACK = /^z0\d\.webp$/;
const FRONT = /^([cdhs]\d\d|x0\d)\.webp$/;

test.describe('the table on the room server', () => {
  test('the server rolls dice from the chat, and the result reaches everyone marked as such', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    const room = uniqueName('ダイスの卓');
    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);

    await say(pl.page, '2d6');

    for (const seat of [gm, pl]) {
      await expect(seat.page.getByTestId('chat-message-server-roll').first()).toBeVisible({ timeout: 15_000 });
      expect(await chatTabText(seat.page, 'メイン')).toMatch(/DiceBot : \(2D6\) → \d+/);
    }
    await leaveAll(gm, pl);
  });

  test('the server rolls a t:範囲 line for each target with its own values and the same dice', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    const room = uniqueName('範囲の卓');
    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);

    await markTarget(gm.page, 'testCharacter_1');
    await speakAs(gm.page, 'キャラクターA', 't:HP-5');
    await expect.poll(() => chatTabText(gm.page, 'メイン'), { timeout: 15_000 }).toMatch(/\[モンスターA\] HP:\d+-5/);
    await markTarget(gm.page, 'testCharacter_2');
    await speakAs(gm.page, 'キャラクターA', '2d6+t{HP} 命中 t:範囲');

    for (const seat of [gm, pl]) {
      await expect(seat.page.getByTestId('chat-message-server-roll')).toHaveCount(2, { timeout: 15_000 });
      const text = await chatTabText(seat.page, 'メイン');
      const read = [...text.matchAll(/\(2D6\+(\d+)\) → \d+\[(\d+),(\d+)\]\+\d+ → (\d+) \[(モンスター[AB])\]/g)].map(
        (answer) => ({
          added: Number(answer[1]),
          faces: `${answer[2]},${answer[3]}`,
          total: Number(answer[4]),
          name: answer[5],
        })
      );
      expect(read.map((answer) => answer.name)).toEqual(['モンスターA', 'モンスターB']);
      expect(read[0].added).not.toBe(read[1].added);
      expect(read[0].faces).toBe(read[1].faces);
      expect(read[0].total - read[0].added).toBe(read[1].total - read[1].added);
    }
    await leaveAll(gm, pl);
  });

  test('a secret dice result shows to the GM but not to a guest', async ({ browser, roomServer }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    const guest = await openSeat(browser, roomServer, '見学さん', null);
    const room = uniqueName('シークレットの卓');
    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);
    await joinRoom(guest.page, room);

    await say(pl.page, 's1d100');

    await expect.poll(() => chatTabText(gm.page, 'メイン'), { timeout: 15_000 }).toMatch(/\(1D100\) → \d+/);
    expect(await chatTabText(guest.page, 'メイン')).not.toMatch(/\(1D100\) → \d+/);
    await leaveAll(gm, pl, guest);
  });

  test('a face-down card shows its back to the others, and its face reaches them once the GM turns it up', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    const room = uniqueName('カードの卓');
    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);

    const tableMenu = await openTableContextMenu(gm.page);
    await (await revealMenuEntry(gm.page, tableMenu, 'トランプの山札を作成')).click();
    await sendMenuEvent(gm.page.locator('card-stack').first());
    await gm.page.locator('context-menu').getByText('１枚引く').click();
    await expect(gm.page.locator('card')).toHaveCount(1, { timeout: 10_000 });
    const drawnMenu = await openCardMenu(gm.page);
    const faceDown = drawnMenu.getByText('裏にする', { exact: true });
    if (await faceDown.isVisible()) await faceDown.click();
    else await gm.page.keyboard.press('Escape');

    await expect(pl.page.locator('card')).toHaveCount(1, { timeout: 15_000 });
    await expect.poll(() => cardPicture(pl.page), { timeout: 15_000 }).toMatch(BACK);

    await (await openCardMenu(gm.page)).getByText('表にする', { exact: true }).click();

    await expect.poll(() => cardPicture(pl.page), { timeout: 15_000 }).toMatch(FRONT);
    await leaveAll(gm, pl);
  });

  test('a card the GM puts out of sight leaves the others’ table, and comes back as the GM shows it', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    const room = uniqueName('伏せる卓');
    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);

    const tableMenu = await openTableContextMenu(gm.page);
    await (await revealMenuEntry(gm.page, tableMenu, 'トランプの山札を作成')).click();
    await sendMenuEvent(gm.page.locator('card-stack').first());
    await gm.page.locator('context-menu').getByText('１枚引く').click();
    await expect(pl.page.locator('card')).toHaveCount(1, { timeout: 15_000 });

    const cardMenu = await openCardMenu(gm.page);
    await (await revealMenuEntry(gm.page, cardMenu, '伏せる（スイッチで見せる）', true)).click();

    await expect(gm.page.locator('card')).toHaveCount(0, { timeout: 10_000 });
    await expect(pl.page.locator('card')).toHaveCount(0, { timeout: 15_000 });

    const shownMenu = await openTableContextMenu(gm.page);
    await (await revealMenuEntry(gm.page, shownMenu, '伏せた物を見せる', true)).hover();
    await shownMenu.getByText(/（カード）$/).click();

    await expect(gm.page.locator('card')).toHaveCount(1, { timeout: 10_000 });
    await expect(pl.page.locator('card')).toHaveCount(1, { timeout: 15_000 });
    await leaveAll(gm, pl);
  });

  test('the GM sees the fronts of the cards a player left holding, and draws one of them into the GM’s own hand', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    const room = uniqueName('手札の卓');
    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);

    const tableMenu = await openTableContextMenu(gm.page);
    await (await revealMenuEntry(gm.page, tableMenu, 'トランプの山札を作成')).click();
    // A deal goes to whoever the GM's page knows to be in the room, which hears of the player after the
    // player's own page has gone in.
    await openPanel(gm.page, '全員の手札');
    const theirs = gm.page.getByTestId('hand-overview-section').filter({ hasText: 'PLさん' });
    await expect(theirs).toHaveCount(1, { timeout: 20_000 });
    await sendMenuEvent(gm.page.locator('card-stack').first());
    await (await revealMenuEntry(gm.page, gm.page.locator('context-menu'), '全員に配り切る', true)).click();
    await expect.poll(() => theirs.getByTestId('hand-overview-card').count(), { timeout: 15_000 }).toBeGreaterThan(20);
    const held = await theirs.getByTestId('hand-overview-card').count();
    await pl.context.close();

    const left = gm.page.getByTestId('absent-hand');
    await expect(left).toHaveCount(1, { timeout: 20_000 });
    await expect(theirs).toHaveCount(0);
    await expect(left.getByTestId('absent-hand-name')).toHaveText(/^(PLさん|退室した人（.+）)$/);
    await expect(left.getByTestId('absent-hand-badge')).toHaveText('退室');
    const tiles = left.getByTestId('hand-overview-card');
    await expect(tiles).toHaveCount(held);
    await expect(left.locator('[data-testid="hand-overview-card"][data-side="front"]')).toHaveCount(held);

    const own = gm.page.getByTestId('hand-overview-section').filter({ hasText: 'GMさん' });
    const owned = await own.getByTestId('hand-overview-card').count();
    await tiles.first().click();

    await expect(tiles).toHaveCount(held - 1, { timeout: 10_000 });
    await expect(own.getByTestId('hand-overview-card')).toHaveCount(owned + 1);
    await leaveAll(gm);
  });

  test('a player pressing a switch sets out copies of a piece the GM put out of sight, the piece staying hidden', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    const room = uniqueName('写しの卓');
    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);
    const gmPieces = gm.page.locator('game-character');
    const plPieces = pl.page.locator('game-character');
    const before = await gmPieces.evaluateAll((all) => all.map((piece) => piece.getAttribute('data-object-id')));
    await expect(plPieces).toHaveCount(before.length, { timeout: 15_000 });

    await (await openTableContextMenu(gm.page)).getByText('キャラクターを作成').click();
    await expect(gmPieces).toHaveCount(before.length + 1, { timeout: 10_000 });
    const hidden = await gmPieces.evaluateAll(
      (all, known) => all.map((piece) => piece.getAttribute('data-object-id')).find((id) => !known.includes(id))!,
      before
    );
    await rightClickPiece(gm.page.locator(`game-character[data-object-id="${hidden}"]`));
    await (await revealMenuEntry(gm.page, gm.page.locator('context-menu'), '伏せる（スイッチで見せる）', true)).click();
    await expect(gmPieces).toHaveCount(before.length);
    await expect(plPieces).toHaveCount(before.length, { timeout: 15_000 });

    const terrainMenu = async (item: string) => {
      await rightClickPiece(gm.page.locator('terrain').last());
      await gm.page.locator('context-menu li').filter({ hasText: item }).first().click();
    };
    // The first board has terrain of its own, a crate with a switch, so what is made is told by being one more.
    const standing = await gm.page.locator('terrain').count();
    const tableMenu = await openTableContextMenu(gm.page);
    await (await revealMenuEntry(gm.page, tableMenu, '地形を作成')).click();
    await expect(gm.page.locator('terrain')).toHaveCount(standing + 1, { timeout: 10_000 });
    await terrainMenu('固定する');
    await terrainMenu('地形全体にスイッチを設定');
    const editor = gm.page.getByTestId('board-switch-editor');
    await editor.getByTestId('switch-action-add').click();
    await editor.getByTestId('switch-action-add-reveal').click();
    await editor.getByTestId('switch-action-target').selectOption(hidden);
    await editor.getByTestId('switch-action-copy').check();
    await editor.getByTestId('switch-action-copy-count').fill('2');
    await editor.getByTestId('switch-action-copy-count').dispatchEvent('change');
    await editor.getByTestId('board-switch-label').fill('召喚の箱');
    await expect(pl.page.getByTestId('terrain-switch-label')).toContainText('召喚の箱', { timeout: 15_000 });
    await expect(pl.page.locator('[data-switch-host]')).toHaveCount(1);

    const host = pl.page.locator('[data-switch-host]');
    await expect(async () => {
      if ((await plPieces.count()) === before.length) {
        await host.dispatchEvent('pointerdown', { clientX: 10, clientY: 10 });
        await host.dispatchEvent('click', { clientX: 10, clientY: 10 });
      }
      await expect(plPieces).toHaveCount(before.length + 2, { timeout: 3_000 });
    }).toPass({ timeout: 20_000 });

    await expect(gmPieces).toHaveCount(before.length + 2, { timeout: 15_000 });
    await expect(plPieces).toHaveCount(before.length + 2);
    await expect(pl.page.locator(`game-character[data-object-id="${hidden}"]`)).toHaveCount(0);
    await expect(gm.page.locator(`game-character[data-object-id="${hidden}"]`)).toHaveCount(0);
    await leaveAll(gm, pl);
  });
});
