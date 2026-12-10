import { expect, Locator, Page, test } from '@playwright/test';

import {
  closeFabMenu,
  openPanel,
  openPanelFrom,
  openSeatDisplay,
  panelAtRest,
  putConnectionPanelAway,
  waitAppReady,
} from './helpers';

/** The frame of the panel a component stands in. */
function frameOf(page: Page, selector: string): Locator {
  return page.locator('ui-panel', { has: page.locator(selector) }).getByTestId('ui-panel');
}

/** How far in from the right edge of the screen the panel of the arrangements is carried, short of docking it there. */
const EDGE_KEPT_PX = 24;

/**
 * Opens the panel the arrangements are kept from, and carries it over to the right, short of the
 * edge it would be docked at: it may open over the bars of the panels opened before it, which the
 * test goes on to take hold of.
 */
async function openLayouts(page: Page): Promise<Locator> {
  const display = await openSeatDisplay(page);
  await openPanelFrom(page, display.getByTestId('fab-panel-layouts'));
  await closeFabMenu(page);
  const frame = frameOf(page, 'panel-layout-panel');
  const opened = await boxOf(frame);
  const right = page.viewportSize()!.width - EDGE_KEPT_PX;
  await dragBy(page, frame, { x: right - (opened.x + opened.width), y: 40 });
  await boxOf(frame);
  return page.getByTestId('panel-layout-panel');
}

/** Where a frame stands once it has flown in and nothing moves it any more. */
async function boxOf(frame: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  await panelAtRest(frame);
  let last: { x: number; y: number; width: number; height: number } | null = null;
  await expect
    .poll(
      async () => {
        const box = await frame.boundingBox();
        const held = box !== null && last !== null && Math.abs(box.x - last.x) < 0.5 && Math.abs(box.y - last.y) < 0.5;
        last = box;
        return held;
      },
      { timeout: 7000, intervals: [50] }
    )
    .toBe(true);
  return last!;
}

/** Brings a frame up over the panels opened after it, by a press on its bar near its left edge. */
async function bringUp(page: Page, frame: Locator): Promise<void> {
  const bar = (await frame.getByTestId('panel-titlebar').first().boundingBox())!;
  await page.mouse.click(bar.x + 40, bar.y + bar.height / 2);
}

/** Carries a frame by its bar, taken near its left edge, clear of the buttons at its right. */
async function dragBy(page: Page, frame: Locator, by: { x: number; y: number }): Promise<void> {
  const bar = await frame.getByTestId('panel-titlebar').first().boundingBox();
  await page.mouse.move(bar!.x + 40, bar!.y + bar!.height / 2);
  await page.mouse.down();
  await page.mouse.move(bar!.x + 40 + by.x, bar!.y + bar!.height / 2 + by.y, { steps: 10 });
  await page.mouse.up();
}

