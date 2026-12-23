import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { afterHitSpellOf } from '@axe/domain/rules5e/after-hit-spells';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { strike } from '@axe/domain/rules5e/blows';
import { takeStep } from '@axe/domain/rules5e/choose';
import { conditionsOf } from '@axe/domain/rules5e/conditions';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import type { AttackAction, ConditionName, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { actionNamed } from '@axe/domain/rules5e/uses';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const NEWER: RulesEdition = '5.2.1';
const OLDER: RulesEdition = '5.1';
const EDITIONS = [NEWER, OLDER] as const;

/** An adventurer of a calling that has a feature, of the first seed one of that level has it with. */
function made(role: AdventurerRole, level: number, edition: RulesEdition, feature: string): Creature {
  const { spells } = rulesShelf(edition);
  for (const seed of [undefined, ...Array.from({ length: 80 }, (_, at) => `seed ${at}`)]) {
    const one = adventurerOf(role, level, edition, { spells, seed, picks: { people: 'dwarf' } });
    if (one.traits?.some(({ name }) => name === feature)) return one;
  }
  throw new Error(`no ${role} of level ${level} with ${feature}`);
}

/** A fight of one with a foe next to it, and a friend out of the way. */
function fight(me: Creature, edition: RulesEdition, foe: Partial<Creature> = {}) {
  const battle = battleOf(
    [
      ['me', me, 5, 5],
      ['foe', dummy({ hp: 200, ac: 5, ...foe }), 6, 5],
      ['friend', dummy({ hp: 50 }), 2, 2],
    ],
    { edition }
  );
  const [one, enemy] = ['me', 'foe'].map((id) => fighterIn(battle, id));
  return { battle, me: one, foe: enemy };
}

/** Has one strike the foe with a blow of a name, which hits. */
function hit(battle: Battle, who: Fighter, name: string, face = 15): Beat[] {
  return strike(
    battle,
    who,
    actionNamed(who, name) as AttackAction,
    fighterIn(battle, 'foe'),
    rolls([face, 20], [face, 20])
  );
}

/** Whether a condition lies on somebody. */
const suffers = (who: Fighter, condition: ConditionName): boolean => conditionsOf(who).includes(condition);

/** What follows a hit, done by hand on the foe. */
function follow(battle: Battle, who: Fighter, id: string, draw: Draw = rolls(), end = '0'): Beat[] | null {
  return doByHand(battle, who, { key: `bonus/spell/${id}/${end}`, targets: ['foe'] }, draw);
}

const offered = (battle: Battle, who: Fighter): string[] =>
  handUsesOf(battle, who)
    .filter(({ isReady, asks }) => isReady && asks === 'hit')
    .map(({ key }) => key);

describe('a strike of a monk that stuns', () => {
  it('has whom it hits stunned on a save it fails, for a point of its focus and no action', () => {
    for (const edition of EDITIONS) {
      const { battle, me, foe } = fight(made('monk', 5, edition, 'Stunning Strike'), edition);
      expect(offered(battle, me)).toEqual([]);
      hit(battle, me, 'Quarterstaff');
      expect(offered(battle, me)).toEqual(['bonus/spell/stunning-strike/0']);
      expect(handUsesOf(battle, me).find(({ asks }) => asks === 'hit')?.left).toBe(5);
      follow(battle, me, 'stunning-strike', rolls([2, 20]));
      expect(foe.effects).toMatchObject([
        { condition: 'stunned', until: edition === NEWER ? 'sourceStart' : 'sourceEnd' },
      ]);
      expect([me.used, me.spent.action ?? false, me.spent.bonus ?? false]).toEqual([{ Ki: 1 }, false, false]);
    }
  });

  it('slows one that made the save to half its speed and lays it open to the next attack by the newer rules alone', () => {
    const { battle, me, foe } = fight(made('monk', 5, NEWER, 'Stunning Strike'), NEWER);
    hit(battle, me, 'Unarmed Strike');
    follow(battle, me, 'stunning-strike', rolls([20, 20]));
    expect(foe.effects).toMatchObject([{ boon: { speedTimes: 0.5, easyToHit: true } }]);
    const next = hit(battle, fighterIn(battle, 'friend'), 'Club');
    expect(next.find((beat) => beat.is === 'attack')).toMatchObject({ roll: { mode: 'advantage' } });
    expect(foe.effects).toMatchObject([{ boon: { speedTimes: 0.5 } }]);
    expect(foe.effects[0].boon).not.toHaveProperty('easyToHit');

    const older = fight(made('monk', 5, OLDER, 'Stunning Strike'), OLDER);
    hit(older.battle, older.me, 'Unarmed Strike');
    expect(follow(older.battle, older.me, 'stunning-strike', rolls([20, 20]))).not.toBeNull();
    expect(older.foe.effects).toEqual([]);
  });

  it('is done once a turn by the newer rules, and after any hit the older ones have a point for, never one from far', () => {
    const uses = (edition: RulesEdition, blow = 'Unarmed Strike') => {
      const { battle, me } = fight(made('monk', 5, edition, 'Stunning Strike'), edition);
      for (let at = 0; at < 3; at++) {
        hit(battle, me, blow);
        follow(battle, me, 'stunning-strike', rolls([20, 20]));
        expect(follow(battle, me, 'stunning-strike')).toBeNull();
      }
      return me.used['Ki'] ?? 0;
    };
    expect([uses(NEWER), uses(OLDER), uses(NEWER, 'Dart'), uses(OLDER, 'Dart')]).toEqual([1, 3, 0, 0]);
  });

  it('is asked about where the hit is struck in the turn of somebody else, and once in each such turn', () => {
    const make = () => {
      const { battle } = fight(made('monk', 5, NEWER, 'Stunning Strike'), NEWER);
      battle.turn = 'foe';
      return battle;
    };
    const twice = (battle: Battle, draw: Draw) =>
      [1, 2].flatMap(() => {
        const me = fighterIn(battle, 'me');
        return strike(battle, me, actionNamed(me, 'Unarmed Strike') as AttackAction, fighterIn(battle, 'foe'), draw);
      });
    const { asked, battle } = askedThrough(make, twice, rolls([15, 20], [15, 20], [4, 8], [2, 20]), [
      'stunning-strike@Stunning Strike',
    ]);
    expect(asked.filter(({ about }) => about.is === 'struck')).toMatchObject([
      { who: 'me', about: { at: 'foe', name: 'Unarmed Strike' }, options: [{ name: 'stunning-strike', left: 5 }] },
    ]);
    expect([suffers(fighterIn(battle, 'foe'), 'stunned'), fighterIn(battle, 'me').used]).toEqual([true, { Ki: 1 }]);
  });
});

describe('what a monk of the open hand adds to its flurry', () => {
  const OPEN = 'Open Hand Technique';

  it('has one it hits fall, be pushed or lose track of things, after a strike of the flurry alone', () => {
    for (const edition of EDITIONS) {
      const after = (way: string, draw = rolls([2, 20])) => {
        const { battle, me, foe } = fight(made('monk', 3, edition, OPEN), edition);
        hit(battle, me, 'Unarmed Strike');
        expect(follow(battle, me, 'open-hand-technique', draw, `0/${way}`)).toBeNull();
        hit(battle, me, 'Flurry Unarmed Strike');
        expect(follow(battle, me, 'open-hand-technique', draw, `0/${way}`)).not.toBeNull();
        expect(me.used).toEqual({});
        return { foe, moved: foe.at - me.at - 1 };
      };
      expect(suffers(after('topple').foe, 'prone')).toBe(true);
      expect(['push-15', 'push-10', 'push-5'].map((way) => after(way).moved)).toEqual([3, 2, 1]);
      expect(after('push-15', rolls([20, 20])).moved).toBe(0);
      expect(after('addle').foe.effects).toMatchObject([
        { boon: edition === NEWER ? { noOpportunity: true } : { noReactions: true } },
      ]);
    }
  });

  it('follows each of the strikes, with a stun after the same one', () => {
    const { battle, me } = fight(made('monk', 5, NEWER, OPEN), NEWER);
    hit(battle, me, 'Flurry Unarmed Strike');
    expect(offered(battle, me)).toHaveLength(6);
    follow(battle, me, 'open-hand-technique', rolls(), '0/addle');
    expect(offered(battle, me)).toEqual(['bonus/spell/stunning-strike/0']);
    hit(battle, me, 'Flurry Unarmed Strike');
    expect(offered(battle, me)).toHaveLength(6);
  });
});

describe('what a warlock adds to a hit of its pact weapon by the newer rules', () => {
  it('is a smite out of a slot, that has one no larger than huge fall where that is asked for', () => {
    const smitten = (way: string, foe: Partial<Creature> = {}) => {
      const { battle, me, foe: enemy } = fight(made('warlock', 5, NEWER, 'Eldritch Smite'), NEWER, foe);
      hit(battle, me, 'Pact Longsword');
      const beats = follow(battle, me, 'eldritch-smite', rolls(), `3/${way}`) ?? [];
      expect(me.used).toMatchObject({ 'slot:3': 1 });
      hit(battle, me, 'Pact Longsword');
      expect(offered(battle, me).filter((key) => key.includes('smite'))).toEqual([]);
      return [dealtTo(beats, 'foe'), suffers(enemy, 'prone')];
    };
    expect(smitten('topple')).toEqual([{ force: 20 }, true]);
    expect(smitten('topple', { size: 'gargantuan' })).toEqual([{ force: 20 }, false]);
    expect(smitten('strike')).toEqual([{ force: 20 }, false]);
  });

  it('is life drunk out of it for a hit die, and dice more once in any turn', () => {
    const { battle, me } = fight(made('warlock', 9, NEWER, 'Lifedrinker'), NEWER);
    me.hp = 10;
    const more = (name: string): number => {
      const dealt = dealtTo(hit(battle, me, name), 'foe');
      return Object.keys(dealt).length;
    };
    expect(offered(battle, me)).toEqual([]);
    expect(more('Pact Longsword')).toBeGreaterThan(1);
    follow(battle, me, 'lifedrinker', rolls([8, 8]));
    expect(me.hp).toBe(10 + 8 + Math.floor((me.creature.scores[2] - 10) / 2));
    expect(me.used).toMatchObject({ hitDice: 1 });
    expect(more('Pact Longsword')).toBe(1);
    expect(follow(battle, me, 'lifedrinker')).toBeNull();
  });
});

describe('a warlock that hurls whom it hits through the lower planes', () => {
  const HURL = 'Hurl Through Hell';
  const hurls = (edition: RulesEdition, draw: Draw, foe: Partial<Creature> = {}) => {
    const one = fight(made('warlock', 14, edition, HURL), edition, foe);
    hit(one.battle, one.me, 'Dagger');
    one.foe.hp = 200;
    const beats = follow(one.battle, one.me, 'hurl-through-hell', draw) ?? [];
    return { ...one, beats };
  };

  it('has one that fails its save hurt, gone and out of action until the end of its next turn by the newer rules', () => {
    const { battle, me, foe, beats } = hurls(NEWER, rolls());
    expect([dealtTo(beats, 'foe'), foe.gone !== undefined]).toEqual([{ psychic: 8 * 6 }, true]);
    expect([me.used[HURL], suffers(foe, 'incapacitated')]).toEqual([1, true]);
    endTurn(battle, me, rolls());
    beginTurn(battle, me, rolls());
    expect(foe.gone).toBeDefined();
    endTurn(battle, me, rolls());
    expect([foe.gone, suffers(foe, 'incapacitated')]).toEqual([undefined, false]);

    const saved = Array.from({ length: 9 }, () => [20, 20] as const);
    const kept = hurls(NEWER, rolls(...saved));
    expect([kept.beats.some(({ is }) => is === 'hurt'), kept.foe.gone]).toEqual([false, undefined]);
    expect(dealtTo(hurls(NEWER, rolls(), { type: 'fiend' }).beats, 'foe')).toEqual({});
  });

  it('has one gone with no save to make and hurt as it comes back by the older rules, unless it is a fiend', () => {
    const backWith = (foe: Partial<Creature> = {}) => {
      const { battle, me, foe: enemy, beats } = hurls(OLDER, rolls(), foe);
      expect([beats.some(({ is }) => is === 'save'), dealtTo(beats, 'foe')]).toEqual([false, {}]);
      expect(enemy.gone).toBeDefined();
      endTurn(battle, me, rolls());
      beginTurn(battle, me, rolls());
      const back = endTurn(battle, me, rolls());
      return [enemy.gone, dealtTo(back, 'foe')];
    };
    expect(backWith()).toEqual([undefined, { psychic: 60 }]);
    expect(backWith({ type: 'fiend' })).toEqual([undefined, {}]);
  });

  it('is had back for a slot of its pact by the newer rules', () => {
    const keys = (edition: RulesEdition) => {
      const { battle, me } = fight(made('warlock', 14, edition, HURL), edition);
      me.used = { [HURL]: 1 };
      hit(battle, me, 'Dagger');
      return offered(battle, me).filter((key) => key.includes('hurl'));
    };
    expect([keys(NEWER).length, keys(OLDER).length]).toEqual([1, 0]);
  });
});

describe('what a monk does by the older rules once it has struck', () => {
  it('is its flurry after the action it attacks with, and another strike after one from near', () => {
    const ready = (edition: RulesEdition, blow?: string): boolean[] => {
      const { battle, me } = fight(made('monk', 2, edition, 'Unarmored Movement'), edition);
      if (blow) doByHand(battle, me, { key: `action/blow/${blow}`, targets: ['foe'] }, rolls([15, 20]));
      const uses = handUsesOf(battle, me);
      return ['Flurry Unarmed Strike', 'Bonus Unarmed Strike'].map((name) =>
        uses.some((use) => use.key.startsWith('bonus/') && use.isReady && use.name === name)
      );
    };
    expect([ready(OLDER), ready(OLDER, 'Unarmed Strike')]).toEqual([
      [false, false],
      [true, true],
    ]);
    expect(ready(NEWER)).toEqual([true, true]);
  });
});

it('has one that chooses for itself stun, and feed only once it is hurt', () => {
  const monk = fight(made('monk', 5, NEWER, 'Stunning Strike'), NEWER);
  hit(monk.battle, monk.me, 'Unarmed Strike');
  takeStep(monk.battle, monk.me, rolls([2, 20]));
  expect(suffers(monk.foe, 'stunned')).toBe(true);

  const fed = (hp: number): number => {
    const { battle, me } = fight(made('warlock', 9, NEWER, 'Lifedrinker'), NEWER);
    me.hp = hp;
    me.spent = { ...freshTurn(), bonus: true };
    hit(battle, me, 'Pact Longsword');
    for (let at = 0; at < 2; at++) takeStep(battle, me, rolls());
    return me.used['hitDice'] ?? 0;
  };
  expect([fed(5), fed(1000)]).toEqual([1, 0]);
});

it('tells of no smite and no drinking of life by the older rules', () => {
  expect(['eldritch-smite', 'lifedrinker'].map((id) => afterHitSpellOf(id, OLDER))).toEqual([undefined, undefined]);
  expect(afterHitSpellOf('fire-bolt', NEWER)).toBeUndefined();
});
