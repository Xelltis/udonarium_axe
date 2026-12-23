import { restLostBy, wasteAtRest, wasteBy } from '@axe/domain/rules5e/ailing';
import { winnerOf } from '@axe/domain/rules5e/battle';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { bideInured, hasCondition } from '@axe/domain/rules5e/conditions';
import { cure } from '@axe/domain/rules5e/curing';
import { die, heal, hurt, isIllAlready } from '@axe/domain/rules5e/harm';
import { clearAfterFight, restLong, restShort } from '@axe/domain/rules5e/resting';
import type { Lifted, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { rolls } from '@axe/testing/rules5e-fights';
import { does, HIT, type Met, met, ONE, TWENTY, under } from '@axe/testing/rules5e-met';

type Die = readonly [face: number, sides: number];

/** The rounds there are in a day. */
const DAY = 14400;

const curing = (id: string, lifts: Lifted[], level = 3) => ({
  id,
  conditions: undefined,
  lifts,
  endsOne: undefined,
  level,
});
const lifts = ({ battle, a }: Met, what: Lifted, level?: number) =>
  cure(battle, curing('cure', [what], level), a, rolls());
const ills = ({ a }: Met): (string | undefined)[] => a.effects.flatMap(({ ails }) => (ails ? [ails] : []));
/** Has a day go by for the one a monster met, the dice of what wastes it away coming up as given. */
const aDayOn = ({ battle, a }: Met, ...dice: Die[]) => wasteBy(battle, a, DAY, rolls(...dice));

describe('mummy rot', () => {
  const rotten = (monster: string, edition: RulesEdition, ...dice: Die[]): Met => {
    const at = met(edition, monster);
    does(at, 'Rotting Fist', HIT, ...dice);
    return at;
  };
  const older = (monster = 'mummy', save: Die = ONE): Met =>
    rotten(monster, '5.1', ...(monster === 'mummy' ? twice(5) : twice(9)), save);
  const twice = (count: number) => Array.from({ length: count }, () => [1, 6] as const);

  it.each(['mummy', 'mummy-lord'])(
    'is caught where the save after the blow is failed by the older rules (%s)',
    (id) => {
      expect([ills(older(id)), ills(older(id, TWENTY))]).toEqual([['curse'], []]);
    }
  );

  it.each([
    ['5.1', older],
    ['5.2.1', () => rotten('mummy', '5.2.1')],
    ['5.2.1', () => rotten('mummy-lord', '5.2.1')],
  ] as const)('has nothing give hit points back, and takes 3d6 of the most of them each day (%s)', (_, catching) => {
    const at = catching();
    expect(ills(at)).toEqual(['curse']);
    const { hp } = at.a;
    expect(heal(at.battle, at.a, 10, 'cure-wounds')).toEqual([{ is: 'unhealed', who: 'a', name: 'Rotting Fist' }]);
    expect(at.a.hp).toBe(hp);
    expect(wasteBy(at.battle, at.a, DAY - 1, rolls())).toEqual([]);
    const beats = wasteBy(at.battle, at.a, 1, rolls([1, 6], [2, 6], [3, 6]));
    expect(beats).toEqual([{ is: 'sapped', who: 'a', name: 'Rotting Fist', amount: 6, maxHp: 494 }]);
    aDayOn(at, [6, 6], [6, 6], [6, 6]);
    expect(at.a.maxHp).toBe(476);
  });

  it('kills the one it leaves with none, by the days there are gone by at once', () => {
    const at = met('5.1', 'mummy', { hp: 30 });
    does(at, 'Rotting Fist', HIT, ...twice(5), ONE);
    const beats = wasteBy(at.battle, at.a, 3 * DAY, rolls(...Array.from({ length: 9 }, () => [4, 6] as const)));
    expect(beats.filter(({ is }) => is === 'sapped')).toHaveLength(3);
    expect([at.a.dead, at.a.maxHp]).toEqual([true, 0]);
  });

  it('gives what it took back by the older rules as it is lifted, and not at a rest', () => {
    const at = older();
    aDayOn(at, [1, 6], [2, 6], [3, 6]);
    restLong(at.a, '5.1');
    expect(at.a.maxHp).toBe(494);
    expect(lifts(at, 'disease')).toEqual([]);
    expect(lifts(at, 'curse')).toEqual([{ is: 'boon', who: 'a', name: 'Rotting Fist', ails: 'curse', on: false }]);
    expect([at.a.maxHp, at.a.sapped, at.a.effects]).toEqual([500, undefined, []]);
  });

  it('keeps a long rest from giving it back by the newer rules, till one after it is lifted', () => {
    const at = rotten('mummy', '5.2.1');
    aDayOn(at, [1, 6], [2, 6], [3, 6]);
    at.a.used = { 'slot:1': 2 };
    const { hp } = at.a;
    expect(restLong(at.a, '5.2.1')).toBe(true);
    expect([at.a.maxHp, at.a.hp, at.a.used]).toEqual([494, hp, {}]);
    lifts(at, 'curse');
    expect(at.a.maxHp).toBe(494);
    restLong(at.a, '5.2.1');
    expect([at.a.maxHp, at.a.hp]).toEqual([500, 500]);
  });

  it('of a mummy lord has a long rest do nothing at all by the newer rules', () => {
    const at = rotten('mummy-lord', '5.2.1');
    at.a.used = { 'slot:1': 2 };
    expect([restLostBy(at.a, 'longRest'), restLostBy(at.a, 'shortRest')]).toEqual(['Rotting Fist', undefined]);
    expect([restLong(at.a, '5.2.1'), at.a.used]).toEqual([false, { 'slot:1': 2 }]);
  });

  it('is caught by one the blow brings down as well, and no second time by the same name', () => {
    const at = met('5.1', 'mummy', { hp: 6 });
    does(at, 'Rotting Fist', HIT, ...twice(5), ONE);
    expect([at.a.hp, ills(at)]).toEqual([0, ['curse']]);
    const twiceHit = older();
    const beats = does(twiceHit, 'Rotting Fist', HIT, ...twice(5), ONE);
    expect(ills(twiceHit)).toEqual(['curse']);
    expect(beats.some(({ is }) => is === 'save')).toBe(false);
  });

  it('has its days go on as they went, however often its like strikes again', () => {
    const at = rotten('mummy', '5.2.1');
    wasteBy(at.battle, at.a, DAY / 2, rolls());
    does(at, 'Rotting Fist', HIT);
    expect(ills(at)).toEqual(['curse']);
    expect(wasteBy(at.battle, at.a, DAY / 2, rolls([1, 6], [1, 6], [1, 6]))).not.toEqual([]);
    expect(at.a.maxHp).toBe(497);
  });

  it('has nothing healed by a short rest, nor hit dice spent on it', () => {
    const at = older();
    at.a.hp = 100;
    expect(restShort(at.a, rolls())?.faces ?? []).toEqual([]);
    expect([at.a.hp, at.a.used]).toEqual([100, {}]);
  });

  it('lasts on after the fight, and goes on by the days between fights', () => {
    const at = older();
    clearAfterFight([at.a]);
    expect(ills(at)).toEqual(['curse']);
    wearBetweenFights(at.battle, DAY / 2, rolls());
    expect(at.a.maxHp).toBe(500);
    wearBetweenFights(at.battle, DAY / 2, rolls([1, 6], [1, 6], [1, 6]));
    expect(at.a.maxHp).toBe(497);
  });

  it('counts the rounds of a fight into the day as well', () => {
    const at = older();
    wasteBy(at.battle, at.a, DAY - 1, rolls());
    endTurn(at.battle, at.a, rolls([1, 6], [1, 6], [1, 6]));
    expect(at.a.maxHp).toBe(497);
  });
});

describe('the disease of a bite', () => {
  const bitten = (monster: string, over = {}): Met => {
    const at = met('5.1', monster, over);
    does(at, 'Bite', HIT, ...(monster === 'otyugh' ? [[1, 8] as const, [1, 8] as const] : [[1, 6] as const]), ONE);
    return at;
  };

  it.each(['death-dog', 'otyugh'])('has one be poisoned till the disease is cured (%s)', (monster) => {
    const at = bitten(monster);
    expect([ills(at), under(at.a)]).toEqual([['disease'], ['poisoned']]);
    cure(at.battle, { id: 'x', conditions: undefined, lifts: ['curse'], endsOne: undefined }, at.a, rolls());
    expect(under(at.a)).toEqual(['poisoned']);
    lifts(at, 'disease');
    expect(at.a.effects).toEqual([]);
  });

  it.each(['death-dog', 'otyugh'])('asks no second save of one that has it, whatever it comes with (%s)', (monster) => {
    const at = bitten(monster);
    expect(does(at, 'Bite', HIT, [1, 8], [1, 8], ONE).some(({ is }) => is === 'save')).toBe(false);
    expect([ills(at), under(at.a)]).toEqual([['disease'], ['poisoned']]);
    const rot = { ails: 'disease', until: 'cured' } as const;
    at.a.effects = [{ name: 'Bite', from: 'foe', boon: {}, ...rot }];
    expect(isIllAlready(at.a, 'Bite', { gives: rot })).toBe(true);
    expect(isIllAlready(at.a, 'Bite', { gives: rot, damage: [{ dice: '1', type: 'poison' }] })).toBe(false);
  });

  it('is saved against once a day, taking 1d10 of the most hit points where that is failed', () => {
    const at = bitten('death-dog');
    const beats = aDayOn(at, ONE, [7, 10]);
    expect(beats.map(({ is }) => is)).toEqual(['save', 'sapped']);
    expect(at.a.maxHp).toBe(493);
    expect(aDayOn(at, TWENTY).map(({ is }) => is)).toEqual(['save']);
    expect([at.a.maxHp, ills(at)]).toEqual([493, ['disease']]);
    lifts(at, 'disease');
    expect(at.a.maxHp).toBe(500);
  });

  it('of an otyugh is over as such a save is made, what it took given back', () => {
    const at = bitten('otyugh');
    aDayOn(at, ONE, [7, 10]);
    expect(at.a.maxHp).toBe(493);
    aDayOn(at, TWENTY);
    expect([at.a.maxHp, at.a.effects]).toEqual([500, []]);
  });

  it('of an otyugh takes nothing more for the days there are left once it is over', () => {
    const at = bitten('otyugh');
    const beats = wasteBy(at.battle, at.a, 3 * DAY, rolls(TWENTY, ONE, [7, 10], ONE, [7, 10]));
    expect([beats.map(({ is }) => is), at.a.maxHp]).toEqual([['save', 'boon', 'condition'], 500]);
  });

  it('is no poison to save against, for one who holds out against poison the better', () => {
    const traits = [{ name: 'Dwarven Resilience', text: '', does: 'dwarvenResilience' as const }];
    const modeOf = (edition: '5.1' | '5.2.1') => {
      const at = met(edition, 'death-dog', { traits });
      const save = does(at, 'Bite', HIT, [1, edition === '5.1' ? 6 : 4], ONE).find((beat) => beat.is === 'save');
      return save?.is === 'save' && save.roll.mode;
    };
    expect([modeOf('5.1'), modeOf('5.2.1')]).toEqual(['plain', 'advantage']);
  });

  it('is nothing to one no disease takes', () => {
    const traits = [{ name: 'Divine Health', text: '', does: 'noDisease' as const }];
    expect(bitten('death-dog', { traits }).a.effects).toEqual([]);
    expect(bitten('death-dog', { conditionImmune: ['poisoned'] }).a.effects.map(({ ails }) => ails)).toEqual([
      'disease',
    ]);
  });
});

describe('the poison of a bite by the newer rules', () => {
  it('of a death dog keeps a long rest from giving the most hit points back, and is saved against once a day', () => {
    const at = met('5.2.1', 'death-dog');
    does(at, 'Bite', HIT, [1, 4], ONE);
    expect([ills(at), under(at.a)]).toEqual([[], ['poisoned']]);
    aDayOn(at, ONE, [7, 10]);
    restLong(at.a, '5.2.1');
    expect(at.a.maxHp).toBe(493);
    aDayOn(at, TWENTY);
    expect([at.a.maxHp, under(at.a)]).toEqual([493, []]);
    restLong(at.a, '5.2.1');
    expect(at.a.maxHp).toBe(500);
  });

  it('of a death dog is a poison to save against day by day too', () => {
    const traits = [{ name: 'Dwarven Resilience', text: '', does: 'dwarvenResilience' as const }];
    const at = met('5.2.1', 'death-dog', { traits });
    does(at, 'Bite', HIT, [1, 4], ONE, ONE);
    const [save] = aDayOn(at, ONE, TWENTY);
    expect(save).toMatchObject({ is: 'save', made: true, roll: { mode: 'advantage' } });
  });

  it('of a death dog is saved against with each further bite, and wastes one it is in already', () => {
    const at = met('5.2.1', 'death-dog');
    does(at, 'Bite', HIT, [1, 4], ONE);
    does(at, 'Bite', HIT, [1, 4], TWENTY);
    expect([at.a.maxHp, under(at.a)]).toEqual([500, ['poisoned']]);
    does(at, 'Bite', HIT, [1, 4], ONE, [7, 10]);
    expect([at.a.maxHp, under(at.a)]).toEqual([493, ['poisoned']]);
  });

  it('of an otyugh comes with the hit, and is saved against as a long rest is over', () => {
    const at = met('5.2.1', 'otyugh');
    does(at, 'Bite', HIT, [1, 8], [1, 8]);
    expect(under(at.a)).toEqual(['poisoned']);
    expect(aDayOn(at)).toEqual([]);
    wasteAtRest(at.battle, at.a, rolls(ONE, [7, 10]));
    restLong(at.a, '5.2.1');
    expect(at.a.maxHp).toBe(493);
    wasteAtRest(at.battle, at.a, rolls(TWENTY));
    expect([at.a.maxHp, under(at.a)]).toEqual([500, []]);
  });
});

describe('a curse that spoils the rest of the one it is on', () => {
  it.each([
    ['5.1', 'Claw'],
    ['5.2.1', 'Cursed Touch'],
  ] as const)('is any rest of one a rakshasa struck (%s)', (edition, name) => {
    const at = met(edition, 'rakshasa');
    does(at, name, HIT);
    at.a.used = { 'slot:1': 1 };
    const { hp } = at.a;
    expect([restShort(at.a, rolls()), restLong(at.a, edition), at.a.hp, at.a.used]).toEqual([
      null,
      false,
      hp,
      { 'slot:1': 1 },
    ]);
  });

  it('is a short one for a day of one an incubus touched, or till it dies', () => {
    const touched = (): Met => {
      const at = met('5.2.1', 'incubus');
      does(at, 'Restless Touch', HIT);
      return at;
    };
    const at = touched();
    expect([restLostBy(at.a, 'shortRest'), restLostBy(at.a, 'longRest')]).toEqual(['Restless Touch', undefined]);
    wearBetweenFights(at.battle, DAY - 1, rolls());
    expect(ills(at)).toEqual(['curse']);
    wearBetweenFights(at.battle, 1, rolls());
    expect(ills(at)).toEqual([]);
    const other = touched();
    hurt(other.battle, other.foe, [{ type: 'force', amount: 999 }], { name: 'x' }, rolls());
    expect(ills(other)).toEqual([]);
  });
});

describe('the disease an aboleth gives by the older rules', () => {
  const touched = (): Met => {
    const at = met('5.1', 'aboleth');
    does(at, 'Tentacle', HIT, [1, 6], [1, 6], ONE);
    return at;
  };

  it('does nothing for a minute, in which any magic that cures disease ends it', () => {
    const at = touched();
    expect([ills(at), heal(at.battle, at.a, 5, 'cure-wounds')[0]]).toEqual([
      ['disease'],
      expect.objectContaining({ is: 'heal', amount: 5 }),
    ]);
    lifts(at, 'disease', 2);
    expect(ills(at)).toEqual([]);
  });

  it('then has one regain no hit points, and is cured by a spell of the sixth level at least', () => {
    const at = touched();
    clearAfterFight([at.a]);
    wearBetweenFights(at.battle, 10, rolls());
    expect(ills(at)).toEqual(['disease']);
    expect(heal(at.battle, at.a, 5, 'cure-wounds')).toEqual([{ is: 'unhealed', who: 'a', name: 'Tentacle' }]);
    lifts(at, 'disease', 5);
    expect(ills(at)).toEqual(['disease']);
    lifts(at, 'disease', 6);
    expect(ills(at)).toEqual([]);
  });
});

describe('the curse of a lycanthrope', () => {
  const bitten = (over = {}, ...more: Die[]): Met => {
    const at = met('5.2.1', 'werewolf', over);
    does(at, 'Bite', HIT, [1, 8], [1, 8], ...more);
    return at;
  };
  const felled = (at: Met): Met => {
    const from = { name: 'x', by: 'foe' };
    hurt(at.battle, at.a, [{ type: 'force', amount: 2000 }], from, rolls());
    return at;
  };

  it.each([
    ['werebear', 'Bite'],
    ['wereboar', 'Tusks'],
    ['wererat', 'Bite'],
    ['weretiger', 'Bite'],
    ['werewolf', 'Bite'],
  ])('lies on a humanoid that fails the save, and only marks it by the older rules (%s)', (id, name) => {
    const curses = (type: 'humanoid' | 'beast') => {
      const at = met('5.1', id, { type });
      const dice = { werebear: [10, 10], wereboar: [6, 6], wererat: [4], weretiger: [10], werewolf: [8] }[id]!;
      does(at, name, HIT, ...dice.map((sides) => [1, sides] as const), ONE);
      return at;
    };
    expect([ills(curses('humanoid')), ills(curses('beast'))]).toEqual([['curse'], []]);
    const { a } = felled(curses('humanoid'));
    expect([a.dead, a.form]).toEqual([true, undefined]);
  });

  it('has one that would drop become such a creature with 10 hit points, on the side of the foes', () => {
    const at = bitten({}, ONE);
    expect(ills(at)).toEqual(['curse']);
    const from = { name: 'x', by: 'foe' };
    const beats = hurt(at.battle, at.a, [{ type: 'force', amount: 2000 }], from, rolls());
    expect(beats.slice(1)).toEqual([
      { is: 'shape', who: 'a', name: 'Bite', into: 'werewolf', by: 'foe', called: 'Werewolf' },
      { is: 'heal', who: 'a', name: 'Bite', amount: 10, hp: 10 },
      { is: 'changes', who: 'a', into: 'hybrid', span: 2, quiet: true },
      { is: 'sway', who: 'a', by: 'foe', on: true, turned: true },
    ]);
    expect([at.a.creature.id, at.a.hp, at.a.side, at.a.home, at.a.dead]).toEqual([
      'werewolf',
      10,
      'foes',
      'party',
      undefined,
    ]);
  });

  it('keeps it on the side of the foes whatever becomes of what cursed it, there or not in a fight later on', () => {
    const at = felled(bitten({}, ONE));
    die(at.battle, at.foe, rolls());
    beginTurn(at.battle, at.a, rolls());
    expect([at.a.side, at.a.home, at.a.effects[0].sways]).toEqual(['foes', 'party', true]);
    at.a.effects[0].from = 'one of another fight';
    beginTurn(at.battle, at.a, rolls());
    expect([at.a.side, at.a.home]).toEqual(['foes', 'party']);
  });

  it('has it fall like anybody else as it drops once more, and be itself again once the curse is lifted', () => {
    const at = felled(bitten({ hp: 40 }, ONE));
    hurt(at.battle, at.a, [{ type: 'force', amount: 12 }], { name: 'x', by: 'friend' }, rolls());
    expect([at.a.hp, at.a.dead, hasCondition(at.a, 'unconscious')]).toEqual([0, undefined, true]);
    const beats = lifts(at, 'curse');
    expect(beats).toContainEqual({ is: 'sway', who: 'a', by: 'foe', on: false, turned: true });
    expect([at.a.creature.id, at.a.side, at.a.home, at.a.form]).toEqual(['dummy', 'party', undefined, undefined]);
  });

  it('leaves it with no more hit points than it can have as it is itself again', () => {
    const weak = met('5.2.1', 'werewolf', { hp: 7 });
    does(weak, 'Bite', HIT, [1, 8], [1, 8], ONE);
    felled(weak);
    expect(weak.a.hp).toBe(10);
    lifts(weak, 'curse');
    expect(weak.a.hp).toBe(7);
  });

  it('leaves one of the foes on the side it is of', () => {
    const at = bitten({}, ONE);
    at.a.side = 'foes';
    felled(at);
    expect([at.a.creature.id, at.a.side, at.a.home]).toEqual(['werewolf', 'foes', undefined]);
    expect(at.a.effects.some(({ sways }) => sways)).toBe(false);
  });

  it('keeps no fight going by those it turned alone', () => {
    const at = felled(bitten({}, ONE));
    at.foe.dead = true;
    expect(winnerOf(at.battle)).toBe('party');
    clearAfterFight([at.a]);
    expect([at.a.side, at.a.creature.id]).toEqual(['foes', 'werewolf']);
  });

  it('is asked no more of one that made the save, the bite striking it as before, till a day is over', () => {
    const at = bitten({}, TWENTY);
    const again = (): string[] => does(at, 'Bite', HIT, [1, 8], [1, 8], TWENTY).map(({ is }) => is);
    expect(again()).toEqual(expect.arrayContaining(['attack', 'hurt']));
    expect(again()).not.toContain('save');
    restLong(at.a, '5.2.1');
    bideInured(at.a, 24 * 600 - 1);
    expect(again()).not.toContain('save');
    bideInured(at.a, 1);
    expect(again()).toContain('save');
  });
});
