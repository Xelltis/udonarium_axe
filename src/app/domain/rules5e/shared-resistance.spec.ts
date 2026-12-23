import { askingWith } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { hurt } from '@axe/domain/rules5e/harm';
import type { AttackAction, DamageKind } from '@axe/domain/rules5e/rules-data';
import { letDown } from '@axe/domain/rules5e/standing-settle';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const SPELL = 'summon-dragon';

/** A caster of the spell across from a foe whose blows are of one kind. */
function facing(type: DamageKind): Battle {
  return battleOf([
    ['a', casterOf({ [SPELL]: 5 }, { hp: 200 }), 5, 5],
    ['foe', dummy({ hp: 400, actions: [biteOf(type)] }), 14, 5],
  ]);
}

function biteOf(type: DamageKind): AttackAction {
  return {
    kind: 'attack',
    name: 'Bite',
    text: '',
    to: 'melee',
    bonus: 5,
    reach: 5,
    hit: { damage: [{ dice: '2d6', type }] },
  };
}

/** Calls the dragon up beside its caster. */
function call(battle: Battle): Beat[] {
  const a = fighterIn(battle, 'a');
  const { key } = handUsesOf(battle, a).find(({ name, isReady }) => isReady && name === SPELL)!;
  return doByHand(battle, a, { key, at: a.at + 2 }, rolls()) ?? [];
}

/** What so much harm of each kind takes off somebody. */
function taken(battle: Battle, target: Fighter, kinds: readonly DamageKind[]): number[] {
  return kinds.map((type) => {
    const before = target.hp;
    hurt(battle, target, [{ amount: 10, type }], { name: 'x' }, rolls());
    return before - target.hp;
  });
}

describe('the resistance one called up shares with whoever called it', () => {
  it('is the kind most of what its foes deal is of, for one left to itself, and lasts as long as the spell', () => {
    for (const [type, dealt] of [
      ['cold', [5, 10]],
      ['fire', [10, 5]],
    ] as const) {
      const battle = facing(type);
      call(battle);
      const a = fighterIn(battle, 'a');
      expect(taken(battle, a, ['cold', 'fire'])).toEqual(dealt);
      a.holding = SPELL;
      letDown(battle, a, rolls());
      expect(taken(battle, a, ['cold', 'fire'])).toEqual([10, 10]);
    }
  });

  it('is of no kind that does nothing to whoever called it already, however many of its foes deal that', () => {
    const battle = battleOf([
      ['a', casterOf({ [SPELL]: 5 }, { hp: 200, immune: ['cold'] }), 5, 5],
      ...[4, 6, 8].map(
        (row, nth) => [`foe${row}`, dummy({ hp: 400, actions: [biteOf(nth < 2 ? 'cold' : 'fire')] }), 14, row] as const
      ),
    ]);
    call(battle);
    expect(taken(battle, fighterIn(battle, 'a'), ['cold', 'fire', 'acid'])).toEqual([0, 5, 10]);
  });

  it('is asked of whoever called it, out of the kinds the one that came resists', () => {
    const { asked, battle } = askedThrough(() => facing('cold'), call, rolls(), ['poison']);
    expect(asked.map(({ about }) => about.is)).toEqual(['shares']);
    expect(asked[0].options.map(({ against }) => against)).toEqual(['acid', 'cold', 'fire', 'lightning', 'poison']);
    battle.asking = askingWith(() => true, []);
    expect(taken(battle, fighterIn(battle, 'a'), ['cold', 'poison'])).toEqual([10, 5]);
  });
});
