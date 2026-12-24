import { checkOddsOf } from '@axe/domain/rules5e/ability-checks';
import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import { seeToAfter } from '@axe/domain/rules5e/aftermath';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { rangeOfBlow, rollDeathSave, saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { takeStep } from '@axe/domain/rules5e/choose';
import { conditionsOf, dropEffects, dropFought, isCharmedBy, stopHolding } from '@axe/domain/rules5e/conditions';
import { bring, FALLEN, grant, hurt } from '@axe/domain/rules5e/harm';
import { isCooling } from '@axe/domain/rules5e/raging';
import type {
  AttackAction,
  BoonGiven,
  ConditionGiven,
  ConditionName,
  CreatureAction,
  RulesEdition,
} from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

interface Rager {
  battle: Battle;
  a: Fighter;
  foe: Fighter;
}

/** A barbarian of a level with a foe beside it, in its first turn. */
function barbarian(edition: RulesEdition, level = 5): Rager {
  const battle = battleOf(
    [
      ['a', adventurerOf('barbarian', level, edition), 5, 5],
      ['foe', dummy({ hp: 500 }), 6, 5],
    ],
    { edition }
  );
  const [a, foe] = [fighterIn(battle, 'a'), fighterIn(battle, 'foe')];
  beginTurn(battle, a, rolls());
  return { battle, a, foe };
}

/** Whether a fighter could do something by a name with its action, or its bonus action, as things are. */
const offers = ({ battle, a }: Rager, name: string): boolean =>
  (['action', 'bonus'] as const).some((as) => usesOf(battle, a, as).some(({ action }) => action.name === name));

function does({ battle, a, foe }: Rager, as: 'action' | 'bonus', name: string, ...dice: [number, number][]): Beat[] {
  const use = usesOf(battle, a, as).find(({ action }) => action.name === name);
  if (!use) throw new Error(`no ${name}`);
  return perform(
    battle,
    a,
    use,
    { targets: [['attack', 'save'].includes(use.action.kind) ? foe.id : a.id] },
    rolls(...dice)
  );
}

/** The end of the turn of the barbarian, that of its foe, and the beginning of its next. */
function goRound({ battle, a, foe }: Rager, meanwhile: () => void = () => {}): Beat[] {
  const beats = endTurn(battle, a, rolls());
  beginTurn(battle, foe, rolls());
  meanwhile();
  return [...beats, ...endTurn(battle, foe, rolls()), ...beginTurn(battle, a, rolls())];
}

/** Has the barbarian ask a save of its foe by an action, whatever it has done already. */
function roars(at: Rager): void {
  const roar: CreatureAction = { kind: 'save', name: 'Roar', text: '', save: 'wis', dc: 12, range: 30, fail: {} };
  at.a.creature = { ...at.a.creature, actions: [...(at.a.creature.actions ?? []), roar] };
  at.a.spent = { ...at.a.spent, action: undefined, pending: undefined };
  does(at, 'action', 'Roar');
}

/** Has the barbarian strike the one beside it as one of its own side. */
function strikesFriend(at: Rager): void {
  at.foe.side = 'party';
  at.a.spent = { ...at.a.spent, action: undefined, pending: undefined };
  strikes(at);
  at.foe.side = 'foes';
}

const rages = ({ a }: Rager): string[] => a.effects.flatMap(({ name, boon }) => (boon?.rage ? [name] : []));
const strikes = (at: Rager): Beat[] => does(at, 'action', 'Greataxe', [2, 20], [2, 20]);
const under = ({ a }: Rager, condition: ConditionName): boolean => a.effects.some((one) => one.condition === condition);

describe('a rage by the older rules', () => {
  const raging = (level?: number): Rager => {
    const at = barbarian('5.1', level);
    does(at, 'bonus', 'Rage');
    return at;
  };

  it('ends as the turn it began in does where nobody has been attacked', () => {
    const at = raging();
    endTurn(at.battle, at.a, rolls());
    expect(rages(at)).toEqual([]);
  });

  it('goes on past a turn with an attack on a foe in it, hit or not, though made before the rage', () => {
    const at = barbarian('5.1');
    expect(strikes(at)).toContainEqual(expect.objectContaining({ is: 'attack', hit: false }));
    does(at, 'bonus', 'Rage');
    goRound(at);
    expect(rages(at)).toEqual(['Rage']);
    goRound(at);
    expect(rages(at)).toEqual([]);
  });

  it('goes on past a turn since which it has taken damage, but not for what does it none', () => {
    const harm = (amount: number, type: 'fire' | 'slashing') => (): string[] => {
      const at = raging();
      strikes(at);
      goRound(at, () => hurt(at.battle, at.a, [{ type, amount }], { name: 'x', by: 'foe' }, rolls()));
      goRound(at);
      return rages(at);
    };
    expect(harm(4, 'fire')()).toEqual(['Rage']);
    expect(harm(1, 'slashing')()).toEqual([]);
  });

  it('goes on past a turn since which it struck in the turn of another', () => {
    const at = raging();
    strikes(at);
    goRound(at, () => {
      at.a.spent = { ...at.a.spent, action: undefined, pending: undefined };
      strikes(at);
    });
    goRound(at);
    expect(rages(at)).toEqual(['Rage']);
  });

  it('goes on by no save it asks, no blow at one of its own, and no hit points lost without harm', () => {
    const goesOnBy = (meanwhile: (at: Rager) => void): boolean => {
      const at = raging();
      strikes(at);
      goRound(at, () => meanwhile(at));
      goRound(at);
      return rages(at).length > 0;
    };
    const from = { name: 'x', by: 'foe' };
    const harm = [{ type: 'fire' as const, amount: 4 }];
    expect(goesOnBy(({ battle, a }) => hurt(battle, a, harm, from, rolls()))).toBe(true);
    expect(goesOnBy(({ battle, a }) => hurt(battle, a, harm, { ...from, loss: true }, rolls()))).toBe(false);
    expect(goesOnBy(roars)).toBe(false);
    expect(goesOnBy(strikesFriend)).toBe(false);
  });

  it('goes on while it is stunned, and ends as it is knocked unconscious', () => {
    const at = raging();
    bring(at.battle, at.a, { is: 'stunned' }, { name: 'x', by: 'foe' });
    expect(rages(at)).toEqual(['Rage']);
    bring(at.battle, at.a, { is: 'unconscious' }, { name: 'x', by: 'foe' });
    expect(rages(at)).toEqual([]);
  });

  it('ends as it drops, and as it says so with a bonus action, which it may do in a rage alone', () => {
    const dropped = raging();
    dropped.a.used['Relentless Endurance'] = 1;
    hurt(dropped.battle, dropped.a, [{ type: 'fire', amount: dropped.a.hp }], { name: 'x', by: 'foe' }, rolls());
    expect(dropped.a.effects.map(({ name }) => name)).toEqual([FALLEN, 'prone']);
    const at = barbarian('5.1');
    bring(at.battle, at.a, { is: 'poisoned' }, { name: 'x', by: 'foe' });
    expect(offers(at, 'End Rage')).toBe(false);
    does(at, 'bonus', 'Rage');
    at.a.spent.bonus = undefined;
    expect([offers(at, 'End Rage'), offers(at, 'Rage'), offers(at, 'Frenzy')]).toEqual([true, false, false]);
    expect(does(at, 'bonus', 'End Rage')).toEqual([
      { is: 'use', who: 'a', name: 'End Rage', as: 'bonus', targets: [] },
      { is: 'boon', who: 'a', name: 'Rage', on: false },
    ]);
    expect([rages(at), at.a.spent.bonus]).toEqual([[], true]);
  });

  it('ends by itself no more from level 15 on', () => {
    const at = raging(15);
    for (let turn = 0; turn < 9; turn++) goRound(at);
    expect(rages(at)).toEqual(['Rage']);
    goRound(at);
    goRound(at);
    expect(rages(at)).toEqual([]);
  });
});

describe('a rage by the newer rules', () => {
  const raging = (level?: number): Rager => {
    const at = barbarian('5.2.1', level);
    does(at, 'bonus', 'Rage');
    return at;
  };

  it('lasts till the end of the next turn, and on past that with an attack on a foe in it', () => {
    const at = raging();
    goRound(at);
    expect([rages(at), isCooling(at.a)]).toEqual([['Rage'], true]);
    strikes(at);
    expect(isCooling(at.a)).toBe(false);
    goRound(at);
    expect(rages(at)).toEqual(['Rage']);
    goRound(at);
    expect(rages(at)).toEqual([]);
  });

  it('goes on by nothing done or suffered in the turn of another', () => {
    const at = raging();
    goRound(at, () => {
      hurt(at.battle, at.a, [{ type: 'fire', amount: 4 }], { name: 'x', by: 'foe' }, rolls());
      at.a.spent = { ...at.a.spent, action: undefined, pending: undefined };
      strikes(at);
    });
    expect(isCooling(at.a)).toBe(true);
  });

  it('goes on past a turn with a save asked of a foe in it, and not with harm taken or a blow at one of its own', () => {
    const coolsAfter = (inTurn: (at: Rager) => void): boolean => {
      const at = raging();
      goRound(at);
      inTurn(at);
      return isCooling(at.a);
    };
    expect(coolsAfter(roars)).toBe(false);
    expect(coolsAfter(strikesFriend)).toBe(true);
    expect(
      coolsAfter(({ battle, a }) => hurt(battle, a, [{ type: 'fire', amount: 4 }], { name: 'x', by: 'foe' }, rolls()))
    ).toBe(true);
  });

  it('goes on past a turn with a bonus action spent on it, there to spend where it would end alone', () => {
    const at = barbarian('5.2.1');
    expect(offers(at, 'Extend Rage')).toBe(false);
    does(at, 'bonus', 'Rage');
    at.a.spent.bonus = undefined;
    expect(offers(at, 'Extend Rage')).toBe(false);
    goRound(at);
    expect(offers(at, 'Extend Rage')).toBe(true);
    expect(does(at, 'bonus', 'Extend Rage')).toEqual([
      { is: 'use', who: 'a', name: 'Extend Rage', as: 'bonus', targets: [] },
    ]);
    goRound(at);
    expect(rages(at)).toEqual(['Rage']);
    strikes(at);
    expect(offers(at, 'Extend Rage')).toBe(false);
  });

  it('ends as it is incapacitated, and from level 15 on as it is unconscious alone', () => {
    const stunned = (level: number): string[] => {
      const at = raging(level);
      bring(at.battle, at.a, { is: 'stunned' }, { name: 'x', by: 'foe' });
      return rages(at);
    };
    expect([stunned(14), stunned(15)]).toEqual([[], ['Rage']]);
    const at = raging(15);
    goRound(at);
    goRound(at);
    expect(rages(at)).toEqual(['Rage']);
    bring(at.battle, at.a, { is: 'unconscious' }, { name: 'x', by: 'foe' });
    expect(rages(at)).toEqual([]);
  });
});

describe('the strength of a rage', () => {
  const VS = { name: 'x', by: 'foe' };

  it('is an advantage on the checks and the saves of strength alone', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const at = barbarian(edition, 1);
      const modes = (): string[] => [
        checkOddsOf(at.battle, at.a, { ability: 'str' }).mode,
        checkOddsOf(at.battle, at.a, { ability: 'con' }).mode,
        saveOddsOf(at.battle, at.a, 'str', VS).mode,
        saveOddsOf(at.battle, at.a, 'con', VS).mode,
      ];
      expect(modes()).toEqual(['plain', 'plain', 'plain', 'plain']);
      does(at, 'bonus', 'Rage');
      expect(modes()).toEqual(['advantage', 'plain', 'advantage', 'plain']);
    }
  });

  it('is no help to a death save, as what is better at every save is', () => {
    const at = barbarian('5.2.1');
    const thrown = (boon: BoonGiven): string => {
      grant(at.battle, at.a, boon, { name: 'x', by: 'a' }, rolls());
      return rollDeathSave(at.battle, at.a, rolls()).roll.mode;
    };
    expect([thrown({ savesWell: ['str'] }), thrown({ savesWell: true })]).toEqual(['plain', 'advantage']);
  });
});

