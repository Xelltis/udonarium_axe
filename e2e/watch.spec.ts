import { readFileSync } from 'node:fs';

import { expect, type Page, test } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';

import { closePanels, openPanel, revealMenuEntry, rightClickPiece, say, takeSeat, waitAppReady } from './helpers';
import { piece } from './see-through-helpers';

const PLACE = 'https://replays.example/port.axe-watch.zip';

/** Works the mark of the recording at the top right of the screen. */
async function onIndicator(page: Page, act: (indicator: ReturnType<Page['locator']>) => Promise<void>): Promise<void> {
  const indicator = page.locator('replay-indicator');
  const opened = indicator.getByRole('button', { name: /^記録を(始める|止める)$/ });
  if (!(await opened.isVisible())) await indicator.locator('button').first().click();
  await expect(opened).toBeVisible();
  await act(indicator);
}

test.describe('a replay shown by a link', () => {
  test('holds nothing a guest was not shown, and plays on a page that starts none of the app', async ({
    page,
    context,
  }) => {
    await waitAppReady(page);
    await takeSeat(page, 'GM');
    await rightClickPiece(piece(page, 'キャラクターA'));
    await (await revealMenuEntry(page, page.locator('context-menu'), '名前を隠す', true)).click();
    await onIndicator(page, async (indicator) => {
      await indicator.getByRole('button', { name: '記録を始める', exact: true }).click();
      await expect(indicator.getByText('記録なし', { exact: true })).toHaveCount(0, { timeout: 15_000 });
    });
    await onIndicator(page, async (indicator) => {
      await indicator.getByPlaceholder('この場面に見出しを付ける').fill('霧の港');
      await indicator.getByRole('button', { name: '目印', exact: true }).click();
    });
    await say(page, ['扉は開いている。', '中は暗い。']);
    await onIndicator(page, async (indicator) => {
      await indicator.getByRole('button', { name: '記録を止める', exact: true }).click();
      await expect(indicator.getByText('記録なし', { exact: true })).toBeVisible({ timeout: 15_000 });
    });

    await closePanels(page);
    await openPanel(page, 'リプレイ');
    await page.locator('replay-recording-list li').first().click();
    await page.getByTestId('replay-watch').click();
    const downloading = page.waitForEvent('download');
    await page.getByTestId('replay-watch-write').click();
    const zip = readFileSync(await (await downloading).path());
    await expect(page.getByTestId('replay-watch-written')).toBeVisible();
    await page.getByTestId('replay-watch-address').fill(PLACE);
    const link = await page.getByTestId('replay-watch-copy').getAttribute('data-link');

    const entries = unzipSync(zip);
    const told = Object.entries(entries)
      .filter(([name]) => name.endsWith('.json'))
      .map(([, bytes]) => strFromU8(bytes))
      .join('\n');
    expect(told).toContain('扉は開いている。');
    expect(told).toContain('キャラクターB');
    expect(told).not.toContain('キャラクターA');
    expect(told).not.toContain('プレイヤー');
    // The sample pieces are known by the address of their pictures alone, whose bytes are to go in all the same.
    expect(Object.keys(entries).filter((name) => name.startsWith('images/')).length).toBeGreaterThan(5);

    const watcher = await context.newPage();
    const asked: string[] = [];
    await watcher.route(PLACE, (route) => {
      asked.push(route.request().url());
      return route.fulfill({
        body: zip,
        contentType: 'application/zip',
        headers: { 'access-control-allow-origin': '*' },
      });
    });
    await watcher.goto(link!);
    await expect(watcher.getByTestId('watch-show')).toBeVisible({ timeout: 20_000 });
    await expect(watcher.getByText('replays.example')).toBeVisible();
    expect(asked).toEqual([]);
    const kept = () => watcher.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
    const before = await kept();

    await watcher.getByTestId('watch-show').click();
    await expect(watcher.getByTestId('watch-canvas')).toBeVisible({ timeout: 20_000 });
    await watcher.getByTestId('watch-marks-toggle').click();
    await watcher.getByTestId('watch-marks').getByText('霧の港').click();
    await watcher.getByTestId('watch-toggle').click();
    await expect(watcher.getByTestId('watch-said')).toHaveText(/GM: 扉は開いている。/, { timeout: 15_000 });
    await watcher.getByTestId('watch-style-tabletop').click();
    await expect(watcher.getByTestId('watch-style-tabletop')).toHaveAttribute('aria-pressed', 'true');
    await expect(watcher.locator('chat-window, game-table, ui-panel')).toHaveCount(0);
    expect(await kept()).toBe(before);
  });
});
