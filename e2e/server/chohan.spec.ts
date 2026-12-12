import { Locator, Page } from '@playwright/test';

import { openPanel } from '../helpers';
import { createRoom, expect, joinRoom, leaveAll, openSeat, Seat, test, uniqueName } from './room-server';

// The chō-han table played by a GM, a player and a guest in one room on the room server: what each
// does reaches the others through the server, and the guest only watches.

/** Opens the chō-han panel on this page from the menu. */
async function chohanPanel(page: Page): Promise<Locator> {
  await openPanel(page, 'ミニゲーム');
  const panel = page.getByTestId('chohan-panel');
  await expect(panel).toBeVisible();
  return panel;
}

/** Puts in the number of points or of the item to bet, as typed: a filled number field never reaches its model. */
async function typeAmount(panel: Locator, amount: number): Promise<void> {
  const field = panel.getByTestId('chohan-amount');
  await field.click();
  await field.press('ControlOrMeta+a');
  await field.pressSequentially(String(amount));
}

/** Chooses, as what to bet, the first item of a character whose option begins with that item's name. */
async function chooseItem(panel: Locator, character: string, item: string): Promise<void> {
  const select = panel.getByTestId('chohan-stake');
  const index = await select.evaluate(
    (element: HTMLSelectElement, [name, label]) =>
      [...element.options].findIndex(
        (option) =>
          (option.parentElement as HTMLOptGroupElement | null)?.label === name && option.text.startsWith(`${label}（`)
      ),
    [character, item] as const
  );
  expect(index).toBeGreaterThan(0);
  await select.selectOption({ index });
}

/** The number a figure on the panel shows, its separators and anything after it in brackets left out. */
async function figureOf(locator: Locator): Promise<number> {
  const text = (await locator.innerText()).replace(/[（(].*$/s, '').replace(/[^\d-]/g, '');
  return Number(text);
}

/** How many lines the chat has shown on this page. */
function chatLines(page: Page): Promise<number> {
  return page.locator('chat-window').first().getByTestId('chat-message-text').count();
}

test.describe('chō-han on the room server', () => {
  let gm: Seat;
  let pl: Seat;
  let guest: Seat;
  let seats: Seat[];

  test.beforeEach(async ({ browser, roomServer }) => {
    gm = await openSeat(browser, roomServer, 'GMさん');
    pl = await openSeat(browser, roomServer, 'PLさん');
    guest = await openSeat(browser, roomServer, '見学さん', null);
    seats = [gm, pl, guest];
    const room = uniqueName('丁半の卓');
    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);
    await joinRoom(guest.page, room);
  });

  test.afterEach(async () => {
    await leaveAll(...seats);
  });

  test('a round goes round every seat: the bets, the throw shown alike, the points and the character’s value paid', async () => {
    const [gmPanel, plPanel, guestPanel] = [
      await chohanPanel(gm.page),
      await chohanPanel(pl.page),
      await chohanPanel(guest.page),
    ];
    const linesBefore = await Promise.all(seats.map((seat) => chatLines(seat.page)));
    await expect(guestPanel.getByTestId('chohan-watch-only')).toBeVisible();
    await expect(guestPanel.getByTestId('chohan-shake')).toHaveCount(0);

    await plPanel.getByTestId('chohan-shake').click();
    await expect(gmPanel.getByTestId('chohan-bet-form')).toBeVisible({ timeout: 15_000 });
    await expect(guestPanel.getByTestId('chohan-bets')).toBeVisible({ timeout: 15_000 });
    await expect(guestPanel.getByTestId('chohan-bet-form')).toHaveCount(0);
    await expect(guestPanel.getByTestId('chohan-call')).toHaveCount(0);

    await plPanel.getByTestId('chohan-side-cho').click();
    await typeAmount(plPanel, 100);
    await plPanel.getByTestId('chohan-bet').click();
    await expect(plPanel.getByTestId('chohan-bet-row-mine')).toBeVisible();

    await gmPanel.getByTestId('chohan-side-han').click();
    await chooseItem(gmPanel, 'キャラクターA', 'HP');
    await typeAmount(gmPanel, 1);
    await gmPanel.getByTestId('chohan-bet').click();
    const check = gmPanel.getByTestId('chohan-stake-check');
    await expect(check).toBeVisible();
    await expect(gmPanel.getByTestId('chohan-bet-row-mine')).toHaveCount(0);
    const held = await figureOf(check.getByTestId('chohan-check-now'));
    const ifWon = await figureOf(check.getByTestId('chohan-check-win'));
    const ifLost = await figureOf(check.getByTestId('chohan-check-lose'));
    expect(ifLost).toBe(held - 1);
    await check.getByTestId('chohan-check-ok').click();
    await expect(gmPanel.getByTestId('chohan-bet-row-mine')).toBeVisible();

    for (const panel of [gmPanel, plPanel, guestPanel])
      await expect(panel.getByTestId('chohan-bets').locator('li')).toHaveCount(2, { timeout: 15_000 });

    await plPanel.getByTestId('chohan-call').click();

    const calls: string[] = [];
    for (const panel of [gmPanel, plPanel, guestPanel]) {
      const called = panel.getByTestId('chohan-called');
      await expect(called).toBeVisible({ timeout: 15_000 });
      calls.push((await called.locator('p').first().innerText()).trim());
    }
    expect(new Set(calls).size).toBe(1);
    const cameUp = calls[0].endsWith('丁') ? 'cho' : 'han';

    await expect(plPanel.getByTestId('chohan-points')).toContainText(cameUp === 'cho' ? '1,100' : '900');
    const hp = `${held}→${cameUp === 'han' ? ifWon : ifLost}`;
    for (const panel of [plPanel, guestPanel])
      await expect(panel.getByTestId('chohan-bet-row').filter({ hasText: 'キャラクターAのHP' })).toContainText(hp, {
        timeout: 15_000,
      });

    expect(await Promise.all(seats.map((seat) => chatLines(seat.page)))).toEqual(linesBefore);
  });

  test('a swept round is taken back on every seat, with nothing paid', async () => {
    const [gmPanel, plPanel, guestPanel] = [
      await chohanPanel(gm.page),
      await chohanPanel(pl.page),
      await chohanPanel(guest.page),
    ];

    await gmPanel.getByTestId('chohan-shake').click();
    await expect(plPanel.getByTestId('chohan-bet-form')).toBeVisible({ timeout: 15_000 });
    await typeAmount(plPanel, 300);
    await plPanel.getByTestId('chohan-bet').click();
    await expect(gmPanel.getByTestId('chohan-bets').locator('li')).toHaveCount(1, { timeout: 15_000 });
    await expect(guestPanel.getByTestId('chohan-bets').locator('li')).toHaveCount(1, { timeout: 15_000 });

    await gmPanel.getByTestId('chohan-sweep').click();

    for (const panel of [gmPanel, plPanel])
      await expect(panel.getByTestId('chohan-shake')).toBeEnabled({ timeout: 15_000 });
    await expect(guestPanel.getByTestId('chohan-bets')).toHaveCount(0, { timeout: 15_000 });
    await expect(plPanel.getByTestId('chohan-points')).toContainText('1,000');
    await expect(plPanel.getByTestId('chohan-history')).toContainText('まだ勝負がありません');
  });
});
