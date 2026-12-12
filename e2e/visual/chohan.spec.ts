import { expect, Locator, Page, test } from '@playwright/test';

import { openPanel } from '../helpers';
import { becomeGm, prepare, reseedRandom, snap } from './fixtures';

/*
 * The chō-han table as a throw is shown, in four of its dressings. The clock is left running: the
 * scene plays the cup lifted off and the stamp, and draws nothing more once all has come to rest,
 * which is what is shot. The throw comes of the browser's source of chance, which is held, for the
 * one press of the call, to bytes that make the dice each dressing is shot with. How the dice lie
 * turned comes of the round's identifier, so the page's randomness is started over just before the
 * cup goes down: every change to a synced object draws on it.
 */

const SHOTS = [
  { look: 'wa', bytes: [3, 4] },
  { look: 'casino', bytes: [1, 1] },
  { look: 'neon', bytes: [5, 0] },
  { look: 'pirate', bytes: [2, 4] },
] as const;

/**
 * Waits until the scene has drawn and its picture holds from one look to the next, which is when what
 * it plays has come to rest. The canvas is not read: the scene keeps nothing of a frame once it has
 * been shown.
 */
async function atRest(page: Page, stage: Locator) {
  let last: Buffer | null = null;
  await expect
    .poll(
      async () => {
        if ((await stage.getAttribute('data-drawn')) !== 'true') return false;
        const box = await stage.boundingBox();
        if (!box) return false;
        const shot = await page.screenshot({ clip: box });
        const still = last !== null && shot.equals(last);
        last = shot;
        return still;
      },
      { timeout: 45_000, intervals: [500] }
    )
    .toBe(true);
}

/** Calls the round with the browser's source of chance giving these bytes for the press alone. */
async function callWith(page: Page, panel: Locator, bytes: readonly number[]) {
  await page.evaluate((given) => {
    const real = crypto.getRandomValues.bind(crypto);
    Object.assign(window, { realRandomValues: real });
    crypto.getRandomValues = (<T extends ArrayBufferView | null>(array: T): T => {
      if (array instanceof Uint8Array) given.forEach((byte, i) => (array[i] = byte));
      return array;
    }) as typeof crypto.getRandomValues;
  }, bytes);
  await panel.getByTestId('chohan-call').click();
  await page.evaluate(() => {
    crypto.getRandomValues = (
      window as unknown as { realRandomValues: typeof crypto.getRandomValues }
    ).realRandomValues;
  });
}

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
    await atRest(page, stage);

    await reseedRandom(page);
    await panel.getByTestId('chohan-shake').click();
    await panel.getByTestId('chohan-bet').click();
    await expect(panel.getByTestId('chohan-bet-row-mine')).toBeVisible();
    await atRest(page, stage);
    await callWith(page, panel, bytes);
    await expect(panel.getByTestId('chohan-called')).toBeVisible();
    await atRest(page, stage);

    const box = await stage.boundingBox();
    expect(box).not.toBeNull();
    await snap(page, `chohan-${look}-shown`, { clip: box! });
  });
}
