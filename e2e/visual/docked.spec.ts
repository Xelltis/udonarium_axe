import { expect, Locator, Page, test } from '@playwright/test';

import { closeFabMenu, openPanel } from '../helpers';
import { closePanels, freeze, prepare, settle, snap } from './fixtures';

/** The frame of the panel a component stands in. */
function frameOf(page: Page, selector: string): Locator {
  return page.locator('[data-testid="ui-panel"]', { has: page.locator(selector) });
}

/** Takes hold of a point of the page, carries it to a point near an edge of the screen, and lets it go there. */
async function carryTo(page: Page, grip: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
  await page.mouse.move(grip.x, grip.y);
  await page.mouse.down();
  await page.mouse.move(to.x + 120, to.y - 60, { steps: 12 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await expect(page.getByTestId('panel-dock-band')).toBeVisible();
  await page.mouse.up();
}

/** Carries a panel by its bar to a point near an edge of the screen, and lets it go there. */
async function dockPanel(page: Page, frame: Locator, to: { x: number; y: number }): Promise<void> {
  const bar = (await frame.getByTestId('panel-titlebar').first().boundingBox())!;
  await carryTo(page, { x: bar.x + 40, y: bar.y + bar.height / 2 }, to);
}

/** Drags the inner edge of what is docked at a side to a point, making it as wide or as high as that leaves it. */
async function dragEdge(page: Page, side: 'left' | 'bottom', to: { x: number; y: number }): Promise<void> {
  const edge = (await page.locator(`[data-testid="panel-dock-edge"][data-side="${side}"]`).boundingBox())!;
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
}

test('the room settings docked in a narrow column look the same', async ({ page }) => {
  await prepare(page);
  await closePanels(page);
  await openPanel(page, '部屋設定');
  const settings = frameOf(page, 'room-settings-panel');
  await expect(settings).toBeVisible({ timeout: 10000 });
  await dockPanel(page, settings, { x: 4, y: 360 });
  await expect.poll(async () => (await settings.boundingBox())?.x).toBe(0);
  await dragEdge(page, 'left', { x: 200, y: 360 });
  await expect.poll(async () => (await settings.boundingBox())?.width).toBeCloseTo(200, -1);
  await freeze(page);
  await settle(page, 400);
  await snap(page, 'docked-room-settings-column');
});

test('the chat docked in a low band looks the same', async ({ page }) => {
  await prepare(page);
  await closePanels(page);
  await openPanel(page, 'チャット');
  const chat = frameOf(page, 'chat-window');
  await expect(chat).toBeVisible({ timeout: 10000 });
  const screen = page.viewportSize()!;
  await dockPanel(page, chat, { x: screen.width / 2, y: screen.height - 4 });
  await expect.poll(async () => (await chat.boundingBox())?.width).toBe(screen.width);
  await dragEdge(page, 'bottom', { x: screen.width / 2, y: screen.height - 120 });
  await expect.poll(async () => (await chat.boundingBox())?.height).toBeCloseTo(120, -1);
  await freeze(page);
  await settle(page, 400);
  await snap(page, 'docked-chat-band');
});

test('the menu docked in a column looks the same, the name of each item written beside its mark', async ({ page }) => {
  await prepare(page);
  await closePanels(page);
  const menu = page.getByTestId('fab-menu');
  const button = (await page.getByTestId('fab-toggle').boundingBox())!;
  await carryTo(page, { x: button.x + button.width / 2, y: button.y + button.height / 2 }, { x: 4, y: 400 });
  await expect.poll(async () => (await menu.boundingBox())?.x).toBe(0);
  await expect(page.getByTestId('fab-docked-name').first()).toBeVisible();
  await freeze(page);
  await settle(page, 400);
  await snap(page, 'docked-menu-column');
});

test('a column put away is drawn as a strip naming its panels down it, and a band as one naming them along it', async ({
  page,
}) => {
  await prepare(page);
  await closePanels(page);
  await openPanel(page, '部屋設定');
  await closeFabMenu(page);
  const settings = frameOf(page, 'room-settings-panel');
  await expect(settings).toBeVisible({ timeout: 10000 });
  await dockPanel(page, settings, { x: 4, y: 360 });
  await expect.poll(async () => (await settings.boundingBox())?.x).toBe(0);
  await openPanel(page, 'チャット');
  await closeFabMenu(page);
  const chat = frameOf(page, 'chat-window');
  await expect(chat).toBeVisible({ timeout: 10000 });
  const screen = page.viewportSize()!;
  await dockPanel(page, chat, { x: screen.width / 2, y: screen.height - 4 });
  await expect.poll(async () => (await chat.boundingBox())?.y).toBeGreaterThanOrEqual(screen.height / 2);
  await page.locator('[data-testid="panel-dock-stow"][data-side="left"]').click();
  await page.locator('[data-testid="panel-dock-stow"][data-side="bottom"]').click();
  await expect(page.getByTestId('panel-dock-strip')).toHaveCount(2);
  await page.mouse.move(400, 680);
  await expect(page.locator('overview-panel')).toHaveCount(0);
  await expect(page.getByTestId('panel-dock-strip-name').first()).toHaveText('部屋設定');
  await freeze(page);
  await settle(page, 400);
  await snap(page, 'docked-strips');
});
