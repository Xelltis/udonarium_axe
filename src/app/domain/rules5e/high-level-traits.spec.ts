import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { modeOfBlow, rollSave } from '@axe/domain/rules5e/battle-rolls';
import { castsOf, strike } from '@axe/domain/rules5e/blows';
import { saveAgainstDeath } from '@axe/domain/rules5e/harm';
import type { AttackAction, Creature, CreatureTrait, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const club = { ...(dummy().actions ?? [])[0], weapon: true } as AttackAction;

function told<K extends Beat['is']>(beats: Beat[], is: K): Extract<Beat, { is: K }>[] {
  return beats.filter((beat): beat is Extract<Beat, { is: K }> => beat.is === is);
}

function trait(does: NonNullable<CreatureTrait['does']>, more: Partial<CreatureTrait> = {}): CreatureTrait {
  return { name: does, text: '', does, ...more };
}

/** A caster of intelligence 16 with the spells named, and slots for them. */
function caster(spells: SpellsAction['spells'], traits: CreatureTrait[] = []): Creature {
  const casting: SpellsAction = {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: 'int',
    dc: 13,
    bonus: 5,
    spells,
    slots: { '1': 2 },
  };
  return dummy({ scores: [10, 10, 10, 16, 10, 10], actions: [casting], traits });
}

function castNamed(battle: Battle, id: string, spell: string, targets: string[], draw: Draw): Beat[] {
  const fighter = fighterIn(battle, id);
  const use = castsOf(battle, fighter, 'action').find((one) => one.cast?.spell.id === spell);
  if (!use) throw new Error(`${spell} cannot be cast`);
  return perform(battle, fighter, use, { targets }, draw);
}

function kindsHurt(beats: Beat[]): string[] {
  return told(beats, 'hurt').flatMap(({ parts }) => parts.map(({ type }) => type));
}

describe('what an adventurer grows into at the higher levels', () => {
  it('lands a critical hit from the least roll its trait says, 19 where it says none', () => {
    const cases = [
      [undefined, 19, true],
      [undefined, 18, false],
      [18, 18, true],
      [18, 17, false],
    ] as const;
    for (const [crit, face, isCrit] of cases) {
      const keen = dummy({ traits: [trait('sharpCrit', crit === undefined ? {} : { crit })] });
      const battle = battleOf([
        ['a', keen, 1, 1],
        ['foe', dummy({ ac: 30, hp: 100 }), 2, 1],
      ]);
      const beats = strike(battle, fighterIn(battle, 'a'), club, fighterIn(battle, 'foe'), rolls([face, 20]));
      expect(told(beats, 'attack')[0].crit, `${crit} ${face}`).toBe(isCrit);
    }
  });

  it('rolls a grave save it failed again with its bonus, as often as it may, and stands by the new roll', () => {
    const battle = battleOf([['a', dummy({ traits: [trait('indomitable', { perDay: 1, bonus: 9 })] }), 1, 1]]);
    const a = fighterIn(battle, 'a');
    const grave = { name: 'Hold', by: undefined, grave: true };
    const first = rollSave(battle, a, 'wis', 15, grave, rolls([2, 20], [6, 20]));
    expect(first.made).toBe(true);
    expect(first.beat).toMatchObject({
      roll: { faces: [6], bonus: 9, total: 15, again: { by: 'indomitable', from: 2 } },
    });
    expect(rollSave(battle, a, 'wis', 15, grave, rolls([2, 20], [19, 20])).made).toBe(false);
    expect(a.used['indomitable']).toBe(1);
  });

  it('keeps its second roll for a save that matters', () => {
    const battle = battleOf([['a', dummy({ traits: [trait('indomitable', { perDay: 1 })] }), 1, 1]]);
    const a = fighterIn(battle, 'a');
    expect(rollSave(battle, a, 'wis', 15, { name: 'Itch', by: undefined }, rolls([2, 20], [19, 20])).made).toBe(false);
    expect(a.used['indomitable']).toBeUndefined();
  });

  it('gets 5 and its constitution modifier back as its turn begins while bloodied, and not above half', () => {
    const tough = dummy({ hp: 40, scores: [10, 10, 14, 10, 10, 10], traits: [trait('survivor')] });
    const battle = battleOf([['a', tough, 1, 1]]);
    const a = fighterIn(battle, 'a');
    a.hp = 21;
    beginTurn(battle, a, rolls());
    expect(a.hp).toBe(21);
    a.hp = 20;
    beginTurn(battle, a, rolls());
    expect(a.hp).toBe(27);
  });

  it('rolls its death saves with advantage by the newer rules, and plainly by the older', () => {
    const outcome = (edition: RulesEdition) => {
      const battle = battleOf([['a', dummy({ traits: [trait('survivor')] }), 1, 1]], { edition });
      const a = fighterIn(battle, 'a');
      a.hp = 0;
      const beats = saveAgainstDeath(battle, a, rolls([3, 20], [15, 20]));
      return [a.hp, told(beats, 'deathSave')[0]];
    };
    expect(outcome('5.2.1')).toMatchObject([0, { roll: { total: 15 }, made: true, saved: 1 }]);
    expect(outcome('5.1')).toMatchObject([0, { roll: { total: 3 }, made: false, failed: 1 }]);
  });

  it('is struck with advantage by nobody while it can act, though disadvantage still holds', () => {
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', dummy({ traits: [trait('elusive')] }), 2, 1],
      ['foe2', dummy(), 3, 1],
    ]);
    const [a, foe, other] = ['a', 'foe', 'foe2'].map((id) => fighterIn(battle, id));
    const near = { far: false, long: false };
    expect(modeOfBlow(battle, a, foe, near, { better: 1 })).toBe('plain');
    expect(modeOfBlow(battle, a, foe, near, { better: 1, worse: 1 })).toBe('disadvantage');
    expect(modeOfBlow(battle, a, other, near, { better: 1 })).toBe('advantage');
    foe.effects.push({ name: 'Stun', condition: 'stunned', from: 'a' } as (typeof foe.effects)[number]);
    expect(modeOfBlow(battle, a, foe, near, { better: 1 })).toBe('advantage');
  });

  it('deals the dice of a divine strike once in its own turn, with a weapon', () => {
    const battle = battleOf([
      ['a', dummy({ traits: [trait('divineStrike', { dice: '1d8' })] }), 1, 1],
      ['foe', dummy({ hp: 100 }), 2, 1],
    ]);
    const [a, foe] = ['a', 'foe'].map((id) => fighterIn(battle, id));
    expect(kindsHurt(strike(battle, a, club, foe, rolls([15, 20])))).toEqual(['bludgeoning', 'radiant']);
    expect(kindsHurt(strike(battle, a, club, foe, rolls([15, 20])))).toEqual(['bludgeoning']);
    battle.turn = 'foe';
    a.spent = freshTurn();
    expect(kindsHurt(strike(battle, a, club, foe, rolls([15, 20])))).toEqual(['bludgeoning']);
  });

  it('does not deal it with the attack of a cantrip, by either edition', () => {
    const struck = (edition: RulesEdition) => {
      const battle = battleOf(
        [
          ['a', caster([{ spell: 'fire-bolt' }], [trait('divineStrike', { dice: '1d8' })]), 1, 1],
          ['foe', dummy({ hp: 100, ac: 5 }), 5, 1],
        ],
        { edition }
      );
      return kindsHurt(castNamed(battle, 'a', 'fire-bolt', ['foe'], rolls([15, 20])));
    };
    expect([struck('5.2.1'), struck('5.1')]).toEqual([['fire'], ['fire']]);
  });

  it('heals with the dice of a spell come up at their highest', () => {
    const healed = (traits: CreatureTrait[]) => {
      const battle = battleOf([
        ['a', caster([{ spell: 'cure-wounds', slot: 1 }], traits), 1, 1],
        ['b', dummy({ hp: 100 }), 2, 1],
      ]);
      fighterIn(battle, 'b').hp = 10;
      return told(castNamed(battle, 'a', 'cure-wounds', ['b'], rolls([1, 8], [1, 8])), 'heal')[0].amount;
    };
    expect(healed([trait('supremeHealing')])).toBe(16 + 3);
    expect(healed([])).toBe(2 + 3);
  });

  it('adds its modifier to one damage roll of an evocation, and no more', () => {
    const darts = (traits: CreatureTrait[]) => {
      const battle = battleOf([
        ['a', caster([{ spell: 'magic-missile', slot: 1 }], traits), 1, 1],
        ['foe', dummy({ hp: 100 }), 5, 1],
      ]);
      return told(castNamed(battle, 'a', 'magic-missile', ['foe'], rolls()), 'hurt').flatMap(({ parts }) =>
        parts.map(({ amount }) => amount)
      );
    };
    expect(darts([trait('empoweredEvocation')])).toEqual([7, 4, 4]);
    expect(darts([])).toEqual([4, 4, 4]);
  });
});
