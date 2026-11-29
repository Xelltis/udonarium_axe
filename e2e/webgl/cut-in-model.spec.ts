import { expect, test } from '@playwright/test';

import { drawSampleModels, holdClock, openPanel, stepClockUntil, takeClock, waitAppReady } from '../helpers';

/**
 * A cut-in that shows a 3D model: the model chosen for it stands in the cut-in's window when it is played.
 *
 * The cut-in plays for a set time and goes, and the model is read in its own time. The page's clocks
 * are held from before it is played and stepped a frame at a time, slowly, so that the model comes
 * while little of the cut-in has played.
 */
test('a cut-in given a model shows the model when it is played', async ({ page }) => {
  await drawSampleModels(page);
  await takeClock(page);
  await waitAppReady(page);
  await expect.poll(() => page.evaluate(() => window.__axeTable.sceneStats()?.models ?? 0), { timeout: 30000 }).toBe(9);
  await openPanel(page, 'カットイン');
  await expect(page.locator('cut-in-list')).toBeVisible({ timeout: 10000 });
  await page.locator('cut-in-list button[title="新しいカットインを作る"]').click();
  const editor = page.locator('cut-in-list cut-in-editor');
  await expect(editor).toBeVisible({ timeout: 5000 });

  await editor.getByTestId('piece-model').selectOption({ label: 'knight.glb' });
  await editor.getByTestId('cut-in-model-act').selectOption({ label: '攻撃' });
  await holdClock(page);
  await editor.locator('button[title="全員に再生"]').dispatchEvent('click');

  const shown = () =>
    page.evaluate(
      () =>
        document
          .querySelector('cut-in-window model-preview [data-testid="model-preview"]')
          ?.getAttribute('data-state') === 'shown'
    );
  await stepClockUntil(page, shown, {
    timeout: 60_000,
    every: 500,
  });
});
