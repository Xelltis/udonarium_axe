import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { takeStep } from '@axe/domain/rules5e/choose';
import { grant } from '@axe/domain/rules5e/harm';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { handDoes, heroOf, knowing } from '@axe/testing/rules5e-adventurers';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const HIT: [number, number] = [15, 20];
const SPREADS = "Superior Hunter's Prey";

/** A ranger beside a foe under its mark, with two near that one, two farther off, and a friend of its own. */
function hunt(level = 11, marked = true): Battle {
  const foe = (over: Partial<Creature> = {}): Creature => dummy({ hp: 100, ...over });
  const battle = battleOf([
    ['me', knowing(heroOf('ranger', level, '5.2.1', { 'hunters-prey': 'horde-breaker' }), []), 5, 5],
    ['foe', foe(), 6, 5],
    ['foe2', foe({ hp: 50 }), 9, 5],
    ['foe3', foe(), 10, 8],
    ['foe4', foe({ hp: 5 }), 18, 18],
    ['foe5', foe({ hp: 5 }), 13, 5],
    ['pal', dummy(), 7, 6],
  ]);
  const me = fighterIn(battle, 'me');
  beginTurn(battle, me, rolls());
  if (marked) {
    const boon = { marked: [{ dice: '1d6', type: 'force' as const }] };
    grant(battle, fighterIn(battle, 'foe'), boon, { name: 'hunters-mark', by: 'me' }, rolls());
  }
  return battle;
}

const strike =
  (at: string) =>
  (battle: Battle, draws: Draw): Beat[] =>
    handDoes(battle, fighterIn(battle, 'me'), 'Shortsword', { targets: [at] }, draws);
const forceOn = (beats: readonly Beat[], who: string): number => Number(dealtTo([...beats], who)['force'] ?? 0);

describe('what the mark of a ranger adds dealt to another as well', () => {
  it('has the ranger pick another foe it sees near the first to take what the mark adds', () => {
    const { asked, done } = askedThrough(hunt, strike('foe'), rolls(HIT, [3, 6], [4, 6], [5, 6]), ['foe3']);
    expect(asked[0].about).toMatchObject({ is: 'gives', name: SPREADS });
    expect(asked[0].options.map(({ id }) => id)).toEqual(['foe2', 'foe3']);
    expect(forceOn(done, 'foe3')).toBe(5);
    expect(forceOn(done, 'foe2')).toBe(0);
  });

  it('is there once a turn, and again in the next', () => {
    const { battle } = askedThrough(hunt, strike('foe'), rolls(HIT), ['foe2']);
    const me = fighterIn(battle, 'me');
    battle.asking = undefined;
    const again = strike('foe')(battle, rolls(HIT));
    expect(forceOn(again, 'foe2')).toBe(0);
    beginTurn(battle, me, rolls());
    expect(forceOn(strike('foe')(battle, rolls(HIT)), 'foe2')).toBeGreaterThan(0);
  });

  it('is nothing before level 11, without the mark, or for a blow at somebody else', () => {
    const spread = (battle: Battle, at = 'foe'): number => {
      const beats = strike(at)(battle, rolls(HIT));
      return beats.filter((one) => one.is === 'use' && one.name === SPREADS).length;
    };
    const other = hunt();
    fighterIn(other, 'foe2').at = fighterIn(other, 'me').at - 1;
    expect([spread(hunt()), spread(hunt(10)), spread(hunt(11, false)), spread(other, 'foe2')]).toEqual([1, 0, 0, 0]);
  });

  it('goes to whoever is the nearest to falling where nobody is asked', () => {
    const battle = hunt();
    const me = fighterIn(battle, 'me');
    me.creature = { ...me.creature, speed: { walk: 5 } };
    const isSpread = (one: Beat): boolean => one.is === 'use' && one.name === SPREADS;
    let spread: Beat | undefined;
    for (let at = 0; at < 8 && !spread; at++) {
      spread = takeStep(battle, me, rolls(HIT))?.find(isSpread);
    }
    expect(spread).toMatchObject({ targets: ['foe2'] });
  });
});
