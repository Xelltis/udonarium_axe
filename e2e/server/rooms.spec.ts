import { Page } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';

import { chatInput, openChatSettingsMenuItem } from '../helpers';
import {
  chatTabText,
  createRoom,
  expect,
  expectInRoom,
  inviteLinkShown,
  joinRoom,
  leaveAll,
  loginFor,
  openLobby,
  openSeat,
  reloadLobby,
  roleShown,
  say,
  Seat,
  serverRole,
  test,
  unfoldInPeerMenu,
  uniqueName,
} from './room-server';

const named = (name: string) => `<data name="common"><data name="name">${name}</data><data name="size">1</data></data>`;

/** One of each of the things a table is played with, as a room save holds them, by the element that stands for one on the page. */
const THINGS: Readonly<Record<string, string>> = {
  card: `<card><data name="card">${named('札')}</data></card>`,
  'game-character': `<character><data name="character">${named('前回のコマ')}</data></character>`,
  'dice-symbol': `<dice-symbol><data name="dice-symbol">${named('ダイス')}</data></dice-symbol>`,
  'light-source': `<light-source><data name="light-source">${named('明かり')}</data></light-source>`,
  'text-note': `<text-note><data name="text-note">${named('覚え書き')}</data></text-note>`,
};
const ONE_OF_EACH = Object.fromEntries(Object.keys(THINGS).map((element) => [element, 1]));

/** How many of each kind of {@link THINGS} stand on the seat's page. */
const thingsOn = (seat: Seat) =>
  seat.page.evaluate(
    (elements) => Object.fromEntries(elements.map((one) => [one, document.querySelectorAll(one).length])),
    Object.keys(THINGS)
  );

/** A room save holding one square table of the given cells, named as a prepared one is, and what is to stand on it. */
function roomZip(width: number, height: number, things: string): string {
  const xml =
    '<room>' +
    `<game-table name="準備した卓" width="${width}" height="${height}" gridSize="50" gridType="0" ` +
    'imageIdentifier="" backgroundImageIdentifier="" selected="true"></game-table>' +
    `${things}</room>`;
  return Buffer.from(zipSync({ 'data.xml': strToU8(xml) })).toString('base64');
}

/** Reads a room save in on the page by dropping it on the table, and waits until its table is in view. */
async function readRoomIn(seat: Seat, width: number, height: number, things: object = {}): Promise<void> {
  await seat.page.evaluate(
    (zip) => {
      const bytes = Uint8Array.from(atob(zip), (char) => char.charCodeAt(0));
      const carried = new DataTransfer();
      carried.items.add(new File([bytes], 'room.zip', { type: 'application/zip' }));
      const drop = { bubbles: true, cancelable: true, clientX: 400, clientY: 400, dataTransfer: carried };
      document.body.dispatchEvent(new DragEvent('drop', drop));
    },
    roomZip(width, height, Object.values(things).join(''))
  );
  await expect.poll(() => boardOf(seat), { timeout: 20_000 }).toEqual({ widthPx: width * 50, depthPx: height * 50 });
}

/** The size of the table the page draws, in pixels. */
const boardOf = (seat: Seat) => seat.page.evaluate(() => window.__axeTable.sceneBoard());

/**
 * Has each of two seats say a line the other hears, the first and then the second, so that whatever
 * either sent before, and what the first sent on hearing it, is through to the other.
 */
async function talkThrough(first: Seat, second: Seat): Promise<void> {
  for (const [speaker, hearer] of [
    [first, second],
    [second, first],
  ]) {
    const line = uniqueName(`${speaker.name}から`);
    await say(speaker.page, line);
    await expect(hearer.page.locator('chat-window').first()).toContainText(line, { timeout: 20_000 });
  }
}

/** Presses the lobby's button for a room, and leaves what it asks unanswered. */
async function askToJoin(page: Page, name: string): Promise<void> {
  await reloadLobby(page);
  await page.locator('lobby tr', { hasText: name }).getByRole('button', { name: '接続' }).click();
}

