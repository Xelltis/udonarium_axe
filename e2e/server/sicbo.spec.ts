import { Locator, Page } from '@playwright/test';

import { openPanel } from '../helpers';
import { createRoom, expect, joinRoom, leaveAll, openSeat, Seat, test, uniqueName } from './room-server';

// The sic bo table played by a GM, a player and a guest in one room on the room server: what each
// does reaches the others through the server, and the guest only watches.

/** Opens the minigames panel on this page from the menu, and switches it to sic bo. */
async function sicboPanel(page: Page): Promise<Locator> {
  await openPanel(page, 'ミニゲーム');
  await page.getByTestId('minigame-tab-sicbo').click();
  const panel = page.getByTestId('sicbo-panel');
  await expect(panel).toBeVisible();
  return panel;
}

/** Lays one chip of the chosen value on each spot named, in turn. */
async function lay(panel: Locator, chip: number, spots: readonly string[]): Promise<void> {
  await panel.getByTestId(`sicbo-chip-${chip}`).click();
  for (const spot of spots) await panel.getByTestId(`sicbo-spot-${spot}`).click();
}

/** Chooses, as what to bet, the first item of a character whose option begins with that item's name. */
async function chooseItem(panel: Locator, character: string, item: string): Promise<void> {
  const select = panel.getByTestId('sicbo-stake');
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

/** The points a panel shows as held, apart from the change the last throw made to them. */
async function pointsOf(panel: Locator): Promise<number> {
  return figureOf(panel.getByTestId('sicbo-points').locator('span').first());
}

/** The bets a panel lists for the round, this seat's and the others'. */
function betRows(panel: Locator): Locator {
  return panel.locator('[data-testid="sicbo-bet-row"], [data-testid="sicbo-bet-row-mine"]');
}

/** How many lines the chat has shown on this page. */
function chatLines(page: Page): Promise<number> {
  return page.locator('chat-window').first().getByTestId('chat-message-text').count();
}

test.describe('sic bo on the room server', () => {
  let gm: Seat;
  let pl: Seat;
  let guest: Seat;
  let seats: Seat[];

  test.beforeEach(async ({ browser, roomServer }) => {
    gm = await openSeat(browser, roomServer, 'GMさん');
    pl = await openSeat(browser, roomServer, 'PLさん');
    guest = await openSeat(browser, roomServer, '見学さん', null);
    seats = [gm, pl, guest];
    const room = uniqueName('大小の卓');
    await createRoom(gm.page, room);
    await joinRoom(pl.page, room);
    await joinRoom(guest.page, room);
  });

  test.afterEach(async () => {
    await leaveAll(...seats);
  });

  test('a round goes round every seat: the chips laid, the throw shown alike, the points and the character’s value paid', async () => {
    const [gmPanel, plPanel, guestPanel] = [
      await sicboPanel(gm.page),
      await sicboPanel(pl.page),
      await sicboPanel(guest.page),
    ];
    const linesBefore = await Promise.all(seats.map((seat) => chatLines(seat.page)));
    await expect(guestPanel.getByTestId('sicbo-watch-only')).toBeVisible();
    await expect(guestPanel.getByTestId('sicbo-shake')).toHaveCount(0);

    await plPanel.getByTestId('sicbo-shake').click();
    await expect(gmPanel.getByTestId('sicbo-bet')).toBeVisible({ timeout: 15_000 });
    await expect(guestPanel.getByTestId('sicbo-watch-only')).toBeVisible({ timeout: 15_000 });
    await expect(guestPanel.getByTestId('sicbo-bet')).toHaveCount(0);
    await expect(guestPanel.getByTestId('sicbo-call')).toHaveCount(0);

    await lay(plPanel, 100, ['small', 'big']);
    await plPanel.getByTestId('sicbo-bet').click();
    await expect(plPanel.getByTestId('sicbo-bet-row-mine')).toBeVisible();

    await chooseItem(gmPanel, 'キャラクターA', 'HP');
    await lay(gmPanel, 10, ['odd']);
    await gmPanel.getByTestId('sicbo-bet').click();
    const check = gmPanel.getByTestId('sicbo-stake-check');
    await expect(check).toBeVisible();
    await expect(gmPanel.getByTestId('sicbo-bet-row-mine')).toHaveCount(0);
    const held = await figureOf(check.getByTestId('sicbo-check-now'));
    const ifWon = await figureOf(check.getByTestId('sicbo-check-best'));
    const ifLost = await figureOf(check.getByTestId('sicbo-check-worst'));
    expect(ifLost).toBe(held - 10);
    expect(ifWon).toBeGreaterThanOrEqual(held);
    await check.getByTestId('sicbo-check-ok').click();
    await expect(gmPanel.getByTestId('sicbo-bet-row-mine')).toBeVisible();

    for (const panel of [gmPanel, plPanel, guestPanel])
      await expect(betRows(panel)).toHaveCount(2, { timeout: 15_000 });

    await plPanel.getByTestId('sicbo-call').click();

    const calls: string[] = [];
    for (const panel of [gmPanel, plPanel, guestPanel]) {
      const called = panel.getByTestId('sicbo-called');
      await expect(called).toBeVisible({ timeout: 15_000 });
      calls.push((await called.innerText()).replace(/\s+/g, ' ').trim());
    }
    expect(new Set(calls).size).toBe(1);
    const triple = calls[0].includes('ゾロ目');
    const oddWon = !triple && / 奇/.test(calls[0]);

    await expect.poll(() => pointsOf(plPanel), { timeout: 15_000 }).toBe(triple ? 800 : 1000);
    const settled = `${held.toLocaleString('en-US')} → ${(oddWon ? ifWon : ifLost).toLocaleString('en-US')}`;
    await expect(gmPanel.getByTestId('sicbo-my-result')).toContainText(settled, { timeout: 15_000 });
    const gmRow = (panel: Locator) => panel.getByTestId('sicbo-bet-row').filter({ hasText: 'GMさん' });
    for (const panel of [plPanel, guestPanel])
      await expect(gmRow(panel).getByTestId('sicbo-row-outcome')).toHaveText(oddWon ? '+10' : '−10', {
        timeout: 15_000,
      });

    expect(await Promise.all(seats.map((seat) => chatLines(seat.page)))).toEqual(linesBefore);
  });

  test('a swept round is taken back on every seat, with nothing paid', async () => {
    const [gmPanel, plPanel, guestPanel] = [
      await sicboPanel(gm.page),
      await sicboPanel(pl.page),
      await sicboPanel(guest.page),
    ];

    await gmPanel.getByTestId('sicbo-shake').click();
    await expect(plPanel.getByTestId('sicbo-bet')).toBeVisible({ timeout: 15_000 });
    await lay(plPanel, 100, ['triple-3', 'total-9', 'big']);
    await plPanel.getByTestId('sicbo-bet').click();
    await expect(betRows(gmPanel)).toHaveCount(1, { timeout: 15_000 });
    await expect(betRows(guestPanel)).toHaveCount(1, { timeout: 15_000 });

    await gmPanel.getByTestId('sicbo-sweep').click();

    for (const panel of [gmPanel, plPanel])
      await expect(panel.getByTestId('sicbo-shake')).toBeEnabled({ timeout: 15_000 });
    await expect(betRows(guestPanel)).toHaveCount(0, { timeout: 15_000 });
    await expect.poll(() => pointsOf(plPanel)).toBe(1000);
    await expect(plPanel.getByTestId('sicbo-history')).toContainText('まだ勝負がありません');
  });
});
