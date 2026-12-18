import { expect, type Page, test } from '@playwright/test';

import { openPanel, vnMessageInput } from '../helpers';
import { closePanels, freeze, prepare, settle, snap } from './fixtures';

/**
 * Waits for the line being read to stand typed whole: the letters still to come stand in the balloon
 * unseen, so that the line is there says nothing of how far it is typed.
 */
async function expectTypedWhole(page: Page): Promise<void> {
  await expect(page.locator('visual-novel-overlay [data-vn-typed-end]')).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await prepare(page);
  await closePanels(page);
  await openPanel(page, 'ノベルモード');
  await expect(page.locator('visual-novel-overlay')).toBeVisible();
  const input = vnMessageInput(page);
  await input.fill('準備');
  await input.press('Enter');
  await expect(page.locator('visual-novel-overlay')).toContainText('準備', { timeout: 30000 });
  await expectTypedWhole(page);
  await freeze(page);
});

test('a line typed into the novel overlay looks the same mid-reveal', async ({ page }) => {
  const input = vnMessageInput(page);
  await input.fill('やあ、これはテストです。長めの台詞でタイプライタの途中を撮る。');
  await input.press('Enter');
  await settle(page, 600);
  await snap(page, 'vn-overlay');
});

test('a line too long for its balloon scrolls in it', async ({ page }) => {
  const input = vnMessageInput(page);
  await input.fill(`${'長い台詞が吹き出しの中に収まるかを確かめる。'.repeat(24)}最後の一文。`);
  await input.press('Enter');
  const balloon = page.locator('visual-novel-overlay [data-testid="vn-balloon"]');
  await settle(page, 100);
  await expect(balloon).toContainText('長い');
  await balloon.dispatchEvent('click');
  await settle(page, 100);
  await expectTypedWhole(page);
  await expect(balloon).toContainText('最後の一文。');
  await settle(page, 600);

  const text = balloon.locator('[data-vn-message-text]');
  expect(await text.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
  await snap(page, 'vn-overlay-long');
});

test('a line too long for the whole screen scrolls in its window', async ({ page }) => {
  const settings = page.locator('visual-novel-overlay button[title="表示設定"]');
  const panel = page.locator('visual-novel-display-panel');
  await settings.dispatchEvent('click');
  await settle(page, 400);
  await panel.locator('button', { hasText: '全画面' }).dispatchEvent('click');
  await settings.dispatchEvent('click');
  await settle(page, 400);
  await expect(panel).toHaveCount(0);

  const input = vnMessageInput(page);
  await input.fill(`${'全画面の本文が枠の中に収まるかを確かめる。'.repeat(80)}最後の一文。`);
  await input.press('Enter');
  const text = page.locator('visual-novel-overlay [data-vn-message-text]');
  await settle(page, 100);
  await expect(text).toContainText('全画面');
  await text.dispatchEvent('click');
  await settle(page, 100);
  await expect(text).toContainText('最後の一文。');
  await settle(page, 600);

  expect(await text.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
  await snap(page, 'vn-overlay-nvl-long');
});
