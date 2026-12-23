import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { asideUsesOf, doAside, secondsAside } from '@axe/domain/rules5e/casting-aside';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { hitDiceLeft, restLong } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];

interface Party {
  readonly battle: Battle;
  readonly me: Fighter;
  readonly pal: Fighter;
}

/** One who casts a spell with no fight on, and a friend beside them who misses most of their hit points. */
function party(spell: string, slot: number, edition: RulesEdition, over: Partial<Creature> = {}): Party {
  const second = {
    kind: 'heal' as const,
    name: 'Second Wind',
    text: '',
    dice: '1d10',
    shortRest: 'all' as const,
    uses: 1,
  };
  const battle = battleOf(
    [
      ['me', casterOf({ [spell]: slot }, { hp: 60 }), 4, 5],
      ['pal', dummy({ hp: 60, cr: 4, hitDice: '4d8', bonus: [second], ...over }), 5, 5],
    ],
    { edition }
  );
  const [me, pal] = ['me', 'pal'].map((id) => fighterIn(battle, id));
  pal.hp = 10;
  pal.used['Second Wind'] = 1;
  return { battle, me, pal };
}

function cast({ battle, me }: Party, spell: string, targets: string[]): Beat[] | null {
  const use = asideUsesOf(battle, me).find(({ name, isReady }) => name === spell && isReady);
  return use ? doAside(battle, me, { key: use.key, targets }, rolls()) : null;
}

describe('a prayer of healing', () => {
  it('takes ten minutes, and gives back 2d8 with the modifier by the older book, and 2d8 with a short rest by the newer', () => {
    const [older, newer] = BOOKS.map((edition) => {
      const one = party('prayer-of-healing', 2, edition);
      const use = asideUsesOf(one.battle, one.me).find(({ name }) => name === 'prayer-of-healing')!;
      const seconds = secondsAside(one.battle, one.me, use.key);
      const beats = cast(one, 'prayer-of-healing', ['pal'])!;
      return {
        seconds,
        first: beats.flatMap((beat) => (beat.is === 'heal' ? [beat.amount] : []))[0],
        rested: beats.some(({ is }) => is === 'rests'),
        wind: one.pal.used['Second Wind'] ?? 0,
        dice: hitDiceLeft(one.pal),
      };
    });
    expect(older).toEqual({ seconds: 600, first: 13, rested: false, wind: 1, dice: 4 });
    expect(newer).toMatchObject({ seconds: 600, first: 10, rested: true, wind: 0 });
    expect(newer.dice).toBeLessThan(4);
  });

  it('does no more for the same one till they have rested long, by the newer book alone', () => {
    const twice = BOOKS.map((edition) => {
      const one = party('prayer-of-healing', 2, edition);
      cast(one, 'prayer-of-healing', ['pal']);
      one.pal.hp = 10;
      const second = cast(one, 'prayer-of-healing', ['pal']);
      restLong(one.pal, edition);
      one.pal.hp = 10;
      return [second !== null, cast(one, 'prayer-of-healing', ['pal']) !== null];
    });
    expect(twice).toEqual([
      [true, true],
      [false, true],
    ]);
  });

  it('does nothing for the undead by the older book alone', () => {
    const may = BOOKS.map(
      (edition) =>
        cast(party('prayer-of-healing', 2, edition, { type: 'undead' }), 'prayer-of-healing', ['pal']) !== null
    );
    expect(may).toEqual([false, true]);
  });
});

describe('a feast of heroes', () => {
  it.each(BOOKS)('raises the hit points of each who eats by 2d10 of its own for a day, %s', (edition) => {
    const one = party('heroes-feast', 6, edition);
    const use = asideUsesOf(one.battle, one.me).find(({ name }) => name === 'heroes-feast')!;
    expect([use.most, secondsAside(one.battle, one.me, use.key)]).toEqual([12, 70 * 60]);
    cast(one, 'heroes-feast', ['me', 'pal']);
    const more = one.pal.maxHp - 60;
    expect(more).toBeGreaterThanOrEqual(2);
    expect(one.pal.hp).toBe(10 + more);
    expect(one.pal.effects[0]).toMatchObject({ name: 'heroes-feast', turns: 14_400, boon: { hp: more } });
    dropEffects(one.pal, () => true);
    expect(one.pal.maxHp).toBe(60);
  });

  it('proofs against poison and fear, each book in its own way', () => {
    const [older, newer] = BOOKS.map((edition) => {
      const one = party('heroes-feast', 6, edition);
      one.pal.effects.push({ name: 'x', from: 'x', condition: 'poisoned', until: 'cured' });
      cast(one, 'heroes-feast', ['pal']);
      const { boon } = one.pal.effects.find(({ name }) => name === 'heroes-feast')!;
      return { poisoned: one.pal.effects.some(({ condition }) => condition === 'poisoned'), boon };
    });
    const proofAgainst = ['poisoned', 'frightened'];
    expect(older).toMatchObject({ poisoned: false, boon: { proofAgainst, immune: ['poison'], savesWell: ['wis'] } });
    expect(newer.boon).toMatchObject({ proofAgainst, resists: ['poison'] });
    expect(newer.boon?.savesWell).toBeUndefined();
  });
});
