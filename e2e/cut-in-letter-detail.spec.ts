import { expect, Locator, Page, test } from '@playwright/test';

import { openPanel, waitAppReady } from './helpers';

/** The words the text layer says, each letter of which comes on in its turn. */
const WORDS = 'ACCESS';

/** One letter of a stage as it shows: the glyph on top, how big, how far round and how solid. */
interface ShownLetter {
  readonly glyph: string;
  readonly scale: number;
  readonly turnDeg: number;
  readonly opacity: number;
}

/** Every letter standing where the words put it, at its own size, upright and wholly shown. */
const AT_REST: readonly ShownLetter[] = [...WORDS].map((glyph) => ({ glyph, scale: 1, turnDeg: 0, opacity: 1 }));

/**
 * How a letter coming on freely stands before its turn comes, with nothing set: three times its
 * size, a quarter turn round and unseen.
 */
const FREE_START = { scale: 3, turnDeg: -90, opacity: 0 };

/**
 * Makes a new cut-in whose scene holds one text layer saying `WORDS`, and leaves the editor on its
 * scene tab with the layer picked.
 */
async function makeTextLayer(page: Page): Promise<Locator> {
  await waitAppReady(page);
  await openPanel(page, 'カットイン');
  const list = page.locator('cut-in-list');
  await expect(list).toBeVisible({ timeout: 10000 });
  await list.locator('button[title="新しいカットインを作る"]').click();
  await expect(list.locator('cut-in-editor')).toBeVisible({ timeout: 5000 });

  await list.getByRole('tab', { name: 'シーン' }).click();
  await list.locator('cut-in-scene-editor button', { hasText: '文字を足す' }).click();
  const text = list.locator('cut-in-layer-properties textarea[name="cut-in-layer-text"]');
  await text.fill(WORDS);
  await expect(text).toHaveValue(WORDS);
  return list;
}

/** Picks how the letters come on, by the name the list of motions gives it. */
async function chooseMotion(list: Locator, label: string) {
  await list.getByTestId('cut-in-letter-motion').selectOption({ label });
}

/** Has the scene run again from the top, which keeps the cut-in up until it is stopped, however slowly the checks run. */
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

/** Plays the cut-in on this screen alone, from the editor's basic tab, and gives the stage of its window. */
async function playForOneself(page: Page, list: Locator): Promise<Locator> {
  await list.getByRole('tab', { name: '基本設定' }).click();
  await list.locator('cut-in-editor button[title="自分だけ再生"]').click();
  const stage = page.locator('cut-in-window cut-in-stage');
  await expect(stage).toBeVisible({ timeout: 5000 });
  await expect(stage.locator('[data-letter-rank]')).toHaveCount(WORDS.length);
  return stage;
}

/** The stage of the scene editor, which holds still at the playhead. */
function editorStage(list: Locator): Locator {
  return list.locator('cut-in-scene-editor cut-in-stage');
}

/**
 * Each letter of a stage as it shows now, in reading order: a decoding letter by the glyph written
 * over its own letter where one is, and every letter by the transform and opacity it is drawn at.
 */
function lettersOn(stage: Locator): Promise<ShownLetter[]> {
  return stage.locator('[data-letter-rank]').evaluateAll((letters) =>
    letters.map((letter) => {
      const style = getComputedStyle(letter);
      const matrix = new DOMMatrixReadOnly(style.transform === 'none' ? undefined : style.transform);
      const layered = letter.children.length > 1;
      const own = (layered ? letter.firstElementChild?.textContent : letter.textContent) ?? '';
      const over = layered ? (letter.lastElementChild?.textContent ?? '') : '';
      return {
        glyph: over || own,
        scale: Math.round(Math.hypot(matrix.a, matrix.b) * 100) / 100,
        turnDeg: Math.round((Math.atan2(matrix.b, matrix.a) * 180) / Math.PI) || 0,
        opacity: Math.round(Number(style.opacity) * 100) / 100,
      };
    })
  );
}

/** The words a stage shows now, letter by letter as `lettersOn` reads them. */
async function wordsOn(stage: Locator): Promise<string> {
  return (await lettersOn(stage)).map((letter) => letter.glyph).join('');
}