/** Has the GM take the room down from inside it, and waits until every seat given heard. */
async function deleteRoomFromInside(gm: Seat, ...seats: Seat[]): Promise<void> {
  await unfoldInPeerMenu(gm.page, 'settings');
  await gm.page.getByTestId('peer-menu-delete-room').click();
  await gm.page.getByRole('button', { name: '削除する' }).click();
  for (const seat of [gm, ...seats]) {
    await expect
      .poll(() => chatTabText(seat.page, 'システム'), { timeout: 15_000 })
      .toContain('部屋のGMか、部屋のサーバーの運営者が部屋を削除しました');
  }
}

/** The role picker the GM's peer menu shows for the peer of this name. */
const rolePickerFor = (page: Page, name: string) =>
  page.getByTestId('peer-menu-row').filter({ hasText: name }).locator('select');

test.describe('rooms and roles on the room server', () => {
  test('a logged-in user becomes GM of the room they make, and the server decides the PL and guest roles too', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    const guest = await openSeat(browser, roomServer, '見学さん', null);
    const room = uniqueName('役割の卓');

    await openLobby(guest.page);
    await expect(guest.page.locator('lobby').getByTestId('server-account-login')).toBeVisible();
    await expect(guest.page.getByTestId('lobby-create-room')).toContainText('ログインして');

    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);
    await joinRoom(guest.page, room);

    expect(await serverRole(gm.page)).toBe('GM');
    expect(await serverRole(pl.page)).toBe('PL');
    expect(await serverRole(guest.page)).toBe('見学');
    await leaveAll(gm, pl, guest);
  });

  test('the GM can change a participant’s role, but cannot make someone who is not logged in a PL', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    const guest = await openSeat(browser, roomServer, '見学さん', null);
    const room = uniqueName('ロールの卓');
    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);
    await joinRoom(guest.page, room);

    await rolePickerFor(gm.page, 'PLさん').selectOption({ label: '見学' });
    await expect(roleShown(pl.page)).toHaveText('見学', { timeout: 10_000 });
    await rolePickerFor(gm.page, 'PLさん').selectOption({ label: 'PL' });
    await expect(roleShown(pl.page)).toHaveText('PL', { timeout: 10_000 });

    await rolePickerFor(gm.page, 'プレイヤー').selectOption({ label: 'PL' });
    await expect.poll(() => chatTabText(gm.page, 'システム'), { timeout: 10_000 }).toContain('ログインしていないため');
    expect(await serverRole(guest.page)).toBe('見学');
    await leaveAll(gm, pl, guest);
  });

  test('a player logged in steps out to watch, still watches on coming in again, and comes back', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    const room = uniqueName('見学の卓');
    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);
    expect(await serverRole(pl.page)).toBe('PL');

    await unfoldInPeerMenu(pl.page, 'edit-self');
    await pl.page.getByTestId('peer-menu-watch').click();
    await expect(roleShown(pl.page)).toHaveText('見学', { timeout: 10_000 });
    await expect(rolePickerFor(gm.page, 'PLさん')).toHaveValue(/guest/, { timeout: 10_000 });

    await pl.page.reload();
    await expect(chatInput(pl.page)).toBeVisible({ timeout: 30_000 });
    await joinRoom(pl.page, room);
    await expect(roleShown(pl.page)).toHaveText('見学', { timeout: 20_000 });

    await unfoldInPeerMenu(pl.page, 'edit-self');
    await pl.page.getByTestId('peer-menu-kept-role').click();
    await expect(roleShown(pl.page)).toHaveText('PL', { timeout: 10_000 });
    await expect(rolePickerFor(gm.page, 'PLさん')).toHaveValue(/pl/, { timeout: 10_000 });
    await leaveAll(gm, pl);
  });

  test('someone who joins by the GM’s invite link for a GM becomes a GM', async ({ browser, roomServer }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const room = uniqueName('招待の卓');
    await createRoom(gm.page, room);

    const link = await inviteLinkShown(gm.page);
    const playerLink = await link.inputValue();
    await gm.page.getByTestId('peer-menu-invite-role-gm').click();
    // Until the server signs the GM's invitation, the link carries none at all, which lets anybody in
    // as a player; so the link is waited for with an invitation in it, and not the player's.
    const signedForGm = async () => {
      const value = await link.inputValue();
      return value !== playerLink && /[?&]i=/.test(value);
    };
    await expect.poll(signedForGm, { timeout: 10_000 }).toBe(true);
    const invitation = (await link.inputValue()).replace(/^https?:\/\/[^/]+\//, `${roomServer.appUrl}/`);

    const coGm = await openSeat(browser, roomServer, '副GMさん', loginFor(roomServer, '副GMさん'), invitation);
    await expectInRoom(coGm.page, room);

    await expect(roleShown(coGm.page)).toHaveText('GM', { timeout: 10_000 });
    await leaveAll(gm, coGm);
  });

  test('someone not logged in who opens a room’s link is asked to log in or to watch, and may log in from inside', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const room = uniqueName('聞く卓');
    await createRoom(gm.page, room);
    const link = await inviteLinkShown(gm.page);
    const invitation = (await link.inputValue()).replace(/^https?:\/\/[^/]+\//, `${roomServer.appUrl}/`);

    const guest = await openSeat(browser, roomServer, '見学さん', null, invitation);
    await expect(guest.page.getByTestId('invite-join')).toContainText('PL・GMとして入るには', { timeout: 30_000 });
    await expect(guest.page.getByTestId('invite-join-login')).toBeVisible();
    await guest.page.getByTestId('invite-join-watch').click();

    await expectInRoom(guest.page, room);
    expect(await serverRole(guest.page)).toBe('見学');
    await expect(guest.page.getByTestId('peer-menu-login').getByTestId('server-account-login')).toBeVisible();
    await leaveAll(gm, guest);
  });

  test('a login run out on the server is turned away with a reason', async ({ browser, roomServer }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const room = uniqueName('遅刻の卓');
    await createRoom(gm.page, room);
    // The client takes the token as fresh, but the server has seen it run out, and the made-up
    // refresh token gets no new one.
    const late = { ...loginFor(roomServer, '遅刻さん', -60), expiresAt: Date.now() + 900_000 };
    const seat = await openSeat(browser, roomServer, '遅刻さん', late);

    await reloadLobby(seat.page);
    await seat.page.locator('lobby tr', { hasText: room }).getByRole('button', { name: '接続' }).click();

    await expect
      .poll(() => chatTabText(seat.page, 'システム'), { timeout: 20_000 })
      .toContain('ログインの期限が切れた');
    await leaveAll(gm, seat);
  });
});