describe('one that chooses for itself', () => {
  /** What it does till its turn is over, by the names of what it uses and strikes with. */
  const turnOf = ({ battle, a }: Rager): string[] => {
    const beats: Beat[] = [];
    for (let step = takeStep(battle, a, rolls()); step; step = takeStep(battle, a, rolls())) beats.push(...step);
    return beats.flatMap((beat) => (beat.is === 'use' || beat.is === 'attack' ? [beat.name] : []));
  };
  /** The foe so many cells off, and nothing to throw at it. */
  const away = (at: Rager, cells: number): Rager => {
    const { creature } = at.a;
    at.a.creature = {
      ...creature,
      arms: undefined,
      actions: creature.actions?.filter(({ name }) => !['Handaxe', 'Javelin', 'Spear'].includes(name)),
    };
    at.foe.at = at.a.at + cells;
    return at;
  };

  it('rages by the older rules where it comes to a foe in its turn, or has fought since its last, and not else', () => {
    expect(turnOf(barbarian('5.1', 1))).toContain('Rage');
    expect(turnOf(away(barbarian('5.1', 1), 7))).toContain('Rage');
    expect(turnOf(away(barbarian('5.1', 1), 8))).not.toContain('Rage');
    const hurtBefore = away(barbarian('5.1', 1), 8);
    hurtBefore.a.fought = true;
    expect(turnOf(hurtBefore)).toContain('Rage');
    expect(turnOf(away(barbarian('5.2.1', 1), 12))).toContain('Rage');
  });

  it('goes into a frenzy with a hard fight before it', () => {
    expect(turnOf(barbarian('5.1'))).toContain('Frenzy');
  });

  it('goes into a mere rage with an easy fight before it', () => {
    const easy = barbarian('5.1');
    easy.foe.hp = easy.a.hp - 1;
    expect(turnOf(easy)).toContain('Rage');
  });

  it('goes into a mere rage while it is exhausted', () => {
    const tired = barbarian('5.1');
    bring(tired.battle, tired.a, { is: 'exhaustion' }, { name: 'x', by: 'foe' });
    expect(turnOf(tired)).toContain('Rage');
  });

  it('spends its bonus action on its rage by the newer rules where it has not fought, and not on a dash', () => {
    const at = away(barbarian('5.2.1'), 12);
    does(at, 'bonus', 'Rage');
    goRound(at);
    at.foe.at = at.a.at + 14;
    expect(turnOf(at)).toEqual(['Dash', 'Extend Rage']);
    const near = barbarian('5.2.1');
    does(near, 'bonus', 'Rage');
    goRound(near);
    expect(turnOf(near)).not.toContain('Extend Rage');
  });

  it('never ends its own rage', () => {
    const at = barbarian('5.1');
    does(at, 'bonus', 'Rage');
    goRound({ ...at, battle: at.battle }, () => (at.a.fought = true));
    expect(turnOf(at)).not.toContain('End Rage');
  });
});

