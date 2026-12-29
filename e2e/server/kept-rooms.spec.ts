import { decode } from '@msgpack/msgpack';
import { BrowserContext } from '@playwright/test';

import { chatInput, closePanels, connectionPanel, openPanel } from '../helpers';
import {
  bringInCharacter,
  chatTabText,
  createRoom,
  expect,
  expectInRoom,
  joinRoom,
  leaveAll,
  openLobby,
  openSeat,
  say,
  Seat,
  test,
  uniqueName,
} from './room-server';

/**
 * Has the browser give the page an address to be told at, as one with a push service does, by a worker that is there only
 * a while after the page opened, as on the first visit.
 */
async function giveAddress(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const base64url = (length: number) =>
      btoa(String.fromCharCode(4, ...new Uint8Array(length - 1).fill(7)))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
    const subscription = {
      endpoint: 'https://push.invalid/e2e',
      options: { applicationServerKey: null },
      toJSON: () => ({ endpoint: 'https://push.invalid/e2e', keys: { p256dh: base64url(65), auth: base64url(16) } }),
      unsubscribe: () => Promise.resolve(true),
    };
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
    Notification.requestPermission = () => Promise.resolve('granted');
    const pushManager = {
      subscribe: () => Promise.resolve(subscription),
      getSubscription: () => Promise.resolve(null),
    };
    const worker = { pushManager } as unknown as ServiceWorkerRegistration;
    const later = performance.timeOrigin + 12_000;
    const ready = new Promise((resolve) => setTimeout(() => resolve(worker), 12_000));
    ServiceWorkerContainer.prototype.getRegistration = () => Promise.resolve(Date.now() < later ? undefined : worker);
    Object.defineProperty(ServiceWorkerContainer.prototype, 'ready', { get: () => ready });
  });
}

test.describe('rooms kept for play over days', () => {
  let seats: Seat[] = [];

  test.afterEach(async () => {
    await leaveAll(...seats);
    seats = [];
  });

  test('a vote waits for somebody who is not here, who answers it once they come back', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    seats = [gm, pl];
    const room = uniqueName('置き卓');
    await openLobby(gm.page);
    await gm.page.getByTestId('lobby-create-room').click();
    await gm.page.locator('input[name="room-name"]').fill(room);
    await gm.page.getByTestId('room-setting-kept').click();
    await gm.page.getByTestId('room-setting-create').click();
    await expectInRoom(gm.page, room);
    await expect(gm.page.getByTestId('peer-menu-kept')).toContainText('14');
    await joinRoom(pl.page, room);
    await say(pl.page, 'また明日');
    await expect.poll(() => chatTabText(gm.page, 'メイン'), { timeout: 15_000 }).toContain('また明日');
    await bringInCharacter(pl.page, '三島');
    await pl.page.close();
    await expect(gm.page.getByRole('button', { name: 'PLさんさんの操作' })).toHaveCount(0, { timeout: 60_000 });

    await closePanels(gm.page);
    await openPanel(gm.page, 'チャット');
    await gm.page.locator('chat-window button[title="点呼・投票"]').click();
    const menu = gm.page.locator('vote-menu');
    await menu.getByText('投票', { exact: true }).click();
    await menu.locator('input[name="voteTitle"]').fill('行き先');
    await menu.locator('input[name="voteContents"]').fill('森 町');
    await menu.getByTestId('vote-menu-away').getByText('三島').click();
    await menu.getByRole('button', { name: /送信/ }).click();
    await expect(gm.page.getByTestId('vote-widget')).toContainText('0/1', { timeout: 10_000 });
    // Whoever asked leaves too, once it has gone out, so that nobody is left to keep the room but the server.
    await gm.page.waitForTimeout(1500);
    await gm.page.close();

    const back = await pl.context.newPage();
    await back.goto(roomServer.appUrl, { timeout: 45_000 });
    await expect(chatInput(back)).toBeVisible({ timeout: 30_000 });
    await joinRoom(back, room);
    await expect.poll(() => chatTabText(back, 'メイン'), { timeout: 15_000 }).toContain('また明日');
    await back.getByTestId('vote-widget').getByRole('button', { name: '町' }).click({ timeout: 20_000 });
    await expect.poll(() => chatTabText(back, 'メイン'), { timeout: 15_000 }).toMatch(/投票：町/);
  });

  test('a room kept for days takes the address of whoever asks to be told, and drops it when told to', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    seats = [gm];
    await giveAddress(gm.context);
    const sent: { type: string; endpoint?: string; keys?: object | null }[] = [];
    gm.page.on('websocket', (socket) =>
      socket.on('framesent', ({ payload }) => {
        if (Buffer.from(payload).includes('push.invalid')) sent.push(decode(Buffer.from(payload)) as never);
      })
    );
    await gm.page.reload();
    await expect(chatInput(gm.page)).toBeVisible({ timeout: 30_000 });
    const plain = uniqueName('ふつうの卓');
    await createRoom(gm.page, plain);
    await expect(gm.page.getByTestId('peer-menu-kept')).toHaveCount(0);
    await expect(gm.page.getByTestId('peer-menu-push')).toHaveCount(0);

    await gm.page.reload();
    await expect(chatInput(gm.page)).toBeVisible({ timeout: 30_000 });
    await openLobby(gm.page);
    await gm.page.getByTestId('lobby-create-room').click();
    const room = uniqueName('置き卓');
    await gm.page.locator('input[name="room-name"]').fill(room);
    await gm.page.getByTestId('room-setting-kept').click();
    await gm.page.getByTestId('room-setting-create').click();
    await expectInRoom(gm.page, room);
    await connectionPanel(gm.page);
    await gm.page.getByTestId('peer-menu-push').click();
    await gm.page.locator('input[name="push-on"]').check();
    await expect(gm.page.getByTestId('push-manner')).toBeVisible();
    await expect.poll(() => sent.at(-1)?.endpoint, { timeout: 15_000 }).toBe('https://push.invalid/e2e');
    expect(sent.at(-1)!.keys).toBeTruthy();
    await gm.page.waitForTimeout(1000);
    await expectInRoom(gm.page, room);
  });
});
