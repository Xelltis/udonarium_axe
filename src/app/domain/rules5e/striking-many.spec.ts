import type { CarriedWeapon, Pack } from '@axe/domain/rules5e/arming';
import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { blowsOfDeed } from '@axe/domain/rules5e/blows';
import { takenBy } from '@axe/domain/rules5e/hand';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { askedBy, handDoes, offered } from '@axe/testing/rules5e-adventurers';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { armedHero } from '@axe/testing/rules5e-weapons';

const HIT: [number, number] = [15, 20];
const VOLLEY = 'Volley';
const WHIRLWIND = 'Whirlwind Attack';
const CLUMP = [
  ['foe1', 12, 5],
  ['foe2', 13, 5],
  ['foe3', 12, 6],
] as const;
const AROUND = [
  ['foe1', 6, 5],
  ['foe2', 4, 4],
] as const;

/** A ranger of the older rules that carries some weapons, at the start of its turn, with foes about it. */
function many(weapons: readonly CarriedWeapon[], isFar: boolean, pack: Partial<Pack> = {}) {
  const picks = { multiattack: isFar ? 'volley' : 'whirlwind-attack' };
  const battle = battleOf(
    [
      ['me', armedHero('ranger', '5.1', weapons, { level: 11, picks, pack }), 5, 5],
      ...(isFar ? CLUMP : AROUND).map(
        ([id, col, row]) =>
          [id, dummy({ hp: 200, ac: 1 }), col, row] as [string, ReturnType<typeof dummy>, number, number]
      ),
    ],
    { edition: '5.1' }
  );
  const me = fighterIn(battle, 'me');
  beginTurn(battle, me, rolls());
  return { battle, me };
}

const attacks = (beats: readonly Beat[]) =>
  beats.flatMap((one) => (one.is === 'attack' ? [[one.name, one.target]] : []));
const isOpen = ({ battle, me }: ReturnType<typeof many>, name: string) =>
  offered(battle, me, name).some((one) => one.isReady);

describe('shooting at many at once', () => {
  const LONG: CarriedWeapon = { of: 'longbow', count: 1 };
  const SHORT: CarriedWeapon = { of: 'shortbow', count: 1 };
  const aim = ({ fighters }: { fighters: Fighter[] }) => ({ at: fighters.find(({ id }) => id === 'foe1')!.at });

  it('is done with the bow there is, a piece of ammunition for each', () => {
    const { battle, me } = many([SHORT], true);
    const beats = handDoes(battle, me, VOLLEY, aim(battle), rolls(HIT, HIT, HIT));
    expect(attacks(beats)).toEqual([
      ['Shortbow', 'foe1'],
      ['Shortbow', 'foe2'],
      ['Shortbow', 'foe3'],
    ]);
    expect(me.quiver?.['arrow']).toBe(17);
  });

  it('is done with the bow it picks of two, by itself with the one that harms the most', () => {
    const make = () => many([SHORT, LONG], true).battle;
    const { battle, me } = many([SHORT, LONG], true);
    const asked = askedBy(battle, () => handDoes(battle, me, VOLLEY, aim(battle), rolls()));
    expect([asked.about, asked.options.map(({ name }) => name)]).toEqual([
      { is: 'wields', who: 'me', name: VOLLEY },
      ['Longbow', 'Shortbow'],
    ]);
    const { done } = askedThrough(
      make,
      (at, draw) => handDoes(at, fighterIn(at, 'me'), VOLLEY, aim(at), draw),
      rolls(HIT, HIT, HIT),
      ['Shortbow']
    );
    expect(new Set(attacks(done).map(([name]) => name))).toEqual(new Set(['Shortbow']));
    const alone = many([SHORT, LONG], true);
    const beats = handDoes(alone.battle, alone.me, VOLLEY, aim(alone.battle), rolls(HIT, HIT, HIT));
    expect(attacks(beats)[0][0]).toBe('Longbow');
  });

  it('is done at no more than it has ammunition for', () => {
    const { battle, me } = many([LONG], true, { ammo: { arrow: 2 } });
    const beats = handDoes(battle, me, VOLLEY, aim(battle), rolls(HIT, HIT, HIT));
    expect(attacks(beats).map(([, at]) => at)).toEqual(['foe1', 'foe2']);
    expect(beats.find(({ is }) => is === 'use')).toMatchObject({ targets: ['foe1', 'foe2'] });
  });

  it('is shown to take in nobody out of the range of the weapon, however near the point it is aimed at', () => {
    const slinger = armedHero('ranger', '5.1', [{ of: 'sling', count: 1 }], {
      level: 11,
      picks: { multiattack: 'volley' },
    });
    const battle = battleOf(
      [
        ['me', slinger, 5, 5],
        ['foe1', dummy(), 28, 5],
        ['foe2', dummy(), 30, 5],
      ],
      { edition: '5.1', ground: openGround(40, 20) }
    );
    const me = fighterIn(battle, 'me');
    beginTurn(battle, me, rolls());
    const [{ key }] = offered(battle, me, VOLLEY);
    expect(takenBy(battle, me, key, fighterIn(battle, 'foe1').at)?.caught.map(({ who }) => who)).toEqual(['foe1']);
  });

  it('takes a weapon that shoots, that is not to be loaded after each shot, and something to shoot', () => {
    expect(isOpen(many([LONG], true), VOLLEY)).toBe(true);
    expect(isOpen(many([LONG], true, { ammo: {} }), VOLLEY)).toBe(false);
    expect(isOpen(many([{ of: 'heavy-crossbow', count: 1 }], true), VOLLEY)).toBe(false);
    expect(isOpen(many([{ of: 'handaxe', count: 4 }], true), VOLLEY)).toBe(false);
  });
});

describe('striking at all around at once', () => {
  it('is done with the weapon it picks of those it strikes with from near', () => {
    const { battle, me } = many(
      [
        { of: 'dagger', count: 1 },
        { of: 'longbow', count: 1 },
        { of: 'greatsword', count: 1 },
      ],
      false
    );
    expect(blowsOfDeed(battle, me, { strikesWith: 'melee' }).map(({ name }) => name)).toEqual(['Greatsword', 'Dagger']);
    const beats = handDoes(battle, me, WHIRLWIND, {}, rolls(HIT, HIT));
    expect(attacks(beats)).toEqual([
      ['Greatsword', 'foe1'],
      ['Greatsword', 'foe2'],
    ]);
  });

  it('is done with no weapon where it has none that strikes from near', () => {
    const { battle, me } = many([{ of: 'longbow', count: 1 }], false);
    const beats = handDoes(battle, me, WHIRLWIND, {}, rolls(HIT, HIT));
    expect(attacks(beats)).toEqual([
      ['Unarmed Strike', 'foe1'],
      ['Unarmed Strike', 'foe2'],
    ]);
  });
});