describe('a frenzy', () => {
  const frenzied = (level = 5): Rager => {
    const at = barbarian('5.1', level);
    does(at, 'bonus', 'Frenzy');
    return at;
  };

  it('is a use of the rage, from level 3 on', () => {
    expect([offers(barbarian('5.1', 2), 'Frenzy'), offers(barbarian('5.1', 3), 'Frenzy')]).toEqual([false, true]);
    expect(offers(barbarian('5.2.1'), 'Frenzy')).toBe(false);
    const at = frenzied();
    expect(at.a.used).toEqual({ Rage: 1 });
    expect(rages(at)).toEqual(['Frenzy']);
  });

  it('gives a blow from near as a bonus action on each turn after that it began in, and not a throw', () => {
    const at = frenzied();
    at.a.spent.bonus = undefined;
    const blows = (): AttackAction[] =>
      usesOf(at.battle, at.a, 'bonus').flatMap(({ action }) => (action.kind === 'attack' ? [action] : []));
    expect(blows()).toEqual([]);
    strikes(at);
    goRound(at);
    expect(blows().map(({ name }) => name)).toEqual(['Greataxe', 'Handaxe', 'Javelin']);
    const reached = (feet: number): boolean[] => blows().map((one) => rangeOfBlow(one, feet) !== null);
    expect([reached(5), reached(10)]).toEqual([
      [true, true, true],
      [false, false, false],
    ]);
    expect(does(at, 'bonus', 'Greataxe', [15, 20], [15, 20])).toContainEqual(
      expect.objectContaining({ is: 'attack', name: 'Greataxe', hit: true })
    );
    expect(blows()).toEqual([]);
  });

  it('leaves it a level more exhausted as it ends, however it does', () => {
    const at = frenzied();
    const ended = endTurn(at.battle, at.a, rolls());
    expect(ended).toContainEqual({ is: 'boon', who: 'a', name: 'Frenzy', on: false });
    expect(ended).toContainEqual({
      is: 'condition',
      who: 'a',
      name: 'Frenzy',
      condition: 'exhaustion',
      on: true,
      level: 1,
    });
    expect(exhaustionOf(at.a)).toBe(1);
    const dropped = frenzied();
    dropped.a.used['Relentless Endurance'] = 1;
    hurt(dropped.battle, dropped.a, [{ type: 'fire', amount: dropped.a.hp }], { name: 'x', by: 'foe' }, rolls());
    expect(exhaustionOf(dropped.a)).toBe(1);
    const plain = barbarian('5.1');
    does(plain, 'bonus', 'Rage');
    endTurn(plain.battle, plain.a, rolls());
    expect(exhaustionOf(plain.a)).toBe(0);
  });

  it('has what that level brings with it borne as the turn ends: half its hit points, or its death', () => {
    const worn = (levels: number): Rager => {
      const at = frenzied();
      for (let one = 0; one < levels; one++) bring(at.battle, at.a, { is: 'exhaustion' }, { name: 'x', by: 'foe' });
      at.a.effects.forEach((one) => (one.fresh = undefined));
      endTurn(at.battle, at.a, rolls());
      return at;
    };
    const whole = barbarian('5.1').a.maxHp;
    expect(worn(2).a.maxHp).toBe(whole);
    expect(worn(3).a.maxHp).toBe(Math.floor(whole / 2));
    expect([worn(4).a.dead, worn(5).a.dead]).toEqual([undefined, true]);
  });

  it('has that borne as time goes by after a fight broken off, which ends it too', () => {
    const at = frenzied();
    const whole = at.a.maxHp;
    for (let one = 0; one < 3; one++)
      bring(at.battle, at.a, { is: 'exhaustion', until: 'longRest' }, { name: 'x', by: 'foe' });
    dropFought(at.a);
    expect([rages(at), exhaustionOf(at.a), at.a.maxHp]).toEqual([[], 4, whole]);
    wearBetweenFights(at.battle, 1, rolls());
    expect(at.a.maxHp).toBe(Math.floor(whole / 2));
  });

  it('has that borne, and told of, as those who won see to themselves', () => {
    const at = frenzied();
    const whole = at.a.maxHp;
    for (let one = 0; one < 3; one++)
      bring(at.battle, at.a, { is: 'exhaustion', until: 'longRest' }, { name: 'x', by: 'foe' });
    at.foe.dead = true;
    const { beats } = seeToAfter(at.battle, rolls());
    expect(at.a.maxHp).toBe(Math.floor(whole / 2));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'sapped', who: 'a', maxHp: at.a.maxHp }));
  });

  it('ends with the fight, and is told of then', () => {
    const at = frenzied();
    at.foe.dead = true;
    const { beats, rounds } = seeToAfter(at.battle, rolls());
    expect(beats.map(({ is }) => is)).toEqual(['boon', 'condition']);
    expect([rounds, exhaustionOf(at.a), rages(at)]).toEqual([0, 1, []]);
    const lasting = frenzied(15);
    lasting.foe.dead = true;
    expect(seeToAfter(lasting.battle, rolls()).beats).toEqual([]);
    expect(rages(lasting)).toEqual(['Frenzy']);
  });
});

