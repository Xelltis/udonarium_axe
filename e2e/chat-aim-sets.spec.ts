import { expect, test } from '@playwright/test';

import { chatInput, markTarget, speakAs, waitAppReady } from './helpers';

/**
 * A game master lays a buff on every piece on the table in one line, marked or not, as a song is
 * sung to everyone who hears it, and takes it off every one of them again the same way.
 */
test('lays a buff on every piece on the table with ta& and takes it off them all with ta& again', async ({ page }) => {
  await waitAppReady(page);
  const pieces = page.locator('game-character');
  const onTable = await pieces.count();
  expect(onTable).toBeGreaterThan(1);
  const sung = page.locator('game-character [data-testid="buff-badge"][title^="呪歌"]');

  await speakAs(page, 'キャラクターA', 'ta&呪歌/命中+1/3');

  await expect(sung).toHaveCount(onTable, { timeout: 15000 });
  await expect(page.locator('chat-message').filter({ hasText: 'ta&' })).toHaveCount(0);

  await speakAs(page, 'キャラクターA', 'ta&呪歌-');

  await expect(sung).toHaveCount(0, { timeout: 15000 });
});

/**
 * A line aimed at one of the marked pieces drawn by lot, as an attack that strikes one of those in
 * reach at random: rolled once, for the piece drawn alone, its name after the answer, the line
 * telling what the draw was made from and what it drew.
 */
test('rolls a line with t:rand1 once, for one of the marked pieces drawn by lot', async ({ page }) => {
  await waitAppReady(page);
  await markTarget(page, 'testCharacter_1');
  await markTarget(page, 'testCharacter_2');

  const input = chatInput(page).first();
  await input.fill('2d6+5 なぎ払い t:rand1');
  await input.press('Enter');

  const answers = page.locator('chat-message').filter({ hasText: 'DiceBot : (2D6+5)' });
  await expect(answers.last()).toContainText(/\[モンスター[AB]\]/, { timeout: 15000 });
  const said = page.locator('chat-message').filter({ hasText: 'なぎ払い' });
  await expect(said).toHaveCount(1);
  const draw = /\(rand1\[モンスター[AB],モンスター[AB]\]\) ＞ (モンスター[AB])/;
  await expect(said).toContainText(draw);
  await expect(said).not.toContainText('t:rand1');
  const drawn = ((await said.textContent()) ?? '').match(draw)?.[1];
  await expect(answers).toContainText(`[${drawn}]`);
  await expect(answers).toHaveCount(1);
});
