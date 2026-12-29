import { expect, type Page, test } from '@playwright/test';

import { closePanels, drag, openPanel, whenAppReady } from './helpers';
import { piece } from './see-through-helpers';

// The worker that holds the files is kept out of every other spec, and a browser set to play alone asks the site nothing.
test.use({ serviceWorkers: 'allow', storageState: { cookies: [], origins: [] } });

test.beforeEach(({ context }) =>
  context.addInitScript(() => {
    localStorage.setItem('ui-feature-guide-seen', 'seen');
    localStorage.setItem('ui-menu-state', '{"open":true,"narrow":true,"pinned":false}');
  })
);

/** Whether the files the page was opened with are all held, as the worker notes once they are. */
const isHeld = (page: Page) =>
  page.evaluate(async () => (await caches.has('axe-app-notes')) && (await caches.keys()).length > 1);

test.describe('the app without a connection', () => {
  test('opens as it did, its table laid and its pieces to be moved', async ({ page, context }) => {
    test.slow();
    await page.goto('/');
    await whenAppReady(page);
    await expect.poll(() => isHeld(page), { timeout: 40_000 }).toBe(true);

    await context.setOffline(true);
    await page.reload();
    await whenAppReady(page);
    await expect(piece(page, 'キャラクターA')).toBeVisible({ timeout: 20_000 });
    await closePanels(page);
    await openPanel(page, '接続');
    await expect(page.getByTestId('peer-menu-no-internet')).toBeVisible();
    await closePanels(page);

    const figure = piece(page, 'キャラクターA');
    const before = (await figure.boundingBox())!;
    const middle = { x: before.x + before.width / 2, y: before.y + before.height / 2 };
    // Let go of once it is seen to follow, which a table drawn in software takes a while to show.
    const hasMoved = async () => Math.round((await figure.boundingBox())!.x - before.x) !== 0;
    await drag(page, middle, { x: middle.x + 60, y: middle.y + 90 }, () => expect.poll(hasMoved).toBe(true));
    await expect.poll(hasMoved).toBe(true);
  });

  test('is let go of where whoever runs the site has it off', async ({ page, context }) => {
    test.slow();
    await page.goto('/');
    await whenAppReady(page);
    await expect.poll(() => isHeld(page), { timeout: 40_000 }).toBe(true);

    await context.route('**/assets/config.json', (route) =>
      route.fulfill({ json: { backend: { url: 'http://localhost:9/' }, app: { offline: false } } })
    );
    await page.reload();
    await whenAppReady(page);
    const left = () =>
      page.evaluate(async () => [
        (await navigator.serviceWorker.getRegistrations()).length,
        (await caches.keys()).filter((name) => name.startsWith('axe-app')).length,
      ]);
    await expect.poll(left, { timeout: 15_000 }).toEqual([0, 0]);
  });
});