test.describe('joining a room', () => {
  /**
   * A page sets out its sample pieces, the tutorial and two chat tabs of its own before it is in any
   * room. A game master who took the pieces, the tutorial and a tab away before making the room
   * leaves the server no record of them, and a player and a guest joining from the lobby, their own
   * still out, bring none of them in: every seat ends with the game master's table and tabs, the
   * joining seats on the room's main tab.
   */
  test('keeps the sample pieces, the tutorial and the first tabs of a joining page out of the room, for a player and a guest alike', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    const guest = await openSeat(browser, roomServer, '見学さん', null);
    const room = uniqueName('見本の卓');
    const things = (page: Page) =>
      page.evaluate(() =>
        [...document.querySelectorAll('[data-object-id]')]
          .filter((element) => element.closest('peer-cursor, app-peer-cursor') === null)
          .map((element) => element.getAttribute('data-object-id')!)
          .sort()
      );
    const tabs = (page: Page) => page.locator('chat-window .chat-tab-pill').allInnerTexts();
    const samplePieces = (page: Page) => page.locator('[data-object-id^="testCharacter_"]');

    await expect(samplePieces(gm.page)).not.toHaveCount(0, { timeout: 20_000 });
    await gm.page.evaluate(() => window.__axeTable.clearToBlankTable());
    await expect(samplePieces(gm.page)).toHaveCount(0);
    await openChatSettingsMenuItem(gm.page, 'タブ設定');
    await gm.page.locator('chat-tab-setting li[role="option"]').filter({ hasText: 'サブタブ' }).click();
    await gm.page.locator('chat-tab-setting input[name="allow-delete-tab"]').check();
    await gm.page
      .locator('chat-tab-setting')
      .getByRole('button', { name: /タブ削除/ })
      .click();
    await expect(gm.page.locator('chat-window .chat-tab-pill', { hasText: 'サブタブ' })).toHaveCount(0);
    const table = await things(gm.page);
    const tabsOfRoom = await tabs(gm.page);

    await createRoom(gm.page, room);
    for (const seat of [pl, guest]) {
      await expect(samplePieces(seat.page)).not.toHaveCount(0);
      await expect(seat.page.locator('chat-window .chat-tab-pill', { hasText: 'サブタブ' })).toHaveCount(1);
    }
    await joinRoom(pl.page, room);
    await joinRoom(guest.page, room);

    for (const seat of [pl, guest]) {
      await expect
        .poll(
          () =>
            seat.page
              .locator('chat-window input[name^="chat-tab"]:checked')
              .first()
              .evaluate((input) => input.parentElement!.textContent!.trim()),
          { timeout: 20_000 }
        )
        .toBe('メインタブ');
    }
    await say(pl.page, '入りました');
    for (const seat of [gm, guest]) {
      await expect(seat.page.locator('chat-window').first()).toContainText('入りました', { timeout: 20_000 });
    }
    for (const seat of [gm, pl, guest]) {
      await expect.poll(() => things(seat.page), { timeout: 10_000 }).toEqual(table);
      await expect.poll(() => tabs(seat.page)).toEqual(tabsOfRoom);
      await expect(samplePieces(seat.page)).toHaveCount(0);
    }
    await leaveAll(gm, pl, guest);
  });
});

