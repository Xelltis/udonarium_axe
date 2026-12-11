import { expect, Page, test } from '@playwright/test';

import { panelAtRest, waitAppReady } from './helpers';

/**
 * Has the page open as in a browser that has kept nothing of the menu, as one opening the app for the
 * first time does; the suite's browsers keep it as the narrow column of marks (see
 * playwright.config.ts). Only the first load is so.
 */
async function menuAsItComes(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('e2e-menu-forgotten')) return;
    localStorage.removeItem('ui-menu-state');
    sessionStorage.setItem('e2e-menu-forgotten', '1');
  });
}

/** Where on the screen each panel, tool and the recording mark stands, as far as it is seen. */
function standing(page: Page): Promise<{ name: string; left: number; top: number; right: number; bottom: number }[]> {
  return page.evaluate(() => {
    const boxes: { name: string; left: number; top: number; right: number; bottom: number }[] = [];
    const add = (name: string, element: Element | null | undefined) => {
      if (!element) return;
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      if (box.width < 2 || box.height < 2 || style.visibility === 'hidden' || style.display === 'none') return;
      boxes.push({ name, left: box.left, top: box.top, right: box.right, bottom: box.bottom });
    };
    document.querySelectorAll('[data-testid="ui-panel"]').forEach((panel, at) => add(`panel ${at}`, panel));
    document
      .querySelectorAll('[data-screen-edge]:not(room-restore-banner *)')
      .forEach((tool, at) => add(`${tool.getAttribute('data-testid') ?? tool.tagName.toLowerCase()} ${at}`, tool));
    add('recording', document.querySelector('replay-indicator button'));
    return boxes;
  });
}

for (const size of [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
]) {
  test.describe(`the screen as the app is opened again at ${size.width}×${size.height}`, () => {
    test.use({ viewport: size });

    test('stands the menu named out beside its button, the connection panel above the chat beside it and the tools afloat, none over another', async ({
      page,
    }) => {
      await menuAsItComes(page);
      await waitAppReady(page);
      const connection = page.getByTestId('ui-panel').filter({ has: page.locator('peer-menu') });
      const chat = page.getByTestId('ui-panel').filter({ has: page.locator('chat-window') });
      await panelAtRest(connection);
      await panelAtRest(chat);

      await expect(page.getByTestId('menu-sheet-favorites')).toBeVisible();
      await expect(page.locator('[data-docked-tool]')).toHaveCount(0);
      await expect(page.locator('[data-panel-docked]')).toHaveCount(0);
      const above = (await connection.boundingBox())!;
      const below = (await chat.boundingBox())!;
      expect(below.y).toBeGreaterThanOrEqual(above.y + above.height);

      await expect
        .poll(async () => {
          const boxes = await standing(page);
          return boxes.flatMap((one, at) =>
            boxes
              .slice(at + 1)
              .filter(
                (other) =>
                  Math.min(one.right, other.right) - Math.max(one.left, other.left) > 1 &&
                  Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > 1
              )
              .map((other) => `${one.name} over ${other.name}`)
          );
        })
        .toEqual([]);
    });
  });
}
