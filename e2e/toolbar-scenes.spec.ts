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
    await expect(bar.locator('[title="ジュークボックス"]')).toBeVisible();
    await expect(bar.getByTestId('icon-button-text')).toHaveCount(0);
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
    await expect(bar.getByTestId('icon-button-text').filter({ hasText: 'ジュークボックス' })).toBeVisible();

    await choose('場面のタブを使う');
    await expect(bar.getByTestId('toolbar-scenes')).toHaveCount(0);
    await expect(bar.locator('[title^="暗闇"]')).toBeVisible();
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
    await expect(bar.locator('[title="ジュークボックス"]')).toHaveCount(0);
    await editor.getByTestId('menu-editor-check-jukebox').check();
    await expect(bar.locator('[title="ジュークボックス"]')).toBeVisible();
    await expect(bar.locator('ui-icon-button button').last()).toHaveAttribute('title', 'ジュークボックス');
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
    await expect(bar.getByTestId('icon-button-text').filter({ hasText: 'ターゲット一覧' })).toBeVisible();

    await round.locator('button[title="ラウンドをリセット"]').dispatchEvent('click');
    await expect(bar.getByTestId('toolbar-scene-play')).toHaveAttribute('aria-pressed', 'true', { timeout: 10000 });
  });

  test('keeps a scene with more tools than fit to one row: the names that fit are written, the rest stay as icons that are pressed the same', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem('ui-toolbar-scene', JSON.stringify({ scene: 'all', follows: true, names: true }));
    });
    await waitAppReady(page);
    const bar = page.locator('pl-toolbar');
    const box = bar.locator('> div');
    const oneRow = (await box.boundingBox())!.height;

    await bar.getByTestId('toolbar-scene-battle').click();
    const names = bar.getByTestId('icon-button-text');
    await expect(names.filter({ hasText: 'ターゲット一覧' })).toBeVisible();
    const last = bar.locator('[title^="バフアイコンの大きさ"]');
    await expect(last).toBeVisible();
    await expect(last.getByTestId('icon-button-text')).toBeHidden();
    expect((await box.boundingBox())!.height).toBe(oneRow);
    const written = await names.filter({ visible: true }).count();

    const before = await last.getAttribute('title');
    await last.click();
    await expect(last).not.toHaveAttribute('title', before!);
    await expect(last.getByTestId('icon-button-text')).toBeHidden();

    await page.setViewportSize({ width: 960, height: 800 });
    await expect.poll(() => names.filter({ visible: true }).count()).toBeLessThan(written);
    expect((await box.boundingBox())!.height).toBe(oneRow);
    const inWindow = (await box.boundingBox())!;
    expect(inWindow.x).toBeGreaterThanOrEqual(0);
    expect(inWindow.x + inWindow.width).toBeLessThanOrEqual(960);

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(() => names.filter({ visible: true }).count()).toBe(written);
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
        await openPanelFrom(page, bar.locator('[title^="同行"]'));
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
