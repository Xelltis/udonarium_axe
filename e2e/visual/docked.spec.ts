import { expect, Locator, Page, test } from '@playwright/test';

import { chatInput, closeFabMenu, dragDockEdge, openPanel } from '../helpers';
import { closePanels, freeze, prepare, settle, snap } from './fixtures';

/**
 * How far the island an edge is drawn as stands in from the edges of the screen, and the table in from
 * the island, in px.
 */
const ISLAND_GAP = 8;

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

test('the room settings docked in a narrow column look the same', async ({ page }) => {
  await prepare(page);
  await closePanels(page);
  await openPanel(page, '部屋設定');
  const settings = frameOf(page, 'room-settings-panel');
  await expect(settings).toBeVisible({ timeout: 10000 });
  await dockPanel(page, settings, { x: 4, y: 360 });
  await expect.poll(async () => (await settings.boundingBox())?.x).toBe(ISLAND_GAP);
  await dragDockEdge(page, 'left', { x: 200, y: 360 });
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
  await expect.poll(async () => (await chat.boundingBox())?.width).toBe(screen.width - 2 * ISLAND_GAP);
  await dragDockEdge(page, 'bottom', { x: screen.width / 2, y: screen.height - 120 });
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
  await expect.poll(async () => (await menu.boundingBox())?.x).toBe(ISLAND_GAP);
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
  await expect.poll(async () => (await settings.boundingBox())?.x).toBe(ISLAND_GAP);
  await openPanel(page, 'チャット');
  await closeFabMenu(page);
  const chat = frameOf(page, 'chat-window');
  await expect(chat).toBeVisible({ timeout: 10000 });
  const screen = page.viewportSize()!;
  await dockPanel(page, chat, { x: screen.width / 2, y: screen.height - 4 });
  await expect.poll(async () => (await chat.boundingBox())?.y).toBeGreaterThanOrEqual(screen.height / 2 - ISLAND_GAP);
  await page.locator('[data-testid="panel-dock-stow"][data-side="left"]').click();
  await page.locator('[data-testid="panel-dock-stow"][data-side="bottom"]').click();
  await expect(page.getByTestId('panel-dock-strip')).toHaveCount(2);
  await page.mouse.move(400, 680);
  await expect(page.getByTestId('panel-dock-strip-name').first()).toHaveText('部屋設定');
  await freeze(page);
  await settle(page, 400);
  await snap(page, 'docked-strips');
});

test('a line staged with a jump and a mark stands its speaker on the stage at the foot of the table, the mark on its balloon', async ({
  page,
}) => {
  await prepare(page);
  await closePanels(page);
  await openPanel(page, 'チャット');
  await closeFabMenu(page);
  const chat = frameOf(page, 'chat-window');
  await expect(chat).toBeVisible({ timeout: 10000 });
  await dockPanel(page, chat, { x: 4, y: 360 });
  await expect.poll(async () => (await chat.boundingBox())?.x).toBe(ISLAND_GAP);
  await chat.getByTestId('chat-input-speaker').click();
  await page
    .getByTestId('chat-input-speakers')
    .getByTestId('chat-pick-list-row')
    .filter({ has: page.getByTestId('chat-pick-list-name').getByText('モンスターA', { exact: true }) })
    .click();
  await expect(chat.getByTestId('chat-input-speaker-name')).toHaveText('モンスターA');

  const button = chat.getByTestId('chat-input-staging');
  await button.click();
  const panel = page.getByTestId('chat-input-staging-panel');
  await panel.getByTestId('staging-portrait-emotes').getByRole('button', { name: 'ジャンプ', exact: true }).click();
  await panel.getByTestId('staging-emotion-marks').getByRole('button', { name: '！', exact: true }).click();
  await button.click();
  await expect(panel).toBeHidden();
  const input = chatInput(chat);
  await input.fill('行くぞ');
  await freeze(page);
  await input.press('Enter');
  await settle(page, 1200);

  await expect(page.getByTestId('portrait-stage-balloon').getByTestId('portrait-emotion-mark')).toHaveText('！');
  await snap(page, 'docked-chat-staged-line');
});
