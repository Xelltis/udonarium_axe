import { expect, type Page, test } from '@playwright/test';

import { cellSpot, putAwayTutorial } from '../helpers';
import {
  becomeGm,
  chooseMenu,
  closePanels,
  freeze,
  holdFlicker,
  holdSceneAt,
  hoverMenu,
  prepare,
  rightClickTable,
  settle,
  snap,
} from './fixtures';

/** The row of the open ground before the pieces the lights stand along, and the cells they stand in. */
const ROW = 16;
const CELLS = [15, 17, 19, 21];

/** Chooses, for the light standing in a cell of the row, an entry of one of its menu's lists. */
async function chooseFor(page: Page, cell: number, list: string, entry: string) {
  const menu = await rightClickTable(page, await cellSpot(page, cell + 0.5, ROW + 0.3));
  await hoverMenu(page, menu, list);
  await menu.getByText(entry, { exact: true }).last().click({ force: true });
  await settle(page);
}

/** The lights that burn with a fire stand as 3D models, their flames turned to the eye; one put out has none. */
test('lights that burn with a fire look the same at a fixed moment, and with one of them put out', async ({ page }) => {
  await prepare(page);
  await putAwayTutorial(page);
  await becomeGm(page);
  await closePanels(page);
  await freeze(page);
  for (const [index, skin] of ['松明', '壁掛け松明', '火鉢', '焚き火'].entries()) {
    const spot = await cellSpot(page, CELLS[index] + 0.5, ROW + 0.5);
    await chooseMenu(page, await rightClickTable(page, spot), '光源を作成');
    await chooseFor(page, CELLS[index], 'スキン', skin);
  }
  await expect(page.locator('light-source')).toHaveCount(4);
  const menu = await rightClickTable(page, await cellSpot(page, CELLS[2] + 0.5, ROW + 0.3));
  await chooseMenu(page, menu, '消灯する');
  await expect
    .poll(() => page.evaluate(() => window.__axeTable.sceneStats()?.models ?? 0), {
      message: 'the models of the lights',
    })
    .toBe(4);
  await holdFlicker(page, 1000);
  await holdSceneAt(page, 1000);
  await settle(page, 50);
  await snap(page, 'light-fires', { clip: { x: 540, y: 460, width: 560, height: 190 } });
});
