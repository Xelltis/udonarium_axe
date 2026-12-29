import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import { closePanels, openPanel, waitAppReady } from './helpers';

test.describe('settling the next session', () => {
  test('offers dates, takes an answer and settles on one, which goes to a calendar and stays in sight', async ({
    page,
  }) => {
    await waitAppReady(page);
    await closePanels(page);
    await openPanel(page, '次回の日程');
    const panel = page.locator('schedule-panel');
    await panel.getByTestId('schedule-title').fill('霧の港 第4回');
    await panel.getByTestId('schedule-month-after').click();
    await panel.getByTestId('schedule-day').nth(7).click();
    await panel.getByTestId('schedule-day').nth(8).click();
    await expect(panel.getByTestId('schedule-picked')).toHaveCount(2);
    await panel.getByTestId('schedule-ask').click();

    const rows = panel.getByTestId('schedule-row');
    await expect(rows).toHaveCount(2);
    await rows.nth(0).getByTestId('schedule-mine').click();
    await rows.nth(0).getByTestId('schedule-mine').click();
    await rows.nth(0).getByTestId('schedule-mine').click();
    await rows.nth(1).getByTestId('schedule-mine').click();
    await expect(rows.nth(0)).not.toContainText('全員が来られます');
    await expect(rows.nth(1)).toContainText('全員が来られます');

    await rows.nth(1).getByTestId('schedule-settle').click();
    await expect(panel.getByTestId('schedule-settled')).toContainText('21:00');
    const downloading = page.waitForEvent('download');
    await panel.getByTestId('schedule-ics').click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe('霧の港_第4回.ics');
    expect(readFileSync(await download.path(), 'utf-8')).toMatch(/DTSTART:\d{8}T\d{6}Z\r\n/);

    await closePanels(page);
    await openPanel(page, '接続');
    await expect(page.getByTestId('next-session')).toContainText('次回');
  });
});
