import { Page, test } from '@playwright/test';

import { createCharacter, drawSampleModels, markTarget } from '../helpers';
import { piece } from '../see-through-helpers';
import { becomeGm, closePanels, prepare, snap } from './fixtures';
import { marksAtRest, rideAOnB, standMountOnCell, useHexGridLive } from './ride-helpers';

/**
 * Has this browser look at the table straight down, with north held at the top, the pieces bare of
 * their pedestals and shadows, and their names and bars under them, from the page's first drawing.
 */
async function lookStraightDownWithAllThree(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('ui-view-mode', 'flat');
    localStorage.setItem('axe.topDown.look', 'north bare below');
  });
}

/**
 * Sets out what the look is read by beside the sample room's pieces, large ones among them: a mount
 * with its rider, a piece aimed at, whose ring stays, and a piece with no picture, whose pedestal stays.
 */
async function setTheScene(page: Page) {
  await rideAOnB(page);
  const aimed = await piece(page, 'キャラクターC').getAttribute('data-object-id');
  await markTarget(page, aimed ?? '');
  await createCharacter(page);
  await page.mouse.move(5, 400);
  await marksAtRest(page);
}

test('a square table seen from straight above holds north up, leaves the pedestals and shadows out, and hangs names and bars under the pieces', async ({
  page,
}) => {
  await drawSampleModels(page);
  await lookStraightDownWithAllThree(page);
  await prepare(page);
  await becomeGm(page);
  await closePanels(page);
  await setTheScene(page);
  await snap(page, 'top-down-look-square');
});

test('a hex table seen from straight above leaves the hex rings out and hangs names and bars under the hexes', async ({
  page,
}) => {
  await lookStraightDownWithAllThree(page);
  await prepare(page);
  await becomeGm(page);
  await closePanels(page);
  await useHexGridLive(page);
  await standMountOnCell(page);
  await setTheScene(page);
  await snap(page, 'top-down-look-hex');
});
