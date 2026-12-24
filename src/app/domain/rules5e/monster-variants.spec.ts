import { inVariant, variantDrawn } from '@axe/domain/rules5e/monster-variants';
import type { Creature, CreatureAction, DamageKind } from '@axe/domain/rules5e/rules-data';
import { dummy, rulesShelf } from '@axe/testing/rules5e-fights';
import { doesTo, HIT, met, ONE } from '@axe/testing/rules5e-met';

const ORIGINS = ['acid', 'cold', 'fire', 'lightning', 'poison'] as const satisfies readonly DamageKind[];
const halfDragon = (id?: string): Creature => inVariant(rulesShelf('5.2.1').monster('half-dragon'), id);
const kindsOf = (one: CreatureAction | undefined): unknown[] => {
  const effect = one?.kind === 'attack' ? one.hit : one?.kind === 'save' ? one.fail : undefined;
  return (effect?.damage ?? []).map(({ type }) => type);
};

describe('a half-dragon of an origin its book leaves the game master to pick', () => {
  it.each(ORIGINS)('claws and breathes with %s, and resists that', (origin) => {
    const one = halfDragon(origin);
    const doing = (name: RegExp) => one.actions?.find((each) => name.test(each.name));
    expect([one.variant, one.variants, one.resists]).toEqual([origin, undefined, [origin]]);
    expect(kindsOf(doing(/^Claw/))).toEqual(['slashing', origin]);
    expect(kindsOf(doing(/Breath/))).toEqual([origin]);
  });

  it('is of the first of them where none is told, or one there is none of', () => {
    expect([halfDragon().variant, halfDragon('radiant').variant]).toEqual(['acid', 'acid']);
  });

  it('is left as it was once that is settled, as is a creature that comes in no such kinds', () => {
    const settled = halfDragon('fire');
    expect(inVariant(settled, 'cold')).toBe(settled);
    const plain = dummy();
    expect(inVariant(plain, 'cold')).toBe(plain);
  });

  it('deals the harm of its origin with both dice of its claw', () => {
    const at = met('5.2.1', 'half-dragon');
    at.foe.creature = halfDragon('lightning');
    const beats = doesTo(at, at.a, 'Claw', HIT, [2, 4], [3, 6], [5, 6]);
    const dealt = beats.flatMap((beat) =>
      beat.is === 'hurt' ? beat.parts.map(({ type, amount }) => [type, amount]) : []
    );
    expect(dealt).toEqual([
      ['slashing', 6],
      ['lightning', 8],
    ]);
    expect(doesTo(at, at.a, 'Dragon’s Breath'.replace('’', "'"), ONE).length).toBeGreaterThan(0);
  });
});

describe('a swarm of insects', () => {
  it('climbs or flies by the newer rules, as the game master picks', () => {
    const swarm = rulesShelf('5.2.1').monster('swarm-of-insects');
    const [climbs, flies] = ['climbing', 'flying'].map((id) => inVariant(swarm, id).speed);
    expect([climbs, flies]).toEqual([
      { walk: 20, climb: 20 },
      { walk: 20, fly: 20 },
    ]);
  });

  it('is of one of the kinds of the older rules, each with what that has of its own', () => {
    const swarm = rulesShelf('5.1').monster('swarm-of-insects');
    const kinds = swarm.variants?.map(({ id }) => id) ?? [];
    expect(kinds.length).toBeGreaterThan(1);
    expect(new Set(kinds).size).toBe(kinds.length);
    for (const id of kinds) expect(inVariant(swarm, id).variant).toBe(id);
  });
});

describe('which kind of a creature is met', () => {
  it('is one of them as likely as another, and none for a creature that comes in no kinds', () => {
    const half = rulesShelf('5.2.1').monster('half-dragon');
    const drawn = [0, 0.19, 0.2, 0.41, 0.61, 0.81, 0.999].map((at) => variantDrawn(half, at, '5.2.1'));
    expect(drawn).toEqual(['acid', 'acid', 'cold', 'fire', 'lightning', 'poison', 'poison']);
    expect(variantDrawn(dummy(), 0.5, '5.2.1')).toBeUndefined();
  });
});