test.describe('joining a room whose table was read from a save', () => {
  /**
   * The GM reads a prepared room in before making the room, which takes the first table of the GM's
   * page away before the room server knows of it. A player's page has a first table of its own, in
   * view: coming in, the player sees the GM's table, and the GM's view stays on it.
   */
  test('a player sees the table the GM read in, and the first table of the player’s page stays out of the room', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    const room = uniqueName('読んだ卓');
    await readRoomIn(gm, 12, 9);

    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);
    await expect.poll(() => boardOf(pl), { timeout: 20_000 }).toEqual({ widthPx: 600, depthPx: 450 });
    await talkThrough(pl, gm);

    for (const seat of [gm, pl]) await expect.poll(() => boardOf(seat)).toEqual({ widthPx: 600, depthPx: 450 });
    expect(await gm.page.evaluate(() => window.__axeTable.aliasOf('gameTable'))).toBeNull();
    await leaveAll(gm, pl);
  });

  test('a player who opens the invite link sees the table the GM read in, and nothing of what the page set out', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const room = uniqueName('招待で読んだ卓');
    await readRoomIn(gm, 12, 9);
    await createRoom(gm.page, room);
    const link = await (await inviteLinkShown(gm.page)).inputValue();
    const invitation = link.replace(/^https?:\/\/[^/]+\//, `${roomServer.appUrl}/`);

    const pl = await openSeat(browser, roomServer, 'PLさん', loginFor(roomServer, 'PLさん'), invitation);
    await expectInRoom(pl.page, room);
    await expect.poll(() => boardOf(pl), { timeout: 20_000 }).toEqual({ widthPx: 600, depthPx: 450 });
    await talkThrough(pl, gm);

    for (const seat of [gm, pl]) {
      await expect.poll(() => boardOf(seat)).toEqual({ widthPx: 600, depthPx: 450 });
      expect(await seat.page.evaluate(() => window.__axeTable.aliasOf('gameTable'))).toBeNull();
    }
    await leaveAll(gm, pl);
  });

  /**
   * The table everybody played on last time, opened on a player's page as on the GM's, is not the
   * player's to bring: each thing on it would stand in the room twice, whatever its kind.
   */
  test('a player whose page holds the very table the GM read in comes in without it, but for what they pick of it', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const room = uniqueName('前回の続き');
    await readRoomIn(gm, 12, 9, THINGS);
    await createRoom(gm.page, room);
    await expect.poll(() => thingsOn(gm)).toEqual(ONE_OF_EACH);

    const pl = await openSeat(browser, roomServer, 'PLさん');
    await readRoomIn(pl, 12, 9, THINGS);
    await askToJoin(pl.page, room);
    await pl.page.getByTestId('table-entry-go').click();
    await expectInRoom(pl.page, room);
    await talkThrough(pl, gm);
    for (const seat of [gm, pl]) await expect.poll(() => thingsOn(seat), { timeout: 20_000 }).toEqual(ONE_OF_EACH);

    const other = await openSeat(browser, roomServer, '持ち込む人');
    await readRoomIn(other, 12, 9, THINGS);
    await askToJoin(other.page, room);
    await other.page.getByTestId('table-entry-pick').check();
    await other.page.getByTestId('tick-group-card').getByRole('checkbox').first().check();
    await other.page.getByTestId('table-entry-go').click();
    await expectInRoom(other.page, room);
    for (const seat of [gm, other]) {
      await expect.poll(() => thingsOn(seat), { timeout: 20_000 }).toEqual({ ...ONE_OF_EACH, card: 2 });
    }
    await leaveAll(gm, pl, other);
  });

  test('what a closed room left on a page stays out of the next room the page goes into', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    const [last, next] = [uniqueName('前の部屋'), uniqueName('次の部屋')];
    await readRoomIn(gm, 12, 9, THINGS);
    await createRoom(gm.page, last);
    await joinRoom(pl.page, last);
    await expect.poll(() => thingsOn(pl), { timeout: 20_000 }).toEqual(ONE_OF_EACH);

    const other = await openSeat(browser, roomServer, '次のGM');
    await readRoomIn(other, 12, 9, THINGS);
    await createRoom(other.page, next);
    await deleteRoomFromInside(gm, pl);
    await expect.poll(() => thingsOn(pl)).toEqual(ONE_OF_EACH);

    await joinRoom(pl.page, next);
    // The notices' tab, read above, has nowhere to write.
    await chatTabText(pl.page, 'メイン');
    await talkThrough(pl, other);
    for (const seat of [other, pl]) await expect.poll(() => thingsOn(seat), { timeout: 20_000 }).toEqual(ONE_OF_EACH);
    await leaveAll(gm, pl, other);
  });

  /**
   * A player who has read in tables of their own, choosing a table more often than the GM did, adds them
   * to the room on coming in; the room's choice of table stays the GM's for everyone. Each table read in is of a width
   * the one before is not, so each read is seen through before the next and before the player joins.
   */
  test('a player whose page chose its own tables more often than the GM still sees the GM’s table, as the GM does', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    const room = uniqueName('選んだ卓');
    await readRoomIn(gm, 12, 9);
    for (const width of [10, 11, 10]) await readRoomIn(pl, width, 8);

    await createRoom(gm.page, room);
    await askToJoin(pl.page, room);
    await pl.page.getByTestId('table-entry-pick').check();
    await pl.page.getByTestId('tick-group-table').getByRole('checkbox').first().check();
    await pl.page.getByTestId('table-entry-go').click();
    await expectInRoom(pl.page, room);
    await expect.poll(() => boardOf(pl), { timeout: 20_000 }).toEqual({ widthPx: 600, depthPx: 450 });
    await talkThrough(pl, gm);

    for (const seat of [gm, pl]) await expect.poll(() => boardOf(seat)).toEqual({ widthPx: 600, depthPx: 450 });
    await leaveAll(gm, pl);
  });
});

