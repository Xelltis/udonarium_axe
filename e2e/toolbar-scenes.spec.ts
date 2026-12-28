import { expect, test } from '@playwright/test';

import { becomeGm, openPanel, openPanelFrom, waitAppReady } from './helpers';

test.describe('the scenes of the toolbar', () => {
  test('turns the game master’s tools to the lineup of a scene, by marks alone, opens one from there, and keeps the scene over a reload', async ({
    page,
  }) => {
    await waitAppReady(page);
    await becomeGm(page);
    const bar = page.locator('gm-toolbar');
    await expect(bar.getByTestId('icon-button-text')).toHaveCount(0);

    await bar.getByTestId('toolbar-scene-stage').click();
    await expect(bar.getByTestId('toolbar-scene-stage')).toHaveAttribute('aria-pressed', 'true');
    await expect(bar.locator('[aria-label="ジュークボックス"]')).toBeVisible();
    await expect(bar.getByTestId('icon-button-text')).toHaveCount(0);
    await expect(bar.locator('[aria-label^="暗闇"]')).toHaveCount(0);

    await bar.locator('[aria-label="ジュークボックス"]').click();
    await expect(page.locator('jukebox')).toBeVisible({ timeout: 10000 });

    await waitAppReady(page);
    await becomeGm(page);
    await expect(bar.getByTestId('toolbar-scene-stage')).toHaveAttribute('aria-pressed', 'true');

    await bar.getByTestId('toolbar-scene-all').click();
    await expect(bar.locator('[aria-label^="暗闇"]')).toBeVisible();
    await expect(bar.getByTestId('icon-button-text')).toHaveCount(0);
  });

  test('sets the game master’s tools from the ⋯ of their tabs: names on the buttons, the tabs put away and back, and the lineup picked from a list', async ({
    page,
  }) => {
    await waitAppReady(page);
    await becomeGm(page);
    const bar = page.locator('gm-toolbar');
    const menu = page.locator('context-menu');
    const choose = async (name: string) => {
      await bar.getByTestId('toolbar-scenes-more').click();
      await menu.getByText(name).click();
    };
    await bar.getByTestId('toolbar-scene-stage').click();

    await choose('ボタンに名前を添える');
    await expect(bar.getByTestId('icon-button-text').filter({ hasText: /ジューク.?ボックス/ })).toBeVisible();

    await choose('場面のタブを使う');
    await expect(bar.getByTestId('toolbar-scenes')).toHaveCount(0);
    await expect(bar.locator('[aria-label^="暗闇"]')).toBeVisible();
    await waitAppReady(page);
    await becomeGm(page);
    await expect(bar.getByTestId('toolbar-scenes')).toHaveCount(0);
    await choose('場面のタブを使う');
    await expect(bar.getByTestId('toolbar-scene-stage')).toHaveAttribute('aria-pressed', 'true');

    await choose('並びを編集…');
    const editor = page.locator('ui-panel').filter({ has: page.getByTestId('menu-editor-toolbar') });
    await expect(editor.getByTestId('menu-editor-scene-stage')).toHaveAttribute('aria-pressed', 'true');
    await editor.getByTestId('menu-editor-checklist-toggle').click();
    await editor.getByTestId('menu-editor-check-jukebox').uncheck();
    await expect(bar.locator('[aria-label="ジュークボックス"]')).toHaveCount(0);
    await editor.getByTestId('menu-editor-check-jukebox').check();
    await expect(bar.locator('[aria-label="ジュークボックス"]')).toBeVisible();
    await expect(bar.locator('ui-icon-button button').last()).toHaveAttribute('aria-label', 'ジュークボックス');
  });

  test('turns to the fight as a round begins and back as the turn order is reset, for a seat that has it follow', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem('ui-toolbar-scene', JSON.stringify({ scene: 'play', follows: true, names: true }));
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
    await expect(bar.getByTestId('icon-button-text').filter({ hasText: 'ターゲット' })).toBeVisible();

    await round.locator('button[title="ラウンドをリセット"]').dispatchEvent('click');
    await expect(bar.getByTestId('toolbar-scene-play')).toHaveAttribute('aria-pressed', 'true', { timeout: 10000 });
  });

  test('keeps to one row in a narrow window: the names that fit are written, and the tools that do not are listed under the »', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem('ui-toolbar-scene', JSON.stringify({ scene: 'battle', follows: false, names: true }));
    });
    await waitAppReady(page);
    await becomeGm(page);
    const bar = page.locator('gm-toolbar');
    const box = bar.locator('> div');
    const more = bar.getByTestId('gm-toolbar-more');
    const names = bar.locator('[data-button-name]:not([data-left-out])');
    await expect(names.filter({ hasText: 'ターゲット' })).toBeVisible();
    await expect(more).toBeHidden();
    const oneRow = (await box.boundingBox())!.height;
    const written = await names.count();

    await page.setViewportSize({ width: 820, height: 800 });
    await expect.poll(() => names.count()).toBeLessThan(written);
    expect((await box.boundingBox())!.height).toBe(oneRow);

    await bar.getByTestId('toolbar-scene-now').click();
    await page.locator('context-menu').getByText('すべて').click();
    await expect(more).toBeVisible();
    const narrow = (await box.boundingBox())!;
    expect(narrow.height).toBe(oneRow);
    expect(narrow.x).toBeGreaterThanOrEqual(0);
    expect(narrow.x + narrow.width).toBeLessThanOrEqual(820);
    const buffs = bar.getByTestId('toolbar-buffs');
    await expect(buffs).toBeHidden();
    await expect(buffs).toHaveAttribute('aria-pressed', 'true');
    await more.click();
    await page.locator('context-menu').getByText('バフ', { exact: true }).click();
    await expect(buffs).toHaveAttribute('aria-pressed', 'false');

    await page.setViewportSize({ width: 1280, height: 800 });
    await bar.getByTestId('toolbar-scene-battle').click();
    await expect.poll(() => names.count()).toBe(written);
    await expect(more).toBeHidden();
  });

  test('stays along the top on every scene, where it stood, with the order of turns in sight under it', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await waitAppReady(page);
    await becomeGm(page);
    const bar = page.locator('gm-toolbar > div');
    await openPanel(page, 'インベントリ');
    const panel = page.locator('ui-panel').filter({ has: page.locator('game-object-inventory') });
    await panel.locator('button[title="リッチ表示"]').dispatchEvent('click');
    await panel.locator('button[title="簡略表示（表）"]').dispatchEvent('click');
    await page
      .locator('inventory-round-view')
      .getByRole('button', { name: '次へ', exact: true })
      .dispatchEvent('click');
    await expect(bar.getByTestId('gm-turn')).toBeVisible({ timeout: 10000 });
    const faces = page.locator('turn-bar > *').first();
    await expect(faces).toBeVisible();

    const stood = (await bar.boundingBox())!;
    for (const scene of ['prepare', 'play', 'battle', 'stage', 'all']) {
      await bar.getByTestId(`toolbar-scene-${scene}`).click();
      await expect(bar.getByTestId(`toolbar-scene-${scene}`)).toHaveAttribute('aria-pressed', 'true');
      const now = (await bar.boundingBox())!;
      expect([now.x, now.y, now.height], scene).toEqual([stood.x, stood.y, stood.height]);
      expect(now.y + now.height, scene).toBeLessThanOrEqual((await faces.boundingBox())!.y + 1);
    }
  });

  for (const mode of ['initiative', 'faction'] as const) {
    test(`keeps the game master’s bar as wide, where it stands and named the same while turns pass, the round taken by ${mode}`, async ({
      page,
    }) => {
      await page.addInitScript(() => {
        localStorage.setItem('ui-toolbar-scene', JSON.stringify({ scene: 'battle', follows: false, names: true }));
      });
      await waitAppReady(page);
      await becomeGm(page);
      const bar = page.locator('gm-toolbar');
      if (mode === 'faction') {
        await openPanel(page, '部屋設定');
        await page.getByTestId('room-settings-tab-battle').click();
        await page.locator('select[name="turnOrderMode"]').selectOption('faction');
        await bar.getByTestId('toolbar-scene-all').click();
        await openPanelFrom(page, bar.locator('[aria-label^="同行"]'));
        const sides = page.locator('input[name="party-name"]');
        await expect(sides.first()).toBeVisible();
        for (const side of await sides.all())
          await side.fill(`${await side.inputValue()}・とても長い名前をつけた陣営のなまえです`);
        await bar.getByTestId('toolbar-scene-battle').click();
      }
      const box = bar.locator('> div');
      const turn = bar.getByTestId('gm-turn');
      const said = async () =>
        (await turn.textContent())!
          .replace(/chevron_(left|right)/g, '')
          .replace(/\s+/g, ' ')
          .trim();
      const drawn = async () => {
        const next = (await turn.locator('button').last().boundingBox())!;
        const room = (await turn.boundingBox())!;
        return {
          box: await box.boundingBox(),
          written: await bar.getByTestId('icon-button-text').filter({ visible: true }).count(),
          nextIsInItsRoom: next.x + next.width <= room.x + room.width + 0.5,
        };
      };

      await openPanel(page, 'インベントリ');
      const panel = page.locator('ui-panel').filter({ has: page.locator('game-object-inventory') });
      await panel.locator('button[title="リッチ表示"]').dispatchEvent('click');
      await panel.locator('button[title="簡略表示（表）"]').dispatchEvent('click');
      const next = page.locator('inventory-round-view').getByRole('button', { name: '次へ', exact: true });
      await next.dispatchEvent('click');
      await expect(turn).toBeVisible({ timeout: 10000 });

      const first = await drawn();
      expect(first.nextIsInItsRoom).toBe(true);
      const lengths = new Set([(await said()).length]);
      for (let step = 0; step < 8 && lengths.size < 3; step++) {
        const before = await said();
        await next.dispatchEvent('click');
        await expect.poll(said).not.toBe(before);
        lengths.add((await said()).length);
        expect(await drawn(), await said()).toEqual(first);
      }
      expect(lengths.size, 'what the turn said came in several lengths').toBeGreaterThan(2);
      if (mode === 'faction') {
        const side = turn.getByTestId('gm-turn-side');
        await expect(side).toBeVisible();
        expect(
          await side.evaluate((badge) => badge.scrollWidth > badge.clientWidth),
          'the side’s name is cut short'
        ).toBe(true);
        expect((await turn.getByTestId('gm-turn-name').boundingBox())!.width, 'room left for the name').toBeGreaterThan(
          40
        );
      }
    });
  }
});
