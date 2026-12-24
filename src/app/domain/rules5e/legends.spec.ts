import { type Asked, AskedNow, askingWith, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { takeLegendary } from '@axe/domain/rules5e/choose';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];

/** A red dragon at the end of the turn of one of two beside it. */
function met(edition: RulesEdition): { battle: Battle; dragon: Fighter } {
  const battle = battleOf(
    [
      ['dragon', rulesShelf(edition).monster('adult-red-dragon'), 5, 5],
      ['foe1', dummy({ hp: 300 }), 4, 5],
      ['foe2', dummy({ hp: 300 }), 8, 5],
    ],
    { edition }
  );
  return { battle, dragon: fighterIn(battle, 'dragon') };
}

/** What whoever plays it is asked, and what comes of the first answer that is picked. */
function asks(edition: RulesEdition, pick?: (asked: Asked) => string) {
  const { battle, dragon } = met(edition);
  battle.asking = askingWith(({ id }) => id !== 'dragon', []);
  let asked: Asked | undefined;
  try {
    takeLegendary(battle, dragon, rolls());
  } catch (error) {
    if (!(error instanceof AskedNow)) throw error;
    asked = error.asked;
  }
  if (!asked || !pick) return { asked, beats: [] as Beat[], dragon };
  const again = met(edition);
  again.battle.asking = askingWith(({ id }) => id !== 'dragon', [{ key: asked.key, pick: pick(asked) }]);
  return { asked, beats: takeLegendary(again.battle, again.dragon, rolls()), dragon: again.dragon };
}

describe.each(EDITIONS)('the legendary actions of one somebody plays, by the %s rules', (edition) => {
  it('are asked for at the end of the turn of another, each at each it may be turned on', () => {
    const { asked } = asks(edition);
    expect(asked?.about).toEqual({ is: 'legends', who: 'dragon', left: 3 });
    const at = asked!.options.filter(({ at: whom }) => whom).map(({ name, at: whom }) => `${name}/${whom}`);
    const strikes = edition === '5.1' ? 'Tail Attack' : 'Pounce';
    expect(at).toEqual(expect.arrayContaining([`${strikes}/foe1`, `${strikes}/foe2`]));
  });

  it('are done as picked, and counted, or let be', () => {
    const strikes = (asked: Asked): string => asked.options.find(({ at }) => at === 'foe2')!.id;
    const { beats, dragon } = asks(edition, strikes);
    expect(beats[0]).toMatchObject({ is: 'use', who: 'dragon', as: 'legendary', targets: ['foe2'] });
    expect(dragon.legendaryUsed).toBe(1);
    const left = asks(edition, () => PASS);
    expect([left.beats, left.dragon.legendaryUsed]).toEqual([[], undefined]);
  });

  it('are settled on by itself where nobody is asked, with nothing asked of anybody', () => {
    const { battle, dragon } = met(edition);
    battle.asking = askingWith(() => true, []);
    expect(takeLegendary(battle, dragon, rolls()).length).toBeGreaterThan(0);
  });
});
