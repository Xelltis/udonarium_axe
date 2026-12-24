import { type AddedOnce, addedOnceBy, addedToAll, addsNow, noteAdded } from '@axe/domain/rules5e/added-once';
import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import type { Creature, CreatureTrait, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { facing, handDoes } from '@axe/testing/rules5e-adventurers';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { casterOf, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EVOKER: CreatureTrait = { name: 'Empowered Evocation', text: '', does: 'empoweredEvocation' };
const POTENT: CreatureTrait = { name: 'Potent Spellcasting', text: '', does: 'potentSpellcasting', with: 'cleric' };
const AKIN: CreatureTrait = { name: 'Elemental Affinity', text: '', does: 'elementalAffinity', deals: 'fire' };

const SCORES: Creature['scores'] = [10, 10, 10, 18, 16, 14];

/** A caster of some spells with intelligence 18, wisdom 16 and charisma 14, and with one of those features or none. */
function caster(spells: Record<string, number>, ...traits: CreatureTrait[]): Creature {
  return casterOf(spells, { scores: SCORES, traits });
}

const HIT: readonly [number, number] = [15, 20];
const MISS: readonly [number, number] = [2, 20];

describe('what a feature adds to one damage roll of a spell', () => {
  const { spellOf } = rulesShelf('5.2.1');
  const adds = (id: string, of?: string, ...traits: CreatureTrait[]) => {
    const { me } = facing(caster({ [id]: 1 }, ...traits));
    const spell = spellOf(id)!;
    return addedOnceBy(me, { spell, known: { spell: id, ...(of ? { of } : {}) } as never }, ['fire', 'cold']).map(
      ({ name, plus, kind }) => [name, plus, kind]
    );
  };

  it('is the modifier of the ability of that feature, whichever the spell is cast with', () => {
    expect(adds('fire-bolt', 'wizard', EVOKER, POTENT, AKIN)).toEqual([
      ['Empowered Evocation', 4, undefined],
      ['Elemental Affinity', 2, 'fire'],
    ]);
    expect(adds('fire-bolt', 'cleric', EVOKER, POTENT, AKIN)).toEqual([
      ['Potent Spellcasting', 3, undefined],
      ['Elemental Affinity', 2, 'fire'],
    ]);
  });

  it('is for an evocation, a cantrip of the calling, and the kind of harm one is akin to, and for no others', () => {
    expect(adds('poison-spray', 'cleric', EVOKER)).toEqual([]);
    expect(adds('fireball', 'cleric', POTENT)).toEqual([]);
    expect(adds('fire-bolt', 'wizard', POTENT)).toEqual([]);
    expect(adds('fire-bolt', undefined, POTENT)).toEqual([]);
    expect(adds('fire-bolt', undefined, { ...AKIN, deals: 'poison' })).toEqual([]);
  });

  it('is nothing of a modifier that is none', () => {
    const { me } = facing(casterOf({ fireball: 3 }, { traits: [EVOKER] }));
    expect(addedOnceBy(me, { spell: spellOf('fireball')!, known: { spell: 'fireball' } }, ['fire'])).toEqual([]);
  });

  it('is used up as it is added, or as a roll made for all of them at once is told of', () => {
    const { battle, me } = facing(caster({}));
    const all: AddedOnce[] = [
      { name: 'a', plus: 4 },
      { name: 'b', plus: 2 },
    ];
    expect(addedToAll(all)).toBe(6);
    noteAdded(all, 'fireball', [{ is: 'hurt', who: 'foe', name: 'ice-storm', amount: 3, parts: [] } as never]);
    expect(addedToAll(all)).toBe(6);
    noteAdded(all, 'fireball', [{ is: 'hurt', who: 'foe', name: 'fireball', amount: 3, parts: [] } as never]);
    expect([addedToAll(all), addsNow(battle, me, 'foe', 'fireball', all)]).toEqual([0, 0]);
    const one: AddedOnce[] = [{ name: 'a', plus: 4 }];
    expect([addsNow(battle, me, 'foe', 'x', one), addsNow(battle, me, 'foe', 'x', one)]).toEqual([4, 0]);
    expect(addedToAll(undefined)).toBe(0);
  });
});

/** Each lot of damage the foe was dealt, in order. */
function lots(beats: readonly Beat[]): number[] {
  return beats.flatMap((beat) =>
    beat.is === 'hurt' && beat.who === 'foe' ? [beat.parts.reduce((sum, { amount }) => sum + amount, 0)] : []
  );
}

const whole = (beats: readonly Beat[]): number => lots(beats).reduce((sum, one) => sum + one, 0);

describe('a feature that adds to one damage roll, as a spell is cast', () => {
  const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
  const cast = (battle: Battle, spell: string, draw: Draw, targets: string[] = ['foe']): Beat[] =>
    handDoes(battle, fighterIn(battle, 'me'), spell, { targets }, draw);
  /** How much more a spell deals somebody by what is added to it, with the same dice. */
  const more = (edition: RulesEdition, spell: string, level: number, dice: () => Draw, targets?: string[]): number => {
    const dealt = [[EVOKER], []].map((traits) => {
      const { battle } = facing(caster({ [spell]: level }, ...traits), edition);
      const beats = cast(battle, spell, dice(), targets);
      return whole(beats);
    });
    return dealt[0] - dealt[1];
  };

  it.each(EDITIONS)(
    'goes on the first ray that hits, however many before it miss, and on no other, by %s',
    (edition) => {
      const rays =
        (...ones: (readonly [number, number])[]) =>
        () =>
          rolls(...ones.flatMap((one) => (one === HIT ? [one, HIT] : [one, MISS])));
      expect(more(edition, 'scorching-ray', 2, rays(HIT, HIT, HIT))).toBe(4);
      expect(more(edition, 'scorching-ray', 2, rays(MISS, HIT, HIT))).toBe(4);
      expect(more(edition, 'scorching-ray', 2, rays(MISS, MISS, MISS))).toBe(0);
    }
  );

  it.each(EDITIONS)('goes on one of the darts alone, by %s', (edition) => {
    expect(more(edition, 'magic-missile', 1, () => rolls())).toBe(4);
  });

  it.each([
    ['hits', HIT],
    ['misses', MISS],
  ] as const)('goes on what bursts out of a spell once its blow %s, where that alone is of the kind', (_, face) => {
    const dealt = [[{ ...AKIN, deals: 'cold' as const }], []].map((traits) => {
      const { battle } = facing(caster({ 'ice-knife': 1 }, ...traits), '5.2.1');
      return whole(
        cast(
          battle,
          'ice-knife',
          rolls(face, face, ...(face === HIT ? [[5, 10] as const] : []), [3, 6], [3, 6], [2, 20])
        )
      );
    });
    expect(dealt[0] - dealt[1]).toBe(2);
  });

  it('goes to everybody a roll is made once for, halved with the rest for whoever makes the save', () => {
    const fireball = (face: number, ...traits: CreatureTrait[]): number[] => {
      const { battle } = facing(caster({ fireball: 3 }, ...traits), '5.2.1');
      const dice = Array.from({ length: 8 }, () => [4, 6] as const);
      const beats = handDoes(
        battle,
        fighterIn(battle, 'me'),
        'fireball',
        { at: 106 },
        rolls(...dice, [face, 20], [face, 20], [face, 20])
      );
      return lots(beats);
    };
    expect([fireball(2, EVOKER), fireball(2)]).toEqual([[36], [32]]);
    expect([fireball(20, EVOKER), fireball(20)]).toEqual([[18], [16]]);
  });

  it('is asked about ray by ray while there are more to come, and goes on the last without a word', () => {
    const make = () => facing(caster({ 'scorching-ray': 2 }, EVOKER), '5.2.1').battle;
    const dice = () => rolls(HIT, HIT, [3, 6], [3, 6], HIT, HIT, [3, 6], [3, 6], HIT, HIT, [3, 6], [3, 6]);
    const pass = askedThrough(make, (battle, draw) => lots(cast(battle, 'scorching-ray', draw)), dice());
    expect(pass.asked.map(({ about }) => [about.is, about.name])).toEqual([
      ['struck', 'scorching-ray'],
      ['struck', 'scorching-ray'],
    ]);
    const first = askedThrough(make, (battle, draw) => lots(cast(battle, 'scorching-ray', draw)), dice(), [
      'Empowered Evocation',
    ]);
    expect(first.asked).toHaveLength(1);
    const sums = [pass, first].map(({ done }) => done.reduce((sum, one) => sum + one, 0));
    expect(sums[0]).toBe(sums[1]);
    expect(first.done[0] - pass.done[0]).toBe(4);
    expect(pass.done[2] - first.done[2]).toBe(4);
  });
});