describe('what is laid aside', () => {
  const FROM = { name: 'song', by: 'foe' };
  const FURY: BoonGiven = { proofAgainst: ['charmed'], suspends: true };

  /** Two by one another, where `a` is under a song of the foe and then what lays it aside. */
  const aside = (given: Partial<ConditionGiven> = {}, from: object = {}): Rager => {
    const battle = battleOf([
      ['a', dummy(), 5, 5],
      ['foe', dummy({ hp: 500 }), 6, 5],
    ]);
    const [a, foe] = [fighterIn(battle, 'a'), fighterIn(battle, 'foe')];
    beginTurn(battle, foe, rolls());
    bring(battle, a, { is: 'charmed', until: 'minute', ...given }, { ...FROM, ...from });
    bring(battle, a, { is: 'incapacitated', while: 'charmed' }, { ...FROM, ...from });
    grant(battle, a, FURY, { name: 'calm', by: 'a', turns: 600 }, rolls());
    return { battle, a, foe };
  };
  const calmed = ({ a }: Rager): Beat[] => dropEffects(a, ({ name }) => name === 'calm');

  it('is what brought the condition and what lies on one under it, told of as gone and as back', () => {
    const at = aside();
    expect([conditionsOf(at.a), at.a.suspended?.length]).toEqual([[], 2]);
    expect(calmed(at)).toEqual([
      { is: 'boon', who: 'a', name: 'calm', on: false },
      { is: 'condition', who: 'a', name: 'song', condition: 'charmed', on: true },
      { is: 'condition', who: 'a', name: 'song', condition: 'incapacitated', on: true },
    ]);
    expect([conditionsOf(at.a), at.a.suspended]).toEqual([['charmed', 'incapacitated'], undefined]);
  });

  it('is told of but once as it is back where two things brought it', () => {
    const at = aside();
    bring(at.battle, at.a, { is: 'charmed', until: 'minute' }, { name: 'gaze', by: 'foe' });
    dropEffects(at.a, ({ name }) => name === 'calm');
    bring(at.battle, at.a, { is: 'charmed', until: 'minute' }, { name: 'gaze', by: 'foe' });
    grant(at.battle, at.a, FURY, { name: 'calm', by: 'a', turns: 600 }, rolls());
    const back = calmed(at).filter((beat) => beat.is === 'condition' && beat.condition === 'charmed');
    expect(back).toEqual([{ is: 'condition', who: 'a', name: 'song', condition: 'charmed', on: true }]);
  });

  it('has its time go by, and is over with it', () => {
    const at = aside();
    for (let turn = 0; turn < 10; turn++) endTurn(at.battle, at.foe, rolls());
    expect(at.a.suspended?.map(({ turns }) => turns)).toEqual([1, undefined]);
    endTurn(at.battle, at.foe, rolls());
    expect(at.a.suspended).toBeUndefined();
    calmed(at);
    expect(conditionsOf(at.a)).toEqual([]);
    const later = aside();
    wearBetweenFights(later.battle, 10, rolls());
    expect(later.a.suspended).toBeUndefined();
  });

  it('is over as whoever holds it lets go, who holds it for as long as it is laid aside', () => {
    const at = aside({ until: 'spell' }, { held: true, turns: 600 });
    at.foe.holding = 'song';
    endTurn(at.battle, at.foe, rolls());
    expect(at.foe.holding).toBe('song');
    stopHolding(at.battle, at.foe);
    expect(at.a.suspended).toBeUndefined();
  });

  it('is back only as nothing else keeps it off', () => {
    const at = aside();
    grant(at.battle, at.a, { proofAgainst: ['charmed'] }, { name: 'blank', by: 'a', turns: 600 }, rolls());
    calmed(at);
    expect([conditionsOf(at.a), at.a.suspended?.length]).toEqual([[], 2]);
    dropEffects(at.a, ({ name }) => name === 'blank');
    expect(conditionsOf(at.a)).toEqual(['charmed', 'incapacitated']);
  });

  it('gives one back to its own side, and to that of whoever led it again', () => {
    const at = aside({ sways: true });
    expect([at.a.side, at.a.home]).toEqual(['party', undefined]);
    at.a.effects.forEach((one) => one.name === 'calm' && Object.assign(one, { turns: 1, fresh: undefined }));
    const beats = endTurn(at.battle, at.a, rolls());
    expect([at.a.side, at.a.home]).toEqual(['foes', 'party']);
    expect(beats).toContainEqual({ is: 'sway', who: 'a', by: 'foe', on: true });
  });

  it('has one inured to it only once it is over', () => {
    const at = aside({}, { inures: ['foe'] });
    expect(at.a.inured).toBeUndefined();
    wearBetweenFights(at.battle, 10, rolls());
    expect(at.a.inured).toEqual([{ name: 'song', by: 'foe' }]);
  });
});

