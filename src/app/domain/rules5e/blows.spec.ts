import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { castAhead, castsOf, goingOfBlow, goingOfSpell, mayPutAreaAt, strike } from '@axe/domain/rules5e/blows';
import { armourOf } from '@axe/domain/rules5e/conditions';
import { bring, grant } from '@axe/domain/rules5e/harm';
import type { AttackAction, Creature, DamageRoll, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const club = (dummy().actions ?? [])[0] as AttackAction;

function struck(battle: Battle, by: string, at: string, draw: Draw, action: AttackAction = club): Beat[] {
  return strike(battle, fighterIn(battle, by), action, fighterIn(battle, at), draw);
}

function told<K extends Beat['is']>(beats: Beat[], is: K): Extract<Beat, { is: K }>[] {
  return beats.filter((beat): beat is Extract<Beat, { is: K }> => beat.is === is);
}

/** A caster with the spells named, and slots for them. */
function caster(
  spells: SpellsAction['spells'],
  more: Partial<Creature> = {},
  slots: SpellsAction['slots'] = { '1': 2, '3': 1 }
): Creature {
  const casting: SpellsAction = {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: 'int',
    dc: 13,
    bonus: 5,
    spells,
    slots,
  };
  return dummy({ scores: [10, 10, 10, 16, 10, 10], actions: [casting], ...more });
}

function castNamed(battle: Battle, id: string, spell: string, targets: string[], draw: Draw, at?: number): Beat[] {
  const fighter = fighterIn(battle, id);
  const use = (['action', 'bonus'] as const)
    .flatMap((as) => castsOf(battle, fighter, as))
    .find((one) => one.cast?.spell.id === spell);
  if (!use) throw new Error(`${spell} cannot be cast`);
  return perform(battle, fighter, use, { targets, ...(at === undefined ? {} : { at }) }, draw);
}

describe('a blow struck at somebody', () => {
  it('hits with the armour class met, and misses a point under it', () => {
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', dummy({ ac: 12 }), 2, 1],
    ]);
    expect(told(struck(battle, 'a', 'foe', rolls([8, 20], [3, 6])), 'attack')[0]).toMatchObject({
      hit: true,
      crit: false,
    });
    expect(fighterIn(battle, 'foe').hp).toBe(15);
    expect(told(struck(battle, 'a', 'foe', rolls([7, 20])), 'attack')[0]).toMatchObject({ hit: false });
    expect(fighterIn(battle, 'foe').hp).toBe(15);
  });

  it('misses on a 1 and hits on a 20 whatever the armour, the dice of the 20 thrown twice', () => {
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', dummy({ ac: 40 }), 2, 1],
      ['foe2', dummy({ ac: 1 }), 1, 2],
    ]);
    expect(told(struck(battle, 'a', 'foe2', rolls([1, 20])), 'attack')[0].hit).toBe(false);
    const crit = struck(battle, 'a', 'foe', rolls([20, 20], [4, 6], [5, 6]));
    expect(told(crit, 'attack')[0]).toMatchObject({ hit: true, crit: true });
    expect(told(crit, 'hurt')[0].amount).toBe(11);
  });

  it('is easier at somebody lying down from beside them, and harder from a way off', () => {
    const bow: AttackAction = { ...club, name: 'Bow', to: 'ranged', reach: undefined, range: [80, 320] };
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['b', dummy(), 8, 1],
      ['foe', dummy(), 2, 1],
    ]);
    bring(battle, fighterIn(battle, 'foe'), { is: 'prone' }, { name: 'trip', by: 'a' });
    expect(told(struck(battle, 'a', 'foe', rolls()), 'attack')[0].roll.mode).toBe('advantage');
    expect(told(struck(battle, 'b', 'foe', rolls(), bow), 'attack')[0].roll.mode).toBe('disadvantage');
  });

  it('is a critical hit on somebody paralysed, from beside them only', () => {
    const bow: AttackAction = { ...club, name: 'Bow', to: 'ranged', reach: undefined, range: [80, 320] };
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['b', dummy(), 8, 1],
      ['foe', dummy({ hp: 100 }), 2, 1],
    ]);
    bring(battle, fighterIn(battle, 'foe'), { is: 'paralyzed' }, { name: 'touch', by: 'a' });
    expect(told(struck(battle, 'a', 'foe', rolls()), 'attack')[0].crit).toBe(true);
    expect(told(struck(battle, 'b', 'foe', rolls(), bow), 'attack')[0].crit).toBe(false);
  });

  it('is harder from too far, and with somebody at the shooter', () => {
    const bow: AttackAction = { ...club, name: 'Bow', to: 'ranged', reach: undefined, range: [20, 320] };
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', dummy(), 10, 1],
    ]);
    expect(told(struck(battle, 'a', 'foe', rolls(), bow), 'attack')[0].roll.mode).toBe('disadvantage');
    const crowded = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', dummy(), 4, 1],
      ['foe2', dummy(), 2, 1],
    ]);
    expect(told(struck(crowded, 'a', 'foe', rolls(), bow), 'attack')[0].roll.mode).toBe('disadvantage');
  });

  it('is easier for a pack with a friend beside its prey', () => {
    const wolf = dummy({ traits: [{ name: 'Pack Tactics', text: '', does: 'packTactics' }] });
    const alone = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', wolf, 2, 1],
    ]);
    expect(told(struck(alone, 'foe', 'a', rolls()), 'attack')[0].roll.mode).toBe('plain');
    const pack = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', wolf, 2, 1],
      ['foe2', wolf, 1, 2],
    ]);
    expect(told(struck(pack, 'foe', 'a', rolls()), 'attack')[0].roll.mode).toBe('advantage');
  });

  it('takes less from what resists it, nothing from what is proof, and more from what is weak to it', () => {
    const hit = (over: Partial<Creature>): number => {
      const battle = battleOf([
        ['a', dummy(), 1, 1],
        ['foe', dummy({ ac: 5, ...over }), 2, 1],
      ]);
      return told(struck(battle, 'a', 'foe', rolls([10, 20], [5, 6])), 'hurt')[0].amount;
    };
    expect(hit({})).toBe(7);
    expect(hit({ resists: ['bludgeoning'] })).toBe(3);
    expect(hit({ immune: ['nonmagical'] })).toBe(0);
    expect(hit({ vulnerable: ['bludgeoning'] })).toBe(14);
    expect(hit({ vulnerable: ['bludgeoning'], resists: ['bludgeoning'] })).toBe(6);
  });

  it('is turned aside by a parry that makes the difference, once until the next turn', () => {
    const guard = dummy({ ac: 12, reactions: [{ kind: 'parry', name: 'Parry', text: '', ac: 3 }] });
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', guard, 2, 1],
    ]);
    const first = told(struck(battle, 'a', 'foe', rolls([10, 20])), 'attack')[0];
    expect(first).toMatchObject({ hit: false, ac: 15 });
    expect(told(struck(battle, 'a', 'foe', rolls([10, 20])), 'attack')[0].hit).toBe(true);
  });

  it('is kept off by a shield thrown up, which takes a slot and stays up', () => {
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', caster([{ spell: 'shield', slot: 1 }], { ac: 12 }), 2, 1],
    ]);
    const foe = fighterIn(battle, 'foe');
    expect(told(struck(battle, 'a', 'foe', rolls([10, 20])), 'attack')[0]).toMatchObject({ hit: false, ac: 17 });
    expect(foe.used['slot:1']).toBe(1);
    expect(told(struck(battle, 'a', 'foe', rolls([12, 20])), 'attack')[0].hit).toBe(false);
    expect(foe.used['slot:1']).toBe(1);
  });

  it('makes whoever it bites save, and spares the kinds it does not touch', () => {
    const claw: AttackAction = {
      ...club,
      name: 'Claw',
      then: {
        save: 'con',
        dc: 10,
        fail: { conditions: [{ is: 'paralyzed', until: 'targetEnd' }] },
        spares: ['undead'],
      },
    };
    const battle = battleOf([
      ['foe', dummy(), 1, 1],
      ['a', dummy(), 2, 1],
      ['b', dummy({ type: 'undead' }), 1, 2],
    ]);
    const bitten = struck(battle, 'foe', 'a', rolls([15, 20], [1, 6], [3, 20]), claw);
    expect(told(bitten, 'condition')[0]).toMatchObject({ who: 'a', condition: 'paralyzed', on: true });
    expect(told(struck(battle, 'foe', 'b', rolls([15, 20], [1, 6], [3, 20]), claw), 'save')).toEqual([]);
  });

  it('asks for no save it asks only of the harmed where it did no harm', () => {
    const bite: AttackAction = {
      ...club,
      then: { save: 'con', dc: 10, ifHarmed: true, fail: { conditions: [{ is: 'poisoned', until: 'targetEnd' }] } },
    };
    const battle = battleOf([
      ['foe', dummy(), 1, 1],
      ['a', dummy(), 2, 1],
      ['b', dummy({ immune: ['bludgeoning'] }), 1, 2],
    ]);
    const saves = (at: string) => told(struck(battle, 'foe', at, rolls([15, 20], [1, 6], [3, 20]), bite), 'save');
    expect([saves('a').length, saves('b').length]).toEqual([1, 0]);
  });

  it('has one it brought down save where the failure slays', () => {
    const slays: AttackAction = { ...club, then: { save: 'con', dc: 10, fail: { dies: true } } };
    const holds: AttackAction = {
      ...club,
      then: { save: 'con', dc: 10, fail: { conditions: [{ is: 'poisoned', until: 'targetEnd' }] } },
    };
    const falls = (blow: AttackAction): Battle => {
      const battle = battleOf([
        ['foe', dummy(), 1, 1],
        ['a', dummy({ hp: 20 }), 2, 1],
      ]);
      fighterIn(battle, 'a').hp = 1;
      struck(battle, 'foe', 'a', rolls([15, 20], [1, 6], [3, 20]), blow);
      return battle;
    };
    expect([slays, holds].map((blow) => fighterIn(falls(blow), 'a').dead === true)).toEqual([true, false]);
  });

  it('deals the dice of a sneak attack once a turn, with a friend beside the target', () => {
    const thief = dummy({ traits: [{ name: 'Sneak Attack', text: '', does: 'sneakAttack', dice: '2d6' }] });
    const battle = battleOf([
      ['a', thief, 1, 1],
      ['b', dummy(), 2, 2],
      ['foe', dummy({ hp: 100 }), 2, 1],
    ]);
    const parts = (): number => told(struck(battle, 'a', 'foe', rolls([15, 20])), 'hurt')[0].parts.length;
    expect(parts()).toBe(2);
    expect(parts()).toBe(1);
  });

  it('is struck better by one who goes unseen, but not by one who has been found out', () => {
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', dummy({ hp: 100, passivePerception: 12 }), 2, 1],
    ]);
    const mode = (hidden: number): string => {
      fighterIn(battle, 'a').hidden = hidden;
      return told(struck(battle, 'a', 'foe', rolls()), 'attack')[0].roll.mode;
    };
    expect([mode(13), mode(12)]).toEqual(['advantage', 'plain']);
    expect(fighterIn(battle, 'a').hidden).toBeUndefined();
  });

  it('uses up a mark that is spent on one blow, and leaves one that is somebody else’s alone', () => {
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['b', dummy(), 2, 2],
      ['foe', dummy({ hp: 100 }), 2, 1],
    ]);
    const mark = { easyToHit: true, once: true, ownOnly: true, until: 'sourceEnd' as const };
    grant(battle, fighterIn(battle, 'foe'), mark, { name: 'mark', by: 'a' }, rolls());
    expect(told(struck(battle, 'b', 'foe', rolls()), 'attack')[0].roll.mode).toBe('plain');
    expect(told(struck(battle, 'a', 'foe', rolls()), 'attack')[0].roll.mode).toBe('advantage');
    expect(told(struck(battle, 'a', 'foe', rolls()), 'attack')[0].roll.mode).toBe('plain');
  });
});

