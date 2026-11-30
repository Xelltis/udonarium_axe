import { expect, Page, test } from '@playwright/test';

import { openPanel, sendMenuEvent, waitAppReady } from './helpers';

/**
 * Disclosure works by keeping what must not be seen out of sight, so when it breaks nothing happens
 * on screen and nobody notices. What becomes of what the GM hid is checked on a player's side,
 * against a piece left public.
 */
test.describe('how far information is disclosed', () => {
  const HIDDEN = 0;
  const PUBLIC = 1;

  async function setRole(page: Page, role: 'GM' | 'PL' | '見学') {
    const panel = page.locator('ui-panel').filter({ has: page.locator('peer-menu') });
    await panel.getByRole('button', { name: new RegExp(`^\\s*${role}\\s*$`) }).click();
    // The toolbar is swapped once the role has gone round.
    const toolbar = role === 'GM' ? 'gm-toolbar [title^="暗闇"]' : 'pl-toolbar [title="所有キャラクター一覧"]';
    if (role !== '見学') await expect(page.locator(toolbar)).toBeVisible({ timeout: 10000 });
  }

  const pieceName = (page: Page, index: number) =>
    page.locator('game-character').nth(index).locator('[data-testid="piece-name"]').innerText();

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
  }

  /** The menu closes on a mousedown outside it, not on Escape. */
  async function dismissMenu(page: Page) {
    await page.locator('#app-table-layer').click({ position: { x: 40, y: 640 } });
    await expect(page.locator('context-menu')).toHaveCount(0, { timeout: 5000 });
  }

  async function openSheet(page: Page, index: number) {
    // The pieces are taken by their place among the room's own, and stand under the panels the room opens with.
    await sendMenuEvent(page.locator('game-character').nth(index));
    await page.locator('context-menu li').filter({ hasText: '詳細を表示' }).click();
    await expect(page.locator('game-character-sheet')).toBeVisible({ timeout: 10000 });
  }

  /** As the GM, makes one piece GM-only and returns its name. */
  async function hidePiece(page: Page, index: number) {
    const name = await pieceName(page, index);
    await openSheet(page, index);
    await page.locator('disclosure-control').getByRole('button', { name: 'GMのみ' }).click();
    await closePanel(page, 'キャラクターシート');
    return name;
  }

  test.beforeEach(async ({ page }) => {
    await waitAppReady(page);
    await setRole(page, 'GM');
  });

  test('keeps a player from a piece made GM-only but for aiming at it, which the GM can still open and the inventory shows locked', async ({
    page,
  }) => {
    const total = await page.locator('game-character').count();
    const hidden = await hidePiece(page, HIDDEN);
    const shown = await pieceName(page, PUBLIC);
    await openSheet(page, HIDDEN);
    await expect(page.locator('ui-panel').filter({ hasText: 'キャラクターシート' })).toContainText(hidden);
    await closePanel(page, 'キャラクターシート');
    await setRole(page, 'PL');

    // A piece left public opens as before. With this passing, the missing menu below can be said to
    // be one that truly does not open, rather than one not drawn yet.
    // The pieces are taken by their place among the room's own, and stand under the panels the room opens with.
    await sendMenuEvent(page.locator('game-character').nth(PUBLIC));
    await expect(page.locator('context-menu li').filter({ hasText: '詳細を表示' })).toBeVisible({ timeout: 5000 });
    await dismissMenu(page);

    // The hidden piece opens a menu that only aims at it.
    // The pieces are taken by their place among the room's own, and stand under the panels the room opens with.
    await sendMenuEvent(page.locator('game-character').nth(HIDDEN));
    const menu = page.locator('context-menu');
    await expect(menu.locator('li').filter({ hasText: 'ターゲット' }).first()).toBeVisible({ timeout: 5000 });
    await expect(menu.locator('li').filter({ hasText: '詳細を表示' })).toHaveCount(0);
    await expect(menu.locator('li').filter({ hasText: 'チャットパレット' })).toHaveCount(0);
    await dismissMenu(page);

    // It does not vanish, though; it stays on the table.
    await expect(page.locator('game-character')).toHaveCount(total);

    await openPanel(page, 'インベントリ');
    const inventory = page.locator('game-object-inventory');
    await expect(inventory).toBeVisible({ timeout: 10000 });

    // The name stays, so its being there is known, but it has a lock and its contents cannot be opened.
    await expect(inventory).toContainText(hidden);
    await expect(inventory).toContainText(shown);
    await expect(inventory.locator('i.material-icons', { hasText: 'lock' })).toHaveCount(1);
  });
});
