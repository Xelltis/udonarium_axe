import { expect, Locator, Page, test } from '@playwright/test';

import {
  clickSeeded,
  closePanels,
  freeze,
  hoverMenu,
  menuEntry,
  prepare,
  rightClickTable,
  settle,
  snap,
} from './fixtures';

/**
 * Chooses an entry of the menu in the same moment as the page's randomness is started over, with no
 * frame between: the table drawn on a canvas takes numbers from it as it makes its parts, and the
 * ground effect made takes its identifier from it, which sets how far along its motion is.
 */
async function chooseSeeded(page: Page, menu: Locator, text: string) {
  await clickSeeded(await menuEntry(page, menu, text));
  await settle(page);
}

/**
 * The kinds that between them draw every part the areas are put together from: ground that shines by
 * itself and ground that does not, bubbles and smoke; sheets of haze; blades strewn about; things lit
 * by the table that throw shadows, gathered in clumps; one large thing to an area; and things in rows.
 */
for (const [group, kind, name] of [
  ['水と液体', '毒沼', 'ambience-swamp'],
  ['火と煙', '溶岩', 'ambience-lava'],
  ['霧と風', '瘴気', 'ambience-miasma'],
  ['草木と生き物', '草むら', 'ambience-grass'],
  ['草木と生き物', 'きのこと胞子', 'ambience-mushrooms'],
  ['魔法', '結界', 'ambience-barrier'],
  ['仕掛け', '針の床', 'ambience-spikes'],
] as const) {
  test(`the ${name} ground looks the same one second in`, async ({ page }) => {
    await prepare(page);
    await closePanels(page);
    await freeze(page);
    const menu = await rightClickTable(page, { x: 1045, y: 498 });
    await hoverMenu(page, menu, '環境エフェクトを置く');
    await hoverMenu(page, menu, group);
    await chooseSeeded(page, menu, kind);
    await expect(page.locator('table-ambience')).toHaveCount(1);
    await settle(page, 1200);
    await snap(page, name);
  });
}
