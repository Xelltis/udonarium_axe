import { expect, Page, test } from '@playwright/test';

import { createCardStack, pointerOff, rightClickPiece, waitAppReady } from './helpers';

/** Opens the context menu of the card drawn last. */
async function openCardMenu(page: Page) {
  await rightClickPiece(page.locator('card').last());
  const menu = page.locator('context-menu');
  await expect(menu.locator('li').first()).toBeVisible({ timeout: 5000 });
  return menu;
}

/**
 * How much of the picture the table draws a card with, as the page takes it of the card's face, is
 * not see-through: the face's own picture fills most of it, and words alone very little. Nought
 * while the table draws the card from no such picture.
 */
async function solidShareOfFacePicture(page: Page, identifier: string): Promise<number> {
  return page.evaluate(async (id) => {
    const url = window.__axeTable.spritesOf(id).find((sprite) => sprite.picture?.startsWith('blob:'))?.picture;
    if (!url) return 0;
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let solid = 0;
    for (let alpha = 3; alpha < data.length; alpha += 4) if (data[alpha] > 200) solid++;
    return solid / (data.length / 4);
  }, identifier);
}

/**
 * Words written on a card of the playing cards that come with the app: the table draws the card with
 * its own picture under the words, as it does a card of a picture uploaded.
 */
test('draws a card that carries words over a picture that comes with the app, the picture under them', async ({
  page,
}) => {
  await waitAppReady(page);
  await createCardStack(page);
  await rightClickPiece(page.locator('card-stack').first());
  await page.locator('context-menu').getByText('１枚引く').click();
  await expect(page.locator('card')).toHaveCount(1, { timeout: 5000 });
  const identifier = (await page.locator('card').last().getAttribute('data-object-id'))!;

  const menu = await openCardMenu(page);
  const faceUp = menu.getByText('表にする', { exact: true });
  if (await faceUp.isVisible()) await faceUp.click();
  else await page.locator('#app-table-layer').dispatchEvent('mousedown');
  await expect(page.locator('context-menu')).toHaveCount(0, { timeout: 5000 });
  await (await openCardMenu(page)).getByText('カードを編集', { exact: true }).click();
  const words = page.getByLabel('カード文章');
  await words.fill('aaaaa');
  await words.blur();
  await pointerOff(page);

  await expect.poll(() => solidShareOfFacePicture(page, identifier), { timeout: 15000 }).toBeGreaterThan(0.5);
});
