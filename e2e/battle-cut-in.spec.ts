import { expect, Locator, Page, test } from '@playwright/test';

import {
  holdClock,
  markTarget,
  openPanel,
  rightClickPiece,
  speakAs,
  stepClock,
  stepClockUntil,
  takeClock,
  waitAppReady,
} from './helpers';

/**
 * The battle stage the room plays an exchange on: one piece on each side, the bars falling as it lands.
 *
 * The stage plays for a few seconds and goes. Where a spec reads what stands on it, the page's clocks
 * are held from before it is played, so it plays only as far as the spec steps it and stands while
 * the spec reads it.
 */
test.describe('the battle cut-in', () => {
  async function becomeGameMaster(page: Page) {
    await page
      .locator('ui-panel')
      .filter({ has: page.locator('peer-menu') })
      .getByRole('button', { name: /^\s*GM\s*$/ })
      .click();
    await expect(page.locator('gm-toolbar [title^="暗闇"]')).toBeVisible({ timeout: 10000 });
  }

  /** Puts キャラクターA on the left and モンスターA on the right of the lineup, as the master. */
  async function setUpLineup(page: Page) {
    await takeClock(page);
    await waitAppReady(page);
    await becomeGameMaster(page);
    await openPanel(page, '戦闘カットイン');
    const panel = page.getByTestId('battle-cut-in-panel');
    await expect(panel).toBeVisible({ timeout: 10000 });
    await panel.getByTestId('battle-to-left-キャラクターA').dispatchEvent('click');
    await panel.getByTestId('battle-to-right-モンスターA').dispatchEvent('click');
    await expect(panel.getByTestId('battle-cut-in-bout')).toContainText('キャラクターA → モンスターA');
    return panel;
  }

  /** Plays what the lineup holds from a button of the panel, with the clocks held, and answers the stage once it is up. */
  async function playHeld(page: Page, button: Locator) {
    await holdClock(page);
    await button.dispatchEvent('click');
    const stage = page.getByTestId('battle-cut-in');
    await stepClockUntil(page, () => stage.isVisible());
    return stage;
  }

  /** Closes the stage from its button, and steps the clocks until it is gone. */
  async function closeHeld(page: Page, stage: Locator) {
    await stage.getByTestId('battle-cut-in-close').dispatchEvent('click');
    await stepClockUntil(page, async () => (await stage.count()) === 0);
  }

  test('plays the lineup on this screen, with both sides and their bars, and closes when pressed', async ({ page }) => {
    const panel = await setUpLineup(page);

    const stage = await playHeld(page, panel.getByTestId('battle-cut-in-play-here'));
    await expect(stage.getByTestId('battle-plate')).toHaveCount(2);
    await expect(stage.getByTestId('battle-plate').first()).toContainText('キャラクターA');
    await expect(stage.getByTestId('battle-plate').last()).toContainText('モンスターA');
    await expect(stage.getByTestId('battle-plate').last()).toContainText('HP');

    await closeHeld(page, stage);
  });

  test('plays in a small window that leaves the rest of the screen to the table, until its button closes it', async ({
    page,
  }) => {
    const panel = await setUpLineup(page);
    await panel.getByTestId('battle-cut-in-size-choice').selectOption({ label: '小さな窓' });

    const stage = await playHeld(page, panel.getByTestId('battle-cut-in-play-here'));
    await expect(stage).toHaveAttribute('data-stage-size', 'small');
    const box = (await stage.boundingBox())!;
    const screen = page.viewportSize()!;
    expect(box.width).toBeLessThan(screen.width / 2);
    // The middle of the screen lies outside the window, and a press there reaches the table.
    const reached = await page.evaluate(
      ([x, y]) => !document.elementFromPoint(x, y)?.closest('[data-testid="battle-cut-in"]'),
      [screen.width / 2, screen.height / 2]
    );
    expect(reached).toBe(true);

    await page.keyboard.press('Escape');
    await stepClock(page);
    await expect(stage).toBeVisible();
    await closeHeld(page, stage);
  });

  test('shows a change made from the remote controller as the bars fall', async ({ page }) => {
    await waitAppReady(page);
    await rightClickPiece(page.locator('game-character').filter({ hasText: 'キャラクターA' }).first());
    await page.locator('context-menu').getByText('リモコンを表示').click();
    const remote = page.locator('remote-controller');
    await expect(remote).toBeVisible({ timeout: 10000 });

    await remote.getByTestId('remote-target-モンスターA').dispatchEvent('click');
    await remote.locator('label:has(input[name="controller"][value="HP"])').dispatchEvent('click');
    // The amount starts at 0, which is selected so that the typing replaces it.
    const amount = remote.locator('input[name="remote-number"]');
    await amount.focus();
    await amount.press('ControlOrMeta+a');
    await amount.pressSequentially('-5');
    await expect(amount).toHaveValue('-5');
    await remote.getByTestId('remote-battle-on-change').dispatchEvent('click');
    // The number pops up for a moment only, as early as the blow lands, and a busy machine can draw
    // no frame while it shows, so every change to the page is watched from before the change is made.
    const popped = page.evaluate(
      () =>
        new Promise<boolean>((resolve) => {
          const shows = () =>
            [...document.querySelectorAll('[data-testid="battle-cut-in"] [data-testid="battle-pop"]')].some((pop) =>
              pop.textContent?.includes('-5')
            );
          const watch = new MutationObserver(() => {
            if (!shows()) return;
            watch.disconnect();
            resolve(true);
          });
          watch.observe(document.body, { childList: true, subtree: true, characterData: true });
          setTimeout(() => {
            watch.disconnect();
            resolve(shows());
          }, 20000);
        })
    );
    await remote.getByTestId('remote-change-execute').dispatchEvent('click');

    const stage = page.getByTestId('battle-cut-in');
    await expect(stage).toBeVisible({ timeout: 10000 });
    const struck = stage.getByTestId('battle-plate').last();
    await expect(struck).toContainText('モンスターA');
    expect(await popped).toBe(true);
  });

  test('moves a monster a resource command brings down to the graveyard, where the room says so, and tells it', async ({
    page,
  }) => {
    await waitAppReady(page);
    await becomeGameMaster(page);
    await openPanel(page, '戦闘カットイン');
    const panel = page.getByTestId('battle-cut-in-panel');
    await expect(panel).toBeVisible({ timeout: 10000 });
    await panel.getByTestId('battle-defeat-move').selectOption({ label: '墓場' });
    await markTarget(page, 'testCharacter_1');

    await speakAs(page, 'キャラクターA', 't:HP-999');

    const told = page.locator('chat-message').filter({ hasText: 'モンスターAを墓場に移動しました' });
    await expect(told).toHaveCount(1, { timeout: 15000 });
    await expect(page.locator('game-character[data-object-id="testCharacter_1"]')).toHaveCount(0);
  });
});
