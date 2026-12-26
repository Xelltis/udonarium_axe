import { expect, Locator, Page, test } from '@playwright/test';

import { becomeGm, openPanel, waitAppReady } from './helpers';

/** One pixel of a colour of its own as a BMP, so that each file is a picture of its own. */
function pixel(red: number): Buffer {
  const file = Buffer.alloc(58);
  file.write('BM', 0);
  file.writeUInt32LE(58, 2);
  file.writeUInt32LE(54, 10);
  file.writeUInt32LE(40, 14);
  file.writeInt32LE(1, 18);
  file.writeInt32LE(1, 22);
  file.writeUInt16LE(1, 26);
  file.writeUInt16LE(24, 28);
  file.writeUInt32LE(4, 34);
  file[56] = red;
  return file;
}

/** A moment of 8-bit silence as a WAV file, longer for each so that each is a sound of its own. */
function silence(samples: number): Buffer {
  const file = Buffer.alloc(44 + samples, 128);
  file.write('RIFF', 0);
  file.writeUInt32LE(36 + samples, 4);
  file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(8000, 24);
  file.writeUInt32LE(8000, 28);
  file.writeUInt16LE(1, 32);
  file.writeUInt16LE(8, 34);
  file.write('data', 36);
  file.writeUInt32LE(samples, 40);
  return file;
}

const confirmRemoval = (page: Page) => page.getByRole('button', { name: '削除する', exact: true }).click();

test.describe('several files at once', () => {
  test.beforeEach(async ({ page }) => {
    await waitAppReady(page);
    await becomeGm(page);
  });

  test('files all the untagged pictures under a tag, then removes all of that tag, leaving the others', async ({
    page,
  }) => {
    await openPanel(page, '画像');
    const files = page.locator('file-storage');
    const named = (name: string): Locator => files.locator(`img[alt^="${name}"]`);
    const tag = (name: string): Locator => files.locator('label').filter({ hasText: name }).first();
    const count = files.getByTestId('tick-bar-count');
    await files.locator('input[type="file"]').setInputFiles(
      ['orc', 'goblin', 'wolf', 'keep'].map((name, at) => ({
        name: `${name}.bmp`,
        mimeType: 'image/bmp',
        buffer: pixel(40 + at * 30),
      }))
    );
    for (const name of ['orc', 'goblin', 'wolf', 'keep']) await expect(named(name)).toHaveCount(1, { timeout: 15_000 });

    await files.getByTestId('tick-bar-all').click();
    await named('keep').click();
    await expect(count).toHaveText(/[1-9]\d*枚中[1-9]\d*枚を選択中/);
    await files.getByPlaceholder('新タグ名').fill('敵');
    await files.getByTestId('file-storage-change-tag').click();
    await expect(named('orc')).toHaveCount(0);
    await expect(named('keep')).toHaveCount(1);

    await tag('敵').click();
    await expect(named('orc')).toHaveCount(1);
    await files.getByTestId('tick-bar-all').click();
    await files.getByTestId('file-storage-remove').click();
    await confirmRemoval(page);
    await expect(named('goblin')).toHaveCount(0);

    await tag('すべて').click();
    await expect(named('keep')).toHaveCount(1);
    for (const name of ['orc', 'goblin', 'wolf']) await expect(named(name)).toHaveCount(0);
  });

  test('moves several sounds to the effects and removes all of those, leaving the music', async ({ page }) => {
    await openPanel(page, 'ジュークボックス');
    const jukebox = page.locator('jukebox');
    const row = (name: string): Locator => jukebox.getByTestId('jukebox-library-row').filter({ hasText: name });
    const names = ['Town.wav', 'Sword.wav', 'Door.wav', 'Steps.wav'];
    await jukebox
      .getByTestId('jukebox-file-input')
      .setInputFiles(names.map((name, at) => ({ name, mimeType: 'audio/wav', buffer: silence(4000 + at * 400) })));
    for (const name of names) await expect(row(name)).toHaveCount(1, { timeout: 15_000 });

    const listed = await jukebox.getByTestId('jukebox-library-row').allInnerTexts();
    const order = names.filter((name) => name !== 'Town.wav').sort((a, b) => placeOf(listed, a) - placeOf(listed, b));
    await row(order[0]).getByTestId('jukebox-tick').click();
    await row(order[2])
      .getByTestId('jukebox-tick')
      .click({ modifiers: ['Shift'] });
    if (await row('Town.wav').getByTestId('jukebox-tick').isChecked()) {
      await row('Town.wav').getByTestId('jukebox-tick').click();
    }
    await expect(jukebox.getByTestId('tick-bar-count')).toHaveText('4件中3件を選択中');
    await jukebox.getByTestId('jukebox-tag-ticked').click();
    await page.locator('context-menu').getByText('SE', { exact: true }).click();
    for (const name of order) await expect(row(name).locator('select option:checked')).toHaveText('SE');

    await jukebox.getByTestId('tick-bar-none').click();
    await jukebox.getByRole('button', { name: 'SE', exact: true }).click();
    await jukebox.getByTestId('tick-bar-all').click();
    await jukebox.getByTestId('jukebox-remove-ticked').click();
    await confirmRemoval(page);
    await expect(jukebox.getByTestId('jukebox-library-row')).toHaveCount(0);

    await jukebox.getByRole('button', { name: 'すべて', exact: true }).click();
    await expect(jukebox.getByTestId('jukebox-library-row')).toHaveCount(1);
    await expect(row('Town.wav')).toHaveCount(1);
  });
});

/** Where among the rows as they read the one of this name stands. */
function placeOf(rows: string[], name: string): number {
  return rows.findIndex((row) => row.includes(name));
}
