import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import { closePanels, openPanel, takeSeat, waitAppReady } from './helpers';

test.describe('the campaign book', () => {
  test('closes a session with its room, goes on from it and hands round only what others may read', async ({
    page,
  }) => {
    await waitAppReady(page);
    await takeSeat(page, 'GM');
    await closePanels(page);
    await openPanel(page, 'キャンペーン帳');
    const panel = page.locator('campaign-panel');
    await panel.getByTestId('campaign-new').fill('霧の港');
    await panel.getByTestId('campaign-create').click();
    await panel.getByTestId('campaign-jot').fill('黒幕は町長');
    await panel.getByTestId('campaign-close-session').click();
    await expect(panel.getByTestId('campaign-keep')).toBeEnabled();
    await expect(panel.getByTestId('campaign-with-room')).toBeChecked();
    await panel.getByTestId('campaign-session-title').fill('灯台の下で');
    await panel.getByTestId('campaign-recap').fill('一行は灯台守の日誌を見つけた。');
    await panel.getByTestId('campaign-keep').click();

    const session = panel.getByTestId('campaign-session');
    await expect(session).toContainText('灯台の下で');
    await expect(session).toContainText('黒幕は町長');
    await expect(panel.getByTestId('campaign-now')).toContainText('第2回');

    const downloading = page.waitForEvent('download');
    await panel.getByTestId('campaign-hand-round').click();
    const zip = await (await downloading).path();
    await panel.getByTestId('campaign-back').click();
    await panel.getByTestId('campaign-file').setInputFiles({
      name: 'handed.zip',
      mimeType: 'application/zip',
      buffer: readFileSync(zip),
    });
    await expect(panel.getByTestId('campaign-recap-told')).toHaveText('一行は灯台守の日誌を見つけた。');
    await expect(panel).not.toContainText('黒幕は町長');
    await expect(panel.getByTestId('campaign-go-on')).toHaveCount(0);

    await panel.getByTestId('campaign-back').click();
    await panel.getByTestId('campaign-book').nth(1).click();
    await panel.getByTestId('campaign-go-on').click();
    await page.locator('confirm-dialog').getByRole('button', { name: '続きから始める' }).click();
    await expect(page.getByTestId('snackbar')).toContainText('第2回');
    await page.getByTestId('snackbar-action').click();
    await closePanels(page);
    await openPanel(page, 'チャット');
    await expect(page.locator('chat-window').getByText('一行は灯台守の日誌を見つけた。').first()).toBeVisible();
  });
});
