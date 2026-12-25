import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import { becomeGm, closePanels, waitAppReady } from './helpers';

/** A room of six squares by four with a wall across it, a door in that and a lamp, over a picture of the app's own. */
const MAP = JSON.stringify({
  resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: 6, y: 4 }, pixels_per_grid: 70 },
  line_of_sight: [
    [
      { x: 0, y: 2 },
      { x: 2, y: 2 },
      { x: 3, y: 2 },
    ],
    [
      { x: 4, y: 2 },
      { x: 6, y: 2 },
    ],
  ],
  portals: [
    {
      bounds: [
        { x: 3, y: 2 },
        { x: 4, y: 2 },
      ],
      closed: true,
    },
  ],
  lights: [{ position: { x: 1.5, y: 1 }, range: 3, color: 'ffeccd8b' }],
  image: readFileSync('src/assets/images/avatar_default.png').toString('base64'),
});

test.describe('a map drawn for a virtual table', () => {
  test('becomes a table of its own, with its walls, its door and its lamp, turned to once it is asked for', async ({
    page,
  }) => {
    await waitAppReady(page);
    await becomeGm(page);
    await closePanels(page);
    await page.evaluate((map) => {
      const carried = new DataTransfer();
      carried.items.add(new File([map], '見張り小屋.dd2vtt'));
      const drop = { bubbles: true, cancelable: true, clientX: 640, clientY: 420, dataTransfer: carried };
      document.body.dispatchEvent(new DragEvent('drop', drop));
    }, MAP);

    const dialog = page.getByTestId('map-import-dialog');
    await expect(dialog.getByTestId('map-import-name')).toHaveValue('見張り小屋');
    await expect(dialog.getByTestId('map-import-wall-count')).toContainText('2枚');
    await dialog.getByTestId('map-import-make').click();

    await expect(page.getByText('テーブル「見張り小屋」を作りました')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('terrain')).toHaveCount(1);
    await page.getByRole('button', { name: '切り替える' }).click();
    await expect(page.locator('terrain')).toHaveCount(3);
    await expect(page.locator('light-source')).toHaveCount(1);
  });
});
