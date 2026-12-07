import { expect, Locator, Page, test } from '@playwright/test';

import { drawSampleModels, sendMenuEvent } from '../helpers';
import {
  becomeGm,
  closePanels,
  freeze,
  holdSceneAt,
  hoverMenu,
  prepare,
  pressMenu,
  settle,
  snap,
  untilStill,
  useHexGrid,
} from './fixtures';

/**
 * The moment the effects that move are held at for every shot: far enough into each round that a
 * trembling, swaying, floating or wobbling picture stands off where it would stand still.
 */
const HELD_AT_MS = 1300;

/**
 * A piece of the sample room, held by its identifier. Those numbered one to six are drawn as their
 * pictures, and the rest as the models the app bundles once those are drawn.
 */
function samplePiece(page: Page, identifier: string): Locator {
  return page.locator(`game-character[data-object-id="${identifier}"]`);
}

/** The sample pieces drawn as pictures: two monsters behind, and three of the party in front. */
const MONSTER_A = 'testCharacter_1';
const MONSTER_B = 'testCharacter_2';
const CHARACTER_A = 'testCharacter_4';
const CHARACTER_B = 'testCharacter_5';
const CHARACTER_C = 'testCharacter_6';

/** Opens a piece's menu with the clock held. */
async function menuOf(page: Page, piece: Locator): Promise<Locator> {
  await sendMenuEvent(piece);
  await settle(page, 400);
  const menu = page.locator('context-menu');
  await expect(menu.locator('li').first()).toBeVisible({ timeout: 7000 });
  return menu;
}

/** Shows a piece in a state named on its menu, as its picture's effects. */
async function showAs(page: Page, piece: Locator, state: string) {
  const menu = await menuOf(page, piece);
  await hoverMenu(page, menu, '画像効果');
  await menu.getByText(state, { exact: true }).first().dispatchEvent('click');
  await settle(page, 400);
  await expect(page.locator('context-menu')).toHaveCount(0);
}

/** How many pictures, and pieces' models, the canvas draws with effects laid on the pictures. */
function picturesWithEffects(page: Page): Promise<number> {
  return page.evaluate(() => window.__axeTable?.sceneStats()?.pictureEffects ?? 0);
}

/**
 * Takes the pointer off the table, waits for the pieces to come to rest, holds the effects where they
 * stand at {@link HELD_AT_MS}, and shoots, the canvas having drawn so many pictures with effects. The
 * detail of a piece the pointer was left over stays a moment after it leaves, run through here.
 */
async function shoot(page: Page, name: string, shown: number) {
  await page.mouse.move(5, 400);
  await untilStill(page);
  await holdSceneAt(page, HELD_AT_MS);
  await settle(page, 400);
  await expect(page.locator('overview-panel')).toHaveCount(0);
  await snap(page, name);
  expect(await picturesWithEffects(page)).toBe(shown);
}

test('pieces standing on the table show their states, moved about their feet', async ({ page }) => {
  await prepare(page);
  await closePanels(page);
  await freeze(page);
  await showAs(page, samplePiece(page, CHARACTER_A), '燃焼');
  await showAs(page, samplePiece(page, CHARACTER_B), '石化');
  await showAs(page, samplePiece(page, CHARACTER_C), '睡眠');
  await shoot(page, 'picture-effects-standing', 3);
});

test('pieces on a table seen from straight above swell and turn in place rather than lift', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ui-view-mode', 'flat'));
  await prepare(page);
  await closePanels(page);
  await freeze(page);
  await showAs(page, samplePiece(page, CHARACTER_A), '浮遊');
  await showAs(page, samplePiece(page, CHARACTER_B), '混乱');
  await showAs(page, samplePiece(page, CHARACTER_C), '祝福');
  await shoot(page, 'picture-effects-flat', 3);
});

test('pieces on a hex table show their states over the hex pedestals', async ({ page }) => {
  await prepare(page);
  await closePanels(page);
  await freeze(page);
  await useHexGrid(page);
  await showAs(page, samplePiece(page, MONSTER_A), '瀕死');
  await showAs(page, samplePiece(page, MONSTER_B), '魅了');
  await shoot(page, 'picture-effects-hex', 2);
});

test('a piece in stealth made invisible is drawn fainter than one made invisible alone', async ({ page }) => {
  await prepare(page);
  await becomeGm(page);
  await closePanels(page);
  await freeze(page);
  const lurker = samplePiece(page, CHARACTER_B);
  const plain = samplePiece(page, CHARACTER_C);
  const menu = await menuOf(page, lurker);
  await pressMenu(page, menu, 'ステルス（GMと持ち主・仲間にだけ見える）');
  await settle(page, 400);
  await showAs(page, lurker, '透明化');
  await showAs(page, plain, '透明化');
  await shoot(page, 'picture-effects-stealth', 2);
});

test('pieces drawn as models show their states on the models, and one in stealth is drawn faded', async ({ page }) => {
  await drawSampleModels(page);
  await prepare(page);
  await becomeGm(page);
  await closePanels(page);
  await freeze(page);
  const knight = samplePiece(page, 'testCharacter_13');
  const wizard = samplePiece(page, 'testCharacter_14');
  const thief = samplePiece(page, 'testCharacter_9');
  const archer = samplePiece(page, 'testCharacter_8');
  await showAs(page, knight, '燃焼');
  await showAs(page, wizard, '石化');
  await showAs(page, archer, '透明化');
  const menu = await menuOf(page, thief);
  await pressMenu(page, menu, 'ステルス（GMと持ち主・仲間にだけ見える）');
  await settle(page, 400);
  await shoot(page, 'picture-effects-models', 3);
});
