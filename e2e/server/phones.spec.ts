import { Browser, Page } from '@playwright/test';

import { connectionPanel, openPanel } from '../helpers';
import {
  bringInCharacter,
  createRoom,
  expect,
  joinRoom,
  leaveAll,
  openSeat,
  Seat,
  test,
  uniqueName,
} from './room-server';

/** Opens what a code says on a phone, which is not logged in and has never been here. */
async function openPhone(browser: Browser, address: string): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'ja-JP',
  });
  const page = await context.newPage();
  await page.goto(address, { timeout: 45_000 });
  return page;
}

/** What the code on the screen says, once it is shown. */
async function shownCode(page: Page): Promise<string> {
  const code = page.getByTestId('handheld-copy');
  await expect(code).toBeVisible({ timeout: 10_000 });
  return (await code.getAttribute('data-link'))!;
}

/** Puts the dialog of the codes away. */
async function closeDialog(page: Page): Promise<void> {
  await page
    .locator('modal')
    .getByRole('button', { name: /閉じる/ })
    .first()
    .click();
}

/** The numbers the inventory shows of a piece. */
function numbersOf(page: Page, name: string): Promise<string[]> {
  return page.locator('game-object-inventory').evaluate((panel, name) => {
    const rows = [...panel.querySelectorAll('*')].filter(
      (one) => one.textContent?.includes(name) && one.querySelector('input')
    );
    return [...(rows.at(-1)?.querySelectorAll('input') ?? [])].map((input) => input.value);
  }, name);
}

test.describe('phones at a table of the room server', () => {
  let seats: Seat[] = [];
  let phones: Page[] = [];

  test.afterEach(async () => {
    await leaveAll(...seats);
    await Promise.all(phones.map((phone) => phone.context().close()));
    seats = [];
    phones = [];
  });

  test('a phone reads the code a player shows and is their hand, as nobody new, until it is put away', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    const pl = await openSeat(browser, roomServer, 'PLさん');
    seats = [gm, pl];
    const room = uniqueName('手元の卓');
    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);
    await bringInCharacter(pl.page, '三島');

    await connectionPanel(pl.page);
    await pl.page.getByTestId('handheld-codes').click();
    await pl.page.getByTestId('handheld-show').click();
    const address = await shownCode(pl.page);
    const phone = await openPhone(browser, address);
    phones = [phone];
    await expect(phone.getByTestId('handheld-piece')).toHaveText('三島', { timeout: 60_000 });
    await expect(pl.page.getByTestId('handheld-read')).toBeVisible({ timeout: 10_000 });

    const hp = phone.getByTestId('handheld-now').first();
    await phone.getByTestId('handheld-less').first().tap();
    await expect(hp).toHaveText('10');
    await phone.getByTestId('handheld-page-palette').tap();
    await phone.getByText('目星').first().tap();
    await expect(gm.page.locator('chat-window').getByText('目星').first()).toBeVisible({ timeout: 15_000 });

    // The phone is no one new: the room still counts two, and whoever else reads the code stays outside.
    const listed = await fetch(`${roomServer.apiUrl}/v1/rooms`, { headers: { Origin: roomServer.appUrl } });
    const { rooms } = (await listed.json()) as { rooms: { name: string; members: number }[] };
    expect(rooms.find(({ name }) => name === room)?.members).toBe(2);
    await expect(gm.page.getByRole('button', { name: 'PLさんさんの操作' })).toHaveCount(1);
    const other = await openPhone(browser, address);
    phones.push(other);
    await expect(other.getByTestId('handheld-away')).toBeVisible({ timeout: 60_000 });

    // It comes back as itself after it is loaded again.
    await phone.reload();
    await phone.getByTestId('handheld-page-pieces').tap({ timeout: 60_000 });
    await expect(hp).toHaveText('10', { timeout: 60_000 });

    await closeDialog(pl.page);
    await pl.page.getByTestId('handheld-codes').click();
    await pl.page.getByTestId('handheld-put-down').click();
    await expect(phone.getByTestId('handheld-away')).toBeVisible({ timeout: 15_000 });
  });

  test('a seat dealt to a phone plays without a login, and comes back to the same seat', async ({
    browser,
    roomServer,
  }) => {
    const gm = await openSeat(browser, roomServer, 'GMさん');
    seats = [gm];
    const room = uniqueName('配った席の卓');
    await createRoom(gm.page, room);
    await bringInCharacter(gm.page, '野上');

    await connectionPanel(gm.page);
    await gm.page.getByTestId('handheld-codes').click();
    await gm.page.getByTestId('handheld-deal-tab').click();
    await gm.page.getByTestId('handheld-deal-name').fill('ノア');
    await gm.page.getByTestId('handheld-deal-piece').filter({ hasText: '野上' }).locator('input').check();
    await gm.page.getByTestId('handheld-deal').click();
    const phone = await openPhone(browser, await shownCode(gm.page));
    phones = [phone];
    await expect(phone.getByTestId('handheld-piece')).toHaveText('野上', { timeout: 60_000 });
    await expect(gm.page.getByRole('button', { name: 'ノアさんの操作' })).toHaveCount(1, { timeout: 20_000 });
    await closeDialog(gm.page);

    await openPanel(gm.page, 'インベントリ');
    await phone.getByTestId('handheld-less').first().tap();
    await expect.poll(() => numbersOf(gm.page, '野上'), { timeout: 10_000 }).toContain('10');
    await phone.reload();
    await expect(phone.getByTestId('handheld-piece')).toHaveText('野上', { timeout: 60_000 });
    await expect(phone.getByTestId('handheld-now').first()).toHaveText('10');
    await connectionPanel(gm.page);
    await expect(gm.page.getByRole('button', { name: 'ノアさんの操作' })).toHaveCount(1);
  });
});
