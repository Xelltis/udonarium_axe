import { expect, test } from '@playwright/test';

import { chatInput, markTarget, speakAs, waitAppReady } from './helpers';

/**
 * A line aimed at the pieces marked all at once, as an area spell is cast: rolled once for them all,
 * with all their names after its answer, rather than once for each of them.
 */
test('rolls a line aimed with t:範囲 once for every marked piece, naming them all after its answer', async ({
  page,
}) => {
  await waitAppReady(page);
  await markTarget(page, 'testCharacter_1');
  await markTarget(page, 'testCharacter_2');

  const input = chatInput(page).first();
  await input.fill('2d6+5 魔法行使 t:範囲');
  await input.press('Enter');

  // The answers of the dice alone: the line said holds "2d6+5" as well, and a match on text does not
  // tell the case of the letters apart.
  const answers = page.locator('chat-message').filter({ hasText: 'DiceBot : (2D6+5)' });
  await expect(answers.last()).toContainText(/\[モンスター[AB]、モンスター[AB]\]/, { timeout: 15000 });
  // The line said comes after the answer; once it is there, everything the press sent has arrived.
  const said = page.locator('chat-message').filter({ hasText: '魔法行使' });
  await expect(said).toHaveCount(1);
  await expect(said).not.toContainText('t:範囲');
  await expect(answers).toHaveCount(1);
});

/**
 * A line aimed at the pieces marked all at once that reads each one's own values: the dice thrown once
 * for them all, and the line rolled for each with its own numbers, answered on a line of its own.
 */
test('rolls a line aimed with t:範囲 that reads each piece’s own values for each of them, with the dice thrown once', async ({
  page,
}) => {
  await waitAppReady(page);
  await markTarget(page, 'testCharacter_1');
  await speakAs(page, 'キャラクターA', 't:HP-5');
  await expect(page.locator('chat-message').filter({ hasText: '[モンスターA]' }).last()).toContainText(/HP:\d+-5/, {
    timeout: 15000,
  });
  await markTarget(page, 'testCharacter_2');

  await speakAs(page, 'キャラクターA', '2d6+t{HP} 命中 t:範囲');

  const answers = page.locator('chat-message').filter({ hasText: /DiceBot : \(2D6\+\d+\)/ });
  await expect(answers).toHaveCount(2, { timeout: 15000 });
  const read = (await answers.allTextContents()).map((text) => {
    const answer = /\(2D6\+(\d+)\) → \d+\[(\d+),(\d+)\]\+\d+ → (\d+) \[(モンスター[AB])\]/.exec(text)!;
    return { added: Number(answer[1]), faces: `${answer[2]},${answer[3]}`, total: Number(answer[4]), name: answer[5] };
  });
  expect(read.map((answer) => answer.name)).toEqual(['モンスターA', 'モンスターB']);
  expect(read[0].added).not.toBe(read[1].added);
  expect(read[0].faces).toBe(read[1].faces);
  expect(read[0].total - read[0].added).toBe(read[1].total - read[1].added);
});

/**
 * An area attack taking its damage off every marked piece at once: the dice of the amount thrown once
 * for them all, and each piece's own values read into it.
 */
test('takes a t:範囲 line’s damage off every marked piece with the dice thrown once and each piece’s own values', async ({
  page,
}) => {
  await waitAppReady(page);
  await markTarget(page, 'testCharacter_1');
  await speakAs(page, 'キャラクターA', 't:HP-5');
  await expect(page.locator('chat-message').filter({ hasText: '[モンスターA]' }).last()).toContainText(/HP:\d+-5/, {
    timeout: 15000,
  });
  await markTarget(page, 'testCharacter_2');

  await speakAs(page, 'キャラクターA', 't:HP-1d1000+t{HP} t:範囲');

  const report = page.locator('chat-message').filter({ hasText: '[モンスターB] HP:' }).last();
  await expect(report).toContainText('[モンスターA] HP:', { timeout: 15000 });
  const taken = [
    ...((await report.textContent()) ?? '').matchAll(/\[(モンスター[AB])\] HP:(\d+)-(\d+)\[\d+\]\+(\d+)/g),
  ];
  expect(taken.map((line) => line[1])).toEqual(['モンスターA', 'モンスターB']);
  expect(taken.map((line) => line[4])).toEqual(taken.map((line) => line[2]));
  expect(taken[0][2]).not.toBe(taken[1][2]);
  expect(taken[0][3]).toBe(taken[1][3]);
});
