import { expect, test } from '@playwright/test';

import { becomeGm, closeFabMenu, openSeatWidgets, takeSeat, waitAppReady } from './helpers';

test.describe('a clock of progress', () => {
  test('is made by the game master, filled by presses told of once in the chat, and only looked at by a player', async ({
    page,
  }) => {
    await waitAppReady(page);
    await becomeGm(page);
    await (await openSeatWidgets(page)).getByTestId('seat-widget-progressClocks').click();
    await closeFabMenu(page);

    const clocks = page.getByTestId('progress-clocks');
    await clocks.getByPlaceholder('新しい時計の名前').fill('警備が来るまで');
    await clocks.getByTestId('progress-clock-new').getByRole('button', { name: '4', exact: true }).click();
    await clocks.getByTestId('progress-clock-add').click();
    await clocks.getByTestId('progress-clocks-setting').click();

    const clock = clocks.getByTestId('progress-clock');
    await clock.click();
    await clock.click();
    await clock.click({ button: 'right' });
    await clock.click();
    await expect(clock).toContainText('2 / 4');
    await expect(page.locator('chat-window').getByText('警備が来るまで：')).toHaveText(['警備が来るまで：2/4']);

    await takeSeat(page, 'PL');
    await expect(clock).toBeDisabled();
    await expect(clocks.getByTestId('progress-clocks-setting')).toHaveCount(0);
  });
});
