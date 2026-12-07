import { expect, Locator, Page, test } from '@playwright/test';

import { openPanel, revealMenuEntry, rightClickPiece, speakAs } from '../helpers';
import { piece } from '../see-through-helpers';
import { prepare } from './fixtures';

/**
 * The line said as the piece while the session is recorded: long enough that its page stands well
 * past the camera's glide onto the speaker, and past the fade the video closes with.
 */
const LINE = '燃えながら前へ出る。まだ倒れはしない。まだ戦える。';

/**
 * How far before the end of the video the frame shot stands: within the line, after the camera has
 * come to rest on the speaker, and before the video begins to fade out.
 */
const BEFORE_THE_END_MS = 1_000;

/** Shows a piece in a state named on its menu, as its picture's effects. */
async function showAs(page: Page, of: Locator, state: string): Promise<void> {
  await rightClickPiece(of);
  const menu = page.locator('context-menu');
  await expect(menu.locator('li').first()).toBeVisible({ timeout: 5000 });
  await (await revealMenuEntry(page, menu, '画像効果', true)).hover();
  await menu.getByText(state, { exact: true }).first().click();
  await expect(menu).toHaveCount(0, { timeout: 5000 });
}

/**
 * Starts or stops recording the session from the mark at the top right of the screen, and waits for
 * the mark to say it has: it reads 「記録なし」 only while nothing is being recorded.
 */
async function record(page: Page, choice: '記録を始める' | '記録を止める'): Promise<void> {
  const indicator = page.locator('replay-indicator');
  await indicator.locator('button').first().click();
  await indicator.getByRole('button', { name: choice, exact: true }).click();
  const idle = indicator.getByText('記録なし', { exact: true });
  if (choice === '記録を始める') await expect(idle).toHaveCount(0, { timeout: 15_000 });
  else await expect(idle).toBeVisible({ timeout: 15_000 });
}

/**
 * Opens the replay from the room settings, opens the one recording kept, and shows the video it
 * makes, laid out as the tabletop. Answers the preview.
 */
async function openTabletopVideo(page: Page): Promise<Locator> {
  await openPanel(page, '部屋設定');
  const settings = page.locator('room-settings-panel');
  await expect(settings).toBeVisible({ timeout: 15_000 });
  await settings.getByTestId('room-settings-tab-utility').click();
  await settings.getByTestId('room-settings-replay').click();
  const workspace = page.locator('replay-workspace');
  await expect(workspace).toBeVisible({ timeout: 15_000 });
  await workspace.locator('replay-recording-list li').first().click();
  await workspace.getByRole('button', { name: /動画プレビュー/ }).click();
  const preview = workspace.locator('replay-video-preview');
  await expect(preview).toBeVisible({ timeout: 15_000 });
  await preview.getByRole('button', { name: '卓', exact: true }).click();
  await expect(preview.getByRole('button', { name: '卓', exact: true })).toHaveAttribute('aria-pressed', 'true');
  return preview;
}

/**
 * Shows the frame of the preview a moment before the video ends, once the video has been laid out
 * again for the tabletop and everything it draws has been read. Answers the canvas it is drawn on.
 */
async function frameBeforeTheEnd(page: Page, preview: Locator): Promise<Locator> {
  await expect(preview.getByText('組み立てています')).toHaveCount(0, { timeout: 30_000 });
  const timeline = preview.locator('input[type="range"]');
  await expect
    .poll(async () => Number(await timeline.getAttribute('max')), { timeout: 30_000 })
    .toBeGreaterThan(BEFORE_THE_END_MS * 3);
  const end = Number(await timeline.getAttribute('max'));
  await timeline.evaluate(
    (input, at) => {
      const range = input as HTMLInputElement;
      range.value = String(at);
      range.dispatchEvent(new Event('input', { bubbles: true }));
    },
    Math.round((end - BEFORE_THE_END_MS) / 10) * 10
  );
  await page.evaluate(() => document.fonts.ready);
  const canvas = preview.locator('canvas');
  await expect.poll(() => canvas.evaluate(drawnAtTheMiddle), { timeout: 30_000 }).toBe(true);
  await page.waitForTimeout(1_000);
  return canvas;
}

/**
 * Whether the frame has been drawn at the middle of the canvas: the canvas is black until the
 * first frame of the video at the playhead has been read and drawn.
 */
function drawnAtTheMiddle(element: Element): boolean {
  const canvas = element as HTMLCanvasElement;
  const [red, green, blue] = canvas.getContext('2d')!.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data;
  return red + green + blue > 0;
}

test('a replay video draws the effects on a piece’s picture on the board, and on the face of the line said as it', async ({
  page,
}) => {
  await prepare(page);
  const hero = piece(page, 'キャラクターA');
  await expect(hero.getByTestId('piece-name')).toBeVisible({ timeout: 10_000 });
  await showAs(page, hero, '燃焼');

  await record(page, '記録を始める');
  await speakAs(page, 'キャラクターA', LINE);
  await record(page, '記録を止める');

  const preview = await openTabletopVideo(page);
  const frame = await frameBeforeTheEnd(page, preview);

  await expect(frame).toHaveScreenshot('replay-video-picture-effects.png', { timeout: 30_000 });
});
