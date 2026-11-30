import { expect, Page, test } from '@playwright/test';

import { openPanel, openPanelFrom, openSeatDisplay, waitAppReady } from './helpers';

async function openSoundSettings(page: Page) {
  const display = await openSeatDisplay(page);
  await openPanelFrom(page, display.getByTestId('seat-sound-settings'));
  const panel = page.locator('sound-settings-panel');
  await expect(panel).toBeVisible({ timeout: 10000 });
  return panel;
}

test.describe('sound settings', () => {
  test('keeps the volume and mute of each kind after the settings are opened again', async ({ page }) => {
    await waitAppReady(page);
    let panel = await openSoundSettings(page);

    await panel.locator('input[name="handling-volume"]').fill('0.2');
    const notification = panel.getByTestId('sound-settings-row-notification').getByTestId('volume-row-mute');
    await notification.click();
    await expect(notification).toHaveAttribute('aria-pressed', 'true');

    await waitAppReady(page);
    panel = await openSoundSettings(page);

    await expect(panel.locator('input[name="handling-volume"]')).toHaveValue('0.2');
    await expect(panel.getByTestId('sound-settings-row-notification').getByTestId('volume-row-mute')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  test('opens from the volumes in the jukebox, and moves the same values, one’s own and the room BGM the GM moved', async ({
    page,
  }) => {
    await waitAppReady(page);
    const connection = page.locator('ui-panel').filter({ has: page.locator('peer-menu') });
    await connection.getByRole('button', { name: /^\s*GM\s*$/ }).click();
    await openPanel(page, 'ジュークボックス');
    const jukebox = page.locator('jukebox');
    await expect(jukebox).toBeVisible({ timeout: 10000 });
    await jukebox.locator('input[name="bgm-volume"]').fill('0.3');
    await jukebox.locator('input[name="room-bgm-volume"]').fill('0.4');

    await jukebox.getByTestId('jukebox-open-sound-settings').click();
    const panel = page.locator('sound-settings-panel');
    await expect(panel).toBeVisible({ timeout: 10000 });

    await expect(panel.locator('input[name="bgm-volume"]')).toHaveValue('0.3');
    await expect(panel.locator('input[name="room-bgm-volume"]')).toHaveValue('0.4');
    await expect(panel.locator('input[name="room-bgm-volume"]')).toBeEnabled();
    await expect(panel.locator('input[name="room-se-volume"]')).toHaveValue('1');
  });
});
