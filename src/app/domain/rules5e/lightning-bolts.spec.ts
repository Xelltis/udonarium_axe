import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { strike, strikeThing } from '@axe/domain/rules5e/blows';
import { bestAim, bestPlan, temperOf } from '@axe/domain/rules5e/choose';
import { doByHand } from '@axe/domain/rules5e/hand';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { thingIn } from '@axe/domain/rules5e/struck-things';
import { usesOf } from '@axe/domain/rules5e/uses';
import { blowOfItem, BY_POWER } from '@axe/domain/rules5e/weapons';
import { battleOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { armedHero, blowOf } from '@axe/testing/rules5e-weapons';
import { describe, expect, it } from 'vitest';

const JAVELIN = 'javelin-of-lightning/Javelin';
const PLAIN = blowOfItem(JAVELIN);
const BOLT = `${BY_POWER}${PLAIN}`;
const EDITIONS = ['5.1', '5.2.1'] as const;

/** One with a javelin of lightning, a foe so many cells off and another half the way there, with a friend beside that. */
function met(edition: RulesEdition, cells = 10, level = 5): { battle: Battle; me: Fighter } {
  const armed = armedHero('fighter', edition, [{ of: 'javelin', count: 2 }], { level });
  const foe = dummy({ hp: 100, ac: 1 });
  const battle = battleOf(
    [
      ['me', withGear(armed, [JAVELIN], edition), 2, 5],
      ['foe', foe, 2 + cells, 5],
      ['foe-2', foe, 2 + Math.floor(cells / 2), 5],
      ['friend', dummy({ hp: 100 }), 2 + Math.floor(cells / 2), 6],
    ],
    { edition }
  );
  battle.turn = 'me';
  const me = fighterIn(battle, 'me');
  me.spent = freshTurn();
  return { battle, me };
}

function hurls({ battle, me }: ReturnType<typeof met>, ...dice: Parameters<typeof rolls>): Beat[] {
  const beats = doByHand(battle, me, { key: `action/blow/${BOLT}`, targets: ['foe'] }, rolls(...dice));
  if (!beats) throw new Error('no bolt');
  return beats;
}

describe('a javelin of lightning', () => {
  it('counts with one left to itself for its bolt alone by 5.2.1, and for the blow after that as well by 5.1', () => {
    const worth = (edition: RulesEdition, ac: number): number => {
      const { battle, me } = met(edition);
      const foe = fighterIn(battle, 'foe');
      foe.creature = { ...foe.creature, ac };
      const use = usesOf(battle, me, 'action').find(({ action }) => action.name === BOLT)!;
      return bestAim(battle, me, use, temperOf(me)).worth;
    };
    expect(worth('5.2.1', 14)).toBeCloseTo(worth('5.2.1', 24), 5);
    expect(worth('5.1', 14)).toBeGreaterThan(worth('5.1', 24));
  });

  it('asks those on its way their saves, and then strikes the one it is hurled at, by 5.1', () => {
    const at = met('5.1');
    const beats = hurls(at, [6, 6], [5, 6], [4, 6], [3, 6], [1, 20], [15, 20], [6, 6], [1, 6], [1, 6], [1, 6], [1, 6]);
    expect(beats.filter(({ is }) => is === 'save')).toEqual([expect.objectContaining({ who: 'foe-2', dc: 13 })]);
    expect(dealtTo(beats, 'foe-2')).toEqual({ lightning: 18 });
    const { plus = 0 } = blowOf(at.me.creature, PLAIN);
    expect(dealtTo(beats, 'foe')).toEqual({ piercing: 6 + plus, lightning: 4 });
    expect(beats.find(({ is }) => is === 'use')).toMatchObject({
      targets: ['foe-2'],
      area: { shape: 'line', size: 50 },
    });
    expect(at.battle.dropped).toEqual([{ who: 'me', name: PLAIN, at: 112 }]);
  });

  it('asks the one it is hurled at as well in place of the attack, and is back in the hand, by 5.2.1', () => {
    const at = met('5.2.1');
    const beats = hurls(at, [6, 6], [5, 6], [4, 6], [3, 6], [1, 20], [20, 20]);
    expect(beats.some(({ is }) => is === 'attack')).toBe(false);
    expect(dealtTo(beats, 'foe')).toEqual({ lightning: 18 });
    expect(dealtTo(beats, 'foe-2')).toEqual({ lightning: 9 });
    expect(at.battle.dropped ?? []).toEqual([]);
    expect(at.me.spent.attacked).toEqual(['foe']);
  });

  it.each(EDITIONS)('flies 120 feet, and once a day, as one of the attacks of several, by %s', (edition) => {
    const at = met(edition, 17);
    const of = (): string[] => usesOf(at.battle, at.me, 'action').map(({ action }) => action.name);
    expect(of()).toContain(BOLT);
    hurls(at);
    expect(at.me.used[JAVELIN]).toBe(1);
    expect(at.me.spent.pending).toHaveLength(1);
    at.me.spent = freshTurn();
    expect(of()).not.toContain(BOLT);
    expect(of().includes(PLAIN)).toBe(edition === '5.2.1');
  });

  it.each(EDITIONS)('is hurled by one left to itself where it goes through more than one foe, by %s', (edition) => {
    const { battle, me } = met(edition, 5, 1);
    const hurled = (): string | undefined => bestPlan(battle, me, 'action', 0, temperOf(me))?.use.action.name;
    expect(hurled()).toBe(BOLT);
    me.used[JAVELIN] = 1;
    expect(hurled()).toBe(PLAIN);
  });

  it('passes over whoever magic does nothing to, and takes the reaction of one who hurls it in the turn of another', () => {
    const { battle, me } = met('5.1');
    fighterIn(battle, 'foe-2').stilled = true;
    battle.turn = 'foe';
    const beats = strike(battle, me, blowOf(me.creature, BOLT), fighterIn(battle, 'foe'), rolls());
    expect(beats.find(({ is }) => is === 'use')).toMatchObject({ name: BOLT, as: 'reaction', targets: [] });
    expect(beats.filter(({ is }) => is === 'save')).toEqual([]);
  });

  it('flies at a thing as well, and strikes that after those on its way', () => {
    const { battle, me } = met('5.1');
    const things = [{ id: 'c1', kind: 'sarcophagus', cells: [fighterIn(battle, 'foe').at - 1] }];
    battle.floor = { things: () => things as never, doors: new Set(), natural: false, isKnown: () => true };
    const coffin = thingIn(battle, 'fix:thing:sarcophagus:c1')!;
    const beats = strikeThing(
      battle,
      me,
      blowOf(me.creature, BOLT),
      coffin,
      rolls([6, 6], [6, 6], [6, 6], [6, 6], [1, 20], [19, 20])
    );
    expect(beats.find(({ is }) => is === 'use')).toMatchObject({ targets: ['foe-2'] });
    expect(beats.some(({ is }) => is === 'struck')).toBe(true);
  });
});
