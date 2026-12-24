import { answered } from '@axe/domain/rules5e/answering';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { modeOfBlow, saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { strike } from '@axe/domain/rules5e/blows';
import { armourOf } from '@axe/domain/rules5e/conditions';
import type { AttackAction, ConditionName, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { heroOf } from '@axe/testing/rules5e-adventurers';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

type Prey = 'colossus-slayer' | 'giant-killer' | 'horde-breaker';
type Tactics = 'escape-the-horde' | 'multiattack-defense' | 'steel-will';

const hunter = (edition: RulesEdition, prey: Prey): Creature => heroOf('ranger', 3, edition, { 'hunters-prey': prey });
const wary = (edition: RulesEdition, tactics: Tactics): Creature =>
  heroOf('ranger', 7, edition, { 'defensive-tactics': tactics });
const blowOf = ({ creature }: Fighter, name: string): AttackAction =>
  (creature.actions ?? []).find((one): one is AttackAction => one.kind === 'attack' && one.name === name)!;
const struckAt = (beats: readonly Beat[]): string[] =>
  beats.flatMap((beat) => (beat.is === 'attack' ? [beat.target] : []));
const traitsOf = ({ traits = [] }: Creature): string[] => traits.map(({ name }) => name);

describe('what a ranger chooses to hunt by and to keep itself safe by', () => {
  it('has what it chose of each and not the rest', () => {
    const all = [
      'Colossus Slayer',
      'Giant Killer',
      'Horde Breaker',
      'Escape the Horde',
      'Multiattack Defense',
      'Steel Will',
    ];
    const has = (edition: RulesEdition, picks: Record<string, string>): string[] =>
      traitsOf(heroOf('ranger', 7, edition, picks)).filter((name) => all.includes(name));
    expect(has('5.2.1', {})).toEqual(['Colossus Slayer', 'Escape the Horde']);
    expect(has('5.1', {})).toEqual(['Colossus Slayer', 'Escape the Horde']);
    expect(has('5.2.1', { 'hunters-prey': 'horde-breaker', 'defensive-tactics': 'multiattack-defense' })).toEqual([
      'Horde Breaker',
      'Multiattack Defense',
    ]);
    expect(has('5.1', { 'hunters-prey': 'giant-killer', 'defensive-tactics': 'steel-will' })).toEqual([
      'Giant Killer',
      'Steel Will',
    ]);
  });
});

describe('Horde Breaker', () => {
  /** A ranger in its turn beside a foe, with one beside both of them and one beside that foe alone. */
  function fight(edition: RulesEdition = '5.2.1', prey: Prey = 'horde-breaker'): Battle {
    const battle = battleOf(
      [
        ['me', hunter(edition, prey), 5, 5],
        ['foe', dummy({ hp: 100 }), 6, 5],
        ['foe-near', dummy({ hp: 90 }), 6, 6],
        ['foe-behind', dummy({ hp: 80 }), 7, 5],
        ['foe-apart', dummy({ hp: 5 }), 12, 5],
      ],
      { edition }
    );
    beginTurn(battle, fighterIn(battle, 'me'), rolls());
    return battle;
  }
  const attack =
    (name: string, at = 'foe') =>
    (battle: Battle, draw: Draw) => {
      const me = fighterIn(battle, 'me');
      return strike(battle, me, blowOf(me, name), fighterIn(battle, at), draw);
    };

  it('goes on with the same weapon into another beside the first and in its range, once in a turn', () => {
    const battle = fight();
    expect(struckAt(attack('Shortsword')(battle, rolls()))).toEqual(['foe', 'foe-near']);
    expect(struckAt(attack('Shortsword')(battle, rolls()))).toEqual(['foe']);
    beginTurn(battle, fighterIn(battle, 'me'), rolls());
    expect(struckAt(attack('Longbow')(battle, rolls()))).toEqual(['foe', 'foe-behind']);
  });

  it('goes on whether the first attack hits or not', () => {
    expect(struckAt(attack('Shortsword')(fight(), rolls([1, 20])))).toEqual(['foe', 'foe-near']);
  });

  it('adds to the second what it adds to the first', () => {
    const beats = attack('Shortsword')(fight(), rolls([15, 20], [4, 6], [15, 20], [4, 6]));
    const dealt = beats.flatMap((beat) => (beat.is === 'hurt' ? [beat.amount] : []));
    expect(dealt).toHaveLength(2);
    expect(dealt[0]).toBe(dealt[1]);
  });

  it('is asked whom of those there are, and may let it be', () => {
    const { asked, done } = askedThrough(fight, attack('Longbow'), rolls(), ['foe-near']);
    expect(asked.map(({ about, options }) => [about.is, options.map(({ id }) => id)])).toEqual([
      ['breaks', ['foe-near', 'foe-behind']],
    ]);
    expect(struckAt(done)).toEqual(['foe', 'foe-near']);
    expect(struckAt(askedThrough(fight, attack('Longbow'), rolls()).done)).toEqual(['foe']);
  });

  it('leaves out those it has attacked this turn by the newer rules alone', () => {
    const after = (edition: RulesEdition): string[] => {
      const battle = fight(edition);
      const me = fighterIn(battle, 'me');
      me.spent.attacked = ['foe-near'];
      return struckAt(attack('Shortsword')(battle, rolls()));
    };
    expect(after('5.2.1')).toEqual(['foe']);
    expect(after('5.1')).toEqual(['foe', 'foe-near']);
  });

  it('is of its own turn alone, and of one who chose it alone', () => {
    const battle = fight();
    fighterIn(battle, 'me').spent.attacked = ['foe'];
    beginTurn(battle, fighterIn(battle, 'foe'), rolls());
    expect(struckAt(attack('Shortsword')(battle, rolls()))).toEqual(['foe']);
    expect(struckAt(attack('Shortsword')(fight('5.2.1', 'colossus-slayer'), rolls()))).toEqual(['foe']);
  });
});

describe('Multiattack Defense', () => {
  /** A foe in its turn with a ranger beside it, once it has struck at that one and it came up so much. */
  function struck(edition: RulesEdition, face: number, tactics: Tactics = 'multiattack-defense') {
    const battle = battleOf(
      [
        ['foe', dummy({ hp: 100 }), 6, 5],
        ['me', wary(edition, tactics), 5, 5],
        ['friend', dummy(), 7, 5],
      ],
      { edition }
    );
    const [foe, me, friend] = ['foe', 'me', 'friend'].map((id) => fighterIn(battle, id));
    beginTurn(battle, foe, rolls());
    strike(battle, foe, blowOf(foe, 'Club'), me, rolls([face, 20]));
    const against = (one: Fighter) => modeOfBlow(battle, foe, one, { far: false, long: false });
    return { battle, foe, me, friend, against };
  }

  it('puts the other attacks of whoever hit it at a disadvantage till the turn ends, by the newer rules', () => {
    const { battle, foe, me, friend, against } = struck('5.2.1', 19);
    expect([against(me), against(friend)]).toEqual(['disadvantage', 'plain']);
    expect(armourOf(me, foe)).toBe(armourOf(me));
    endTurn(battle, foe, rolls());
    expect(against(me)).toBe('plain');
  });

  it('makes it 4 harder for that one to hit till then by the older rules', () => {
    const { battle, foe, me, friend, against } = struck('5.1', 19);
    expect(against(me)).toBe('plain');
    expect(armourOf(me, foe) - armourOf(me)).toBe(4);
    expect(armourOf(friend, foe)).toBe(armourOf(friend));
    const [beat] = strike(battle, foe, blowOf(foe, 'Club'), me, rolls([10, 20]));
    expect(beat).toMatchObject({ is: 'attack', ac: armourOf(me) + 4 });
    endTurn(battle, foe, rolls());
    expect(armourOf(me, foe)).toBe(armourOf(me));
  });

  it('comes of a hit alone, and of having chosen it', () => {
    expect(struck('5.2.1', 1).foe.effects).toEqual([]);
    expect(struck('5.2.1', 19, 'escape-the-horde').foe.effects).toEqual([]);
  });
});

describe('Giant Killer', () => {
  /** A foe of a size with a ranger beside it, or farther off, in the foe’s turn. */
  function fight(size: Creature['size'] = 'large', col = 4): Battle {
    const battle = battleOf(
      [
        ['foe', dummy({ hp: 100, size }), 5, 5],
        ['me', hunter('5.1', 'giant-killer'), col, 5],
      ],
      { edition: '5.1' }
    );
    beginTurn(battle, fighterIn(battle, 'foe'), rolls());
    return battle;
  }
  const attacked =
    (face: number, reach = 5) =>
    (battle: Battle, draw: Draw) => {
      const foe = fighterIn(battle, 'foe');
      const blow = { ...blowOf(foe, 'Club'), reach };
      const beats = strike(battle, foe, blow, fighterIn(battle, 'me'), rolls([face, 20]));
      return [...beats, ...answered(battle, beats, draw)];
    };

  it('attacks a large creature right after its attack at it, hit or miss, once a round', () => {
    const battle = fight();
    expect(struckAt(attacked(1)(battle, rolls()))).toEqual(['me', 'foe']);
    expect(fighterIn(battle, 'me').reacted).toBe(true);
    expect(struckAt(attacked(1)(battle, rolls()))).toEqual(['me']);
    expect(struckAt(attacked(15)(fight(), rolls()))).toEqual(['me', 'foe']);
  });

  it('is asked what to attack with, of what is in its hands', () => {
    const { asked, done } = askedThrough(fight, attacked(1), rolls(), ['Longbow']);
    const told = asked.map(({ about, options }) => [about.is, options.map(({ id }) => id)]);
    expect(told).toEqual([['attacked', ['Longbow']]]);
    const armed = (): Battle => {
      const battle = fight();
      fighterIn(battle, 'me').grip = ['Shortsword', 'Shortsword'];
      return battle;
    };
    expect(askedThrough(armed, attacked(1), rolls(), ['Shortsword']).done).toContainEqual(
      expect.objectContaining({ is: 'attack', who: 'me', name: 'Shortsword' })
    );
    expect(done).toContainEqual(expect.objectContaining({ is: 'attack', who: 'me', name: 'Longbow' }));
    expect(struckAt(askedThrough(fight, attacked(1), rolls()).done)).toEqual(['me']);
  });

  it('is of large creatures within five feet of it that it sees', () => {
    expect(struckAt(attacked(1)(fight('medium'), rolls()))).toEqual(['me']);
    expect(struckAt(attacked(1, 10)(fight('large', 3), rolls()))).toEqual(['me']);
    const unseen = fight();
    fighterIn(unseen, 'foe').effects.push({ name: 'invisibility', from: 'foe', condition: 'invisible' });
    expect(struckAt(attacked(1)(unseen, rolls()))).toEqual(['me']);
  });
});

describe('Steel Will', () => {
  it('saves with advantage against being frightened alone', () => {
    const better = (tactics: Tactics, is: ConditionName): boolean => {
      const battle = battleOf([['me', wary('5.1', tactics), 5, 5]], { edition: '5.1' });
      return (
        saveOddsOf(battle, fighterIn(battle, 'me'), 'wis', { name: 'Dread', by: undefined, brings: [is] }).mode ===
        'advantage'
      );
    };
    expect([better('steel-will', 'frightened'), better('steel-will', 'poisoned')]).toEqual([true, false]);
    expect(better('escape-the-horde', 'frightened')).toBe(false);
  });
});

describe('Stand Against the Tide', () => {
  const standing = (stand: string, level = 15): Creature =>
    heroOf('ranger', level, '5.1', { 'superior-defense': stand });
  /** A foe in its turn with a ranger beside it, another foe and a friend it reaches, and one it does not. */
  function fight(me = standing('stand-against-the-tide'), club: Partial<AttackAction> = {}): Battle {
    const foe = dummy({ hp: 100 });
    const battle = battleOf(
      [
        [
          'foe',
          { ...foe, actions: foe.actions!.map((one) => (one.kind === 'attack' ? { ...one, ...club } : one)) },
          5,
          5,
        ],
        ['me', me, 4, 5],
        ['foe-near', dummy({ hp: 90 }), 6, 5],
        ['friend', dummy({ hp: 40 }), 5, 6],
        ['foe-far', dummy({ hp: 5 }), 9, 5],
      ],
      { edition: '5.1' }
    );
    beginTurn(battle, fighterIn(battle, 'foe'), rolls());
    return battle;
  }
  const strikes =
    (...faces: number[]) =>
    (battle: Battle): Beat[] => {
      const foe = fighterIn(battle, 'foe');
      const draw = rolls(...faces.map((face): [number, number] => [face, 20]));
      return strike(battle, foe, blowOf(foe, 'Club'), fighterIn(battle, 'me'), draw);
    };

  it('has a foe that misses make the attack again at another it reaches, for a reaction', () => {
    const battle = fight();
    const beats = strikes(1, 19)(battle);
    expect(struckAt(beats)).toEqual(['me', 'foe-near']);
    expect(fighterIn(battle, 'foe-near').hp).toBeLessThan(90);
    expect(fighterIn(battle, 'me').reacted).toBe(true);
    expect(beats).toContainEqual(
      expect.objectContaining({ is: 'use', who: 'me', as: 'reaction', targets: ['foe-near'] })
    );
    expect(struckAt(strikes(1, 19)(battle))).toEqual(['me']);
  });

  it('does so after a miss alone, and by nobody who has chosen something else', () => {
    expect(struckAt(strikes(19)(fight()))).toEqual(['me']);
    expect(struckAt(strikes(1, 19)(fight(standing('evasion'))))).toEqual(['me']);
    expect(struckAt(strikes(1, 19)(fight(standing('stand-against-the-tide', 14))))).toEqual(['me']);
  });

  it('does so against no attack from afar, and none of a friend', () => {
    expect(struckAt(strikes(1, 19)(fight(undefined, { to: 'ranged', range: [30, 60] })))).toEqual(['me']);
    const battle = fight();
    const friend = fighterIn(battle, 'friend');
    friend.at = fighterIn(battle, 'foe').at - 1 + battle.ground.grid.cols;
    expect(struckAt(strike(battle, friend, blowOf(friend, 'Club'), fighterIn(battle, 'me'), rolls([1, 20])))).toEqual([
      'me',
    ]);
  });

  it('is asked whom to turn it on, friends among those, and lets it be where only friends are about', () => {
    const { asked, done } = askedThrough(fight, strikes(1, 19), rolls(), ['friend']);
    expect(asked.map(({ about, options }) => [about.is, about.who, options.map(({ id }) => id)])).toEqual([
      ['missed', 'foe', ['foe-near', 'friend']],
    ]);
    expect(struckAt(done)).toEqual(['me', 'friend']);
    expect(struckAt(askedThrough(fight, strikes(1, 19), rolls()).done)).toEqual(['me']);
    const alone = fight();
    fighterIn(alone, 'foe-near').at = 0;
    expect(struckAt(strikes(1, 19)(alone))).toEqual(['me']);
  });

  it('does nothing where the attack went at a duplicate of it and missed that', () => {
    const doubled = (): Battle => {
      const battle = fight();
      fighterIn(battle, 'me').effects.push({ name: 'mirror-image', from: 'me', boon: { images: 3 } });
      return battle;
    };
    expect(struckAt(strikes(20, 1, 19)(doubled()))).toEqual(['me']);
    expect(struckAt(strikes(2, 1, 19)(doubled()))).toEqual(['me', 'foe-near']);
  });
});
