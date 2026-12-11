import { expect, Locator, Page, test } from '@playwright/test';

import { becomeGm, holdsFor, openPanel, openSaveLoad, takeSeat, waitAppReady } from './helpers';

/**
 * How long to watch for a notice that must not come: the table's advice is told of a second after
 * it holds still, so anything to be told shows well within this.
 */
const QUIET_MS = 3_000;

/** Opens 卓上ディスプレイ ("tabletop display") and hands back the panel. */
async function openDisplay(page: Page): Promise<Locator> {
  await openPanel(page, '卓上ディスプレイ');
  const panel = page.getByTestId('tabletop-display');
  await expect(panel).toBeVisible({ timeout: 10_000 });
  return panel;
}

/** Closes 卓上ディスプレイ by its own close button, which can sit under the floating toolbar. */
async function closeDisplay(page: Page): Promise<void> {
  await page
    .locator('ui-panel')
    .filter({ has: page.getByTestId('tabletop-display') })
    .locator('button')
    .filter({ hasText: /^\s*close\s*$/ })
    .first()
    .dispatchEvent('click');
  await expect(page.getByTestId('tabletop-display')).toHaveCount(0, { timeout: 5_000 });
}

/** Takes the seat of a role from the connection panel. */
async function becomeRole(page: Page, role: 'GM' | 'PL'): Promise<void> {
  await takeSeat(page, role);
}

/**
 * Lays this seat's view flat from 卓上ディスプレイ, and hands back the panel once the table is drawn
 * from straight above: laying it flat takes back any turn made before, so a turn asked earlier is lost.
 */
async function lookStraightDown(page: Page): Promise<Locator> {
  const display = await openDisplay(page);
  await display.getByTestId('view-mode-flat').click();
  await expect.poll(() => tilted(page)).toBe(0);
  return display;
}

/** How far the table's camera leans from looking straight down, in degrees, as it last drew. */
function tilted(page: Page): Promise<number> {
  return page.evaluate(() => window.__axeTable.camera()?.rotateX ?? Number.NaN);
}

/** Has the master advise north at the top on the table in view, from 卓上ディスプレイ. */
async function adviseNorthUp(display: Locator): Promise<void> {
  await display.getByTestId('top-down-advice').check();
  await display.getByTestId('top-down-advice-northUp').check();
  await expect(display.getByTestId('top-down-advice-here')).toContainText('北を上に固定');
}

/** How far round the table's camera stands, in degrees, as it last drew. */
function turned(page: Page): Promise<number> {
  return page.evaluate(() => window.__axeTable.camera()?.rotateZ ?? Number.NaN);
}

/** Turns the view as `Shift` and an arrow do, from the page itself rather than a field or a button. */
async function turnWithKeys(page: Page): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowRight');
}

/** The notice at the bottom of the screen asking whether to follow a table's advice. */
function askingNotice(page: Page): Locator {
  return page.getByTestId('snackbar').filter({ hasText: '勧められています' });
}

test.describe('how a table seen from straight above is shown, as its master advises', () => {
  test('the master who advises a look sees the table by it unasked, and a player taking the seat may stop following it', async ({
    page,
  }) => {
    await waitAppReady(page);
    await becomeGm(page);
    const display = await lookStraightDown(page);
    await turnWithKeys(page);
    await expect.poll(() => turned(page)).not.toBe(0);

    await adviseNorthUp(display);
    await expect.poll(() => turned(page)).toBe(0);
    await holdsFor(async () => expect(askingNotice(page)).toHaveCount(0), QUIET_MS);
    await turnWithKeys(page);
    await holdsFor(async () => expect(await turned(page)).toBe(0), 500);

    await closeDisplay(page);
    await becomeRole(page, 'PL');
    const asPlayer = await openDisplay(page);
    await expect(asPlayer.getByTestId('top-down-advice-here')).toContainText('北を上に固定');
    await asPlayer.getByTestId('top-down-decline').click();
    await expect(asPlayer.getByTestId('top-down-follow')).toBeVisible();

    await turnWithKeys(page);
    await expect.poll(() => turned(page)).not.toBe(0);
  });

  test('a room kept with the advice asks, once opened again, whether to follow it, and following holds north at the top until the page is opened again', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await waitAppReady(page);
    await becomeGm(page);
    await adviseNorthUp(await lookStraightDown(page));
    const menu = await openSaveLoad(page);
    await menu.getByTestId('save-load-start-room-keep').click();
    await expect(page.getByText('次からこのブラウザでは、この部屋で始まります。')).toBeVisible({ timeout: 30_000 });

    await waitAppReady(page);
    const notice = askingNotice(page);
    await expect(notice).toContainText('北を上に固定', { timeout: 15_000 });
    await turnWithKeys(page);
    await expect.poll(() => turned(page)).not.toBe(0);

    await notice.getByTestId('snackbar-action').click();
    await expect.poll(() => turned(page)).toBe(0);
    await turnWithKeys(page);
    await holdsFor(async () => expect(await turned(page)).toBe(0), 500);

    await waitAppReady(page);
    await expect(askingNotice(page)).toBeVisible({ timeout: 15_000 });
  });
});
