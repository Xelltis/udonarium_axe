import { expect, Page, test } from '@playwright/test';

import { openPanel, rightClickPiece, takeSeat, waitAppReady } from './helpers';

/** The game master picks, in the room settings, which values and resources the remote controllers show. */
test.describe('the values and resources the remote controller shows', () => {
  async function becomeGameMaster(page: Page) {
    await takeSeat(page, 'GM');
    await expect(page.locator('gm-toolbar [aria-label^="暗闇"]')).toBeVisible({ timeout: 10000 });
  }

  async function openRemote(page: Page) {
    await rightClickPiece(page.locator('game-character').filter({ hasText: 'キャラクターA' }).first());
    await page.locator('context-menu').getByText('リモコンを表示').click();
    const remote = page.locator('remote-controller');
    await expect(remote).toBeVisible({ timeout: 10000 });
    return remote;
  }

  test('keeps an item turned off in the room settings out of both the remote controller’s resource controls and the pieces’ columns', async ({
    page,
  }) => {
    await waitAppReady(page);
    await becomeGameMaster(page);
    await openPanel(page, '部屋設定');
    const section = page.getByTestId('room-settings-controller-resources');
    await expect(section.locator('input[data-resource="器用度"]')).toBeChecked();

    // Panels can open over one another, so the press is sent straight to the checkbox.
    await section.locator('label:has(input[data-resource="器用度"])').dispatchEvent('click');
    await expect(section.locator('input[data-resource="器用度"]')).not.toBeChecked();
    // The settings are put away, as they may stand over the piece the remote controller is opened from.
    await page.locator('ui-panel', { has: section }).getByTestId('panel-close').first().dispatchEvent('click');
    await expect(section).toHaveCount(0);

    const remote = await openRemote(page);
    const choices = remote.locator('input[name="controller"]');
    await expect(choices.first()).toBeAttached();
    await expect(remote.locator('input[name="controller"][value="HP"]')).toBeAttached();
    await expect(remote.locator('input[name="controller"][value="器用度"]')).toHaveCount(0);
    await expect(remote).toContainText('HP');
    await expect(remote).not.toContainText('器用度');

    await openPanel(page, '部屋設定');
    await section.getByTestId('controller-resources-show-all').dispatchEvent('click');

    await expect(remote.locator('input[name="controller"][value="器用度"]')).toBeAttached();
    await expect(remote).toContainText('器用度');
  });
});
