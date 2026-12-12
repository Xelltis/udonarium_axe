import { expect, test } from '@playwright/test';

import { openPanel } from '../helpers';
import { becomeGm, clickSeeded, prepare, pressWithChance, sceneAtRest, snap } from './fixtures';

/*
 * The chō-han table as a throw is shown, in four of its dressings. The clock is left running: the
 * scene plays the cup lifted off and the stamp, and draws nothing more once all has come to rest,
 * which is what is shot. The throw comes of the browser's source of chance, which is held, for the
 * one press of the call, to bytes that make the dice each dressing is shot with. How the dice lie
 * turned comes of the round's identifier, so the page's randomness is started over in the same moment
 * as the cup goes down, with no frame between: every change to a synced object draws on it, and so
 * does the scene as it makes its parts afresh.
 */

const SHOTS = [
  { look: 'wa', bytes: [3, 4] },
  { look: 'casino', bytes: [1, 1] },
  { look: 'neon', bytes: [5, 0] },
  { look: 'pirate', bytes: [2, 4] },
] as const;

for (const { look, bytes } of SHOTS) {
  test(`chohan-${look}-shown`, async ({ page }) => {
    await prepare(page);
    await becomeGm(page);
    await openPanel(page, 'ミニゲーム');
    const panel = page.getByTestId('chohan-panel');
    const stage = panel.getByTestId('chohan-stage');

    await panel.getByTestId('chohan-look-button').click();
    await panel.getByTestId(`chohan-look-${look}`).click();
    await expect(panel.getByTestId('chohan-look-list')).toHaveCount(0);
    await sceneAtRest(page, stage);

    await clickSeeded(panel.getByTestId('chohan-shake'));
    await panel.getByTestId('chohan-bet').click();
    await expect(panel.getByTestId('chohan-bet-row-mine')).toBeVisible();
    await sceneAtRest(page, stage);
    await pressWithChance(page, panel.getByTestId('chohan-call'), bytes);
    await expect(panel.getByTestId('chohan-called')).toBeVisible();
    await sceneAtRest(page, stage);

    const box = await stage.boundingBox();
    expect(box).not.toBeNull();
    await snap(page, `chohan-${look}-shown`, { clip: box! });
  });
}
