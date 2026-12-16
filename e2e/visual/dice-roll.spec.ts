import { expect, test } from '@playwright/test';

import { cellSpot, putAwayTutorial, sendMenuEvent } from '../helpers';
import {
  chooseMenu,
  closePanels,
  freeze,
  hoverMenu,
  prepare,
  pressMenu,
  rightClickTable,
  settle,
  snap,
} from './fixtures';

/**
 * One die rolled on the table, the starting table's tutorial put away first, with the dice it sets
 * out. The pointer is taken off the pieces once the die is made, as where the menu left it a piece's
 * detail would open over the scene and its handles would stay out a while after, and the roll is
 * chosen with no pointer, so nothing it leaves has to be waited out past the moment shot.
 */
test('a rolling die looks the same a quarter second in', async ({ page }) => {
  await prepare(page);
  await putAwayTutorial(page);
  await closePanels(page);
  await freeze(page);
  const menu = await rightClickTable(page, await cellSpot(page, 25.5, 11.5));
  await hoverMenu(page, menu, 'ダイスを作成');
  await chooseMenu(page, menu, 'D6');
  await expect(page.locator('dice-symbol')).toHaveCount(1);
  await page.mouse.move(4, 796);
  await settle(page, 700);
  await sendMenuEvent(page.locator('dice-symbol').first());
  await settle(page);
  const dieMenu = page.locator('context-menu');
  await expect(dieMenu.locator('li').first()).toBeVisible();
  await page.evaluate(() => {
    Math.random = () => 0.42;
  });
  await pressMenu(page, dieMenu, 'ダイスを振る');
  await settle(page);
  await settle(page, 250);
  await snap(page, 'dice-roll', { animationAt: 250 });
});