/** Whether every letter shows a scrambled glyph now, none of them its own letter. */
async function allScrambled(stage: Locator): Promise<boolean> {
  const letters = await lettersOn(stage);
  return letters.length === WORDS.length && letters.every((letter, at) => letter.glyph !== WORDS[at]);
}

/** Whether each letter of a stage is moved by an animation the browser runs. */
function animatedLetters(stage: Locator): Promise<boolean[]> {
  return stage
    .locator('[data-letter-rank]')
    .evaluateAll((letters) => letters.map((letter) => letter.getAnimations().length > 0));
}

test.describe('the letters of a cut-in text layer in the scene editor', () => {
  test('come on freely from where they start, the last still at its start early on and every one at rest later', async ({
    page,
  }) => {
    const list = await makeTextLayer(page);
    await chooseMotion(list, '自由な入場');
    const stage = editorStage(list);
    await expect(stage.locator('[data-letter-rank]')).toHaveCount(WORDS.length);

    await seekTo(list, 0.1);
    await expect
      .poll(async () => {
        const last = (await lettersOn(stage)).at(-1);
        return last && { scale: last.scale, turnDeg: last.turnDeg, opacity: last.opacity };
      })
      .toEqual(FREE_START);

    await seekTo(list, 2);
    await expect.poll(() => lettersOn(stage)).toEqual(AT_REST);
  });

  test('show scrambled glyphs midway when decoding, and the words once they have settled', async ({ page }) => {
    const list = await makeTextLayer(page);
    await chooseMotion(list, 'デコーダー');
    const stage = editorStage(list);
    await expect(stage.locator('[data-letter-rank]')).toHaveCount(WORDS.length);

    await seekTo(list, 0.1);
    await expect.poll(() => allScrambled(stage)).toBe(true);

    await seekTo(list, 2);
    await expect.poll(() => wordsOn(stage)).toBe(WORDS);
  });

  test('change how the letters come on as a ready-made way is pressed: a slam brings them far bigger than their size, a decode scrambles them where they stand', async ({
    page,
  }) => {
    const list = await makeTextLayer(page);
    const motion = list.getByTestId('cut-in-letter-motion');
    const stage = editorStage(list);

    await list.getByTestId('cut-in-letter-preset-slam').click();
    await expect(motion).toHaveValue('custom');
    await seekTo(list, 0.05);
    await expect
      .poll(async () => (await lettersOn(stage)).map((letter) => letter.scale > 3))
      .toEqual([...WORDS].map(() => true));

    await list.getByTestId('cut-in-letter-preset-decode').click();
    await expect(motion).toHaveValue('decode');
    await expect.poll(() => allScrambled(stage)).toBe(true);
    await expect
      .poll(async () => (await lettersOn(stage)).map((letter) => letter.scale))
      .toEqual([...WORDS].map(() => 1));
  });
});

test.describe('the letters of a cut-in text layer once played', () => {
  test('are moved by the browser in the cut-in window and settle on the words when decoding', async ({ page }) => {
    const list = await makeTextLayer(page);
    await chooseMotion(list, 'デコーダー');
    await loopScene(list);

    const stage = await playForOneself(page, list);
    await expect.poll(() => animatedLetters(stage)).toEqual([...WORDS].map(() => true));
    await expect.poll(() => wordsOn(stage), { timeout: 10000 }).toBe(WORDS);
  });
});

test.describe('the letters of a cut-in text layer on a screen asking for less motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('show the words themselves at rest, in the editor midway through decoding and in the cut-in window', async ({
    page,
  }) => {
    const list = await makeTextLayer(page);
    await chooseMotion(list, 'デコーダー');
    await loopScene(list);

    await seekTo(list, 0.1);
    await expect.poll(() => wordsOn(editorStage(list))).toBe(WORDS);

    const stage = await playForOneself(page, list);
    await expect.poll(() => lettersOn(stage)).toEqual(AT_REST);
    expect(await animatedLetters(stage)).toEqual([...WORDS].map(() => false));
  });
});
