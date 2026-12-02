import { expect, Locator, Page, test } from '@playwright/test';

import { openPanelFrom, revealMenuEntry, rightClickPiece, waitAppReady } from './helpers';
import { piece } from './see-through-helpers';

/** The code of the effects the table lays on a piece's picture, empty for none. */
async function effectsOnTable(page: Page, of: Locator): Promise<string> {
  const id = await of.getAttribute('data-object-id');
  return page.evaluate(
    (identifier) =>
      window.__axeTable?.spritesOf(identifier ?? '').find((sprite) => sprite.part === 'picture')?.effects ?? '',
    id
  );
}

/** How many pictures the canvas draws with effects laid on them, or null while no canvas draws the table. */
function picturesDrawnWithEffects(page: Page): Promise<number | null> {
  return page.evaluate(() => window.__axeTable?.sceneStats()?.pictureEffects ?? null);
}

/** Opens the piece's menu at the effects on its picture, and answers the entry named. */
async function effectEntry(page: Page, of: Locator, name: RegExp): Promise<Locator> {
  await rightClickPiece(of);
  const menu = page.locator('context-menu');
  await expect(menu.locator('li').first()).toBeVisible({ timeout: 5000 });
  await (await revealMenuEntry(page, menu, '画像効果', true)).hover();
  const entry = menu.getByText(name);
  await expect(entry).toBeVisible({ timeout: 5000 });
  return entry;
}

/** A piece's picture shows the state chosen from its menu on the table, and shows it no more once taken off. */
test.describe('the effects on a piece’s picture', () => {
  test('lays a state chosen from the menu on the picture on the table, and takes it off again', async ({ page }) => {
    await waitAppReady(page);
    const hero = piece(page, 'キャラクターA');
    await expect(hero.getByTestId('piece-name')).toBeVisible({ timeout: 10000 });
    expect(await effectsOnTable(page, hero)).toBe('');

    await (await effectEntry(page, hero, /^毒$/)).click();
    await expect(page.locator('context-menu')).toHaveCount(0, { timeout: 5000 });

    await expect.poll(() => effectsOnTable(page, hero), { timeout: 10000 }).toBe('blink:flash/green');
    const drawn = await picturesDrawnWithEffects(page);
    if (drawn !== null) await expect.poll(() => picturesDrawnWithEffects(page), { timeout: 10000 }).toBe(1);

    // The menu ticks the state the piece is shown in, and takes every effect off from beside it.
    await expect(await effectEntry(page, hero, /^✔ 毒$/)).toBeVisible();
    await page.locator('context-menu').getByText('外す', { exact: true }).click();
    await expect(page.locator('context-menu')).toHaveCount(0, { timeout: 5000 });

    await expect.poll(() => effectsOnTable(page, hero), { timeout: 10000 }).toBe('');
    if (drawn !== null) await expect.poll(() => picturesDrawnWithEffects(page), { timeout: 10000 }).toBe(0);
  });

  test('chooses the effects one by one in a panel, each laid on the picture on the table at once', async ({ page }) => {
    await waitAppReady(page);
    const hero = piece(page, 'キャラクターA');
    await expect(hero.getByTestId('piece-name')).toBeVisible({ timeout: 10000 });

    await openPanelFrom(page, await effectEntry(page, hero, /^詳しく選ぶ…$/));
    const panel = page.locator('picture-effect-panel');
    await expect(panel.getByTestId('picture-effect-preview')).toBeVisible({ timeout: 10000 });
    const choice = (group: string, name: string) => panel.getByTestId(group).getByRole('button', { name, exact: true });

    await choice('picture-effect-presets', '睡眠').click();
    await expect.poll(() => effectsOnTable(page, hero), { timeout: 10000 }).toBe('color:dark motion:sway');

    await choice('picture-effect-kinds-motion', '弾む').click();
    await choice('picture-effect-kinds-glow', '光る縁').click();
    await choice('picture-effect-colours-glow', '青').click();
    await expect.poll(() => effectsOnTable(page, hero), { timeout: 10000 }).toBe('color:dark glow:blue motion:hop');
    await expect(choice('picture-effect-kinds-motion', '弾む')).toHaveAttribute('aria-pressed', 'true');

    await panel.getByTestId('picture-effect-clear').click();
    await expect.poll(() => effectsOnTable(page, hero), { timeout: 10000 }).toBe('');
  });
});
