import { expect, Locator, Page, test } from '@playwright/test';

import {
  cellSpot,
  closeFabMenu,
  dragAndLeave,
  openSeatDisplay,
  openTableContextMenu,
  pointerOff,
  putAwayTutorial,
  revealMenuEntry,
  rightClickPiece,
  say,
  speakAs,
  spotOnShape,
  takeSeat,
  waitAppReady,
} from './helpers';
import { row, sectionCard } from './mobile/sheet-helpers';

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
    // What the panel stood over is under the pointer now, and a piece there would open its detail over the table.
    await pointerOff(page);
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

  /** Puts the tutorial away and takes the master's seat, on a table ready for blocks to be made. */
  async function setUpTable(page: Page) {
    await waitAppReady(page);
    await putAwayTutorial(page);
    await becomeRole(page, 'GM');
    await expect(page.locator('gm-toolbar [data-testid="gm-toolbar-fold"]')).toBeVisible({ timeout: 10000 });
    await closeFabMenu(page);
  }

  /** Picks an entry of a block's menu, opening the entry above it first where one is given. */
  async function blockMenu(block: Locator, item: string, under?: string) {
    const page = block.page();
    await rightClickPiece(block);
    const entries = page.locator('context-menu li');
    if (under) await entries.filter({ hasText: under }).first().hover();
    await entries.filter({ hasText: item }).first().click();
    await expect(page.locator('context-menu')).toHaveCount(0, { timeout: 5000 });
  }

  /**
   * A block the master makes on bare ground and locks, so that a press does not drag it: on the cell
   * given, else wherever the table's menu finds bare ground.
   */
  async function makeBlock(page: Page, cell?: { col: number; row: number }): Promise<Locator> {
    const blocks = page.locator('terrain');
    const known = await blocks.evaluateAll((all) => all.map((one) => one.getAttribute('data-object-id') ?? ''));
    const at = cell ? await cellSpot(page, cell.col, cell.row) : undefined;
    await (await revealMenuEntry(page, await openTableContextMenu(page, at), '地形を作成')).click();
    await expect(blocks).toHaveCount(known.length + 1, { timeout: 10000 });
    const made = await blocks.evaluateAll(
      (all, before) => all.map((one) => one.getAttribute('data-object-id') ?? '').find((id) => !before.includes(id))!,
      known
    );
    const block = page.locator(`terrain[data-object-id="${made}"]`);
    await blockMenu(block, '固定する');
    return block;
  }

  /** Opens the switch of a whole block for the master to set, named as given. */
  async function setSwitchOf(block: Locator, label: string): Promise<Locator> {
    await blockMenu(block, '地形全体にスイッチを設定');
    const editor = block.page().getByTestId('board-switch-editor');
    await expect(editor).toBeVisible();
    await editor.getByTestId('board-switch-label').fill(label);
    return editor;
  }

  /** Adds an action of the kind given at the end of the list given. */
  async function addAction(list: Locator, kind: string) {
    await list.getByTestId('switch-action-add').last().click();
    await list.page().getByTestId(`switch-action-add-${kind}`).click();
  }

  /** Writes a number into a field that takes it as it is let go of. */
  async function setNumber(field: Locator, value: string) {
    await field.fill(value);
    await field.dispatchEvent('change');
  }

  /** Presses the switch of a block as a click lands on it. */
  async function pressBlock(block: Locator) {
    const host = block.locator('[data-switch-host]');
    await expect(host).toHaveCount(1);
    await host.dispatchEvent('pointerdown', { clientX: 10, clientY: 10 });
    await host.dispatchEvent('click', { clientX: 10, clientY: 10 });
  }

  /**
   * Presses a switch pressed a moment ago again until what is looked for shows: a press that comes
   * while the last is still being done, or straight after it, is let go of without a word.
   */
  async function pressAgainUntil(block: Locator, shown: () => Promise<void>) {
    await expect(async () => {
      await pressBlock(block);
      await shown();
    }).toPass({ timeout: 10000 });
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

  test('opens a door with a lever a player pulls, and shuts it again with the next pull', async ({ page }) => {
    await setUpTable(page);
    const door = await makeBlock(page, { col: 22, row: 10 });
    await blockMenu(door, '開き戸', '扉の開き方');
    await expect(door).toHaveAttribute('data-door', 'closed');
    const doorId = (await door.getAttribute('data-object-id'))!;

    const lever = await makeBlock(page, { col: 26, row: 10 });
    const editor = await setSwitchOf(lever, 'レバー');
    await editor.getByTestId('board-switch-flow-toggle').check();
    await addAction(editor, 'door');
    await editor.getByTestId('switch-action-target').selectOption(doorId);
    await editor.getByTestId('switch-action-door-move').selectOption('open');
    await editor.getByTestId('board-switch-list-off').click();
    await addAction(editor, 'door');
    await editor.getByTestId('switch-action-target').selectOption(doorId);
    await editor.getByTestId('switch-action-door-move').selectOption('close');
    await closePanel(page, 'スイッチ - ');

    await becomeRole(page, 'PL');
    await pressBlock(lever);
    await expect(door).toHaveAttribute('data-door', 'open', { timeout: 10000 });
    await pressAgainUntil(lever, () => expect(door).toHaveAttribute('data-door', 'closed', { timeout: 1000 }));
  });

  test('opens a chest for the piece holding a key on its sheet, using the key up, and turns the next press away', async ({
    page,
  }) => {
    await setUpTable(page);
    const pieces = page.locator('game-character');
    const known = await pieces.evaluateAll((all) => all.map((piece) => piece.getAttribute('data-object-id') ?? ''));
    await (await revealMenuEntry(page, await openTableContextMenu(page), 'キャラクターを作成')).click();
    await expect(pieces).toHaveCount(known.length + 1, { timeout: 10000 });
    const made = await pieces.evaluateAll(
      (all, before) =>
        all.map((piece) => piece.getAttribute('data-object-id') ?? '').find((id) => !before.includes(id))!,
      known
    );
    await rightClickPiece(page.locator(`game-character[data-object-id="${made}"]`));
    await page.locator('context-menu').getByText('詳細を表示').click();
    const sheet = page.locator('game-character-sheet');
    await expect(sheet).toBeVisible({ timeout: 10000 });
    const resources = sectionCard(sheet, 'リソース');
    await resources.getByTestId('group-add-field-in-view').first().click();
    await page.getByTestId('add-field').locator('[role="radio"][data-type="number"]').click();
    await page.getByTestId('field-editor-name').fill('鍵');
    await page.getByTestId('field-editor-name').press('Enter');
    await page.getByTestId('bottom-sheet-close').click();
    const key = row(resources, '鍵').locator('input[type="number"]').first();
    await setNumber(key, '1');
    await expect(key).toHaveValue('1');

    const chest = await makeBlock(page);
    const editor = await setSwitchOf(chest, '宝箱');
    await editor.getByTestId('board-switch-requirements-toggle').click();
    await editor.getByTestId('switch-requirement-add-sheet').click();
    await editor.getByTestId('switch-weighed-name').fill('鍵');
    await setNumber(editor.getByTestId('switch-weighed-value'), '1');
    await setNumber(editor.getByTestId('switch-requirement-consume'), '1');
    await editor.getByTestId('board-switch-refusal').fill('鍵がかかっている');
    await addAction(editor, 'say');
    await editor.getByTestId('switch-action-text').fill('カチリと鍵が回った');
    await closePanel(page, 'スイッチ - ');

    await becomeRole(page, 'PL');
    await speakAs(page, '新しいキャラクター', '宝箱を調べる');
    await pressBlock(chest);
    const opened = page.locator('chat-window').getByText('カチリと鍵が回った');
    await expect(opened).toHaveCount(1, { timeout: 10000 });
    await expect(key).toHaveValue('0', { timeout: 10000 });

    await pressAgainUntil(chest, () =>
      expect(chest.getByTestId('terrain-switch-label')).toContainText('鍵がかかっている', { timeout: 1000 })
    );
    await expect(opened).toHaveCount(1);
  });

  test('opens a gate once three levers are pulled, each counting on a flag of the room', async ({ page }) => {
    await setUpTable(page);
    const levers: Locator[] = [];
    for (const index of [0, 1, 2]) {
      const lever = await makeBlock(page);
      const editor = await setSwitchOf(lever, `レバー${index + 1}`);
      await editor.getByTestId('board-switch-requirements-toggle').click();
      await editor.getByTestId('board-switch-repeat').selectOption('once');
      await addAction(editor, 'flag');
      await editor.getByTestId('switch-action-flag-name').fill('レバー');
      await editor.getByTestId('switch-action-flag-move').selectOption('add');
      await setNumber(editor.getByTestId('switch-action-flag-value'), '1');
      await closePanel(page, 'スイッチ - ');
      levers.push(lever);
    }
    const gate = await makeBlock(page);
    const editor = await setSwitchOf(gate, '門');
    await editor.getByTestId('board-switch-requirements-toggle').click();
    await editor.getByTestId('switch-requirement-add-flag').click();
    await editor.getByTestId('switch-weighed-name').fill('レバー');
    await setNumber(editor.getByTestId('switch-weighed-value'), '3');
    await editor.getByTestId('board-switch-refusal').fill('門はびくともしない');
    await addAction(editor, 'say');
    await editor.getByTestId('switch-action-text').fill('門がゆっくりと開いた');
    await closePanel(page, 'スイッチ - ');

    await becomeRole(page, 'PL');
    const opened = page.locator('chat-window').getByText('門がゆっくりと開いた');
    await pressBlock(gate);
    await expect(gate.getByTestId('terrain-switch-label')).toContainText('門はびくともしない', { timeout: 10000 });
    for (const lever of levers.slice(0, 2)) await pressBlock(lever);
    await pressAgainUntil(levers[0], () =>
      expect(levers[0].getByTestId('terrain-switch-label')).toContainText('もう押せません', { timeout: 1000 })
    );
    await expect(gate.getByTestId('terrain-switch-label')).not.toContainText('門はびくともしない', { timeout: 5000 });
    await pressAgainUntil(gate, () =>
      expect(gate.getByTestId('terrain-switch-label')).toContainText('門はびくともしない', { timeout: 1000 })
    );
    await expect(opened).toHaveCount(0);

    await pressBlock(levers[2]);
    await expect(async () => {
      await pressBlock(gate);
      await expect(opened).toHaveCount(1, { timeout: 1000 });
    }).toPass({ timeout: 10000 });
  });

  test('asks the player in a box which way to go, and does what the choice picked says', async ({ page }) => {
    await setUpTable(page);
    const altar = await makeBlock(page);
    const editor = await setSwitchOf(altar, '祭壇');
    await addAction(editor, 'choice');
    await editor.getByTestId('switch-choice-prompt').fill('どちらの宝玉を捧げますか？');
    const arms = editor.getByTestId('switch-choice-arm');
    await expect(arms).toHaveCount(2);
    for (const [index, [label, line]] of [
      ['赤の宝玉', '炎が燃え上がった'],
      ['青の宝玉', '水が湧き出した'],
    ].entries()) {
      const arm = arms.nth(index);
      await arm.getByTestId('switch-choice-label').fill(label);
      await addAction(arm, 'say');
      await arm.getByTestId('switch-action-text').fill(line);
    }
    await closePanel(page, 'スイッチ - ');

    await becomeRole(page, 'PL');
    await pressBlock(altar);
    const box = page.getByTestId('switch-choice-dialog');
    await expect(box).toContainText('どちらの宝玉を捧げますか？', { timeout: 10000 });
    await box.getByTestId('switch-choice-option').filter({ hasText: '青の宝玉' }).click();

    await expect(page.locator('chat-window')).toContainText('水が湧き出した', { timeout: 10000 });
    await expect(page.locator('chat-window')).not.toContainText('炎が燃え上がった');
    await expect(box).toHaveCount(0);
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

  test('goes off as the result of a roll is said, each word of its own doing what is set for it', async ({ page }) => {
    await setUpTable(page);
    const shelf = await makeBlock(page);
    const editor = await setSwitchOf(shelf, '宝の棚');
    await editor.getByTestId('board-switch-when-heard').check();
    await editor.getByTestId('board-switch-when-press').uncheck();
    const words = editor.getByTestId('switch-heard-word');
    for (const [at, [text, line]] of [
      ['(1D1) → 1', '防弾盾が見つかった'],
      ['(1D1) → 2', '上級防弾盾が見つかった'],
    ].entries()) {
      if ((await words.count()) <= at) await editor.getByTestId('switch-heard-add').click();
      const word = words.nth(at);
      await word.getByTestId('switch-heard-text').fill(text);
      if ((await word.getByTestId('switch-heard-own').getAttribute('aria-expanded')) !== 'true')
        await word.getByTestId('switch-heard-own').click();
      await addAction(word, 'say');
      await word.getByTestId('switch-action-text').fill(line);
    }
    await editor.getByTestId('switch-heard-try').fill('DiceBot : (1D1) → 1');
    await expect(words.nth(0)).toHaveAttribute('data-fits', 'true');
    await expect(words.nth(1)).toHaveAttribute('data-fits', 'false');
    await editor.getByTestId('switch-heard-from').selectOption({ label: 'ダイスの結果だけ' });
    await closePanel(page, 'スイッチ - ');

    const lines = ['棚には(1D1) → 1とある', 'DiceBot : (1D1) → 1', '上級防弾盾が見つかった', '防弾盾が見つかった'];
    const told = async () => {
      const said = await page.locator('chat-window chat-message').allInnerTexts();
      return said.flatMap((text) => lines.find((line) => text.includes(line)) ?? []);
    };
    await say(page, lines[0]);
    await say(page, '1D1');
    await expect.poll(told, { timeout: 10000 }).toEqual([lines[0], lines[1], lines[3]]);
  });
});
