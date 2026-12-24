import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { castsOf } from '@axe/domain/rules5e/blows';
import { doByHand } from '@axe/domain/rules5e/hand';
import { OVERCHANNEL } from '@axe/domain/rules5e/overchannel';
import { comeNear, HAND_POISE } from '@axe/domain/rules5e/poising';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { perform } from '@axe/domain/rules5e/uses';
import { type AskedThrough, askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const wizard = (edition: RulesEdition, spells: string[], slots: Record<number, number>): Creature =>
  dummy({
    hp: 200,
    actions: [
      {
        kind: 'spells',
        name: 'Spellcasting',
        text: '',
        ability: 'int',
        dc: 15,
        bonus: 7,
        slots,
        spells: spells.map((spell) => ({ spell, of: 'wizard', slot: rulesShelf(edition).spellOf(spell)?.level })),
      },
    ],
    traits: (adventurerOf('wizard', 14, edition).traits ?? []).filter(({ overchannels }) => overchannels),
  });

/** Casts a spell at a level on a foe that has had it done so many times already, and answers what it is asked. */
const cast = (
  spell: string,
  {
    slot = 3,
    times = 0,
    edition = '5.2.1' as RulesEdition,
    picks = [OVERCHANNEL],
    free = false,
  }: { slot?: number; times?: number; edition?: RulesEdition; picks?: string[]; free?: boolean } = {}
): AskedThrough<Beat[]> =>
  askedThrough(
    (): Battle => {
      const battle = battleOf(
        [
          ['me', wizard(edition, [spell], { [slot]: 3 }), 2, 10],
          ['foe', dummy({ hp: 200, immune: ['necrotic'] }), 14, 10],
        ],
        { edition }
      );
      fighterIn(battle, 'me').used[OVERCHANNEL] = times;
      return battle;
    },
    (battle, draw) => {
      const me = fighterIn(battle, 'me');
      const use = castsOf(battle, me, 'action').find((one) => one.cast?.slot === slot);
      if (!use?.cast) throw new Error('no cast');
      const made = free ? { ...use, cast: { ...use.cast, slot: undefined } } : use;
      return perform(battle, me, made, { targets: ['foe'], at: fighterIn(battle, 'foe').at }, draw);
    },
    rolls([1, 20]),
    picks
  );

const harm = (beats: readonly Beat[], who: string): Record<string, number> => dealtTo(beats, who);
const worn = (beats: readonly Beat[]): number[] =>
  beats.flatMap((one) => (one.is === 'hurt' && one.name === OVERCHANNEL ? [one.thrown?.[0]?.faces.length ?? 0] : []));

describe('having a spell deal the most it can', () => {
  it('deals the most its dice allow, and wears nobody out the first time', () => {
    const { done, battle } = cast('fireball');
    expect([harm(done, 'foe'), harm(done, 'me')]).toEqual([{ fire: 48 }, {}]);
    expect(fighterIn(battle, 'me').used[OVERCHANNEL]).toBe(1);
  });

  it('wears its caster out by 2d12 a level of the slot the second time, and 1d12 a level more each time after', () => {
    expect([worn(cast('fireball', { times: 1 }).done), worn(cast('fireball', { times: 2 }).done)]).toEqual([[6], [9]]);
    expect(worn(cast('fireball', { times: 1, slot: 5 }).done)).toEqual([10]);
  });

  it('is not made less of by what its caster resists', () => {
    const { done } = askedThrough(
      () => {
        const battle = battleOf([
          ['me', { ...wizard('5.2.1', ['fireball'], { 3: 2 }), immune: ['necrotic'] }, 2, 10],
          ['foe', dummy({ hp: 200 }), 14, 10],
        ]);
        fighterIn(battle, 'me').used[OVERCHANNEL] = 1;
        return battle;
      },
      (battle, draw) => {
        const me: Fighter = fighterIn(battle, 'me');
        const [use] = castsOf(battle, me, 'action');
        return perform(battle, me, use, { at: fighterIn(battle, 'foe').at }, draw);
      },
      rolls(),
      [OVERCHANNEL]
    );
    expect(harm(done, 'me').necrotic).toBeGreaterThan(0);
  });

  it('takes a slot by the newer rules, and none by the older', () => {
    expect(cast('fireball', { free: true }).asked).toEqual([]);
    expect(cast('fireball', { free: true, edition: '5.1' }).asked).toHaveLength(1);
  });

  it('is not offered with a spell of a level above the fifth, nor with one that deals no damage', () => {
    expect(cast('fireball', { slot: 6 }).asked).toEqual([]);
    expect(cast('hold-person').asked).toEqual([]);
  });

  it('has each die of an attack come up its most', () => {
    const { done } = cast('scorching-ray', { slot: 2 });
    const hurts = done.flatMap((one) => (one.is === 'hurt' && one.who === 'foe' ? [one.thrown?.[0]?.faces] : []));
    expect(hurts.length).toBeGreaterThan(0);
    expect(hurts.every((faces) => faces?.every((face) => face === 6))).toBe(true);
  });

  it('has a spell that stays deal the most it can on later turns by the older rules alone', () => {
    const left = (edition: RulesEdition): true | undefined =>
      cast('cloudkill', { slot: 5, edition }).battle.standing[0]?.most;
    expect([left('5.1'), left('5.2.1')]).toEqual([true, undefined]);
  });
});

describe('having a spell held back for later deal the most it can', () => {
  const worn6 = (face: number): [number, number][] => Array.from({ length: 6 }, () => [face, 12]);
  /** Has a wizard get a fireball ready for a foe that comes near, having done so as many times already, and one come. */
  const held = (edition: RulesEdition, times: number, draw: Draw, picks: readonly string[] = [OVERCHANNEL]) =>
    askedThrough(
      (): Battle => {
        const battle = battleOf(
          [
            ['me', wizard(edition, ['fireball'], { 3: 1 }), 2, 10],
            ['foe', dummy({ hp: 200 }), 14, 10],
          ],
          { edition }
        );
        battle.turn = 'me';
        fighterIn(battle, 'me').used[OVERCHANNEL] = times;
        return battle;
      },
      (battle, rolled) => {
        const me = fighterIn(battle, 'me');
        const got = doByHand(battle, me, { key: `${HAND_POISE}/near/action/spell/fireball/3` }, rolled)!;
        const wasHeld = me.holding;
        battle.turn = 'foe';
        if (me.poised) me.poised.near = [];
        return { got, wasHeld, let: comeNear(battle, rolled) };
      },
      draw,
      picks
    );

  it('is chosen as it is cast by the older rules, which wears its caster out there and then', () => {
    const { asked, done } = held('5.1', 1, rolls(...worn6(1), [20, 20], [1, 20]), [OVERCHANNEL, 'foe']);
    expect(asked.map(({ about }) => about.is)).toEqual(['casts', 'poised']);
    expect([worn(done.got), done.wasHeld]).toEqual([[6], 'fireball']);
    expect([harm(done.let, 'foe'), worn(done.let)]).toEqual([{ fire: 48 }, []]);
  });

  it('loses the spell where being worn out breaks the concentration on it', () => {
    const { done, battle } = held('5.1', 1, rolls(...worn6(12), [1, 20]));
    expect([done.wasHeld, done.let, fighterIn(battle, 'me').poised]).toEqual([undefined, [], undefined]);
  });

  it('is of the turn a spell is cast on alone by the newer', () => {
    const { asked, done } = held('5.2.1', 0, rolls([1, 20]), ['foe']);
    expect(asked.map(({ about }) => about.is)).toEqual(['poised']);
    expect(harm(done.let, 'foe').fire).toBeLessThan(48);
  });
});
