import { expect, Locator, Page, test } from '@playwright/test';

import { sendMenuEvent } from '../helpers';
import {
  becomeGm,
  chooseMenu,
  closePanels,
  freeze,
  prepare,
  rightClickTable,
  settle,
  settleLazy,
  snap,
} from './fixtures';

/**
 * Runs the held clock on a little at a time until the page shows what is waited for: the switch's
 * menu does its work in code loaded when first asked, which arrives in real time.
 */
async function runUntil(page: Page, shown: () => Promise<boolean>, message: string) {
  await expect
    .poll(
      async () => {
        if (await shown()) return true;
        await page.clock.runFor(40);
        return false;
      },
      { timeout: 20_000, intervals: [100], message }
    )
    .toBe(true);
}

/** Picks an entry of the menu of a thing on the table, the menu opened as a right click opens it. */
async function thingMenu(page: Page, thing: Locator, entry: string) {
  await sendMenuEvent(thing);
  await settle(page, 400);
  const menu = page.locator('context-menu');
  await expect(menu.locator('li').first()).toBeVisible({ timeout: 7000 });
  await menu.locator('li').filter({ hasText: entry }).first().click({ force: true });
  await settle(page, 400);
  await expect(menu).toHaveCount(0);
}

/**
 * The first point of the page along the row from the one given, rightwards, where the table lies bare
 * a cell round about: nothing of the page, nothing a canvas draws and no panel there. The starting
 * table is the same each run, so the point is too.
 */
function bareSpotFrom(page: Page, from: { x: number; y: number }): Promise<{ x: number; y: number }> {
  return page.evaluate(({ x, y }) => {
    const hooks = window.__axeTable;
    const bare = (at: { x: number; y: number }) => {
      const front = document.elementFromPoint(at.x, at.y);
      return (
        !!front?.closest('#app-table-layer') &&
        !front.closest('[data-object-id], ui-panel') &&
        hooks.drawnAt(at.x, at.y) === null &&
        hooks.pickAt(at.x, at.y) === null
      );
    };
    const around = [-60, 0, 60];
    for (let dx = 0; dx < 600; dx += 30) {
      const spot = { x: x + dx, y };
      if (around.every((ax) => around.every((ay) => bare({ x: spot.x + ax, y: spot.y + ay })))) return spot;
    }
    throw new Error('no bare table along the row');
  }, from);
}

/** Makes a thing from the table's menu on bare table along a row of the page, and answers the one made. */
async function makeAt(page: Page, kind: 'terrain' | 'game-character', entry: string, from: { x: number; y: number }) {
  const things = page.locator(kind);
  const known = await things.evaluateAll((all) => all.map((one) => one.getAttribute('data-object-id') ?? ''));
  const spot = await bareSpotFrom(page, from);
  const layer = (await page.locator('#app-table-layer').boundingBox())!;
  await chooseMenu(page, await rightClickTable(page, { x: spot.x - layer.x, y: spot.y - layer.y }), entry);
  await expect(things).toHaveCount(known.length + 1);
  const made = await things.evaluateAll(
    (all, before) => all.map((one) => one.getAttribute('data-object-id') ?? '').find((id) => !before.includes(id))!,
    known
  );
  await settle(page, 400);
  return page.locator(`${kind}[data-object-id="${made}"]`);
}

/**
 * A block and a piece the master has put out of sight, which the master's table draws faint where
 * they stood: the block as its faces, the piece with a plate the size of its base under it.
 */
test('shows the master a block and a piece put out of sight faint where they stood', async ({ page }) => {
  await prepare(page);
  await becomeGm(page);
  await closePanels(page);
  await freeze(page);

  const block = await makeAt(page, 'terrain', '地形を作成', { x: 1054, y: 276 });
  const piece = await makeAt(page, 'game-character', 'キャラクターを作成', { x: 1054, y: 470 });
  await thingMenu(page, block, '伏せる（スイッチで見せる）');
  await runUntil(page, async () => (await block.count()) === 0, 'the block put out of sight');
  await thingMenu(page, piece, '伏せる（スイッチで見せる）');
  await runUntil(page, async () => (await piece.count()) === 0, 'the piece put out of sight');
  await settle(page, 400);

  await snap(page, 'switch-faint-concealed');
});

/** A block with a switch, marked over it for the master, as the display menu shows the switches from the start. */
test('marks the switch of a block for the master', async ({ page }) => {
  await prepare(page);
  await becomeGm(page);
  await closePanels(page);
  await freeze(page);

  const block = await makeAt(page, 'terrain', '地形を作成', { x: 1054, y: 276 });
  await thingMenu(page, block, '固定する');
  await thingMenu(page, block, '地形全体にスイッチを設定');
  const editor = page.getByTestId('board-switch-editor');
  await settleLazy(page, editor);
  await expect(editor).toBeVisible();
  await editor.getByTestId('board-switch-label').fill('宝箱');
  await closePanels(page);
  const marks = page.getByTestId('switch-mark');
  await settleLazy(page, marks);
  await expect(marks).toHaveCount(1);
  await settle(page, 400);

  await snap(page, 'switch-marks');
});
