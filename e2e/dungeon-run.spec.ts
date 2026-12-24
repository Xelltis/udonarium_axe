import { expect, Locator, Page, test } from '@playwright/test';

import { becomeGm, closePanels, openPanel, waitAppReady } from './helpers';

/**
 * A seed whose first floor, for the four of the party the panel offers at first, has a band that has not
 * noticed them standing in sight of where they come down.
 */
const SEED_WITH_A_BAND_IN_SIGHT = '15';

/** A seed whose first floor has nobody in sight of where the party comes down, so that it may rest at once. */
const SEED_WITH_NOBODY_IN_SIGHT = '4';

/** How long building a floor of the dungeon and going to its table may take, in milliseconds. */
const BUILDING_MS = 90_000;

/** The panel of the adventure, opened from the menu unless it is up already. */
async function runPanel(page: Page): Promise<Locator> {
  const panel = page.getByTestId('ui-panel').filter({ has: page.locator('dungeon-run-panel') });
  if ((await panel.count()) < 1) await openPanel(page, 'ダンジョン探索');
  await expect(panel).toBeVisible();
  return panel;
}

/**
 * Goes down the dungeon from its panel with the party it offers, from a seed, and opens the panel again on
 * its first floor: going down puts the panel away, for the table to be seen.
 */
async function goDown(page: Page, seed: string): Promise<Locator> {
  const setup = await runPanel(page);
  await setup.getByTestId('run-more-settings').click();
  await setup.locator('#run-seed').fill(seed);
  await setup.getByTestId('run-enter').click();
  await expect(setup).toHaveCount(0, { timeout: BUILDING_MS });
  const panel = await runPanel(page);
  await expect(panel.getByTestId('run-place')).toHaveText('大聖堂 地下1階');
  await expect(panel.getByTestId('run-state')).toHaveText('探索中');
  return panel;
}

/** Answers the question the app asks before doing something, with the button that does it. */
async function confirmWith(page: Page, label: string): Promise<void> {
  const dialog = page.locator('confirm-dialog');
  await dialog.getByRole('button', { name: label }).click();
  await expect(dialog).toHaveCount(0);
}

/**
 * Has whatever the party is asked in the middle of something, as whether to roll again with Heroic
 * Inspiration, left at that whenever it comes up, for the rest of the test.
 */
async function leaveEveryQuestion(page: Page): Promise<void> {
  // Pressed at once, if it is still there: waited for, it would be waited for once left at that already.
  const leave = (pass: Locator): Promise<void> => pass.evaluateAll<void, HTMLElement>(([one]) => one?.click());
  await page.addLocatorHandler(page.getByTestId('ask-band-pass'), leave, { noWaitAfter: true });
}

test.describe('an adventure down a dungeon', () => {
  test.describe.configure({ timeout: 240_000 });

  test.beforeEach(async ({ page }) => {
    await waitAppReady(page);
    await becomeGm(page);
  });

  test('rests, goes down to the next floor, and ends back at the table it began from', async ({ page }) => {
    const panel = await goDown(page, SEED_WITH_NOBODY_IN_SIGHT);
    await expect(panel.getByTestId('run-clock')).toContainText('1日目 8:00');

    await panel.getByTestId('run-shortRest').click();
    await expect(panel.getByTestId('run-clock')).toContainText('1日目 9:00');

    await panel.getByTestId('run-descend').click();
    await confirmWith(page, '次の階へ降りる');
    await expect(panel.getByTestId('run-place')).toHaveText('大聖堂 地下2階', { timeout: BUILDING_MS });
    await expect(panel.getByTestId('run-state')).toHaveText('探索中');

    await panel.getByTestId('run-end').click();
    await confirmWith(page, '探索を終える');
    await expect(panel.getByTestId('run-status')).toHaveCount(0);
    await expect(panel.getByTestId('run-setup')).toBeVisible();
  });

  test('one of the party does something of its own with no fight on, and goes on exploring', async ({ page }) => {
    await goDown(page, SEED_WITH_NOBODY_IN_SIGHT);
    await closePanels(page);

    await page.getByTestId('explore-cast').click();
    const hand = page.getByTestId('turn-hand');
    await hand.getByRole('button', { name: '戦士' }).click();
    const wind = hand.getByTestId('turn-hand-use-bonus/deed/Second Wind');
    await expect(wind).toContainText('2');
    await wind.click();
    await hand.getByTestId('turn-hand-do').click();
    // Whoever has Heroic Inspiration is asked about the die before anything comes of it.
    const pass = page.getByTestId('ask-band-pass');
    await expect(async () => {
      if (await pass.isVisible()) await pass.click();
      await expect(wind).toContainText('1', { timeout: 500 });
    }).toPass({ timeout: 20_000 });
    await hand.getByTestId('turn-hand-end').click();
    await expect(hand).toHaveCount(0);
    await expect(page.getByTestId('explore-band')).toBeVisible();
  });

  test('a fight begun by striking first: the foes take their turns by themselves, and the turn comes back to the party', async ({
    page,
  }) => {
    await goDown(page, SEED_WITH_A_BAND_IN_SIGHT);
    await closePanels(page);
    await leaveEveryQuestion(page);

    const strike = page.locator('[data-testid^="first-strike-"]');
    await expect(strike).toHaveCount(1);
    await strike.click();
    await expect(page.getByTestId('fight-call-foes')).toBeVisible();

    const hand = page.getByTestId('turn-hand');
    const pace = page.getByTestId('fight-pace');
    const handName = async (): Promise<string> => (await page.getByTestId('turn-hand-name').allInnerTexts()).join();
    let foesMoved = false;
    let handsAfterFoes = 0;
    for (let turn = 0; turn < 20 && handsAfterFoes < 1; turn++) {
      await expect(hand.or(pace)).toBeVisible({ timeout: 60_000 });
      if (await pace.isVisible()) {
        await expect(page.getByTestId('fight-pace-mover')).toContainText('手番');
        await expect(pace).toBeHidden({ timeout: 60_000 });
        foesMoved = true;
        continue;
      }
      const name = await handName();
      if (foesMoved) handsAfterFoes += 1;
      await page.getByTestId('turn-hand-end').click();
      await expect.poll(handName, { timeout: 60_000 }).not.toBe(name);
    }
    expect(foesMoved).toBe(true);
    expect(handsAfterFoes).toBeGreaterThan(0);
  });
});
