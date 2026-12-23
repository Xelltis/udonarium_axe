import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { askSaves } from '@axe/domain/rules5e/harm';
import { asFound, stateGiven, stateTaken } from '@axe/domain/rules5e/item-charges';
import { partOf } from '@axe/domain/rules5e/item-stores';
import { gearOf, withGear } from '@axe/domain/rules5e/magic-items';
import type { Creature, RulesEdition, SaveAsked } from '@axe/domain/rules5e/rules-data';
import { blowOfItem } from '@axe/domain/rules5e/weapons';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { armedHero } from '@axe/testing/rules5e-weapons';
import { describe, expect, it } from 'vitest';

const EDITIONS = ['5.1', '5.2.1'] as const;
const NINE = 'nine-lives-stealer/Longsword';
const LUCK = 'luck-blade/Longsword';

function met(
  id: string,
  edition: RulesEdition,
  foe: Partial<Creature> = {}
): { battle: Battle; me: Fighter; foe: Fighter } {
  const armed = armedHero('fighter', edition, [{ of: 'longsword', count: 1 }], {
    level: 3,
    picks: { people: 'dwarf', past: 'criminal', 'path@3': 'champion' },
  });
  const battle = battleOf(
    [
      ['me', withGear(armed, [id], edition), 5, 5],
      ['foe', dummy({ hp: 90, ac: 1, ...foe }), 6, 5],
    ],
    { edition }
  );
  battle.turn = 'me';
  const me = fighterIn(battle, 'me');
  me.grip = [blowOfItem(id)];
  me.spent = freshTurn();
  return { battle, me, foe: fighterIn(battle, 'foe') };
}

function strikes({ battle, me }: ReturnType<typeof met>, id: string, ...dice: Parameters<typeof rolls>): Beat[] {
  me.spent = freshTurn();
  const beats = doByHand(battle, me, { key: `action/blow/${blowOfItem(id)}`, targets: ['foe'] }, rolls(...dice));
  if (!beats) throw new Error('no blow');
  return beats;
}

const saved = (beats: readonly Beat[]): number => beats.filter(({ is }) => is === 'save').length;

describe('a stealer of nine lives', () => {
  it.each(EDITIONS)('slays whoever fails the save, a charge gone with each life, till none is left (%s)', (edition) => {
    const at = met(NINE, edition);
    at.me.used[NINE] = 8;
    strikes(at, NINE, [20, 20], [1, 8], [1, 8], [1, 20]);
    expect([at.foe.dead, at.me.used[NINE]]).toEqual([true, 9]);
    const spent = met(NINE, edition);
    spent.me.used[NINE] = 9;
    expect(saved(strikes(spent, NINE, [20, 20], [1, 8], [1, 8], [1, 20]))).toBe(0);
  });

  it('loses nothing where the save is made, and asks none of what never lived nor of the hale', () => {
    const at = met(NINE, '5.2.1');
    expect(saved(strikes(at, NINE, [20, 20], [1, 8], [1, 8], [20, 20]))).toBe(1);
    expect(at.me.used[NINE]).toBeUndefined();
    for (const foe of [{ type: 'undead' as const }, { type: 'construct' as const }, { hp: 100 }]) {
      expect(saved(strikes(met(NINE, '5.2.1', foe), NINE, [20, 20], [1, 8], [1, 8], [1, 20]))).toBe(0);
    }
  });

  it('asks it for any critical hit by the older rules, and for a 20 alone by the newer', () => {
    const [older, newer] = EDITIONS.map((edition) => {
      const beats = strikes(met(NINE, edition), NINE, [19, 20], [1, 8], [1, 8], [20, 20]);
      expect(beats.find(({ is }) => is === 'attack')).toMatchObject({ crit: true });
      return saved(beats);
    });
    expect([older, newer]).toEqual([1, 0]);
  });
});