describe('a spell cast', () => {
  it('halves what it does to those who save, with the same dice for everybody', () => {
    const battle = battleOf([
      ['a', caster([{ spell: 'fireball', slot: 3 }]), 1, 1],
      ['foe', dummy({ hp: 100 }), 10, 10],
      ['foe2', dummy({ hp: 100 }), 11, 10],
    ]);
    const dice = Array.from({ length: 8 }, () => [4, 6] as const);
    const beats = castNamed(battle, 'a', 'fireball', [], rolls(...dice, [20, 20], [1, 20]), 10 * 20 + 10);
    expect(
      told(beats, 'hurt')
        .map((one) => one.amount)
        .sort((a, b) => a - b)
    ).toEqual([16, 32]);
    expect(told(beats, 'use')[0]).toMatchObject({ spell: 'fireball', slot: 3 });
  });

  it('takes a slot, and is not to be had once the slots are gone', () => {
    const battle = battleOf([
      ['a', caster([{ spell: 'fireball', slot: 3 }]), 1, 1],
      ['foe', dummy(), 10, 10],
    ]);
    castNamed(battle, 'a', 'fireball', [], rolls(), 10 * 20 + 10);
    expect(castsOf(battle, fighterIn(battle, 'a'), 'action')).toEqual([]);
  });

  it('grows with the slot it is cast from', () => {
    const battle = battleOf([
      ['a', caster([{ spell: 'magic-missile', slot: 1 }]), 1, 1],
      ['foe', dummy({ hp: 100 }), 5, 1],
    ]);
    const uses = castsOf(battle, fighterIn(battle, 'a'), 'action');
    expect(uses.map((one) => one.cast?.slot)).toEqual([1, 3]);
    const beats = perform(battle, fighterIn(battle, 'a'), uses[1], { targets: ['foe'] }, rolls());
    expect(told(beats, 'hurt')[0].parts).toHaveLength(5);
  });

  it('is cast out of a higher slot where none of its own level is left, though it does no more out of one', () => {
    const battle = battleOf([
      ['a', caster([{ spell: 'shield', slot: 1 }], {}, { '1': 1, '2': 1, '3': 1 }), 1, 1],
      ['foe', dummy({ hp: 100 }), 5, 1],
    ]);
    const a = fighterIn(battle, 'a');
    const slots = () => castsOf(battle, a, 'reaction').map((one) => one.cast?.slot);
    const before = slots();
    a.used['slot:1'] = 1;
    const after = slots();
    a.used['slot:2'] = 1;
    a.used['slot:3'] = 1;
    expect([before, after, slots()]).toEqual([[1], [2], []]);
  });

  it('ends the spell held before it, with everything that one did', () => {
    const spells = [
      { spell: 'bless', slot: 1 },
      { spell: 'hold-person', slot: 1 },
    ];
    const battle = battleOf([
      ['a', caster(spells), 1, 1],
      ['foe', dummy(), 5, 1],
    ]);
    const a = fighterIn(battle, 'a');
    castNamed(battle, 'a', 'bless', ['a'], rolls());
    expect(a.holding).toBe('bless');
    a.spent = { feet: 0, dashed: 0, walks: 0 };
    const beats = castNamed(battle, 'a', 'hold-person', ['foe'], rolls([1, 20]));
    expect(told(beats, 'lose')[0]).toMatchObject({ who: 'a', spell: 'bless' });
    expect(a.effects).toEqual([]);
    expect(told(beats, 'condition')[0]).toMatchObject({ who: 'foe', condition: 'paralyzed' });
  });

  it('is lost with the hold on it when its caster is hurt and fails to keep it', () => {
    const battle = battleOf([
      ['a', caster([{ spell: 'bless', slot: 1 }]), 1, 1],
      ['foe', dummy(), 2, 1],
    ]);
    castNamed(battle, 'a', 'bless', ['a'], rolls());
    const beats = struck(battle, 'foe', 'a', rolls([19, 20], [3, 6], [2, 20], [1, 4]));
    expect(told(beats, 'lose')).toHaveLength(1);
    expect(fighterIn(battle, 'a').holding).toBeUndefined();
  });

  it('is broken off by somebody who counters it, its slot kept in the newer edition', () => {
    const battle = battleOf([
      ['a', caster([{ spell: 'fireball', slot: 3 }]), 1, 1],
      ['foe', caster([{ spell: 'counterspell', slot: 3 }], { hp: 100 }), 10, 1],
    ]);
    const beats = castNamed(battle, 'a', 'fireball', [], rolls([1, 20]), 30);
    expect(told(beats, 'use').map((one) => one.spell)).toEqual(['fireball', 'counterspell']);
    expect(told(beats, 'hurt')).toEqual([]);
    expect(fighterIn(battle, 'a').used['slot:3']).toBe(0);
    expect(fighterIn(battle, 'foe').used['slot:3']).toBe(1);
  });

  it('is broken off by the earlier rules at once where it is no higher, and otherwise by a roll that is told of', () => {
    const countered = (face: number, slot: number) => {
      const battle = battleOf(
        [
          ['a', caster([{ spell: 'fireball', slot: 4 }], {}, { '4': 1 }), 1, 1],
          ['foe', caster([{ spell: 'counterspell', slot }], { hp: 100 }, { [slot]: 1 }), 10, 1],
        ],
        { edition: '5.1' }
      );
      const beats = castNamed(battle, 'a', 'fireball', [], rolls([face, 20]), 30);
      const rolled = told(beats, 'save').filter(({ name }) => name === 'Counterspell');
      return [rolled.map(({ who, dc, roll, made }) => [who, dc, roll!.total, made]), told(beats, 'hurt').length > 0];
    };
    const [[[who, dc, total, made]]] = countered(19, 3) as [[string, number, number, boolean][], boolean];
    expect([who, dc, made]).toEqual(['foe', 14, true]);
    expect(total).toBeGreaterThan(19);
    expect(countered(2, 3)).toEqual([[['foe', 14, total - 17, false]], true]);
    expect(countered(2, 4)).toEqual([[], false]);
  });

  it('is broken off from the lowest slot that stops it outright under the earlier rules, else from the lowest', () => {
    const countering = (edition: RulesEdition, slots: SpellsAction['slots'], face: number) => {
      const battle = battleOf(
        [
          ['a', caster([{ spell: 'fireball', slot: 5 }], {}, { '5': 1 }), 1, 1],
          ['foe', caster([{ spell: 'counterspell', slot: 3 }], { hp: 100 }, slots), 10, 1],
        ],
        { edition }
      );
      const beats = castNamed(battle, 'a', 'fireball', [], rolls([face, 20]), 30);
      const used = told(beats, 'use').find(({ spell }) => spell === 'counterspell');
      const rolled = told(beats, 'save')
        .filter(({ name }) => name === 'Counterspell')
        .map(({ who, dc, check }) => [who, dc, check === true]);
      return [used?.slot, rolled, told(beats, 'hurt').length > 0];
    };
    expect(countering('5.1', { '3': 1, '5': 1 }, 1)).toEqual([5, [], false]);
    expect(countering('5.1', { '3': 1, '4': 1 }, 20)).toEqual([3, [['foe', 15, true]], false]);
    expect(countering('5.1', { '3': 1, '4': 1 }, 1)).toEqual([3, [['foe', 15, true]], true]);
    expect(countering('5.2.1', { '3': 1, '5': 1 }, 20)).toEqual([3, [['a', 13, false]], true]);
    expect(countering('5.2.1', { '5': 1 }, 1)).toEqual([5, [['a', 13, false]], false]);
  });

  it('is not broken off where it is no spell, as the smite of the older rules is not', () => {
    const smiter = caster([{ spell: 'divine-smite', slot: 3 }], {}, { '3': 1 });
    const club = { ...(dummy().actions![0] as AttackAction), weapon: true };
    const battle = battleOf(
      [
        ['a', { ...smiter, actions: [club, ...smiter.actions!] }, 1, 1],
        ['foe', caster([{ spell: 'counterspell', slot: 3 }], { hp: 100 }, { '3': 1 }), 10, 1],
        ['foe2', dummy({ hp: 100 }), 2, 1],
      ],
      { edition: '5.1' }
    );
    const a = fighterIn(battle, 'a');
    strike(battle, a, club, fighterIn(battle, 'foe2'), rolls([15, 20]));
    const beats = castNamed(battle, 'a', 'divine-smite', ['foe2'], rolls());
    expect(told(beats, 'use').map((one) => one.spell)).toEqual(['divine-smite']);
    expect(told(beats, 'hurt').map(({ who, parts }) => [who, parts])).toEqual([
      ['foe2', [{ type: 'radiant', amount: 20 }]],
    ]);
  });

  it('stays where it was cast, and catches whoever is in it as its turn starts, asking nothing as it appears', () => {
    const battle = battleOf([
      ['a', caster([{ spell: 'web', slot: 1 }]), 1, 1],
      ['foe', dummy(), 8, 8],
    ]);
    castNamed(battle, 'a', 'web', [], rolls([1, 20]), 8 * 20 + 8);
    expect(battle.standing).toHaveLength(1);
    expect(battle.standing[0].cells).toContain(8 * 20 + 8);
    expect(fighterIn(battle, 'foe').effects).toEqual([]);

    beginTurn(battle, fighterIn(battle, 'foe'), rolls([1, 20]));
    expect(fighterIn(battle, 'foe').effects[0]).toMatchObject({ condition: 'restrained', escape: 13 });
  });

  it('does not reach behind a wall', () => {
    const ground = openGround(20, 20);
    for (let row = 0; row < 20; row++) ground.cells[row * 20 + 11] = GROUND.solid | GROUND.opaque;
    const battle = battleOf(
      [
        ['a', caster([{ spell: 'fireball', slot: 3 }]), 1, 1],
        ['foe', dummy({ hp: 100 }), 10, 10],
        ['foe2', dummy({ hp: 100 }), 12, 10],
      ],
      { ground }
    );
    const beats = castNamed(battle, 'a', 'fireball', [], rolls(), 10 * 20 + 10);
    expect(told(beats, 'hurt').map((one) => one.who)).toEqual(['foe']);
  });
});