test.describe('keeping an arrangement of the panels and bringing it back', () => {
  test.beforeEach(async ({ page }) => {
    await waitAppReady(page);
    await putConnectionPanelAway(page);
    await closeFabMenu(page);
  });

  test('puts the panels back where they stood, opening the missing and closing the rest', async ({ page }) => {
    await openPanel(page, 'テーブル設定');
    await closeFabMenu(page);
    const setting = frameOf(page, 'game-table-setting');
    const chat = frameOf(page, 'chat-window');
    const keptSetting = await boxOf(setting);
    const keptChat = await boxOf(chat);

    const layouts = await openLayouts(page);
    await layouts.getByTestId('panel-layout-name').fill('戦闘用');
    await layouts.getByTestId('panel-layout-keep').click();
    const row = layouts.getByTestId('panel-layout-row');
    await expect(row).toHaveAttribute('data-layout-name', '戦闘用');
    await expect(row).toContainText('パネル2枚');

    // Marked so that a panel opened again, rather than moved, would be told apart.
    await page.locator('game-table-setting').evaluate((element) => element.setAttribute('data-e2e-same', ''));
    // The chat goes first: a bar let go of over another panel's bar is folded into that panel.
    // Its close button may lie under the table settings, so it is pressed without the pointer.
    await chat.getByTestId('panel-close').first().dispatchEvent('click');
    await expect(page.locator('chat-window')).toHaveCount(0);
    await dragBy(page, setting, { x: 60, y: 150 });
    const moved = await boxOf(setting);
    expect(Math.hypot(moved.x - keptSetting.x, moved.y - keptSetting.y)).toBeGreaterThan(30);
    await openPanel(page, '画像');
    await closeFabMenu(page);
    await expect(page.locator('file-storage')).toHaveCount(1);

    await bringUp(page, frameOf(page, 'panel-layout-panel'));
    await row.getByTestId('panel-layout-apply').click();

    await expect(page.locator('file-storage')).toHaveCount(0);
    await expect(page.locator('chat-window')).toHaveCount(1);
    await expect(page.locator('game-table-setting')).toHaveAttribute('data-e2e-same', '');
    const backSetting = await boxOf(setting);
    const backChat = await boxOf(frameOf(page, 'chat-window'));
    for (const [back, kept] of [
      [backSetting, keptSetting],
      [backChat, keptChat],
    ]) {
      expect(Math.abs(back.x - kept.x)).toBeLessThan(2);
      expect(Math.abs(back.y - kept.y)).toBeLessThan(2);
      expect(Math.abs(back.width - kept.width)).toBeLessThan(2);
      expect(Math.abs(back.height - kept.height)).toBeLessThan(2);
    }
    // The panel the arrangements are kept from is part of none, and stays for the next one.
    await expect(layouts).toBeVisible();
  });

  test('splits panels grouped since into the frames they were kept in, folded as kept', async ({ page }) => {
    await openPanel(page, 'テーブル設定');
    await closeFabMenu(page);
    const setting = frameOf(page, 'game-table-setting');
    const chat = frameOf(page, 'chat-window');
    await setting.getByRole('button', { name: '最小化' }).first().click();
    const keptSetting = await boxOf(setting);
    const keptChat = await boxOf(chat);

    const layouts = await openLayouts(page);
    await layouts.getByTestId('panel-layout-keep').click();
    await expect(layouts.getByTestId('panel-layout-row')).toHaveCount(1);

    // Gathered into one frame since, by its bar let go of over the other's.
    const from = await setting.getByTestId('panel-titlebar').first().boundingBox();
    const onto = await chat.getByTestId('panel-titlebar').first().boundingBox();
    await page.mouse.move(from!.x + 40, from!.y + from!.height / 2);
    await page.mouse.down();
    await page.mouse.move(onto!.x + onto!.width / 2, onto!.y + onto!.height / 2, { steps: 12 });
    await page.mouse.up();
    await expect(page.locator('[role="tab"]')).toHaveCount(2);

    await layouts.getByTestId('panel-layout-apply').click();

    await expect(page.locator('[role="tab"]')).toHaveCount(0);
    const backSetting = await boxOf(frameOf(page, 'game-table-setting'));
    const backChat = await boxOf(frameOf(page, 'chat-window'));
    for (const [back, kept] of [
      [backSetting, keptSetting],
      [backChat, keptChat],
    ]) {
      expect(Math.abs(back.x - kept.x)).toBeLessThan(2);
      expect(Math.abs(back.y - kept.y)).toBeLessThan(2);
      expect(Math.abs(back.width - kept.width)).toBeLessThan(2);
      expect(Math.abs(back.height - kept.height)).toBeLessThan(2);
    }
    // The panel the arrangements are kept from still stands over the frame put up for the split.
    await layouts.getByTestId('panel-layout-apply').click({ trial: true });
  });

  test('keeps an arrangement in this browser across a reload, until it is deleted', async ({ page }) => {
    let layouts = await openLayouts(page);
    await layouts.getByTestId('panel-layout-keep').click();
    await expect(layouts.getByTestId('panel-layout-row')).toHaveAttribute('data-layout-name', '配置1');

    await page.reload();
    await waitAppReady(page);
    layouts = await openLayouts(page);
    const row = layouts.getByTestId('panel-layout-row');
    await expect(row).toHaveAttribute('data-layout-name', '配置1');

    await row.getByTestId('panel-layout-forget').click();
    await row.getByTestId('panel-layout-confirm').click();
    await expect(layouts.getByTestId('panel-layout-row')).toHaveCount(0);
    await expect(layouts).toContainText('保存した配置はまだありません');
  });
});