describe('a mind lost in rage', () => {
  const afraid = (edition: RulesEdition, level = 6): Rager => {
    const at = barbarian(edition, level);
    bring(at.battle, at.a, { is: 'charmed', until: 'minute' }, { name: 'song', by: 'foe' });
    does(at, 'bonus', 'Rage');
    return at;
  };

  it('is charmed and frightened no more, from level 6 on', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      expect(under(afraid(edition), 'charmed')).toBe(false);
      expect(under(afraid(edition, 5), 'charmed')).toBe(true);
      const at = afraid(edition);
      expect(bring(at.battle, at.a, { is: 'frightened' }, { name: 'x', by: 'foe' })).toEqual([]);
    }
  });

  it('has what it was under back as the rage ends by the older rules, and never by the newer', () => {
    const older = afraid('5.1');
    expect(isCharmedBy(older.battle, older.a, older.foe)).toBe(false);
    older.a.spent.bonus = undefined;
    expect(does(older, 'bonus', 'End Rage')).toContainEqual({
      is: 'condition',
      who: 'a',
      name: 'song',
      condition: 'charmed',
      on: true,
    });
    expect([isCharmedBy(older.battle, older.a, older.foe), older.a.suspended]).toEqual([true, undefined]);
    const newer = afraid('5.2.1');
    goRound(newer);
    endTurn(newer.battle, newer.a, rolls());
    expect([rages(newer), under(newer, 'charmed')]).toEqual([[], false]);
  });
});
