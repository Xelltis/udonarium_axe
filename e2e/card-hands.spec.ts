import { expect, Locator, Page, test } from '@playwright/test';

import {
  becomeGm,
  createCardStack,
  createCharacter,
  openPanel,
  revealMenuEntry,
  rightClickPiece,
  waitAppReady,
} from './helpers';

/** The name a character made from the table's menu goes by. */
const NEW_CHARACTER = '新しいキャラクター';

async function openMenuOf(piece: Locator): Promise<Locator> {
  await rightClickPiece(piece);
  const menu = piece.page().locator('context-menu');
  await expect(menu.locator('li').first()).toBeVisible({ timeout: 5000 });
  return menu;
}

async function pickFromDeck(page: Page, entry: string): Promise<void> {
  const menu = await openMenuOf(page.locator('card-stack').first());
  const item = menu.getByText(entry, { exact: true });
  await item.scrollIntoViewIfNeeded();
  await item.click();
  await expect(page.locator('context-menu')).toHaveCount(0, { timeout: 5000 });
}

/** Makes a character from the table's menu, which belongs to whoever made it, and gives it back. */
async function makeOwnCharacter(page: Page): Promise<Locator> {
  const pieces = page.locator('game-character');
  const before = new Set(await pieces.evaluateAll((all) => all.map((piece) => piece.getAttribute('data-object-id'))));
  await createCharacter(page);
  let made = '';
  await expect
    .poll(
      async () => {
        const ids = await pieces.evaluateAll((all) => all.map((piece) => piece.getAttribute('data-object-id') ?? ''));
        made = ids.find((id) => id !== '' && !before.has(id)) ?? '';
        return made;
      },
      { timeout: 10000 }
    )
    .not.toBe('');
  return page.locator(`game-character[data-object-id="${made}"]`);
}

/**
 * Looks at the table as a guest would, from the game master's toolbar. The toolbar may lie under a
 * panel, so the presses are sent to its buttons directly.
 */
async function lookAsGuest(page: Page): Promise<void> {
  await page.locator('gm-toolbar button[aria-label="ペルソナ（プレイヤー視点でレビュー）"]').dispatchEvent('click');
  await page.locator('gm-toolbar [data-testid="persona-guest"]').dispatchEvent('click');
  await expect(page.locator('gm-toolbar').getByText('見学', { exact: true })).toBeVisible({ timeout: 5000 });
}

/**
 * Closes a panel, which may lie over the hand rail and would take the pointer meant for a card of it.
 * Its close button may lie under the toolbar, so the press is sent to it directly.
 */
async function putAway(panel: Locator): Promise<void> {
  await panel.getByTestId('panel-close').dispatchEvent('click');
  await expect(panel).toHaveCount(0, { timeout: 5000 });
}

test.describe('the hands of the room', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('ui-lang', 'ja'));
    await waitAppReady(page);
  });

  test('shows the cards of a hand face up in the list of everyone’s hands once the room shows every hand', async ({
    page,
  }) => {
    await becomeGm(page);
    await createCardStack(page);
    await pickFromDeck(page, '全員に配り切る');
    await openPanel(page, '全員の手札');
    const cards = page.getByTestId('hand-overview-card');
    await expect(cards).toHaveCount(53, { timeout: 15000 });
    await expect(page.getByTestId('hand-overview-revealed')).toHaveCount(0);

    await lookAsGuest(page);
    await expect(page.locator('[data-testid="hand-overview-card"][data-side="front"]')).toHaveCount(0, {
      timeout: 5000,
    });

    await openPanel(page, '部屋設定');
    await page.getByTestId('hand-reveal').selectOption({ label: '全員公開' });

    await expect(page.locator('[data-testid="hand-overview-card"][data-side="front"]')).toHaveCount(53, {
      timeout: 10000,
    });
    await expect(page.getByTestId('hand-overview-revealed')).toHaveCount(53);
  });

  test('lets the owner give a character a hand, put a card from the table into it and play it from the rail', async ({
    page,
  }) => {
    const piece = await makeOwnCharacter(page);
    const pieceMenu = await openMenuOf(piece);
    await (await revealMenuEntry(page, pieceMenu, '手札を持たせる')).click();
    await expect(page.locator('context-menu')).toHaveCount(0, { timeout: 5000 });

    await createCardStack(page);
    await pickFromDeck(page, '１枚引く');
    const drawn = page.locator('card').first();
    await expect(drawn).toBeAttached({ timeout: 5000 });
    const cardMenu = await openMenuOf(drawn);
    await (await revealMenuEntry(page, cardMenu, '…の手札に加える')).hover();
    await cardMenu.getByText(NEW_CHARACTER, { exact: true }).click();
    await expect(page.locator('card')).toHaveCount(0, { timeout: 5000 });

    await openPanel(page, '手札');
    const rail = page.locator('hand-rail .hand-rail');
    await expect(rail).toBeVisible({ timeout: 5000 });
    await expect(rail).toContainText('手札 0枚');
    await rail.getByTestId('hand-whose').click();
    await page.locator('context-menu').getByText(NEW_CHARACTER, { exact: true }).click();
    await expect(rail.getByTestId('hand-title-character')).toHaveText(`${NEW_CHARACTER}の手札 1枚`, {
      timeout: 5000,
    });

    await rail.getByTestId('hand-open-overview').click();
    const overview = page.locator('ui-panel').filter({ has: page.locator('hand-overview-panel') });
    const section = overview.getByTestId('hand-overview-section').filter({ hasText: NEW_CHARACTER });
    await expect(section.getByTestId('hand-overview-character')).toBeVisible({ timeout: 10000 });
    await expect(section.locator('[data-testid="hand-overview-card"][data-side="front"]')).toHaveCount(1);
    await putAway(overview);

    await rail.locator('.hand-card').first().hover();
    await rail.locator('button[title="表向きで場に出す"]').click();

    await expect(page.locator('card')).toHaveCount(1, { timeout: 5000 });
    await expect(rail.getByTestId('hand-title-character')).toHaveText(`${NEW_CHARACTER}の手札 0枚`);
  });
});
