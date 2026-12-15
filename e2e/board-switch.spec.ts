import { expect, Page, test } from '@playwright/test';

import {
  cellSpot,
  dragAndLeave,
  openSeatDisplay,
  openTableContextMenu,
  pointerOff,
  putAwayTutorial,
  revealMenuEntry,
  rightClickPiece,
  spotOnShape,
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
   * cell of the board where one is given, else on any bare ground, going off besides when pressed at
   * the moment given.
   */
  async function setUpChest(page: Page, corner?: { col: number; row: number }, when?: 'stop' | 'enter' | 'adjacent') {
    await waitAppReady(page);
    await putAwayTutorial(page);
    await becomeRole(page, 'GM');
    await expect(page.locator('gm-toolbar [data-testid="gm-toolbar-fold"]')).toBeVisible({ timeout: 10000 });
    const at = corner ? await cellSpot(page, corner.col, corner.row) : undefined;
    const menu = await openTableContextMenu(page, at);
    await (await revealMenuEntry(page, menu, '地形を作成')).click();
    await expect(page.locator('terrain')).toHaveCount(1, { timeout: 10000 });
    await terrainMenu(page, '固定する');
    await terrainMenu(page, '地形全体にスイッチを設定');

    const editor = page.getByTestId('board-switch-editor');
    await expect(editor).toBeVisible();
    await editor.getByTestId('board-switch-label').fill('宝箱を開ける');
    await editor.getByTestId('board-switch-speaker').selectOption('host');
    await editor.getByTestId('switch-action-add').click();
    await editor.getByTestId('switch-action-add-say').click();
    await editor.getByTestId('switch-action-text').fill('ギィ…と蓋が開いた');
    if (when) {
      await editor.getByTestId(`board-switch-when-${when}`).check();
      await expect(editor.getByTestId('board-switch-approach-hint')).toBeVisible();
    }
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

  test('presses the switch on the face of a block a click lands on, marked for the master alone, and the whole block’s elsewhere', async ({
    page,
  }) => {
    await setUpChest(page, { col: 26, row: 10 });
    const chest = page.locator('[data-switch-host]');
    const id = await chest.evaluate((box) => box.closest('[data-object-id]')!.getAttribute('data-object-id')!);
    const top = (await page.locator(`terrain[data-object-id="${id}"] [data-part="top"]`).boundingBox())!;
    const onTop = { x: top.x + top.width / 2, y: top.y + top.height / 2 };
    const onSide = { x: onTop.x, y: top.y + top.height + 6 };
    await expect
      .poll(() => page.evaluate(({ x, y }) => window.__axeTable.pickAt(x, y), onSide), {
        message: 'a point of the page under the crate’s top that lands on its side',
      })
      .toBe(id);

    await page.mouse.click(onSide.x, onSide.y, { button: 'right' });
    await page.locator('context-menu li').filter({ hasText: 'この面にスイッチを設定' }).first().click();
    const editor = page.getByTestId('board-switch-editor');
    await editor.getByTestId('board-switch-label').fill('隠し戸');
    await editor.getByTestId('board-switch-speaker').selectOption('host');
    await editor.getByTestId('switch-action-add').click();
    await editor.getByTestId('switch-action-add-say').click();
    await editor.getByTestId('switch-action-text').fill('横板がずれた');
    await closePanel(page, 'スイッチ - ');

    const marks = page.getByTestId('switch-mark');
    await expect(marks.filter({ hasText: '宝箱を開ける' })).toBeVisible();
    await expect(marks.filter({ hasText: /隠し戸（.+の面）/ })).toBeVisible();
    await (await openSeatDisplay(page)).getByTestId('seat-switch-marks').click();
    await expect(marks).toHaveCount(0);
    await (await openSeatDisplay(page)).getByTestId('seat-switch-marks').click();
    await expect(marks).toHaveCount(2);

    await becomeRole(page, 'PL');
    await expect(marks).toHaveCount(0);
    await pointerOff(page);
    const chat = page.locator('chat-window');
    await expect(async () => {
      await page.mouse.click(onSide.x, onSide.y);
      await expect(chat.getByText('横板がずれた')).toHaveCount(1, { timeout: 1000 });
    }).toPass({ timeout: 10000 });
    await expect(chat.getByText('ギィ…と蓋が開いた')).toHaveCount(0);
    await expect(async () => {
      await page.mouse.click(onTop.x, onTop.y);
      await expect(chat.getByText('ギィ…と蓋が開いた')).toHaveCount(1, { timeout: 1000 });
    }).toPass({ timeout: 10000 });
    await expect(chat.getByText('横板がずれた')).toHaveCount(1);
  });

  test('shows the master a block put out of sight faint where it stood, which a click presses and its menu shows again', async ({
    page,
  }) => {
    await setUpChest(page, { col: 26, row: 10 });
    const chest = page.locator('[data-switch-host]');
    const id = await chest.evaluate((box) => box.closest('[data-object-id]')!.getAttribute('data-object-id')!);
    const top = (await page.locator(`terrain[data-object-id="${id}"] [data-part="top"]`).boundingBox())!;
    const onTop = { x: top.x + top.width / 2, y: top.y + top.height / 2 };
    const pressedAt = () => page.evaluate(({ x, y }) => window.__axeTable.pressedOrFaintAt(x, y), onTop);
    const takenAt = () => page.evaluate(({ x, y }) => window.__axeTable.pickAt(x, y), onTop);

    await terrainMenu(page, '伏せる（スイッチで見せる）');
    await expect(page.locator('terrain')).toHaveCount(0);
    await expect.poll(pressedAt, { message: 'a press on where the crate stood lands on it, faint' }).toBe(id);
    expect(await takenAt()).toBeNull();

    await pointerOff(page);
    const said = page.locator('chat-window').getByText('ギィ…と蓋が開いた');
    await expect(async () => {
      await page.mouse.click(onTop.x, onTop.y);
      await expect(said).toHaveCount(1, { timeout: 1000 });
    }).toPass({ timeout: 10000 });
    await expect(page.locator('terrain')).toHaveCount(0);

    await (await openSeatDisplay(page)).getByTestId('seat-faint-concealed').click();
    await expect.poll(pressedAt).toBeNull();
    await (await openSeatDisplay(page)).getByTestId('seat-faint-concealed').click();
    await expect.poll(pressedAt).toBe(id);

    await becomeRole(page, 'PL');
    await expect.poll(pressedAt, { message: 'a player is not shown the crate, faint or not' }).toBeNull();
    await becomeRole(page, 'GM');
    await expect.poll(pressedAt).toBe(id);

    await pointerOff(page);
    await page.mouse.click(onTop.x, onTop.y, { button: 'right' });
    await page.locator('context-menu').getByText('見せる', { exact: true }).click();
    await expect(page.locator('terrain')).toHaveCount(1);
    await expect.poll(takenAt).toBe(id);
  });

  test('sets out copies of a piece put out of sight each time a player presses, the piece itself staying hidden', async ({
    page,
  }) => {
    await waitAppReady(page);
    await putAwayTutorial(page);
    await becomeRole(page, 'GM');
    const pieces = page.locator('game-character');
    const before = await pieces.evaluateAll((all) => all.map((piece) => piece.getAttribute('data-object-id')));
    await (await openTableContextMenu(page, await cellSpot(page, 24.5, 10.5))).getByText('キャラクターを作成').click();
    await expect(pieces).toHaveCount(before.length + 1, { timeout: 10000 });
    const hidden = await pieces.evaluateAll(
      (all, known) => all.map((piece) => piece.getAttribute('data-object-id')).find((id) => !known.includes(id))!,
      before
    );
    await rightClickPiece(page.locator(`game-character[data-object-id="${hidden}"]`));
    await (await revealMenuEntry(page, page.locator('context-menu'), '伏せる（スイッチで見せる）', true)).click();
    await expect(pieces).toHaveCount(before.length);

    await (
      await revealMenuEntry(page, await openTableContextMenu(page, await cellSpot(page, 26, 10)), '地形を作成')
    ).click();
    await expect(page.locator('terrain')).toHaveCount(1, { timeout: 10000 });
    await terrainMenu(page, '固定する');
    await terrainMenu(page, '地形全体にスイッチを設定');
    const editor = page.getByTestId('board-switch-editor');
    await editor.getByTestId('board-switch-label').fill('召喚の箱');
    await editor.getByTestId('switch-action-add').click();
    await editor.getByTestId('switch-action-add-reveal').click();
    await editor.getByTestId('switch-action-target').selectOption(hidden);
    await editor.getByTestId('switch-action-copy').check();
    await editor.getByTestId('switch-action-copy-count').fill('2');
    await editor.getByTestId('switch-action-copy-count').dispatchEvent('change');
    await expect(editor.getByTestId('switch-action-copy-place')).toHaveValue('origin');
    await closePanel(page, 'スイッチ - ');

    await becomeRole(page, 'PL');
    await press(page);
    await expect(pieces).toHaveCount(before.length + 2, { timeout: 10000 });
    await expect(async () => {
      if ((await pieces.count()) === before.length + 2) await press(page);
      await expect(pieces).toHaveCount(before.length + 4, { timeout: 1000 });
    }).toPass({ timeout: 10000 });
    await expect(page.locator(`game-character[data-object-id="${hidden}"]`)).toHaveCount(0);
  });

  test('goes off as a piece is put down on a block set to go off as a walk ends on it', async ({ page }) => {
    await setUpChest(page, { col: 26, row: 10 }, 'stop');
    const pieces = page.locator('game-character');
    const before = await pieces.evaluateAll((all) => all.map((piece) => piece.getAttribute('data-object-id')));
    const menu = await openTableContextMenu(page, await cellSpot(page, 22, 10));
    await menu.getByText('キャラクターを作成').click();
    await expect(pieces).toHaveCount(before.length + 1, { timeout: 10000 });
    const made = await pieces.evaluateAll(
      (all, known) => all.map((piece) => piece.getAttribute('data-object-id')).find((id) => !known.includes(id)),
      before
    );
    const hero = page.locator(`game-character[data-object-id="${made}"]`);
    const middleOf = (col: number, row: number) =>
      page.evaluate(([x, y]) => window.__axeTable.project(x * 50, y * 50, 0)!, [col + 0.5, row + 0.5]);

    await dragAndLeave(page, await spotOnShape(hero), await middleOf(26, 10));
    await expect(page.locator('chat-window')).toContainText('ギィ…と蓋が開いた');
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
