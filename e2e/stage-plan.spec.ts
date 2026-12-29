import { expect, test } from '@playwright/test';

import { closePanels, openPanel, takeSeat, waitAppReady } from './helpers';

test.describe('the plan of a session', () => {
  test('is laid out from a model, runs by the clock and goes on step by step', async ({ page }) => {
    await waitAppReady(page);
    await takeSeat(page, 'GM');
    await closePanels(page);
    await openPanel(page, '進行表');
    const panel = page.locator('stage-plan-panel');
    await panel.getByTestId('stage-model-secretHandouts').click();
    const steps = panel.getByTestId('stage-step');
    await expect(steps).toHaveCount(6);
    await steps.nth(1).getByTestId('stage-step-name').fill('顔合わせ');
    await steps.nth(1).getByTestId('stage-step-minutes').fill('3');
    await steps.nth(1).getByTestId('stage-step-minutes').blur();
    await panel.getByTestId('stage-start').click();
    await closePanels(page);

    const band = page.getByTestId('stage-band');
    await expect(band.getByTestId('stage-name')).toHaveText('読み込み');
    await expect(band.getByTestId('stage-time')).toHaveText(/^9:5\d$/);
    await band.getByTestId('stage-next').click();
    await expect(band.getByTestId('stage-name')).toHaveText('顔合わせ');
    await expect(band.getByTestId('stage-time')).toHaveText(/^2:5\d$/);
    await band.getByTestId('stage-pause').click();
    await band.getByTestId('stage-longer').click();
    await expect(band.getByTestId('stage-time')).toHaveText(/^3:5\d$/);

    await openPanel(page, '進行表');
    await panel.getByTestId('stage-stop').click();
    await expect(band).toHaveCount(0);
  });
});