describe('a blade of luck', () => {
  const wish = (at: ReturnType<typeof met>) => {
    at.me.spent = freshTurn();
    return handUsesOf(at.battle, at.me).find(({ from, name }) => from === partOf(LUCK, 'wish') && name === 'heal');
  };

  it.each(EDITIONS)('adds 1 to every save, those against death too (%s)', (edition) => {
    const bare = armedHero('fighter', edition, [{ of: 'longsword', count: 1 }], { level: 3 });
    const lucky = withGear(bare, [LUCK], edition);
    expect(lucky.saves).toEqual(bare.saves.map((save) => save + 1));
    expect([lucky.everySave, lucky.ac]).toEqual([(bare.everySave ?? 0) + 1, bare.ac]);
  });

  it.each([
    ['5.1', [true, true]],
    ['5.2.1', [true, false]],
  ] as const)('has its bearer roll a save again, by %s one who can do nothing as well or not', (edition, does) => {
    const isThrownAgain = (dazed: boolean): boolean => {
      const { battle, me, foe } = met(LUCK, edition);
      if (dazed) me.effects.push({ name: 'dazes', from: 'foe', condition: 'incapacitated' });
      const asked: SaveAsked = { save: 'wis', dc: 15, fail: { conditions: [{ is: 'paralyzed', until: 'minute' }] } };
      askSaves(battle, foe, [me], asked, { name: 'gaze', origin: foe }, rolls([3, 20], [20, 20]));
      return !me.effects.some(({ condition }) => condition === 'paralyzed');
    };
    expect([isThrownAgain(false), isThrownAgain(true)]).toEqual(does);
  });

  it.each(EDITIONS)('casts what is wished for by it, a charge of it and the wish of the day gone (%s)', (edition) => {
    const at = met(LUCK, edition);
    at.me.hp = 1;
    const beats = doByHand(at.battle, at.me, { key: wish(at)!.key, targets: ['me'] }, rolls());
    expect(beats?.some(({ is }) => is === 'heal')).toBe(true);
    expect(at.me.used).toMatchObject({ [partOf(LUCK, 'wish')]: 1, [partOf(LUCK, 'again')]: 1 });
  });

  it.each(EDITIONS)('grants a wish while in hand, one a day, for as many as are left in it (%s)', (edition) => {
    const at = met(LUCK, edition);
    expect(wish(at)?.isReady).toBe(true);
    at.me.used[partOf(LUCK, 'again')] = 1;
    expect(wish(at)?.isReady ?? false).toBe(false);
    at.me.used = { [partOf(LUCK, 'wish')]: 3 };
    expect(wish(at)?.isReady ?? false).toBe(false);
    at.me.used = {};
    at.me.grip = [];
    expect(wish(at)).toBeUndefined();
  });
});

describe('how something is found', () => {
  it('has as many charges left as the dice of its book say, and goes on so from hand to hand', () => {
    const { me } = met(NINE, '5.2.1');
    expect(asFound(NINE, '5.2.1', rolls([3, 8]))).toEqual({ [NINE]: { used: 5 } });
    expect(asFound(NINE, '5.2.1', rolls([8, 8]))).toBeUndefined();
    expect(asFound('wand-of-fireballs', '5.2.1', rolls())).toBeUndefined();
    expect(asFound(LUCK, '5.1', rolls([1, 4]))).toEqual({ [partOf(LUCK, 'wish')]: { used: 3 } });
    expect(asFound(LUCK, '5.2.1', rolls([1, 3]))).toEqual({ [partOf(LUCK, 'wish')]: { used: 2 } });
    stateGiven(me, NINE, '5.2.1', asFound(NINE, '5.2.1', rolls([3, 8])));
    expect(me.used[NINE]).toBe(5);
    expect(stateTaken(me, NINE, '5.2.1')).toEqual({ [NINE]: { used: 5 } });
  });
});

describe('a thrower dwarves made', () => {
  it('is found by a party with a dwarf in it alone, and is a hammer like any other in the hand of others', () => {
    const party = (people: string) => [
      armedHero('fighter', '5.2.1', [{ of: 'warhammer', count: 1 }], { level: 5, picks: { people } }),
    ];
    const finds = (people: string) => gearOf('veryRare', '5.2.1', party(people)).includes('dwarven-thrower/Warhammer');
    expect([finds('dwarf'), finds('orc')]).toEqual([true, false]);
  });
});
