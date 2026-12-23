import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import type { Aim, Use } from '@axe/domain/rules5e/blows';
import { bestAim, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { bentTheBetter, withThoseItBends } from '@axe/domain/rules5e/choose-bends';
import type { BendWay, Creature, SpellKnown } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { usesOf } from '@axe/domain/rules5e/uses';
import { heroOf, knowing } from '@axe/testing/rules5e-adventurers';
import { BENDING_POOL, bendsBy } from '@axe/testing/rules5e-bending';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const FIREPROOF: Partial<Creature> = { immune: ['fire'] };

/** A sorcerer that has learnt some ways to bend a spell and knows one, two foes together some way off from it. */
function sorcerer(
  spell: SpellKnown,
  ways: readonly BendWay[],
  foes: Partial<Creature> = {},
  [col, row] = [7, 5],
  cantrips: readonly SpellKnown[] = []
): [Battle, Fighter] {
  const me = knowing(bendsBy(heroOf('sorcerer', 5), ...ways), [{ ...spell, of: 'sorcerer' }, ...cantrips], {
    [spell.slot ?? 1]: 4,
  });
  const foe = dummy({ hp: 60, type: 'humanoid', actions: [], ...foes });
  const battle = battleOf([
    ['me', me, 5, 5],
    ['foe', foe, col, row],
    ['foe2', foe, col, row + 1],
  ]);
  const mover = fighterIn(battle, 'me');
  beginTurn(battle, mover, rolls());
  return [battle, mover];
}

function settled(battle: Battle, me: Fighter, spell: string): { use: Use; aim: Aim } {
  const use = usesOf(battle, me, 'action').find(({ cast }) => cast?.spell.id === spell && !cast.bends);
  if (!use) throw new Error(`no ${spell}`);
  return bentTheBetter(battle, me, use, bestAim(battle, me, use, temperOf(me)).aim, temperOf(me));
}

const waysOf = ({ cast }: Use): string[] => (cast?.bends ?? []).map(({ way }) => way);
const bent = (beats: readonly Beat[]): string[] => beats.flatMap((one) => (one.is === 'bends' ? [one.name] : []));

/** All a fighter left to itself does with a turn. */
function wholeTurn(battle: Battle, me: Fighter): Beat[] {
  const told: Beat[] = [];
  for (let steps = 0; steps < 12; steps++) {
    const beats = takeStep(battle, me, rolls());
    if (!beats) return told;
    told.push(...beats);
  }
  return told;
}

describe('one left to itself that bends its spells', () => {
  it('casts at a second what it may cast at one more', () => {
    const [battle, me] = sorcerer({ spell: 'hold-person', slot: 2 }, ['twinned', 'distant']);
    const { use, aim } = settled(battle, me, 'hold-person');
    expect(waysOf(use)).toEqual(['twinned']);
    expect([...(aim.targets ?? [])].sort()).toEqual(['foe', 'foe2']);
  });

  it('turns the damage of a spell into what those it is cast at are not proof against', () => {
    const ways: BendWay[] = ['transmuted', 'distant'];
    const [battle, me] = sorcerer({ spell: 'fireball', slot: 3 }, ways, FIREPROOF);
    const { use } = settled(battle, me, 'fireball');
    expect(waysOf(use)).toEqual(['transmuted']);
    expect(waysOf(settled(...sorcerer({ spell: 'fireball', slot: 3 }, ways), 'fireball').use)).toEqual([]);
  });

  it('bends nothing where it has no points left, nor where it is no better for it', () => {
    const [battle, me] = sorcerer({ spell: 'hold-person', slot: 2 }, ['twinned', 'distant']);
    me.used[BENDING_POOL] = 5;
    expect(waysOf(settled(battle, me, 'hold-person').use)).toEqual([]);
    const [near, one] = sorcerer({ spell: 'hold-person', slot: 2 }, ['extended', 'distant']);
    expect(waysOf(settled(near, one, 'hold-person').use)).toEqual([]);
  });

  it('casts what would hurt none of its foes turned to hurt them, and farther what would reach none', () => {
    const only = { spell: 'burning-hands', slot: 1 };
    const [battle, me] = sorcerer(only, ['transmuted', 'distant'], FIREPROOF);
    expect(bent(wholeTurn(battle, me))).toEqual(['Transmuted Spell']);
    const [far, one] = sorcerer({ spell: 'hold-person', slot: 2 }, ['transmuted', 'distant'], {}, [18, 0]);
    one.at = 19 * 20;
    one.creature = { ...one.creature, speed: { walk: 5 } };
    expect(bent(wholeTurn(far, one))).toEqual(['Distant Spell']);
  });

  it('thinks of casting farther only what reaches none of its foes from where it can get to', () => {
    const bentAt = (col: number): string[] => {
      const [battle, me] = sorcerer({ spell: 'hold-person', slot: 2 }, ['distant'], {}, [col, 5]);
      return withThoseItBends(battle, me, usesOf(battle, me, 'action')).flatMap(waysOf);
    };
    expect([bentAt(7), bentAt(19)]).toEqual([[], []]);
    const [battle, me] = sorcerer({ spell: 'hold-person', slot: 2 }, ['distant'], {}, [18, 5]);
    me.creature = { ...me.creature, speed: { walk: 0 } };
    expect(withThoseItBends(battle, me, usesOf(battle, me, 'action')).flatMap(waysOf)).toEqual(['distant']);
  });

  it('spends a turn so, and says that it bent what it cast', () => {
    const [battle, me] = sorcerer({ spell: 'hold-person', slot: 2 }, ['twinned', 'distant']);
    expect(bent(wholeTurn(battle, me))).toEqual(['Twinned Spell']);
    expect(me.used[BENDING_POOL]).toBe(1);
  });

  it('casts its spell with a bonus action first, and a cantrip with its action after', () => {
    const bolt = { spell: 'fire-bolt', of: 'sorcerer' };
    const [battle, me] = sorcerer({ spell: 'fireball', slot: 3 }, ['quickened', 'distant'], {}, [7, 5], [bolt]);
    const told = wholeTurn(battle, me);
    expect(bent(told)).toEqual(['Quickened Spell']);
    expect(told.flatMap((one) => (one.is === 'use' && one.spell ? [one.spell] : []))).toEqual([
      'fireball',
      'fire-bolt',
    ]);
    expect([me.spent.bonus, me.spent.action, me.used[BENDING_POOL]]).toEqual([true, true, 2]);
    const [alone, one] = sorcerer({ spell: 'fireball', slot: 3 }, ['quickened'], {}, [7, 5], [bolt]);
    one.used[BENDING_POOL] = 4;
    expect(bent(wholeTurn(alone, one))).toEqual([]);
    expect(bent(wholeTurn(...sorcerer({ spell: 'fireball', slot: 3 }, ['quickened'])))).toEqual([]);
  });
});
