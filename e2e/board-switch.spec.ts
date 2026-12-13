import { expect, Page, test } from '@playwright/test';

import {
  cellSpot,
  openTableContextMenu,
  putAwayTutorial,
  revealMenuEntry,
  rightClickPiece,
  takeSeat,
  waitAppReady,
} from './helpers';

/** A block the master turns into a switch speaks into the chat when a player presses it. */
test.describe('switches', () => {
  async function becomeRole(page: Page, role: 'GM' | 'PL' | '見学') {
    await takeSeat(page, role);
  }

  async function terrainMenu(page: Page, item: string) {
    await rightClickPiece(page.locator('terrain').last());
    await page.locator('context-menu li').filter({ hasText: item }).first().click();
  }

  /** A panel's close button sits under the floating toolbar, so the click is sent to it directly. */
  async function closePanel(page: Page, title: string) {
    await page
      .locator('ui-panel')
      .filter({ hasText: title })
      .locator('button')
      .filter({ hasText: /^\s*close\s*$/ })
      .first()
      .dispatchEvent('click');
    await expect(page.locator('ui-panel').filter({ hasText: title })).toHaveCount(0, { timeout: 5000 });
  }

  /**
   * A crate two cells across the master locks and makes a switch of, made centred on the corner of a
   * cell of the board where one is given, else on any bare ground.
   */
  async function setUpChest(page: Page, corner?: { col: number; row: number }) {
    await waitAppReady(page);
    await putAwayTutorial(page);
    await becomeRole(page, 'GM');
    await expect(page.locator('gm-toolbar [data-testid="gm-toolbar-fold"]')).toBeVisible({ timeout: 10000 });
    const at = corner ? await cellSpot(page, corner.col, corner.row) : undefined;
    const menu = await openTableContextMenu(page, at);
    await (await revealMenuEntry(page, menu, '地形を作成')).click();
    await expect(page.locator('terrain')).toHaveCount(1, { timeout: 10000 });
    await terrainMenu(page, '固定する');
    await terrainMenu(page, 'スイッチを設定');

    const editor = page.getByTestId('board-switch-editor');
    await expect(editor).toBeVisible();
    await editor.getByTestId('board-switch-label').fill('宝箱を開ける');
    await editor.getByTestId('board-switch-speaker').selectOption('host');
    await editor.getByTestId('switch-action-add-say').click();
    await editor.getByTestId('switch-action-text').fill('ギィ…と蓋が開いた');
    await closePanel(page, 'スイッチ - ');
  }

  async function press(page: Page) {
    const block = page.locator('[data-switch-host]');
    await expect(block).toHaveCount(1);
    await block.dispatchEvent('pointerdown', { clientX: 10, clientY: 10 });
    await block.dispatchEvent('click', { clientX: 10, clientY: 10 });
  }

  test("turns a guest's press away with why above the block, and shows in the chat under the block's name once a player presses it", async ({
    page,
  }) => {
    await setUpChest(page);
    await becomeRole(page, '見学');

    await press(page);

    await expect(page.locator('[data-testid="terrain-switch-label"]')).toContainText('見学中は押せません');
    await expect(page.locator('chat-window')).not.toContainText('ギィ…と蓋が開いた');

    await becomeRole(page, 'PL');
    await expect(page.locator('[data-testid="terrain-switch-label"]')).toContainText('宝箱を開ける');

    await press(page);

    await expect(page.locator('chat-window')).toContainText('ギィ…と蓋が開いた', { timeout: 10000 });
  });

  test('lets a piece walking the dungeon press the switch ahead, by looking into it with Space and by a click on it in the view', async ({
    page,
  }) => {
    await setUpChest(page, { col: 26, row: 10 });
    const before = new Set(
      await page
        .locator('game-character')
        .evaluateAll((all) => all.map((piece) => piece.getAttribute('data-object-id')))
    );
    const menu = await openTableContextMenu(page, await cellSpot(page, 24.5, 10.5));
    await menu.getByText('キャラクターを作成').click();
    await expect(page.locator('game-character')).toHaveCount(before.size + 1, { timeout: 10000 });
    const made = await page
      .locator('game-character')
      .evaluateAll(
        (all, known) => all.map((piece) => piece.getAttribute('data-object-id')).find((id) => !known.includes(id)),
        [...before]
      );
    await rightClickPiece(page.locator(`game-character[data-object-id="${made}"]`));
    await (await revealMenuEntry(page, page.locator('context-menu'), 'このコマの視点で見る')).click();
    const view = page.locator('first-person-view');
    await expect(view.getByTestId('first-person-examine')).toBeVisible({ timeout: 10000 });
    await expect(view.getByTestId('first-person-switch')).toHaveCount(0);

    await page.keyboard.press('KeyE');
    await expect(view.getByTestId('first-person-switch')).toBeVisible();
    await page.keyboard.press('Space');
    const said = page.locator('chat-window').getByText('ギィ…と蓋が開いた');
    await expect(said).toHaveCount(1, { timeout: 10000 });

    const spot = await view.getByTestId('first-person-scene').evaluate((scene) => {
      const box = scene.getBoundingClientRect();
      const y = box.top + box.height / 2;
      for (let x = box.left + box.width * 0.52; x < box.left + box.width * 0.75; x += 10) {
        if (document.elementFromPoint(x, y) === scene) return { x, y };
      }
      return null;
    });
    expect(spot, 'a point of the view right of its middle, on the crate, that no panel lies over').not.toBeNull();
    await expect(async () => {
      await page.mouse.click(spot!.x, spot!.y);
      await expect(said).toHaveCount(2, { timeout: 1000 });
    }).toPass({ timeout: 10000 });
  });
});