test.describe('deleting a room', () => {
  test('when the GM deletes the room from inside it, everyone goes back to waiting and the reason shows', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    const room = uniqueName('中から削除');
    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);
    await unfoldInPeerMenu(pl.page, 'settings');
    await expect(pl.page.getByTestId('peer-menu-delete-room')).toHaveCount(0);

    await deleteRoomFromInside(gm, pl);
    await reloadLobby(pl.page);
    await expect(pl.page.locator('lobby tr', { hasText: room })).toHaveCount(0);
    await leaveAll(gm, pl);
  });

  test('the lobby list shows a delete button only on rooms one is GM of, and pressing it takes the room off the list', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    const room = uniqueName('一覧から削除');
    await createRoom(gm.page, room);
    // Back to waiting, outside the room, where the list is shown.
    await gm.page.reload();
    await expect(chatInput(gm.page)).toBeVisible({ timeout: 30_000 });

    await reloadLobby(gm.page);
    await reloadLobby(pl.page);
    const row = gm.page.locator('lobby tr', { hasText: room });
    await expect(row.getByTestId('lobby-delete-room')).toHaveCount(1);
    await expect(pl.page.locator('lobby tr', { hasText: room }).getByTestId('lobby-delete-room')).toHaveCount(0);

    await row.getByTestId('lobby-delete-room').click();
    await gm.page.getByRole('button', { name: '削除する' }).click();

    await expect(gm.page.getByTestId('lobby-deletion-notice')).toHaveText('部屋を削除しました');
    await expect(gm.page.locator('lobby tr', { hasText: room })).toHaveCount(0);
    await leaveAll(gm, pl);
  });
});
