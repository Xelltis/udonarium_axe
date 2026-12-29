import { Page } from '@playwright/test';

import { chatInput, closeFabMenu, closePanels, openChatSettingsMenuItem, openPanel, openSeatWidgets } from '../helpers';
import {
  chatTabText,
  createRoom,
  expect,
  joinRoom,
  leaveAll,
  openSeat,
  reloadLobby,
  say,
  Seat,
  test,
  uniqueName,
} from './room-server';

/** The pill of a chat tab, which a tab opened to chosen people has a mark in before its name. */
const tabPill = (page: Page, name: string) => page.locator('chat-window .chat-tab-pill', { hasText: name });

/** As the game master, brings out the clocks of progress while there are none, to make the first in, and puts the menu away. */
async function showClocks(page: Page): Promise<void> {
  await (await openSeatWidgets(page)).getByTestId('seat-widget-progressClocks').click();
  await closeFabMenu(page);
}

test.describe('what a game master keeps from seats of a room', () => {
  let seats: Seat[] = [];

  test.afterEach(async () => {
    await leaveAll(...seats);
    seats = [];
  });

  test('somebody had leave is told so and may not come back in, until the game master lets them', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    seats = [gm, pl];
    const room = uniqueName('退室の卓');
    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);

    await gm.page.getByRole('button', { name: 'PLさんさんの操作' }).click();
    await gm.page.locator('context-menu').getByText('退室させる', { exact: true }).click();
    const dialog = gm.page.getByTestId('expel-dialog');
    await dialog.getByRole('checkbox').check();
    await dialog.getByTestId('expel-confirm').click();

    /** How many times the player was told they were had leave, in the system tab. */
    const told = async () =>
      (await chatTabText(pl.page, 'システム')).split('GMが、あなたをこの部屋から退室させました').length - 1;
    await expect.poll(told, { timeout: 20_000 }).toBe(1);
    await expect(gm.page.getByRole('button', { name: 'PLさんさんの操作' })).toHaveCount(0, { timeout: 20_000 });

    await reloadLobby(pl.page);
    await pl.page.locator('lobby tr', { hasText: room }).getByRole('button', { name: '接続' }).click();
    await expect.poll(told, { timeout: 20_000 }).toBe(2);
    await expect(gm.page.getByRole('button', { name: 'PLさんさんの操作' })).toHaveCount(0);

    await openPanel(gm.page, '部屋設定');
    await gm.page.getByTestId('room-settings-tab-players').click();
    const kept = gm.page.getByTestId('room-barred-member').filter({ hasText: 'PLさん' });
    await expect(kept).toBeVisible({ timeout: 10_000 });
    await kept.getByTestId('room-barred-admit').click();
    await expect(kept).toHaveCount(0, { timeout: 10_000 });
    await closePanels(gm.page);

    await joinRoom(pl.page, room);
  });

  test('a tab opened to one player is read and written by them, and by no other player', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const chosen = await openSeat(browser, roomServer, 'アキラ');
    const other = await openSeat(browser, roomServer, 'ベル');
    seats = [gm, chosen, other];
    const room = uniqueName('密談の卓');
    await createRoom(gm.page, room);
    await joinRoom(chosen.page, room);
    await joinRoom(other.page, room);

    await openChatSettingsMenuItem(gm.page, 'タブ設定');
    const setting = gm.page.locator('chat-tab-setting');
    await setting.getByText('サブタブ', { exact: true }).first().click();
    await setting.locator('input[name="tab-name"]').fill('密談');
    await setting.getByTestId('chat-tab-readers-by-choice').check();
    await setting.getByTestId('chat-tab-reader').filter({ hasText: 'アキラ' }).getByRole('checkbox').check();
    await expect(tabPill(other.page, '密談')).toHaveCount(0, { timeout: 15_000 });
    await expect(tabPill(chosen.page, '密談')).toBeVisible({ timeout: 15_000 });

    await tabPill(chosen.page, '密談').dispatchEvent('click');
    const line = uniqueName('地下室の鍵を見つけた');
    await say(chosen.page, line);
    await expect.poll(() => chatTabText(gm.page, '密談'), { timeout: 15_000 }).toContain(line);
    await expect(tabPill(other.page, '密談')).toHaveCount(0);
  });

  test('a clock kept to the game master stands on no other seat until it is shown', async ({ browser, roomServer }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    seats = [gm, pl];
    const room = uniqueName('時計の卓');
    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);
    await closePanels(gm.page);

    await showClocks(gm.page);
    const clocks = gm.page.getByTestId('progress-clocks');
    const make = async (name: string) => {
      await clocks.getByTestId('progress-clock-new').locator('input').fill(name);
      await clocks.getByTestId('progress-clock-add').click();
    };
    await make('黒幕の計画');
    await clocks.getByTestId('progress-clock-master-only').last().check();
    await make('警備が来るまで');

    // The clocks stand on a seat once there is one to see. The one made last has reached the player by then,
    // and so would the one kept back have.
    const seen = pl.page.getByTestId('progress-clock');
    await expect(seen.filter({ hasText: '警備が来るまで' })).toBeVisible({ timeout: 15_000 });
    await expect(seen.filter({ hasText: '黒幕の計画' })).toHaveCount(0);

    await clocks.getByTestId('progress-clock-master-only').first().uncheck();
    await expect(seen.filter({ hasText: '黒幕の計画' })).toBeVisible({ timeout: 15_000 });
  });

  test('the back of a handout goes to whoever has the role, and to no other seat', async ({ browser, roomServer }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'ミナさん');
    const other = await openSeat(browser, roomServer, 'ノアさん');
    seats = [gm, pl, other];
    const secret = '被害者は、あなたの兄だった。';
    /** Whether the words came to the page from the server since it was last loaded. */
    const holds = (page: Page) => {
      const came = { secret: false };
      page.on('websocket', (socket) =>
        socket.on('framereceived', ({ payload }) => {
          if (Buffer.from(payload).includes(secret)) came.secret = true;
        })
      );
      return came;
    };
    const [heard, overheard] = [holds(pl.page), holds(other.page)];
    const room = uniqueName('封の卓');
    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);
    await joinRoom(other.page, room);

    await closePanels(gm.page);
    await openPanel(gm.page, 'ハンドアウト');
    await gm.page.getByTestId('handout-add').click();
    await gm.page.getByTestId('handout-name').fill('探偵');
    await gm.page.getByTestId('handout-front-words').fill('依頼を受けて島に来た。');
    await gm.page.getByTestId('handout-back-words').fill(secret);
    await gm.page.getByTestId('handout-back-words').blur();
    await gm.page.getByTestId('handout-seat').selectOption({ label: 'ミナさん' });
    await gm.page.getByTestId('handout-deal').click();

    await pl.page.getByTestId('handout-seal').click({ timeout: 15_000 });
    await expect(pl.page.getByTestId('handout-opened')).toContainText(secret);
    await closePanels(other.page);
    await openPanel(other.page, 'ハンドアウト');
    await expect(other.page.getByTestId('handout-other')).toContainText('依頼を受けて島に来た。');
    await expect(other.page.getByTestId('handout-seal')).toHaveCount(0);

    // Loaded again, the page has nothing of it left, and is given it by the game master, not by the server.
    await pl.page.reload();
    await expect(chatInput(pl.page)).toBeVisible({ timeout: 30_000 });
    await joinRoom(pl.page, room);
    await closePanels(pl.page);
    await openPanel(pl.page, 'ハンドアウト');
    await expect(pl.page.getByTestId('handout-mine')).toContainText(secret, { timeout: 30_000 });
    expect({ heard: heard.secret, overheard: overheard.secret }).toEqual({ heard: true, overheard: false });
  });

  test('a signal to stop reaches everybody at the table, and nobody is told who gave it', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'ミナさん');
    seats = [gm, pl];
    const room = uniqueName('合図の卓');
    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);

    await closePanels(gm.page);
    await openPanel(gm.page, '安全の合図');
    await gm.page.getByTestId('safety-on').check();
    await pl.page.getByTestId('safety-button').click({ timeout: 15_000 });
    await pl.page.getByTestId('safety-give-stop').click();
    const card = gm.page.locator('safety-card');
    await expect(card.getByTestId('safety-card')).toBeVisible({ timeout: 10_000 });
    await expect(card).not.toContainText('ミナさん');
    await expect(pl.page.getByTestId('safety-card')).toBeVisible();
    await gm.page.getByTestId('safety-resume').click();
    await expect(pl.page.getByTestId('safety-card')).toHaveCount(0, { timeout: 10_000 });
  });
});
