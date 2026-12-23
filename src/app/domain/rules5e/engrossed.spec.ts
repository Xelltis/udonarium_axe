import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import type { Aim, Use } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { findsOut, passivePerceptionOf } from '@axe/domain/rules5e/conditions';
import { bring } from '@axe/domain/rules5e/harm';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { search } from '@axe/domain/rules5e/searching';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 40;
const at = (col: number, row: number): number => row * COLS + col;

type Placed = readonly [id: string, over: Partial<Creature>, col: number, row: number];

/** One who enthrals whoever listens, a friend who goes unseen, and whoever they fight. */
function fight(edition: RulesEdition, foes: readonly Placed[] = [['foe', {}, 13, 10]]): Battle {
  const battle = battleOf(
    [
      ['a', casterOf({ enthrall: 2 }, { hp: 60 }), 10, 10],
      ['b', dummy({ hp: 60, passivePerception: 14 }), 11, 10],
      ...foes.map(([id, over, col, row]) => [id, dummy({ hp: 60, passivePerception: 14, ...over }), col, row] as const),
    ],
    { edition, ground: openGround(COLS, 20) }
  );
  battle.turn = 'a';
  return battle;
}

const useOf = (battle: Battle): Use =>
  usesOf(battle, fighterIn(battle, 'a'), 'action').find(({ cast }) => cast?.spell.id === 'enthrall')!;
const enthral = (battle: Battle, dice: Draw, aim: Aim = {}): Beat[] =>
  perform(battle, fighterIn(battle, 'a'), useOf(battle), { at: at(10, 10), ...aim }, dice);
const savesIn = (beats: readonly Beat[]) =>
  beats.flatMap((beat) => (beat.is === 'save' ? [[beat.who, beat.made, beat.roll.mode]] : []));
const FAIL = [1, 20] as const;

describe('a string of words that holds whoever hears it', () => {
  it('asks a save made the better of those who see and hear it by the older rules, and of nobody proof against charm', () => {
    const battle = fight('5.1', [
      ['foe', {}, 13, 10],
      ['foe2', { conditionImmune: ['charmed'] }, 13, 11],
      ['foe3', {}, 13, 12],
      ['foe4', {}, 30, 10],
    ]);
    bring(battle, fighterIn(battle, 'foe3'), { is: 'deafened', until: 'minute' }, { name: 'x', by: 'a' });
    expect(savesIn(enthral(battle, rolls(FAIL, FAIL)))).toEqual([['foe', false, 'advantage']]);
    expect(fighterIn(battle, 'a').holding).toBeUndefined();
  });

  it('has them notice anybody but the one who speaks the worse, in what they see at a glance and as they look about', () => {
    const battle = fight('5.1');
    const [a, b, foe] = ['a', 'b', 'foe'].map((id) => fighterIn(battle, id));
    b.hidden = 12;
    a.hidden = 12;
    expect([findsOut(battle, foe, b), findsOut(battle, foe, a)]).toEqual([true, true]);
    enthral(battle, rolls(FAIL, FAIL));
    a.hidden = 12;
    expect([findsOut(battle, foe, b), findsOut(battle, foe, a)]).toEqual([false, true]);
    b.hidden = 15;
    a.hidden = 15;
    battle.turn = 'foe';
    expect(search(battle, foe, rolls([18, 20], [3, 20]))).toContainEqual(
      expect.objectContaining({ is: 'search', found: ['a'] })
    );
    expect(search(battle, foe, rolls([18, 20], [19, 20]))).toContainEqual(
      expect.objectContaining({ is: 'search', found: ['b'] })
    );
  });

  it('is over for one who hears it no more, and for all as the one who speaks can do nothing', () => {
    const isHeld = (battle: Battle, id: string): boolean =>
      fighterIn(battle, id).effects.some(({ boon }) => boon?.engrossed === true);
    const battle = fight('5.1', [
      ['foe', {}, 13, 10],
      ['foe2', {}, 13, 11],
    ]);
    enthral(battle, rolls(FAIL, FAIL, FAIL, FAIL));
    settleStanding(battle, rolls());
    expect(['foe', 'foe2'].map((id) => isHeld(battle, id))).toEqual([true, true]);
    bring(battle, fighterIn(battle, 'foe'), { is: 'deafened', until: 'minute' }, { name: 'x', by: 'a' });
    settleStanding(battle, rolls());
    expect(['foe', 'foe2'].map((id) => isHeld(battle, id))).toEqual([false, true]);
    bring(battle, fighterIn(battle, 'a'), { is: 'incapacitated', until: 'minute' }, { name: 'x', by: 'foe' });
    expect(isHeld(battle, 'foe2')).toBe(false);
    const left = fight('5.1');
    enthral(left, rolls(FAIL, FAIL));
    fighterIn(left, 'a').gone = true;
    settleStanding(left, rolls());
    expect(isHeld(left, 'foe')).toBe(false);
  });

  it('takes no hold of anybody its caster fights by the newer rules, and ten off what another notices', () => {
    const battle = fight('5.2.1');
    const [a, b, foe] = ['a', 'b', 'foe'].map((id) => fighterIn(battle, id));
    expect(savesIn(enthral(battle, rolls(FAIL), { targets: ['b', 'foe'] }))).toEqual([['b', false, 'plain']]);
    expect([passivePerceptionOf(battle, b), passivePerceptionOf(battle, foe)]).toEqual([4, 14]);
    expect(a.holding).toBe('enthrall');
    battle.turn = 'b';
    expect(search(battle, b, rolls([15, 20]))[0]).toMatchObject({ is: 'search', roll: { total: 5 } });
  });

  it('is nothing one left to itself casts in a fight', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const battle = fight(edition);
      const a = fighterIn(battle, 'a');
      expect(bestAim(battle, a, useOf(battle), temperOf(a)).worth).toBeLessThanOrEqual(0);
    }
  });
});