describe('the spells a book has cast more than once with one action, or before a fight', () => {
  const fiendOf = (): Creature => rulesShelf('5.2.1').monster('pit-fiend');

  /** The spells a use of Hellfire Spellcasting can cast right now, each way it may be cast. */
  function hellfire(battle: Battle): string[] {
    return usesOf(battle, fighterIn(battle, 'foe'), 'action')
      .filter((use) => use.action.name === 'Hellfire Spellcasting')
      .map((use) => `${use.cast?.spell.id}:${use.cast?.level}${use.cast?.way ? `/${use.cast.way}` : ''}`);
  }

  it('casts the fireballs of a pit fiend twice for one action, and counts the recharge once', () => {
    const battle = battleOf(
      [
        ['foe', fiendOf(), 1, 1],
        ['a', dummy({ hp: 200 }), 12, 12],
      ],
      { edition: '5.2.1' }
    );
    const fiend = fighterIn(battle, 'foe');
    battle.turn = 'foe';
    expect(hellfire(battle)).toEqual([
      'fireball:5',
      'hold-monster:7',
      'wall-of-fire:4/straight',
      'wall-of-fire:4/ring',
    ]);
    const first = usesOf(battle, fiend, 'action').find((use) => use.cast?.spell.id === 'fireball');
    if (!first) throw new Error('no fireball');
    perform(battle, fiend, first, { at: 12 * 20 + 12 }, rolls());
    expect(fiend.spent.pending).toEqual([{ times: 1, of: ['Hellfire Spellcasting'] }]);
    expect(hellfire(battle)).toEqual([
      'fireball:5',
      'hold-monster:7',
      'wall-of-fire:4/straight',
      'wall-of-fire:4/ring',
    ]);
    const second = usesOf(battle, fiend, 'action').find((use) => use.cast?.spell.id === 'hold-monster');
    if (!second) throw new Error('no hold monster');
    perform(battle, fiend, second, { targets: ['a'] }, rolls());
    expect(fiend.spent.pending).toBeUndefined();
    expect(fiend.used['Hellfire Spellcasting']).toBe(1);
  });

  it('gives only one of the two casts of a pit fiend over to another spell', () => {
    const battle = battleOf(
      [
        ['foe', fiendOf(), 1, 1],
        ['a', dummy({ hp: 200 }), 12, 12],
      ],
      { edition: '5.2.1' }
    );
    const fiend = fighterIn(battle, 'foe');
    battle.turn = 'foe';
    const first = usesOf(battle, fiend, 'action').find((use) => use.cast?.spell.id === 'wall-of-fire');
    if (!first) throw new Error('no wall of fire');
    perform(battle, fiend, first, { wall: { points: [6 * 20 + 3, 6 * 20 + 8] } }, rolls());
    expect(hellfire(battle)).toEqual(['fireball:5']);
  });

  it('has an archmage of the older book cast its armour, its stoneskin and its mind blank before it fights', () => {
    const battle = battleOf([['foe', rulesShelf('5.1').monster('archmage'), 1, 1]], { edition: '5.1' });
    const mage = fighterIn(battle, 'foe');
    expect(armourOf(mage)).toBe(12);
    castAhead(battle, mage, rolls());
    expect(armourOf(mage)).toBe(15);
    expect(mage.holding).toBe('stoneskin');
    expect(mage.effects.map((one) => one.name)).toEqual(['mage-armor', 'stoneskin', 'mind-blank']);
    expect(mage.used).toEqual({ 'slot:1': 1, 'slot:4': 1, 'slot:8': 1 });
  });
});

