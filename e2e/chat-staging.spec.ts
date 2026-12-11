import { expect, test } from '@playwright/test';

import { closeFabMenu, say, waitAppReady } from './helpers';

test.describe('staging a line from the chat input', () => {
  test.beforeEach(async ({ page }) => {
    await waitAppReady(page);
    await closeFabMenu(page);
  });

  test('stages the next line from the button by the stamps, and the speaker jumps under a balloon with the mark at the foot of the table', async ({
    page,
  }) => {
    const chat = page.locator('[data-testid="ui-panel"]', { has: page.locator('chat-window') });
    await chat.getByTestId('panel-titlebar').click({ button: 'right', position: { x: 60, y: 10 } });
    await page.locator('context-menu').getByText('左にドッキング', { exact: true }).click();

    await chat.getByTestId('chat-input-speaker').click();
    await page
      .getByTestId('chat-input-speakers')
      .getByTestId('chat-pick-list-row')
      .filter({ has: page.getByTestId('chat-pick-list-name').getByText('モンスターA', { exact: true }) })
      .click();
    await expect(chat.getByTestId('chat-input-speaker-name')).toHaveText('モンスターA');

    const button = chat.getByTestId('chat-input-staging');
    await button.click();
    const panel = page.getByTestId('chat-input-staging-panel');
    await panel.getByTestId('staging-portrait-emotes').getByRole('button', { name: 'ジャンプ', exact: true }).click();
    await panel.getByTestId('staging-emotion-marks').getByRole('button', { name: '！', exact: true }).click();
    await expect(button).toHaveAttribute('title', '演出：ジャンプ・！');
    await button.click();
    await expect(panel).toBeHidden();

    await say(page, '行くぞ');

    const balloon = page.getByTestId('portrait-stage-balloon');
    await expect(balloon).toContainText('行くぞ');
    await expect(balloon.getByTestId('portrait-emotion-mark')).toHaveText('！');
    await expect(page.locator('[data-portrait-pos] [data-testid="portrait-motion"].animate-vn-jump')).toHaveCount(1);
    await expect(button).not.toHaveAttribute('data-chosen');
  });
});
