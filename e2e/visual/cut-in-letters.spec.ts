import { expect, Locator, Page, test } from '@playwright/test';

import { openPanel } from '../helpers';
import { closePanels, freeze, prepare, settle, snap } from './fixtures';

/**
 * How wide the new cut-in's picture is of itself, which the editor shows once the picture has come;
 * the layers are laid out in the cut-in's pixels, so they are added only once it has.
 */
const PICTURE_WIDTH = '1600';

/**
 * Where the playhead is held, in seconds: the letters coming on freely are partway in, and the
 * first three decoding letters have settled while the rest still show scrambled glyphs.
 */
const PLAYHEAD_SECONDS = 0.52;

/** What a text layer says as it is added, shown once the layer added is the one picked. */
const NEW_WORDS = 'テキストレイヤー';

/** How big the letters of every layer are, so each pose reads in the picture. */
const FONT_SIZE = '96';

/** Opens a new cut-in on its scene tab. */
async function openScene(page: Page): Promise<Locator> {
  await openPanel(page, 'カットイン');
  const list = page.locator('cut-in-list');
  await expect(list).toBeVisible({ timeout: 10000 });
  await list.locator('button[title="新しいカットインを作る"]').click();
  await expect(list.locator('cut-in-editor')).toBeVisible({ timeout: 5000 });
  await expect(list.locator('cut-in-editor input[name="cut-in-width"]')).toHaveValue(PICTURE_WIDTH, { timeout: 10000 });
  await list.getByRole('tab', { name: 'シーン' }).click();
  return list;
}

/** Adds a text layer saying `words` at `y` in the cut-in's pixels, and leaves it picked. */
async function addWords(list: Locator, words: string, y: number): Promise<Locator> {
  await list.locator('cut-in-scene-editor button', { hasText: '文字を足す' }).click();
  const properties = list.locator('cut-in-layer-properties');
  const text = properties.locator('textarea[name="cut-in-layer-text"]');
  await expect(text).toHaveValue(NEW_WORDS);
  await text.fill(words);
  await expect(text).toHaveValue(words);
  await properties.locator('input[name="cut-in-layer-font-size"]').fill(FONT_SIZE);
  await properties.locator('input[name="cut-in-layer-y"]').fill(String(y));
  return properties;
}

/**
 * Sets the scene running again from the top, so that the shot holds its animations at the playhead
 * rather than at their end. A new cut-in has a scene only once a layer is added to it.
 */
async function loopScene(list: Locator) {
  await list.locator('cut-in-scene-editor input[name="cut-in-scene-loop"]').check();
}

/** Stands the scene editor's playhead at a moment, typed into the box beside the clock. */
async function seekTo(list: Locator, seconds: number) {
  const box = list.locator('cut-in-scene-editor input[title="時刻を指定"]');
  await box.fill(String(seconds));
  await box.blur();
  await expect(box).toHaveValue(String(seconds));
}

test('the letters of a cut-in look the same held at the playhead: coming on freely, leaning, and decoding', async ({
  page,
}) => {
  await prepare(page);
  await closePanels(page);
  const list = await openScene(page);

  const free = await addWords(list, 'ENTRANCE', 80);
  await loopScene(list);
  await free.getByTestId('cut-in-letter-motion').selectOption({ label: '自由な入場' });

  const leaning = await addWords(list, 'TILTED', 480);
  await leaning.getByTestId('cut-in-letter-detail').locator('summary').click();
  await leaning.locator('input[name="cut-in-layer-letter-tilt"]').fill('20');

  const decoding = await addWords(list, 'DECODER', 880);
  await decoding.getByTestId('cut-in-letter-motion').selectOption({ label: 'デコーダー' });

  const stage = list.locator('cut-in-scene-editor cut-in-stage');
  await expect(stage.locator('[data-letter-rank]')).toHaveCount('ENTRANCE'.length + 'TILTED'.length + 'DECODER'.length);
  await seekTo(list, PLAYHEAD_SECONDS);

  await freeze(page);
  await settle(page, 400);
  await snap(page, 'cut-in-letter-detail', { animationAt: Math.round(PLAYHEAD_SECONDS * 1000) });
});