describe('how a blow or a spell goes along a line, as a wall in the way sees it', () => {
  const bow: AttackAction = {
    kind: 'attack',
    name: 'Shortbow',
    text: '',
    to: 'ranged',
    bonus: 4,
    range: [80, 320],
    hit: { damage: [{ dice: '1d6+2', type: 'piercing' }] },
  };
  const dagger: AttackAction = { ...bow, name: 'Dagger', to: 'either', reach: 5, range: [20, 60] };

  it('goes as a shot from afar, of magic where what strikes is, and as no shot at hand', () => {
    const battle = battleOf([['a', dummy(), 1, 1]]);
    const a = fighterIn(battle, 'a');
    expect(goingOfBlow(a, club, 5)).toEqual({});
    expect([goingOfBlow(a, dagger, 5), goingOfBlow(a, dagger, 20)]).toEqual([{}, { shot: 'plain' }]);
    expect(goingOfBlow(a, bow, 30)).toEqual({ shot: 'plain' });
    expect(goingOfBlow(a, { ...bow, magical: true }, 30)).toEqual({ shot: 'magic' });
    expect(goingOfBlow(a, bow, 30, { magical: true, spell: true })).toEqual({ shot: 'magic', spell: true });
  });

  it('goes as a spell, and one cast as a ranged attack as a shot of magic too', () => {
    const battle = battleOf([['a', caster([{ spell: 'fire-bolt' }, { spell: 'magic-missile', slot: 1 }]), 1, 1]]);
    const a = fighterIn(battle, 'a');
    const castOf = (id: string) => castsOf(battle, a, 'action').find((one) => one.cast?.spell.id === id)!.cast!;
    expect(goingOfSpell(a, castOf('fire-bolt'), 30)).toEqual({ shot: 'magic', spell: true });
    expect(goingOfSpell(a, castOf('magic-missile'), 30)).toEqual({ spell: true });
  });

  it('puts the middle of the area of a spell nowhere past what keeps spells out', () => {
    const battle = battleOf([['a', dummy(), 2, 5]]);
    for (let row = 0; row < 20; row++) battle.ground.cells[row * 20 + 6] = GROUND.noSpells;
    const a = fighterIn(battle, 'a');
    const area = { shape: 'sphere' as const, size: 20, range: 150 };
    expect(mayPutAreaAt(battle, a, { ...area, spell: true }, 5 * 20 + 10)).toBe(false);
    expect(mayPutAreaAt(battle, a, { ...area, spell: true }, 5 * 20 + 4)).toBe(true);
    expect(mayPutAreaAt(battle, a, area, 5 * 20 + 10)).toBe(true);
  });

  it('puts the middle of a cube as far past its reach as the side it goes out from is off, and of nothing else', () => {
    const battle = battleOf([['a', dummy(), 0, 5]]);
    const a = fighterIn(battle, 'a');
    const farthest = (shape: 'cube' | 'sphere', size: number, range = 60): number => {
      const area = { shape, size, range };
      return [...Array(20).keys()].filter((col) => mayPutAreaAt(battle, a, area, 5 * 20 + col)).pop()! * 5;
    };
    expect([farthest('cube', 5), farthest('cube', 20), farthest('cube', 30)]).toEqual([60, 65, 70]);
    expect([farthest('sphere', 20), farthest('cube', 15, 0)]).toEqual([60, 0]);
  });

  it.each(['5.1', '5.2.1'] as const)(
    'gives a caster who draws the life out of somebody half the necrotic damage dealt, by %s',
    (edition) => {
      const regained = (foe: Partial<Creature>, marked?: DamageRoll): number => {
        const battle = battleOf(
          [
            ['a', caster([{ spell: 'vampiric-touch', slot: 3 }], { hp: 100 }), 1, 1],
            ['foe', dummy({ ac: 10, ...foe }), 2, 1],
          ],
          { edition }
        );
        const a = fighterIn(battle, 'a');
        a.hp = 10;
        if (marked) grant(battle, fighterIn(battle, 'foe'), { marked: [marked] }, { name: 'hex', by: 'a' }, rolls());
        castNamed(battle, 'a', 'vampiric-touch', ['foe'], rolls([15, 20], [4, 6], [4, 6], [5, 6], [6, 6]));
        return a.hp - 10;
      };
      expect(regained({ hp: 50 })).toBe(6);
      expect(regained({ hp: 4 })).toBe(6);
      expect(regained({ hp: 50, resists: ['necrotic'] })).toBe(3);
      expect(regained({ hp: 50, immune: ['necrotic'] })).toBe(0);
      expect(regained({ hp: 50 }, { dice: '1d6', type: 'necrotic' })).toBe(9);
      expect(regained({ hp: 50 }, { dice: '1d6', type: 'force' })).toBe(6);
    }
  );
});
