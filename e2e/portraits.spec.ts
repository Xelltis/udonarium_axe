import { expect, type Locator, type Page, test } from '@playwright/test';

import {
  closeFabMenu,
  openPanel,
  selectVnSpeaker,
  sendMenuEvent,
  vnMessageInput,
  waitAppReady,
  whenAnimationsEnd,
} from './helpers';

/** Opens the sheet of the first piece, which the sample room calls モンスターA, and gives it four more portraits. */
async function sheetWithPortraits(page: Page): Promise<Locator> {
  await sendMenuEvent(page.locator('game-character').first());
  await page.locator('context-menu').getByText('詳細を表示').click();
  const sheet = page.locator('game-character-sheet');
  await expect(sheet).toBeVisible({ timeout: 10000 });
  for (let added = 1; added <= 4; added++) {
    await sheet.locator('button[title="立ち絵を追加"]').click();
    await page.locator('modal img').nth(added).click();
    await expect(tilesOf(sheet)).toHaveCount(added + 1);
  }
  return sheet;
}

const tilesOf = (within: Locator) => within.locator('[data-sort-tile]:not([data-testid="portrait-folder-row"])');
const picturesOf = (tiles: Locator) =>
  tiles.locator('img').evaluateAll((images) => images.map((image) => image.getAttribute('src')));

/** Carries something from the middle of it to a point of something else, told as a share of that. */
async function carry(page: Page, from: Locator, to: Locator, at: { x: number; y: number }): Promise<void> {
  const start = (await from.boundingBox())!;
  const end = (await to.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width * at.x, end.y + end.height * at.y, { steps: 8 });
  await page.mouse.up();
}

const closePanelOf = (page: Page, shown: Locator) =>
  page.locator('ui-panel', { has: shown }).getByTestId('panel-close').dispatchEvent('click');

test.describe('keeping the portraits of a piece', () => {
  test.beforeEach(async ({ page }) => {
    await waitAppReady(page);
    await closeFabMenu(page);
  });

  test('moves a portrait to the front of the sheet by hand, the piece still showing its own, and puts it back', async ({
    page,
  }) => {
    const sheet = await sheetWithPortraits(page);
    await whenAnimationsEnd(page);
    const tiles = tilesOf(sheet);
    const before = await picturesOf(tiles);
    await tiles.nth(1).click();
    await expect(tiles.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await tiles.first().scrollIntoViewIfNeeded();

    await carry(page, tiles.nth(4), tiles.nth(0), { x: 0.2, y: 0.5 });

    const [a, b, c, d, e] = before;
    await expect.poll(() => picturesOf(tiles)).toEqual([e, a, b, c, d]);
    await expect(tiles.nth(2)).toHaveAttribute('aria-pressed', 'true');

    await page.locator('ui-snackbar').getByRole('button', { name: '元に戻す' }).click();
    await expect.poll(() => picturesOf(tiles)).toEqual(before);
  });

  test('sorts portraits into a folder of a shape, and speaks with them alone once it is turned to', async ({
    page,
  }) => {
    const sheet = await sheetWithPortraits(page);
    await sheet.getByTestId('sheet-portraits-arrange').click();
    const arranger = page.locator('portrait-arranger');
    await expect(arranger).toBeVisible({ timeout: 10000 });
    await closePanelOf(page, sheet);
    await whenAnimationsEnd(page);

    await arranger.getByTestId('portrait-folder-add').click();
    await arranger.getByTestId('portrait-folder-name').fill('変身後');
    await arranger.getByTestId('portrait-folder-name').press('Enter');
    const folder = arranger.getByTestId('portrait-folder-row');
    await expect(folder).toContainText('変身後');
    await arranger.getByTestId('portrait-folder-every').click();

    const tiles = arranger.getByRole('option');
    await expect(tiles).toHaveCount(5);
    await tiles.nth(2).click();
    await tiles.nth(4).click({ modifiers: ['Control'] });
    await carry(page, tiles.nth(4), folder, { x: 0.5, y: 0.5 });
    await expect(folder).toContainText('2');

    await folder.click();
    await expect(tiles).toHaveCount(2);
    await arranger.getByTestId('portrait-folder-use').click();
    await expect(folder).toContainText('使用中');
    await closePanelOf(page, arranger);

    const chat = page.locator('chat-window');
    await chat.locator('ng-select[name="send-from"]').click();
    await page.locator('ng-dropdown-panel .ng-option', { hasText: 'モンスターA' }).click();
    await expect(chat.getByTestId('portrait-folder').first()).toContainText('変身後');
    const list = chat.locator('portrait-picker').getByTestId('portrait-list');
    await chat.locator('portrait-picker button[aria-haspopup="listbox"]').click();
    await expect(list.getByRole('option')).toHaveCount(2);
    await expect(list.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');

    await list.getByRole('tab', { name: 'すべて' }).click();
    await expect(list.getByRole('option')).toHaveCount(5);
    await expect(chat.getByTestId('portrait-folder').first()).toContainText('すべて');
  });

  test('picks a face from the list in novel mode, and has the portraits stand smaller on this screen from then on', async ({
    page,
  }) => {
    const sheet = await sheetWithPortraits(page);
    await closePanelOf(page, sheet);
    await openPanel(page, 'ノベルモード');
    const novel = page.locator('visual-novel-overlay');
    await expect(novel).toBeVisible({ timeout: 15000 });
    await selectVnSpeaker(page, 'モンスターA');

    await novel.getByTestId('vn-portrait-list').click();
    await novel.getByTestId('portrait-list').getByRole('option').nth(3).click();
    await expect(novel.getByTestId('vn-portrait-list')).toContainText('4/5');

    const input = vnMessageInput(page);
    await input.fill('この姿でいこう');
    await input.press('Enter');
    const portrait = novel.getByTestId('vn-stage-portrait').locator('img').first();
    await expect(portrait).toBeVisible({ timeout: 15000 });
    const tall = async () => Math.round((await portrait.boundingBox())!.height);
    await expect.poll(tall).toBeGreaterThan(300);
    const before = await tall();

    await novel.getByRole('button', { name: '表示設定' }).click();
    const sizes = page.getByTestId('vn-portrait-sizes');
    await expect(sizes).toContainText('モンスターA');
    await sizes.locator('input').first().fill('50');

    await expect.poll(tall).toBeLessThan(before * 0.55);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('vn-settings')!).portraitScale)).toBe(50);
  });
});
