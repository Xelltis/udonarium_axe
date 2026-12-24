import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { canSee } from '@axe/domain/rules5e/conditions';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { unfoundBy } from '@axe/domain/rules5e/searching';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const SEARCH = { key: 'action/plain/search' };

describe('looking for whoever goes unseen', () => {
  function hunt(edition: RulesEdition, hidden: number, over: Partial<Creature> = {}): [Battle, Fighter, Fighter] {
    const battle = battleOf(
      [
        ['me', { ...dummy(), ...over }, 5, 5],
        ['foe1', dummy(), 9, 5],
      ],
      { edition }
    );
    const foe = fighterIn(battle, 'foe1');
    foe.hidden = hidden;
    return [battle, fighterIn(battle, 'me'), foe];
  }

  it('looks for nobody who is not there', () => {
    const [battle, me, foe] = hunt('5.2.1', 30);
    expect(unfoundBy(battle, me)).toEqual([foe]);
    foe.gone = true;
    expect(unfoundBy(battle, me)).toEqual([]);
  });

  const found = (beats: Beat[] | null): string[] =>
    (beats ?? []).flatMap((beat) => (beat.is === 'search' ? beat.found : []));

  it('finds by perception those it outdoes, who are hidden no more, and costs the action', () => {
    const [battle, me, foe] = hunt('5.2.1', 17, { skills: { perception: 4 } });
    expect(handUsesOf(battle, me)).toContainEqual(
      expect.objectContaining({ ...SEARCH, name: 'Search', isReady: true })
    );
    expect(canSee(battle, me, foe)).toBe(false);
    const beats = doByHand(battle, me, SEARCH, rolls([15, 20]));
    expect(beats?.map(({ is }) => is)).toEqual(['use', 'search']);
    expect(found(beats)).toEqual(['foe1']);
    expect(foe.hidden).toBeUndefined();
    expect(canSee(battle, me, foe)).toBe(true);
    expect(me.spent.action).toBe(true);
  });

  it.each([
    ['5.1', 15, false],
    ['5.1', 16, true],
    ['5.2.1', 14, false],
    ['5.2.1', 15, true],
  ] as const)(
    'has a tie go to the hidden by the older rules, and to the one who looks by the newer (%s, %i)',
    (edition, face, isFound) => {
      const [battle, me, foe] = hunt(edition, 15);
      doByHand(battle, me, SEARCH, rolls([face, 20]));
      expect(foe.hidden === undefined).toBe(isFound);
    }
  );

  it('is the same without looking for them, by what is noticed all along', () => {
    const quiet = (edition: RulesEdition, hidden: number): boolean => {
      const [battle, me, foe] = hunt(edition, hidden, { passivePerception: 12 });
      return canSee(battle, me, foe);
    };
    expect([quiet('5.1', 12), quiet('5.1', 11), quiet('5.2.1', 12), quiet('5.2.1', 13)]).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it('makes out whoever is where it is dim by the worse of two dice', () => {
    const outcomes = [
      [16, 4],
      [16, 17],
    ].map(([first, other]) => {
      const [battle, me, foe] = hunt('5.2.1', 15);
      battle.ground.cells[foe.at] |= GROUND.dim;
      return found(doByHand(battle, me, SEARCH, rolls([first, 20], [other, 20]))).length;
    });
    expect(outcomes).toEqual([0, 1]);
  });

  it('finds nobody it neither sees nor hears where they are', () => {
    const [battle, me, foe] = hunt('5.2.1', 5);
    me.effects.push(
      { name: 'x', from: 'foe1', condition: 'blinded' },
      { name: 'x', from: 'foe1', condition: 'deafened' }
    );
    foe.hidden = 25;
    expect(unfoundBy(battle, me)).toEqual([]);
    me.effects = me.effects.filter(({ condition }) => condition !== 'deafened');
    expect(unfoundBy(battle, me)).toEqual([foe]);
    me.effects = [{ name: 'x', from: 'foe1', condition: 'deafened' }];
    expect(unfoundBy(battle, me)).toEqual([foe]);
    foe.gone = true;
    expect(unfoundBy(battle, me)).toEqual([]);
  });

  it('looks well with keen eyes, and badly in light it cannot bear', () => {
    const modeWith = (over: Partial<Creature>, set?: (battle: Battle) => void): string => {
      const [battle, me] = hunt('5.1', 30, over);
      set?.(battle);
      const beats = doByHand(battle, me, SEARCH, rolls()) ?? [];
      return beats.flatMap((beat) => (beat.is === 'search' ? [beat.roll.mode] : []))[0];
    };
    const keen = [{ name: 'Keen Sight', text: '', boon: { noticesWell: ['sight' as const] } }];
    const bat = [{ name: 'Sunlight Sensitivity', text: '', does: 'sunlightSensitivity' as const }];
    expect([modeWith({}), modeWith({ traits: keen })]).toEqual(['plain', 'advantage']);
    expect(modeWith({ traits: bat })).toBe('plain');
    const lit = { name: 'x', from: 'foe1', boon: { sheds: { bright: 60, dim: 60, sun: true } } };
    expect(modeWith({ traits: bat }, (battle) => fighterIn(battle, 'foe1').effects.push(lit))).toBe('disadvantage');
  });

  it('makes out nobody the better in the dim for having had a disadvantage already, and with an advantage by one die', () => {
    const inDim = (over: Partial<Creature>, faces: [number, number][], set?: (me: Fighter) => void): number => {
      const [battle, me, foe] = hunt('5.2.1', 15, over);
      battle.ground.cells[foe.at] |= GROUND.dim;
      set?.(me);
      return found(doByHand(battle, me, SEARCH, rolls(...faces))).length;
    };
    const poison = (me: Fighter) => void me.effects.push({ name: 'x', from: 'foe1', condition: 'poisoned' });
    const keen = [{ name: 'Keen Sight', text: '', boon: { noticesWell: ['sight' as const] } }];
    expect(
      inDim(
        {},
        [
          [16, 20],
          [17, 20],
          [2, 20],
        ],
        poison
      )
    ).toBe(1);
    expect(
      inDim({ traits: keen }, [
        [16, 20],
        [3, 20],
        [2, 20],
      ])
    ).toBe(1);
    expect(
      inDim({ traits: keen }, [
        [3, 20],
        [16, 20],
        [20, 20],
      ])
    ).toBe(0);
  });

  it('has one of the party find the traps in sight that it takes', () => {
    const known = [14, 15, 15].map((face, nth) => {
      const [battle, me] = hunt('5.2.1', 30);
      const at = me.at + 3;
      if (nth === 2) battle.ground.cells[at] |= GROUND.dim;
      battle.snares = [{ kind: 'darts', cells: [at], tier: 1, sprung: 0 } as never];
      const beats = doByHand(battle, me, SEARCH, rolls([face, 20], [14, 20]));
      return [battle.snares?.[0].known === true, beats?.some(({ is }) => is === 'spotted')];
    });
    expect(known).toEqual([
      [false, false],
      [true, true],
      [false, false],
    ]);
  });

  it('is what one that plays for itself does with nobody to be found and nothing nearer to go to', () => {
    const battle = battleOf([
      ['foe1', { ...dummy(), speed: { walk: 0 } }, 5, 5],
      ['me', dummy(), 9, 5],
    ]);
    const [foe, me] = [fighterIn(battle, 'foe1'), fighterIn(battle, 'me')];
    me.hidden = 25;
    expect(takeStep(battle, foe, rolls())?.map(({ is }) => is)).toEqual(['use', 'search']);
    const seen = battleOf([
      ['foe1', { ...dummy(), speed: { walk: 0 } }, 5, 5],
      ['me', dummy(), 9, 5],
    ]);
    expect(takeStep(seen, fighterIn(seen, 'foe1'), rolls())?.some(({ is }) => is === 'search')).toBe(false);
  });
});
