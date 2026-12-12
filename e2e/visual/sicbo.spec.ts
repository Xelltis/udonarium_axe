import { expect, test } from '@playwright/test';

import { openPanel } from '../helpers';
import { becomeGm, clickSeeded, prepare, pressWithChance, sceneAtRest, snap } from './fixtures';

/*
 * The sic bo table as a throw is shown, in four of its dressings, with chips laid on spots it wins and
 * on spots it loses. The clock is left running: the scene plays the dish lifted off, the stamp and the
 * chips gone to who won them, and draws nothing more once all has come to rest, which is what is shot.
 * The throw comes of the browser's source of chance, held for the one press of the call to bytes that
 * make the dice each dressing is shot with: big, small, and a triple the house takes. How the dice lie
 * turned comes of the round's identifier, so the page's randomness is started over in the same moment
 * as the dish goes down, with no frame between: every change to a synced object draws on it, and so
 * does the scene as it makes its parts afresh.
 */

const SHOTS = [
  { look: 'wa', bytes: [0, 3, 5] },
  { look: 'casino', bytes: [1, 1, 1] },
  { look: 'neon', bytes: [0, 1, 2] },
  { look: 'pirate', bytes: [5, 4, 3] },
] as const;

/** The chips laid before each throw, as the chip chosen and the spot it is laid on. */
const LAID = [
  [100, 'big'],
  [50, 'small'],
  [100, 'odd'],
  [10, 'single-6'],
] as const;

for (const { look, bytes } of SHOTS) {
  test(`sicbo-${look}-shown`, async ({ page }) => {
    await prepare(page);
    await becomeGm(page);
    await openPanel(page, 'ミニゲーム');
    await page.getByTestId('minigame-tab-sicbo').click();
    const panel = page.getByTestId('sicbo-panel');
    const stage = panel.getByTestId('sicbo-stage');

    await panel.getByTestId('sicbo-look-button').click();
    await panel.getByTestId(`sicbo-look-${look}`).click();
    await expect(panel.getByTestId('sicbo-look-list')).toHaveCount(0);
    await sceneAtRest(page, stage);

    await clickSeeded(panel.getByTestId('sicbo-shake'));
    for (const [chip, spot] of LAID) {
      await panel.getByTestId(`sicbo-chip-${chip}`).click();
      await panel.getByTestId(`sicbo-spot-${spot}`).click();
    }
    await panel.getByTestId('sicbo-bet').click();
    await expect(panel.getByTestId('sicbo-bet-row-mine')).toBeVisible();
    await sceneAtRest(page, stage);
    await pressWithChance(page, panel.getByTestId('sicbo-call'), bytes);
    await expect(panel.getByTestId('sicbo-called')).toBeVisible();
    await sceneAtRest(page, stage);

    const box = await stage.boundingBox();
    expect(box).not.toBeNull();
    await snap(page, `sicbo-${look}-shown`, { clip: box! });
  });
}
