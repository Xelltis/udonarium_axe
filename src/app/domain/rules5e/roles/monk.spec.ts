import { usesOf } from '@axe/domain/rules5e/uses';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { FLURRY_STRIKE } from '@axe/domain/rules5e/after-hit-spells';
import { type Beat, freshTurn, hasCondition } from '@axe/domain/rules5e/battle';
import { saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { strike } from '@axe/domain/rules5e/blows';
import { isDodging } from '@axe/domain/rules5e/dodging';
import { hurt, inflict } from '@axe/domain/rules5e/harm';
import { renewAtInitiative } from '@axe/domain/rules5e/initiative-renewal';
import { restLong, restShort } from '@axe/domain/rules5e/resting';
import type { AttackAction, DamageKind, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { askedBy, type Faced, facing, handDoes, heroOf, offered } from '@axe/testing/rules5e-adventurers';
import { rolls } from '@axe/testing/rules5e-fights';

const KI = 'Ki';
const CLUB: AttackAction = { kind: 'attack', name: 'Club', text: '', to: 'melee', bonus: 5, reach: 5, hit: {} };

/** A monk of a level as its turn has begun, a foe and a friend beside it. */
function monk(edition: RulesEdition, level: number): Faced {
  const at = facing(heroOf('monk', level, edition), edition);
  beginTurn(at.battle, at.me, rolls());
  return at;
}

const isOffered = ({ battle, me }: Faced, name: string): boolean =>
  offered(battle, me, name).some(({ isReady }) => isReady);

const lay = ({ battle, me, foe }: Faced, name: string, is: 'charmed' | 'frightened' | 'poisoned'): Beat[] =>
  inflict(battle, foe, me, { conditions: [{ is }] }, { name, by: foe.id }, {}, rolls());

function takes({ battle, me, foe }: Faced, type: DamageKind): number {
  const before = me.hp;
  hurt(battle, me, [{ type, amount: 20 }], { by: foe.id, name: 'Harm' }, rolls());
  return before - me.hp;
}

describe('the ki a monk has back as it rolls for who acts first', () => {
  it('is all of it once a day by Uncanny Metabolism, with its level and a roll of its die in hit points', () => {
    const at = monk('5.2.1', 5);
    at.me.used[KI] = 4;
    at.me.hp = 10;
    renewAtInitiative(at.battle, at.me, rolls([6, 8]));
    expect([at.me.used[KI] ?? 0, at.me.hp]).toEqual([0, 21]);
    at.me.used[KI] = 4;
    renewAtInitiative(at.battle, at.me, rolls([6, 8]));
    expect(at.me.used[KI]).toBe(4);
  });

  it('is up to four points at level 15 where Uncanny Metabolism gives it none', () => {
    const at = monk('5.2.1', 15);
    at.me.used = { [KI]: 13, 'Uncanny Metabolism': 1 };
    renewAtInitiative(at.battle, at.me, rolls());
    expect(at.me.used[KI]).toBe(11);
  });

  it('is four points at level 20 by the older rules, and only with none left', () => {
    const at = monk('5.1', 20);
    at.me.used[KI] = 19;
    renewAtInitiative(at.battle, at.me, rolls());
    expect(at.me.used[KI]).toBe(19);
    at.me.used[KI] = 20;
    renewAtInitiative(at.battle, at.me, rolls());
    expect(at.me.used[KI]).toBe(16);
  });
});

describe('Self-Restoration', () => {
  it('ends one condition as each turn of the monk ends', () => {
    const at = monk('5.2.1', 10);
    lay(at, 'Dread', 'frightened');
    lay(at, 'Venom', 'poisoned');
    endTurn(at.battle, at.me, rolls());
    expect([hasCondition(at.me, 'frightened'), hasCondition(at.me, 'poisoned')]).toEqual([false, true]);
    endTurn(at.battle, at.me, rolls());
    expect(hasCondition(at.me, 'poisoned')).toBe(false);
  });

  it('asks which, where there are several', () => {
    const at = monk('5.2.1', 10);
    lay(at, 'Charm', 'charmed');
    lay(at, 'Venom', 'poisoned');
    const { about, options } = askedBy(at.battle, () => endTurn(at.battle, at.me, rolls()));
    expect(about).toEqual({ is: 'rids', who: 'me', name: 'Self-Restoration' });
    expect(options.map(({ condition }) => condition)).toEqual(['poisoned', 'charmed']);
  });

  it('is not there before level 10', () => {
    const at = monk('5.2.1', 9);
    lay(at, 'Venom', 'poisoned');
    endTurn(at.battle, at.me, rolls());
    expect(hasCondition(at.me, 'poisoned')).toBe(true);
  });
});

describe('Stillness of Mind', () => {
  it('ends one effect that charms or frightens the monk with its action, and heals nothing', () => {
    const at = monk('5.1', 7);
    lay(at, 'Charm', 'charmed');
    lay(at, 'Dread', 'frightened');
    at.me.hp = 10;
    const beats = handDoes(at.battle, at.me, 'Stillness of Mind');
    expect([hasCondition(at.me, 'charmed'), hasCondition(at.me, 'frightened')]).toEqual([false, true]);
    expect(at.me.hp).toBe(10);
    expect(beats.some(({ is }) => is === 'heal')).toBe(false);
    expect(at.me.spent.action).toBe(true);
  });
});

describe('Fleet Step', () => {
  it('is there right after a bonus action, for nothing or for a point, and once', () => {
    const at = monk('5.2.1', 11);
    expect(isOffered(at, 'Fleet Step')).toBe(false);
    handDoes(at.battle, at.me, 'Patient Defense');
    expect(isOffered(at, 'Fleet Step (Focus)')).toBe(true);
    handDoes(at.battle, at.me, 'Fleet Step');
    expect(at.me.spent.dashed).toBe(at.me.creature.speed.walk);
    expect([isOffered(at, 'Fleet Step'), isOffered(at, 'Fleet Step (Focus)')]).toEqual([false, false]);
  });

  it('is not there after Step of the Wind, nor once something else was done', () => {
    const wind = monk('5.2.1', 11);
    handDoes(wind.battle, wind.me, 'Step of the Wind');
    expect(isOffered(wind, 'Fleet Step')).toBe(false);
    const other = monk('5.2.1', 11);
    handDoes(other.battle, other.me, 'Patient Defense');
    handDoes(other.battle, other.me, 'Unarmed Strike', { targets: ['foe'] }, rolls([2, 20]));
    expect(isOffered(other, 'Fleet Step')).toBe(false);
  });

  it('stays open through the strikes of a flurry, and gives up those left', () => {
    const at = monk('5.2.1', 11);
    handDoes(at.battle, at.me, FLURRY_STRIKE, { targets: ['foe'] }, rolls([2, 20]));
    expect(isOffered(at, 'Fleet Step')).toBe(true);
    handDoes(at.battle, at.me, 'Fleet Step');
    expect(at.me.spent.pending ?? []).toEqual([]);
  });
});

describe('what a monk guards itself with for several points at once', () => {
  it('takes three of them as its turn starts for half of all damage but force', () => {
    const at = monk('5.2.1', 18);
    handDoes(at.battle, at.me, 'Superior Defense');
    expect([at.me.used[KI], at.me.spent.bonus ?? false]).toEqual([3, false]);
    expect([takes(at, 'fire'), takes(at, 'force')]).toEqual([10, 20]);
  });

  it('is not there with two points left, nor once the monk has done anything', () => {
    const poor = monk('5.2.1', 18);
    poor.me.used[KI] = 16;
    expect(isOffered(poor, 'Superior Defense')).toBe(false);
    poor.me.used[KI] = 15;
    expect(isOffered(poor, 'Superior Defense')).toBe(true);
    handDoes(poor.battle, poor.me, 'Patient Defense');
    expect(isOffered(poor, 'Superior Defense')).toBe(false);
  });

  it('ends as the monk is incapacitated', () => {
    const at = monk('5.2.1', 18);
    handDoes(at.battle, at.me, 'Superior Defense');
    inflict(at.battle, at.foe, at.me, { conditions: [{ is: 'stunned' }] }, { name: 'Blow', by: 'foe' }, {}, rolls());
    expect(takes(at, 'fire')).toBe(20);
  });

  it('is an action and four points by the older rules, and makes the monk invisible', () => {
    const at = monk('5.1', 18);
    handDoes(at.battle, at.me, 'Empty Body');
    expect([at.me.used[KI], at.me.spent.action, hasCondition(at.me, 'invisible')]).toEqual([4, true, true]);
    expect([takes(at, 'cold'), takes(at, 'force')]).toEqual([10, 20]);
  });
});

describe('Tranquility', () => {
  it('leaves the monk under sanctuary after a long rest, till it strikes', () => {
    const at = monk('5.1', 11);
    restLong(at.me, '5.1');
    restShort(at.me, rolls());
    const ward = at.me.effects.find(({ name }) => name === 'sanctuary');
    const wisdom = Math.floor((at.me.creature.scores[4] - 10) / 2);
    expect(ward).toMatchObject({ until: 'longRest', dc: 8 + 4 + wisdom, boon: { sanctuary: true } });
    const turned = strike(at.battle, at.foe, CLUB, at.me, rolls([1, 20]));
    expect(turned.some((one) => one.is === 'save' && one.who === 'foe' && !one.made)).toBe(true);
    handDoes(at.battle, at.me, 'Unarmed Strike', { targets: ['foe'] }, rolls([2, 20]));
    expect(at.me.effects.some(({ name }) => name === 'sanctuary')).toBe(false);
  });
});

describe('Timeless Body', () => {
  it('has no magic make the monk any older, as it does others', () => {
    const aged = (level: number): Beat[] => {
      const { battle, me, foe } = monk('5.1', level);
      const from = { name: 'Horrifying Visage', by: foe.id };
      return inflict(battle, foe, me, { ages: { dice: '1d4', times: 10 } }, from, {}, rolls([3, 4]));
    };
    expect(aged(14)).toContainEqual({ is: 'ages', who: 'me', name: 'Horrifying Visage', years: 30 });
    expect(aged(15)).toEqual([]);
  });
});

describe('Patient Defense', () => {
  /** How the foe strikes at the monk, as the die it rolls tells. */
  const struckAt = ({ battle, me, foe }: Faced): string | undefined => {
    const [blow] = strike(battle, foe, CLUB, me, rolls()).filter((one) => one.is === 'attack');
    return blow?.is === 'attack' ? blow.roll.mode : undefined;
  };
  const names = { '5.1': 'Patient Defense', '5.2.1': 'Patient Defense (Focus)' } as const;

  it.each(['5.1', '5.2.1'] as const)('is the Dodge action for a point, no effect of its own, by %s', (edition) => {
    const at = monk(edition, 5);
    const effects = at.me.effects.length;
    handDoes(at.battle, at.me, names[edition]);
    expect([at.me.used[KI], at.me.spent.bonus, at.me.spent.action]).toEqual([1, true, undefined]);
    expect([at.me.effects.length, isDodging(at.battle, at.me)]).toEqual([effects, true]);
    expect(struckAt(at)).toBe('disadvantage');
    expect(saveOddsOf(at.battle, at.me, 'dex', { name: 'x', by: undefined }).mode).toBe('advantage');
    at.me.effects.push({ name: 'net', from: 'foe', condition: 'restrained' });
    expect([isDodging(at.battle, at.me), struckAt(at)]).toEqual([false, 'advantage']);
    at.me.effects.pop();
    beginTurn(at.battle, at.me, rolls());
    expect(isDodging(at.battle, at.me)).toBe(false);
  });

  it('has the monk leave with nobody striking at it by the newer rules alone', () => {
    const leaves = (edition: RulesEdition, name: string) => {
      const at = monk(edition, 5);
      handDoes(at.battle, at.me, name);
      return [at.me.spent.slipped ?? false, isDodging(at.battle, at.me), at.me.used[KI] ?? 0];
    };
    expect(leaves('5.2.1', 'Patient Defense')).toEqual([true, false, 0]);
    expect(leaves('5.2.1', names['5.2.1'])).toEqual([true, true, 1]);
    expect(leaves('5.1', names['5.1'])).toEqual([false, true, 1]);
  });

  it('gives two rolls of its die in temporary hit points from the tenth level by the newer rules', () => {
    const shielded = (edition: RulesEdition, level: number): number => {
      const at = monk(edition, level);
      handDoes(at.battle, at.me, names[edition], {}, rolls([5, 8], [6, 8]));
      return at.me.tempHp;
    };
    expect([shielded('5.2.1', 9), shielded('5.2.1', 10), shielded('5.1', 10)]).toEqual([0, 11, 0]);
  });

  it('is worth its point to one left to itself that is badly hurt with a foe upon it, and not before', () => {
    const worth = (hp: number, foeAt?: number): number => {
      const { battle, me, foe } = monk('5.1', 5);
      me.hp = Math.min(me.maxHp, hp);
      foe.at = foeAt ?? foe.at;
      const use = usesOf(battle, me, 'bonus').find(({ action }) => action.name === names['5.1'])!;
      return bestAim(battle, me, use, temperOf(me)).worth;
    };
    expect([worth(5) > 0, worth(5, 0), worth(999)]).toEqual([true, 0, 0]);
  });
});

describe('Stunning Strike', () => {
  const armed = (edition: RulesEdition, name: string, to: 'melee' | 'ranged' | 'either' = 'melee'): boolean => {
    const at = monk(edition, 5);
    const arm = name.toLowerCase();
    const blow = { ...CLUB, name, arm, weapon: true, to, bonus: 9, ...(to === 'melee' ? {} : { range: 20 }) };
    const hit = { damage: [{ dice: '1d4', type: 'slashing' as const }] };
    at.me.spent = freshTurn();
    strike(at.battle, at.me, { ...blow, hit } as AttackAction, at.foe, rolls([15, 20]));
    return isOffered(at, 'stunning-strike');
  };

  it('follows a hit of an unarmed strike or a weapon of monks by the newer rules, and of any in melee by the older', () => {
    const blades = ['Greatsword', 'Shortsword', 'Dagger'];
    expect(blades.map((name) => armed('5.2.1', name))).toEqual([false, true, true]);
    expect(blades.map((name) => armed('5.1', name))).toEqual([true, true, true]);
  });
});

describe('Empty Body', () => {
  it('casts Astral Projection for eight points with nothing it costs, with no fight on alone', () => {
    const casts = (level: number, left: number, leisure = true) => {
      const at = monk('5.1', level);
      at.me.used[KI] = level - left;
      if (leisure) at.battle.leisure = true;
      at.battle.purse = 0;
      return offered(at.battle, at.me, 'astral-projection').filter(({ isReady }) => isReady);
    };
    expect([casts(17, 17), casts(18, 7), casts(18, 8, false)]).toEqual([[], [], []]);
    expect(casts(18, 8)).toHaveLength(1);
    const at = monk('5.1', 18);
    at.battle.leisure = true;
    at.battle.purse = 50;
    handDoes(at.battle, at.me, 'astral-projection');
    expect([at.me.used[KI], at.battle.purse]).toEqual([8, 50]);
  });
});
