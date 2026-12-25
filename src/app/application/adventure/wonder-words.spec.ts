import { readFileSync } from 'node:fs';

import { WONDERS_TOLD } from '@axe/application/adventure/wonder-words';
import { facesOf } from '@axe/domain/rules5e/fateful-cards';
import { wondersOf, type WonderTable } from '@axe/domain/rules5e/wonder-tables';
import { APP_LANGUAGES } from '@axe/testing/app-words';
import { rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const LANGUAGES = APP_LANGUAGES;
const wonderIn = (language: string): Record<'came' | 'deed', Record<string, string>> =>
  JSON.parse(readFileSync(`src/assets/i18n/${language}.json`, 'utf8')).feature.dungeonRun.rules.wonder;

const all = ({ entries }: WonderTable): WonderTable['entries'][number][] =>
  entries.flatMap((one) => [one, ...(one.again ? all(one.again) : [])]);

describe('what is told of the things a die settles', () => {
  const tables = (['5.1', '5.2.1'] as const).flatMap((edition) =>
    (['wand', 'hat', 'beans', 'patches', 'cards'] as const).flatMap((by) =>
      all(wondersOf(by, edition)).map((entry) => ({ edition, entry }))
    )
  );

  it('has a line for all they bring, or a name in the books', () => {
    const { monsters } = rulesNames();
    const untold = tables.flatMap(({ edition, entry: { id } }) => {
      const isSpell = rulesShelf(edition).spells.some((one) => one.id === id);
      return WONDERS_TOLD.has(id) || monsters[id] || isSpell ? [] : [id];
    });
    const cards = facesOf('5.2.1', true).faces.flatMap(([, card]) => (WONDERS_TOLD.has(card) ? [] : [card]));
    expect([...untold, ...cards].filter((id) => !['beholder', 'phantasmal-force'].includes(id))).toEqual([]);
  });

  it.each(LANGUAGES)('is written for each of those, and for what only they cast (%s)', (language) => {
    const { came, deed } = wonderIn(language);
    expect([...WONDERS_TOLD].filter((id) => !came[id])).toEqual([]);
    const cast = tables.flatMap(({ entry: { casts, otherwise } }) => [casts, otherwise]);
    const own = cast.flatMap((one) => (one?.spell.startsWith('wonder-') ? [one.spell.slice('wonder-'.length)] : []));
    expect(own.filter((id) => !deed[id])).toEqual([]);
  });
});
