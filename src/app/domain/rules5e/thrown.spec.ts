import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { strike } from '@axe/domain/rules5e/blows';
import { grant, heal, hurt, inflict } from '@axe/domain/rules5e/harm';
import type { AttackAction, Creature, CreatureAction, SpellsAction } from '@axe/domain/rules5e/rules-data';
import type { DiceThrown, Draw } from '@axe/domain/rules5e/rules-dice';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const club = (dummy().actions ?? [])[0] as AttackAction;

type Told<K extends Beat['is']> = Extract<Beat, { is: K }>;

function told<K extends Beat['is']>(beats: readonly Beat[], is: K): Told<K>[] {
  return beats.filter((beat): beat is Told<K> => beat.is === is);
}

/** Whoever is called `a` doing the thing of a name it has, at some others or a cell. */
function doing(battle: Battle, name: string, targets: string[], draw: Draw, at?: number): Beat[] {
  const fighter = fighterIn(battle, 'a');
  const use = usesOf(battle, fighter, 'action').find(
    (one) => (one.cast?.spell.id ?? one.action.name) === name && (one.cast?.slot ?? 1) >= 1
  );
  if (!use) throw new Error(`no ${name}`);
  return perform(battle, fighter, use, { targets, ...(at === undefined ? {} : { at }) }, draw);
}

function caster(spell: string, slot: number): Creature {
  const casting: SpellsAction = {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: 'int',
    dc: 13,
    bonus: 5,
    spells: [{ spell, slot }],
    slots: { [slot]: 1 },
  };
  return dummy({ scores: [10, 10, 10, 16, 10, 10], actions: [casting] });
}

const pair = (over: Partial<Creature> = {}): Battle =>
  battleOf([
    ['a', dummy(over), 1, 1],
    ['foe', dummy({ hp: 100 }), 2, 1],
  ]);

describe('the dice told of with what they came to', () => {
  it('are those of a blow, all of them for a telling one, with what is added to them', () => {
    const battle = pair();
    const struck = (...dice: [number, number][]): readonly DiceThrown[] | undefined => {
      const beats = strike(battle, fighterIn(battle, 'a'), club, fighterIn(battle, 'foe'), rolls(...dice));
      return told(beats, 'hurt')[0].thrown;
    };
    expect(struck([15, 20], [4, 6])).toMatchObject([{ sides: 6, faces: [4], plus: 2 }]);
    expect(struck([20, 20], [4, 6], [5, 6])).toMatchObject([{ sides: 6, faces: [4, 5], plus: 2 }]);
  });

  it('are the better of two throws where the harm is thrown twice', () => {
    const battle = pair();
    const effect = { damage: [{ dice: '2d6', type: 'fire' as const }] };
    const twice = (...dice: [number, number][]): Beat[] =>
      inflict(
        battle,
        fighterIn(battle, 'a'),
        fighterIn(battle, 'foe'),
        effect,
        { name: 'x', by: 'a' },
        { twice: true },
        rolls(...dice)
      );
    const [first] = told(twice([1, 6], [2, 6], [5, 6], [6, 6]), 'hurt');
    const [second] = told(twice([5, 6], [6, 6], [1, 6], [2, 6]), 'hurt');
    expect([first.thrown?.[0].faces, first.amount]).toEqual([[5, 6], 11]);
    expect([second.thrown?.[0].faces, second.amount]).toEqual([[5, 6], 11]);
  });

  it('are one throw for everybody a blast catches, and a throw each for what each is rolled for', () => {
    const battle = battleOf([
      ['a', caster('fireball', 3), 1, 1],
      ['foe', dummy({ hp: 100 }), 10, 10],
      ['foe2', dummy({ hp: 100 }), 11, 10],
    ]);
    const beats = doing(battle, 'fireball', [], rolls(), 10 * 20 + 10);
    const [one, other] = told(beats, 'hurt').map(({ thrown }) => thrown?.[0].faces);
    expect(one).toHaveLength(8);
    expect(other).toBe(one);
    expect(told(beats, 'save').map(({ roll }) => roll.faces.length)).toEqual([1, 1]);
  });

  it('are each bolt’s of a spell that sends several', () => {
    const battle = battleOf([
      ['a', caster('magic-missile', 1), 1, 1],
      ['foe', dummy({ hp: 100 }), 5, 1],
    ]);
    const [bolts] = told(doing(battle, 'magic-missile', ['foe'], rolls([1, 4], [2, 4], [3, 4])), 'hurt');
    expect(bolts.thrown).toMatchObject([1, 2, 3].map((face) => ({ sides: 4, faces: [face], plus: 1 })));
  });

  it('are those of what heals, with all that is added', () => {
    const drink: CreatureAction = { kind: 'heal', name: 'Drink', text: '', dice: '2d4+2', on: 'self' };
    const battle = battleOf([['a', dummy({ actions: [drink] }), 1, 1]]);
    const fighter = fighterIn(battle, 'a');
    fighter.hp = 1;
    const [healed] = told(doing(battle, 'Drink', ['a'], rolls([3, 4], [4, 4])), 'heal');
    expect([healed.amount, healed.thrown]).toMatchObject([9, [{ sides: 4, faces: [3, 4], plus: 2 }]]);
  });

  it('are what is laid on somebody adds to a roll, and what it takes from one', () => {
    const battle = pair();
    const a = fighterIn(battle, 'a');
    const blow = (): Told<'attack'>['roll'] =>
      told(strike(battle, a, club, fighterIn(battle, 'foe'), rolls([10, 20], [3, 4], [2, 4])), 'attack')[0].roll;
    expect(blow().boons).toBeUndefined();
    grant(battle, a, { rolls: '+1d4' }, { name: 'Bless', by: 'a' }, rolls());
    expect(blow()).toMatchObject({ bonus: 7, total: 17, boons: [{ sides: 4, faces: [3] }] });
    grant(battle, a, { rolls: '-1d4' }, { name: 'Bane', by: 'foe' }, rolls());
    const { bonus, boons } = blow();
    expect([bonus, boons?.map(({ faces, less }) => [faces[0], less ?? false])]).toEqual([
      5,
      [
        [3, false],
        [2, true],
      ],
    ]);
  });

  it('are none where none were thrown', () => {
    const battle = pair();
    const foe = fighterIn(battle, 'foe');
    const [burnt] = told(hurt(battle, foe, [{ type: 'fire', amount: 3 }], { name: 'x' }, rolls()), 'hurt');
    const [healed] = told(heal(battle, foe, 2, 'x'), 'heal');
    expect([burnt, healed].map((beat) => 'thrown' in beat)).toEqual([false, false]);
  });

  it('are those of going unseen, unless somebody sees it', () => {
    const sneak: CreatureAction = { kind: 'hide', name: 'Hide', text: '' };
    const ground = openGround(20, 20);
    for (let row = 0; row < 20; row++) ground.cells[row * 20 + 3] = GROUND.solid | GROUND.opaque;
    const hides = (col: number): Told<'hide'> => {
      const battle = battleOf(
        [
          ['a', dummy({ actions: [sneak] }), 1, 1],
          ['foe', dummy(), col, 1],
        ],
        { ground }
      );
      return told(doing(battle, 'Hide', [], rolls([15, 20])), 'hide')[0];
    };
    expect(hides(5).roll?.faces).toEqual([15]);
    expect([hides(2).total, hides(2).roll]).toEqual([0, undefined]);
  });
});
