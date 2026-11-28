import { expect, test } from '@playwright/test';

import { becomeGm, openPanel, waitAppReady } from './helpers';

test.describe('the scenes of the toolbar', () => {
  test('turns the game master’s tools to the lineup of a scene, named, opens one from there, and keeps the scene over a reload', async ({
    page,
  }) => {
    await waitAppReady(page);
    await becomeGm(page);
    const bar = page.locator('gm-toolbar');
    await expect(bar.getByTestId('icon-button-text')).toHaveCount(0);

    await bar.getByTestId('toolbar-scene-stage').click();
    await expect(bar.getByTestId('toolbar-scene-stage')).toHaveAttribute('aria-pressed', 'true');
    await expect(bar.getByTestId('icon-button-text').filter({ hasText: 'ジュークボックス' })).toBeVisible();
    await expect(bar.locator('[title^="暗闇"]')).toHaveCount(0);

    await bar.locator('[title="ジュークボックス"]').click();
    await expect(page.locator('jukebox')).toBeVisible({ timeout: 10000 });

    await waitAppReady(page);
    await becomeGm(page);
    await expect(bar.getByTestId('toolbar-scene-stage')).toHaveAttribute('aria-pressed', 'true');

    await bar.getByTestId('toolbar-scene-all').click();
    await expect(bar.locator('[title^="暗闇"]')).toBeVisible();
    await expect(bar.getByTestId('icon-button-text')).toHaveCount(0);
  });

  test('turns to the fight as a round begins and back as the turn order is reset, for a seat that has it follow', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem('ui-toolbar-scene', JSON.stringify({ scene: 'play', follows: true }));
    });
    await waitAppReady(page);
    await becomeGm(page);
    const bar = page.locator('gm-toolbar');
    await expect(bar.getByTestId('toolbar-scene-play')).toHaveAttribute('aria-pressed', 'true');

    await openPanel(page, 'インベントリ');
    const panel = page.locator('ui-panel').filter({ has: page.locator('game-object-inventory') });
    await panel.locator('button[title="リッチ表示"]').dispatchEvent('click');
    await panel.locator('button[title="簡略表示（表）"]').dispatchEvent('click');
    const round = page.locator('inventory-round-view');
    await round.getByRole('button', { name: '次へ', exact: true }).dispatchEvent('click');
    await expect(bar.getByTestId('toolbar-scene-battle')).toHaveAttribute('aria-pressed', 'true', { timeout: 10000 });
    await expect(bar.getByTestId('icon-button-text').filter({ hasText: 'ターゲット一覧' })).toBeVisible();

    await round.locator('button[title="ラウンドをリセット"]').dispatchEvent('click');
    await expect(bar.getByTestId('toolbar-scene-play')).toHaveAttribute('aria-pressed', 'true', { timeout: 10000 });
  });
});
