import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { strike } from '@axe/domain/rules5e/blows';
import { speedOf } from '@axe/domain/rules5e/conditions';
import { FORCEFUL_BLOW } from '@axe/domain/rules5e/reckless';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { type AskedThrough, askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const RECKLESS = 'reckless';
const BRUTAL = 'brutal';

/** A barbarian of a level beside a sturdy foe, a friend of its on the other side of that, and its turn begun. */
function fight(edition: RulesEdition, level: number, foe: Partial<Creature> = {}, cells = 1): Battle {
  const battle = battleOf(
    [
      ['me', adventurerOf('barbarian', level, edition, { picks: { people: 'dwarf', past: 'criminal' } }), 5, 5],
      ['foe', dummy({ hp: 500, ...foe }), 5 + cells, 5],
      ['pal', dummy(), 6, 6],
    ],
    { edition }
  );
  beginTurn(battle, fighterIn(battle, 'me'), rolls());
  return battle;
}

const blowOf = ({ creature }: Fighter, name: string): AttackAction =>
  (creature.actions ?? []).find((one): one is AttackAction => one.kind === 'attack' && one.name === name)!;

const attackOf = (beats: readonly Beat[]): Extract<Beat, { is: 'attack' }> =>
  beats.find((beat): beat is Extract<Beat, { is: 'attack' }> => beat.is === 'attack')!;

/** One blow of the barbarian's, asked about and answered with the picks in turn. */
function asked(
  make: () => Battle,
  picks: readonly string[],
  dice: readonly (readonly [number, number])[] = [],
  name = 'Greataxe'
): AskedThrough<Beat[]> {
  return askedThrough(
    make,
    (battle, draw) => {
      const me = fighterIn(battle, 'me');
      return strike(battle, me, blowOf(me, name), fighterIn(battle, 'foe'), draw);
    },
    rolls(...dice),
    picks
  );
}

const strikeOf = (battle: Battle, by: string, at: string, name: string, draw: Draw = rolls()): Beat[] =>
  strike(battle, fighterIn(battle, by), blowOf(fighterIn(battle, by), name), fighterIn(battle, at), draw);

describe('going at it recklessly', () => {
  it.each(['5.2.1', '5.1'] as const)(
    'is asked before the first attack of a turn, and never after it, by %s',
    (edition) => {
      const { asked: asks, done, battle } = asked(() => fight(edition, 2), [RECKLESS]);
      expect(asks.map(({ about, options }) => [about.is, options.map(({ id }) => id)])).toEqual([
        ['swings', [RECKLESS]],
      ]);
      expect(attackOf(done).roll.mode).toBe('advantage');
      expect(attackOf(strikeOf(battle, 'foe', 'me', 'Club')).roll.mode).toBe('advantage');
    }
  );

  it('is off for the turn once the first attack was rolled without it', () => {
    const {
      battle,
      done,
      asked: asks,
    } = askedThrough(
      () => fight('5.2.1', 2),
      (at, draw) => [strikeOf(at, 'me', 'foe', 'Greataxe', draw), strikeOf(at, 'me', 'foe', 'Greataxe', draw)],
      rolls()
    );
    expect(asks).toHaveLength(1);
    expect(done.map((beats) => attackOf(beats).roll.mode)).toEqual(['plain', 'plain']);
    expect(attackOf(strikeOf(battle, 'foe', 'me', 'Club')).roll.mode).toBe('plain');
  });

  it('is asked again in the next turn, what it laid open closed as that begins', () => {
    const { battle } = asked(() => fight('5.2.1', 2), [RECKLESS]);
    const me = fighterIn(battle, 'me');
    endTurn(battle, me, rolls());
    expect(attackOf(strikeOf(battle, 'foe', 'me', 'Club')).roll.mode).toBe('advantage');
    beginTurn(battle, me, rolls());
    expect(attackOf(strikeOf(battle, 'foe', 'me', 'Club')).roll.mode).toBe('plain');
    expect(() => strikeOf(battle, 'me', 'foe', 'Greataxe')).toThrow(/swings/);
  });

  it('lasts for a weapon thrown and for the blows of the turns of others by the newer rules alone', () => {
    const modes = (edition: RulesEdition): string[] => {
      const { done } = askedThrough(
        () => fight(edition, 2, {}, 3),
        (battle, draw) => {
          const thrown = strikeOf(battle, 'me', 'foe', 'Handaxe', draw);
          endTurn(battle, fighterIn(battle, 'me'), draw);
          battle.turn = 'foe';
          fighterIn(battle, 'foe').at = 5 * 20 + 6;
          return [thrown, strikeOf(battle, 'me', 'foe', 'Greataxe', draw)];
        },
        rolls(),
        [RECKLESS]
      );
      return done.map((beats) => attackOf(beats).roll.mode);
    };
    expect(modes('5.2.1')).toEqual(['advantage', 'advantage']);
    expect(modes('5.1')).toEqual(['plain', 'plain']);
  });

  it('does nothing for a blow of another ability', () => {
    const battle = fight('5.2.1', 2);
    const me = fighterIn(battle, 'me');
    me.spent.reckless = true;
    me.spent.swung = true;
    const quick = { ...blowOf(me, 'Greataxe'), by: 'dex' as const };
    expect(attackOf(strike(battle, me, quick, fighterIn(battle, 'foe'), rolls())).roll.mode).toBe('plain');
  });

  it('is settled on by itself where it is worth what it lays its doer open to', () => {
    const goes = (foe: Partial<Creature>): boolean => {
      const battle = fight('5.2.1', 2, foe);
      strikeOf(battle, 'me', 'foe', 'Greataxe');
      return fighterIn(battle, 'me').spent.reckless === true;
    };
    const club = dummy().actions![0] as AttackAction;
    const crushing = { ...club, hit: { damage: [{ dice: '10d10', type: 'bludgeoning' as const }] } };
    expect([goes({ ac: 18 }), goes({ ac: 18, actions: [crushing] })]).toEqual([true, false]);
  });
});

describe('a brutal strike', () => {
  const die = (face: number, sides: number): [number, number] => [face, sides];

  it('gives up the advantage for a d10 more of the kind of the blow and one thing besides', () => {
    const plain = asked(() => fight('5.2.1', 9), [RECKLESS], [die(15, 20), die(15, 20), die(1, 12)]);
    const brutal = asked(
      () => fight('5.2.1', 9),
      [RECKLESS, BRUTAL, 'hamstring'],
      [die(15, 20), die(1, 12), die(7, 10)]
    );
    expect(plain.asked.map(({ about: { is } }) => is)).toEqual(['swings', 'swings']);
    expect(brutal.asked.map(({ options }) => options.map(({ id }) => id))).toEqual([
      [RECKLESS],
      [BRUTAL],
      ['forceful', 'hamstring'],
    ]);
    expect(attackOf(brutal.done).roll.mode).toBe('plain');
    expect(dealtTo(brutal.done, 'foe').slashing - dealtTo(plain.done, 'foe').slashing).toBe(7);
    const foe = fighterIn(brutal.battle, 'foe');
    expect(speedOf(brutal.battle, foe)).toBe(15);
    endTurn(brutal.battle, fighterIn(brutal.battle, 'me'), rolls());
    beginTurn(brutal.battle, foe, rolls());
    endTurn(brutal.battle, foe, rolls());
    beginTurn(brutal.battle, fighterIn(brutal.battle, 'me'), rolls());
    expect(speedOf(brutal.battle, foe)).toBe(30);
  });

  it('is done once a turn, and only going at it recklessly', () => {
    const calm = asked(() => fight('5.2.1', 9), []);
    expect(calm.asked).toHaveLength(1);
    const { asked: asks } = askedThrough(
      () => fight('5.2.1', 9),
      (battle, draw) => {
        strikeOf(battle, 'me', 'foe', 'Greataxe', draw);
        return strikeOf(battle, 'me', 'foe', 'Greataxe', draw);
      },
      rolls(die(2, 20)),
      [RECKLESS, BRUTAL]
    );
    expect(asks).toHaveLength(2);
  });

  it('is not to be done on a blow that has disadvantage', () => {
    const { asked: asks } = asked(() => {
      const battle = fight('5.2.1', 9);
      fighterIn(battle, 'me').effects.push({ name: 'x', from: 'foe', condition: 'poisoned' });
      return battle;
    }, [RECKLESS]);
    expect(asks).toHaveLength(1);
  });

  it('knocks one back 15 feet, to be gone after up to half the speed with nobody striking at it', () => {
    const { battle, done } = asked(() => fight('5.2.1', 9), [RECKLESS, BRUTAL, 'forceful'], [die(15, 20)]);
    const [me, foe] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe')];
    expect(foe.at).toBe(5 * 20 + 9);
    expect(done.some((beat) => beat.is === 'use' && beat.name === FORCEFUL_BLOW)).toBe(true);
    const use = usesOf(battle, me, 'bonus').find(({ action }) => action.name === FORCEFUL_BLOW)!;
    perform(battle, me, use, { at: 5 * 20 + 8 }, rolls());
    expect(me.at).toBe(5 * 20 + 8);
  });

  it('from level 13 has one save the worse once, and take no opportunity attack till its next turn', () => {
    const { battle } = asked(() => fight('5.2.1', 13), [RECKLESS, BRUTAL, 'staggering'], [die(15, 20)]);
    const foe = fighterIn(battle, 'foe');
    const save = (): string => {
      const { beat } = rollSave(battle, foe, 'wis', 10, { name: 'x', by: undefined }, rolls());
      return beat.is === 'save' ? beat.roll.mode : '';
    };
    expect(foe.effects.some(({ boon }) => boon?.noOpportunity)).toBe(true);
    endTurn(battle, fighterIn(battle, 'me'), rolls());
    beginTurn(battle, fighterIn(battle, 'me'), rolls());
    expect(foe.effects.some(({ boon }) => boon?.noOpportunity)).toBe(false);
    expect([save(), save()]).toEqual(['disadvantage', 'plain']);
  });

  it('from level 13 has the next attack of somebody else add 5, and none of its own', () => {
    const { battle } = asked(() => fight('5.2.1', 13), [RECKLESS, BRUTAL, 'sundering'], [die(15, 20)]);
    battle.asking = undefined;
    const bonus = (by: string, name: string): number => attackOf(strikeOf(battle, by, 'foe', name)).roll.bonus;
    const own = bonus('me', 'Greataxe');
    expect(own).toBe(blowOf(fighterIn(battle, 'me'), 'Greataxe').bonus);
    expect([bonus('pal', 'Club'), bonus('pal', 'Club')]).toEqual([9, 4]);
  });

  it('from level 17 deals 2d10 more and does two different things', () => {
    const { asked: asks, battle } = asked(
      () => fight('5.2.1', 17),
      [RECKLESS, BRUTAL, 'hamstring', 'sundering'],
      [die(15, 20)]
    );
    expect(asks[1].options[0].dice).toBe('+2d10');
    expect(asks.slice(2).map(({ options }) => options.map(({ id }) => id))).toEqual([
      ['forceful', 'hamstring', 'staggering', 'sundering'],
      ['forceful', 'staggering', 'sundering'],
    ]);
    const names = fighterIn(battle, 'foe').effects.map(({ name }) => name);
    expect(names).toEqual(expect.arrayContaining(['Hamstring Blow', 'Sundering Blow']));
  });

  it('is struck by itself where the advantage adds little', () => {
    const beats = strikeOf(fight('5.2.1', 13, { ac: 8 }), 'me', 'foe', 'Greataxe', rolls(die(15, 20)));
    expect(beats.flatMap((beat) => (beat.is === 'use' ? [beat.name] : []))).toEqual([
      'Reckless Attack',
      'Sundering Blow',
    ]);
  });
});
