import { test } from '@playwright/test';

import { becomeGm, closePanels, prepare, snap } from './fixtures';
import { marksAtRest, rideAOnB, standMountOnCell, useHexGridLive } from './ride-helpers';

test('a piece riding a mount stands on it, on the square grid', async ({ page }) => {
  await prepare(page);
  await becomeGm(page);
  await closePanels(page);
  await rideAOnB(page);
  await marksAtRest(page);
  await snap(page, 'ride-square');
});

test('a piece riding a mount stands on it, on a hex grid', async ({ page }) => {
  await prepare(page);
  await becomeGm(page);
  await closePanels(page);
  await useHexGridLive(page);
  await standMountOnCell(page);
  await rideAOnB(page);
  await marksAtRest(page);
  await snap(page, 'ride-hex');
});
