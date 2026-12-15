import { Page } from '@playwright/test';

import {
  closePanels,
  createCharacter,
  drag,
  holdsFor,
  openPanel,
  openTableContextMenu,
  pointerOff,
  revealMenuEntry,
  rightClickAt,
  rightClickPiece,
  spotOnPiece,
  tableMenuSpot,
} from '../helpers';
import { boxesOf, idsOf, madeSince, settled } from '../piece-helpers';
import { createRoom, expect, joinRoom, leaveAll, openSeat, type Seat, test, uniqueName } from './room-server';

// What a player can no longer do once the game master keeps the players to their own pieces, the
// board to the game master, and making things on the table from the players. The limits hold only
// in a room, so this is played on the room server, a game master and a player each at a screen.

/** The limits the room settings offer on the players' tab, by what each is found by. */
type Limit = 'plOwnPiecesOnly' | 'boardByMaster' | 'plMakesNothing';

/** Opens the room settings on the players' tab. */
async function openPlayerLimits(page: Page): Promise<void> {
  await openPanel(page, '部屋設定');
  await page.getByTestId('room-settings-tab-players').click();
  await expect(page.getByTestId('room-settings-play-limits')).toBeVisible();
}

/**
 * As the game master, turns limits on from the room settings, and passes the test by where the room
 * server lets the seat in at a version that does not keep the limits yet, which the part says.
 */
async function turnOn(page: Page, limits: readonly Limit[]): Promise<void> {
  await openPlayerLimits(page);
  test.skip(
    await page.getByTestId('room-settings-play-limits-server-behind').isVisible(),
    'The room server does not keep the limits a room puts on its players yet.'
  );
  for (const limit of limits) await page.getByTestId(`room-settings-play-limit-${limit}-on`).check();
  await closePanels(page);
}

/** As a player, waits for the limits to have reached the seat, which shows them on and not to be changed. */
async function seesOn(page: Page, limits: readonly Limit[]): Promise<void> {
  await openPlayerLimits(page);
  for (const limit of limits) {
    const box = page.getByTestId(`room-settings-play-limit-${limit}-on`);
    await expect(box).toBeChecked({ timeout: 15_000 });
    await expect(box).toBeDisabled();
  }
  await closePanels(page);
}

/**
 * As the game master, shows a piece to everyone from its menu, as one the master makes starts kept from
 * the players.
 */
async function showToEveryone(page: Page, identifier: string): Promise<void> {
  await settled(page, identifier);
  await rightClickPiece(page.locator(`game-character[data-object-id="${identifier}"]`));
  const menu = page.locator('context-menu');
  await (await revealMenuEntry(page, menu, '公開範囲', true)).hover();
  await menu.getByText('全員', { exact: true }).click();
  await pointerOff(page);
}

test.describe('the limits a game master puts on the players of a room', () => {
  let seats: Seat[] = [];

  test.afterEach(async () => {
    await leaveAll(...seats);
    seats = [];
  });

  test('a player kept to their own pieces only reads a piece of the game master’s, and cannot drag it', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    seats = [gm, pl];
    const room = uniqueName('自分のコマの卓');
    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);

    const before = await idsOf(gm.page, 'game-character');
    await createCharacter(gm.page);
    const made = await madeSince(gm.page, 'game-character', before);
    await showToEveryone(gm.page, made);
    await turnOn(gm.page, ['plOwnPiecesOnly']);
    await seesOn(pl.page, ['plOwnPiecesOnly']);

    const piece = pl.page.locator(`game-character[data-object-id="${made}"]`);
    await expect(piece).toHaveCount(1, { timeout: 15_000 });
    await settled(pl.page, made);

    await rightClickPiece(piece);
    const menu = pl.page.locator('context-menu');
    await expect(menu.getByText('詳細を表示', { exact: true })).toBeVisible({ timeout: 7000 });
    await expect(menu.getByText('表示と扱い', { exact: true })).toHaveCount(0);
    await expect(menu.getByText('バフ・演出', { exact: true })).toHaveCount(0);
    await pl.page.mouse.click(5, 400);
    await expect(menu).toHaveCount(0, { timeout: 5000 });
    await pointerOff(pl.page);

    const at = await boxesOf(pl.page, made);
    const from = await spotOnPiece(piece);
    await drag(pl.page, from, { x: from.x + 120, y: from.y + 80 });
    await pointerOff(pl.page);
    await holdsFor(async () => expect(await boxesOf(pl.page, made)).toEqual(at), 1500);
  });

  test('a player kept from the board and from making things is offered nothing to make, and reads the table settings only', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    seats = [gm, pl];
    const room = uniqueName('盤面の卓');
    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);

    await turnOn(gm.page, ['boardByMaster', 'plMakesNothing']);
    await seesOn(pl.page, ['boardByMaster', 'plMakesNothing']);

    const bare = await tableMenuSpot(pl.page);
    const layer = (await pl.page.locator('#app-table-layer').boundingBox())!;
    await rightClickAt(pl.page, { x: layer.x + bare.x, y: layer.y + bare.y });
    await holdsFor(
      async () => expect(pl.page.locator('context-menu').getByText('キャラクターを作成')).toHaveCount(0),
      1500
    );
    await pointerOff(pl.page);

    await openPanel(pl.page, 'テーブル設定');
    await expect(pl.page.locator('select[name="tableGridType"]')).toBeDisabled({ timeout: 10_000 });
    await closePanels(pl.page);

    const masters = await openTableContextMenu(gm.page);
    await expect(masters.getByText('キャラクターを作成')).toBeVisible();
  });
});
