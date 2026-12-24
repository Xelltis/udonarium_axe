import { test } from '@playwright/test';

import { closeModal, closePanels, freeze, openTableSetting, prepare, settle, snap } from './fixtures';

/**
 * The kinds that between them draw every part the weather is put together from: streaks, splashes,
 * puddles and lightning; flakes and snow lying; sheets of fog; petals in the air and on the ground;
 * motes and a glow on the ground; and shafts and dappled shade.
 */
for (const [kind, name] of [
  ['雷雨', 'weather-storm'],
  ['雪', 'weather-snow'],
  ['濃霧', 'weather-fog'],
  ['桜吹雪', 'weather-petals'],
  ['火の粉', 'weather-ember'],
  ['木漏れ日', 'weather-sunbeams'],
] as const) {
  test(`${name} looks the same at a fixed instant`, async ({ page }) => {
    await prepare(page);
    await closePanels(page);
    await freeze(page);
    await openTableSetting(page);
    await page.locator('modal select[name="tableWeatherKind"]').selectOption({ label: kind });
    await settle(page);
    await closeModal(page);
    await settle(page, 800);
    await snap(page, name);
  });
}

test('an aurora stands in the night sky it turns the sky over the table to', async ({ page }) => {
  await prepare(page);
  await closePanels(page);
  await openTableSetting(page);
  await page.getByTestId('table-sky-kind').selectOption('clock');
  await page.locator('modal select[name="tableWeatherKind"]').selectOption({ label: 'オーロラ' });
  await closeModal(page);
  // Looked at from low and from afar, for the sky past the board to come into the picture.
  await page.mouse.move(1000, 600);
  for (let step = 0; step < 7; step++) await page.keyboard.press('Shift+ArrowDown');
  for (let turn = 0; turn < 8; turn++) await page.mouse.wheel(0, 120);
  await freeze(page);
  await settle(page, 800);
  await snap(page, 'weather-aurora');
});
