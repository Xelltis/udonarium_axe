import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { bring, FALLEN, grant, saveAgainstDeath } from '@axe/domain/rules5e/harm';
import { rollInitiative } from '@axe/domain/rules5e/initiative';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { BoonGiven, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const FROM = { name: 'x', by: 'friend' };

/** One who lies down with no hit points left, and a friend beside it. */
function down(
  creature: Partial<Creature> = {},
  { edition = '5.2.1', friend = {} }: { edition?: RulesEdition; friend?: Partial<Creature> } = {}
): { battle: Battle; a: Fighter } {
  const battle = battleOf(
    [
      ['a', dummy(creature), 5, 5],
      ['friend', dummy(friend), 6, 5],
    ],
    { edition }
  );
  const a = fighterIn(battle, 'a');
  a.hp = 0;
  a.effects.push({ name: FALLEN, from: 'a', condition: 'unconscious' });
  return { battle, a };
}

/** A death save of one down, of the dice given, with a boon on it where it is given one. */
function saved({ battle, a }: ReturnType<typeof down>, dice: ReturnType<typeof rolls>, boon?: BoonGiven): object {
  if (boon) grant(battle, a, boon, FROM, rolls());
  return saveAgainstDeath(battle, a, dice)[0];
}

const trait = (does: 'survivor' | 'auraOfProtection' | 'indomitable', more: object = {}): Creature['traits'] => [
  { name: does, text: '', does, ...more },
];

describe('a death save', () => {
  it('is made at ten, with nothing added to it', () => {
    expect(saved(down(), rolls([10, 20]))).toMatchObject({ roll: { bonus: 0, total: 10 }, made: true, saved: 1 });
    expect(saved(down(), rolls([9, 20]))).toMatchObject({ roll: { total: 9 }, made: false, failed: 1 });
  });

  it('has the dice of what bears on saves, for better and for worse, and uses up what bears on one roll', () => {
    expect(saved(down(), rolls([7, 20], [3, 4]), { rolls: '1d4' })).toMatchObject({ made: true, roll: { total: 10 } });
    expect(saved(down(), rolls([12, 20], [3, 4]), { rolls: '-1d4' })).toMatchObject({
      made: false,
      roll: { total: 9 },
    });
    const once = down();
    saved(once, rolls([7, 20], [3, 4]), { rolls: '1d4', once: true });
    expect(once.a.effects.some(({ boon }) => boon?.rolls)).toBe(false);
  });

  it('has what is added to every save of its own and the aura of one beside it, and nothing of one save alone', () => {
    const worn = (gear: string[]): Creature => withGear(adventurerOf('fighter', 5, '5.2.1', { spells: [] }), gear);
    expect(saved(down(worn(['cloak-of-protection', 'stone-of-good-luck'])), rolls([8, 20]))).toMatchObject({
      roll: { bonus: 2, total: 10 },
      made: true,
    });
    expect(saved(down(worn([])), rolls([8, 20]))).toMatchObject({ roll: { bonus: 0 } });
    const monk = adventurerOf('monk', 14, '5.1', { spells: [] });
    expect(saved(down(monk, { edition: '5.1' }), rolls([5, 20]))).toMatchObject({ roll: { bonus: 5 }, made: true });
    const guarded = down({}, { friend: { traits: trait('auraOfProtection', { bonus: 3 }) } });
    expect(saved(guarded, rolls([7, 20]))).toMatchObject({ roll: { bonus: 3, total: 10 }, made: true });
  });

  it('goes the better where all its saves do, and the worse where it is exhausted, by the words of each edition', () => {
    expect(saved(down(), rolls([4, 20], [12, 20]), { savesWell: true })).toMatchObject({ roll: { mode: 'advantage' } });
    const tired = (edition: RulesEdition, levels: number): ReturnType<typeof down> => {
      const at = down({}, { edition });
      for (let level = 0; level < levels; level++) bring(at.battle, at.a, { is: 'exhaustion' }, FROM);
      expect(exhaustionOf(at.a)).toBe(levels);
      return at;
    };
    expect(saved(tired('5.1', 2), rolls([10, 20]))).toMatchObject({ roll: { mode: 'plain' }, made: true });
    expect(saved(tired('5.1', 3), rolls([10, 20], [4, 20]))).toMatchObject({ roll: { total: 4 }, made: false });
    expect(saved(tired('5.2.1', 2), rolls([13, 20]))).toMatchObject({ roll: { bonus: -4, total: 9 }, made: false });
  });

  it('counts twice against it on a 1, whatever is added, and has it come round on a 20, whatever is taken off', () => {
    const lucky = down({ everySave: 15 });
    expect(saved(lucky, rolls([1, 20]))).toMatchObject({ made: false, failed: 2 });
    const cursed = down();
    expect(saved(cursed, rolls([20, 20], [4, 4]), { rolls: '-1d4' })).toMatchObject({ made: true, saved: 0 });
    expect(cursed.a.hp).toBe(1);
  });

  it('has one who defies death come round on an 18 by the newer rules alone', () => {
    const hp = (edition: RulesEdition, face: number): number => {
      const at = down({ traits: trait('survivor') }, { edition });
      saved(at, rolls([face, 20], [2, 20]));
      return at.a.hp;
    };
    expect([hp('5.2.1', 18), hp('5.2.1', 17), hp('5.1', 19)]).toEqual([1, 0, 0]);
  });

  it('is rolled again by one who will not be beaten, as a save that matters is', () => {
    const at = down({ traits: trait('indomitable', { perDay: 1, bonus: 4 }) });
    expect(saved(at, rolls([5, 20], [6, 20]))).toMatchObject({ made: true, roll: { bonus: 4, total: 10 } });
    expect(saved(at, rolls([5, 20], [6, 20]))).toMatchObject({ made: false });
  });
});

describe('who acts first', () => {
  const modeOf = (edition: RulesEdition, does: (battle: Battle, a: Fighter) => void): unknown => {
    const battle = battleOf([['a', dummy(), 5, 5]], { edition });
    does(battle, fighterIn(battle, 'a'));
    return rollInitiative(battle, battle.fighters, [], rolls([4, 20], [15, 20]))[0].mode;
  };

  it('is rolled the worse for by one who is poisoned, a check of dexterity as it is', () => {
    for (const edition of ['5.1', '5.2.1'] as const)
      expect(modeOf(edition, (battle, a) => bring(battle, a, { is: 'poisoned' }, FROM))).toBe('disadvantage');
  });

  it('is by the newer rules rolled the better for by one unseen, and the worse by one who cannot act', () => {
    const [unseen, still] = [
      (battle: Battle, a: Fighter) => bring(battle, a, { is: 'invisible' }, FROM),
      (battle: Battle, a: Fighter) => bring(battle, a, { is: 'incapacitated' }, FROM),
    ];
    expect([modeOf('5.2.1', unseen), modeOf('5.2.1', still)]).toEqual(['advantage', 'disadvantage']);
    expect([modeOf('5.1', unseen), modeOf('5.1', still)]).toEqual(['plain', 'plain']);
  });

  it('goes by its dexterity as it is then', () => {
    const battle = battleOf([['a', dummy({ initiative: 3 }), 5, 5]]);
    const a = fighterIn(battle, 'a');
    a.effects.push({ name: 'x', from: 'foe', lowers: { dex: 4 } });
    expect(rollInitiative(battle, [a], [], rolls([10, 20]))[0]).toMatchObject({ bonus: 1, total: 11 });
  });
});
