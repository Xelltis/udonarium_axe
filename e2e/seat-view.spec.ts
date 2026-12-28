import { expect, Locator, Page, test } from '@playwright/test';

import { becomeGm, holdsFor, openPanel, openSaveLoad, takeSeat, waitAppReady } from './helpers';

/**
 * How long to watch for a notice that must not come: a change of view is told of a second after it holds
 * still, and one undone sooner is taken for none.
 */
const QUIET_MS = 2_500;

/** Opens 画面の見かた ("how you see the table") and hands back the window. */
async function openSeatView(page: Page): Promise<Locator> {
  await openPanel(page, '画面の見かた');
  const panel = page.getByTestId('seat-view-panel');
  await expect(panel).toBeVisible({ timeout: 10_000 });
  return panel;
}

/** How the table's camera leans and faces, in whole degrees, and whether it sees in perspective, as it last drew. */
function seen(page: Page): Promise<{ lean: number; turn: number; perspective: boolean }> {
  return page.evaluate(() => {
    const camera = window.__axeTable.camera();
    return {
      lean: Math.round(camera?.rotateX ?? Number.NaN),
      turn: Math.round(camera?.rotateZ ?? Number.NaN),
      perspective: !camera?.orthographic,
    };
  });
}

/** Turns the view as `Shift` and an arrow do, from the page itself rather than a field or a button. */
async function turnWithKeys(page: Page): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowRight');
}

test.describe('how a seat looks at the table', () => {
  test('a player picks a picture and sees the table so, comes back to 3D as it stood, and finds the choice kept', async ({
    page,
  }) => {
    await waitAppReady(page);
    const start = await seen(page);
    const panel = await openSeatView(page);
    await expect(panel.getByTestId('seat-view-perspective')).toHaveAttribute('aria-checked', 'true');
    await expect(panel.getByTestId('seat-view-state')).toContainText('おすすめ（3D）で見ています');

    await panel.getByTestId('seat-view-tabletop').click();
    await expect.poll(() => seen(page)).toEqual({ lean: 0, turn: 0, perspective: false });
    await panel.getByTestId('seat-view-flat').click();
    await expect.poll(() => seen(page)).toEqual({ lean: 0, turn: 0, perspective: true });
    await panel.getByTestId('seat-view-perspective').click();
    await expect.poll(() => seen(page)).toEqual(start);

    await panel.getByTestId('seat-view-flat').click();
    await waitAppReady(page);
    await expect.poll(() => seen(page)).toMatchObject({ lean: 0 });
    const again = await openSeatView(page);
    await expect(again.getByTestId('seat-view-state')).toContainText('自分で選んだ見かた（2D）');
    await again.getByTestId('seat-view-follow').click();
    await expect.poll(() => seen(page)).toEqual(start);
  });

  test('the master suggests a map held north up, which a seat that chose nothing sees and one that chose 3D does not', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await waitAppReady(page);
    await becomeGm(page);
    const panel = await openSeatView(page);
    await panel.getByTestId('recommended-view-flat').check();
    await panel.getByTestId('recommends-look').check();
    await panel.getByTestId('recommended-look-northUp').check();
    await expect.poll(() => seen(page)).toMatchObject({ lean: 0 });
    const menu = await openSaveLoad(page);
    await menu.getByTestId('save-load-start-room-keep').click();
    await expect(page.getByText('次からこのブラウザでは、この部屋で始まります。')).toBeVisible({ timeout: 30_000 });

    await waitAppReady(page);
    await takeSeat(page, 'PL');
    await expect.poll(() => seen(page)).toMatchObject({ lean: 0, turn: 0 });
    await turnWithKeys(page);
    await expect.poll(() => seen(page)).toMatchObject({ lean: 0, turn: 0 });

    const asPlayer = await openSeatView(page);
    await expect(asPlayer.getByTestId('seat-view-flat')).toContainText('おすすめ');
    await expect(asPlayer.getByTestId('seat-view-recommendation')).toHaveCount(0);
    await asPlayer.getByTestId('seat-view-perspective').click();
    await expect.poll(async () => (await seen(page)).lean).toBeGreaterThan(20);
  });

  test('the switch over the table looks each way in one press, from the first time the app is opened, and stays away once put away', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('widgets-as-they-come')) return;
      sessionStorage.setItem('widgets-as-they-come', 'yes');
      localStorage.removeItem('ui-widgets');
    });
    await waitAppReady(page);
    const start = await seen(page);
    const widget = page.getByTestId('seat-view-widget');
    await widget.getByTestId('seat-view-switch-flat').click();
    await expect.poll(() => seen(page)).toMatchObject({ lean: 0, perspective: true });
    await widget.getByTestId('seat-view-switch-tabletop').click();
    await expect.poll(() => seen(page)).toMatchObject({ lean: 0, perspective: false });
    await widget.getByTestId('seat-view-switch-follow').click();
    await expect.poll(() => seen(page)).toEqual(start);

    await widget.getByTestId('seat-view-widget-open').click();
    await expect(page.getByTestId('seat-view-panel')).toBeVisible();
    await widget.getByTestId('seat-view-widget-close').click();
    await expect(widget).toHaveCount(0);
    await waitAppReady(page);
    await expect(widget).toHaveCount(0);
  });

  test('a seat that chose nothing is told why its screen changed with the table, and takes the view it had back', async ({
    page,
  }) => {
    await waitAppReady(page);
    await openPanel(page, 'テーブル設定');
    const settings = page.locator('game-table-setting');
    await page.locator('button[title="新しいテーブルを作る"]').click();
    await expect(settings.locator('[role="option"][aria-selected="true"]')).toContainText('白紙のテーブル');
    await settings.getByTestId('recommended-view-flat').check();
    await expect.poll(() => seen(page)).toMatchObject({ lean: 0 });
    await holdsFor(async () => expect(page.getByTestId('snackbar')).toHaveCount(0), QUIET_MS);

    await settings.locator('[role="option"]').first().click();
    const notice = page.getByTestId('snackbar').filter({ hasText: 'おすすめの見かたが「3D」になった' });
    await expect(notice).toBeVisible({ timeout: 10_000 });
    expect((await seen(page)).lean).toBeGreaterThan(20);

    await notice.getByTestId('snackbar-action').click();
    await expect.poll(() => seen(page)).toMatchObject({ lean: 0 });
    const panel = await openSeatView(page);
    await expect(panel.getByTestId('seat-view-state')).toContainText('自分で選んだ見かた（2D）');
  });

  test('a screen set up for the readers around it before the ways were gathered opens as a tabletop display, with just what it had', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem('ui-view-mode', 'flat');
      localStorage.setItem('ui-tabletop-display', '{"multiAngleTickerEnabled":true}');
    });
    await waitAppReady(page);
    await expect.poll(() => seen(page)).toEqual({ lean: 0, turn: 0, perspective: true });

    const panel = await openSeatView(page);
    await expect(panel.getByTestId('seat-view-tabletop')).toHaveAttribute('aria-checked', 'true');
    await panel.locator('summary').click();
    await expect(panel.getByTestId('ticker-enabled')).toBeChecked();
    await expect(panel.getByTestId('multi-angle-enabled')).not.toBeChecked();
  });
});
