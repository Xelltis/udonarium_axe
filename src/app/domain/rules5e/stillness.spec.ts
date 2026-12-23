import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { canSee, stillnessOf } from '@axe/domain/rules5e/conditions';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { findOut, isFoundBy } from '@axe/domain/rules5e/stillness';
import { doPlain, perform, usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;
const EDITIONS = ['5.1', '5.2.1'] as const;

/** A monster that has kept still, with two about who may notice it: `me` with some passive perception, and `friend`. */
function still(edition: RulesEdition, monster: string, me: Partial<Creature> = {}): Battle {
  return battleOf(
    [
      ['foe', rulesShelf(edition).monster(monster), 8, 5],
      ['me', dummy({ hp: 200, passivePerception: 14, ...me }), 5, 5],
      ['friend', dummy({ hp: 200, passivePerception: 10 }), 5, 12],
    ],
    { edition }
  );
}

const sees = (battle: Battle, id = 'me'): boolean => canSee(battle, fighterIn(battle, id), fighterIn(battle, 'foe'));

describe('a monster nobody notices for keeping still', () => {
  it('is a cube to those whose perception does not come to fifteen, in plain sight', () => {
    for (const edition of EDITIONS) {
      expect(sees(still(edition, 'gelatinous-cube', { passivePerception: 14 })), edition).toBe(false);
      expect(sees(still(edition, 'gelatinous-cube', { passivePerception: 15 })), edition).toBe(true);
    }
  });

  it('is one that looks like a thing to everybody, by the older rules alone', () => {
    const wary = { passivePerception: 40 };
    expect(sees(still('5.1', 'gargoyle', wary))).toBe(false);
    expect(sees(still('5.2.1', 'gargoyle', wary))).toBe(true);
  });

  it('is noticed by all of its own side', () => {
    const battle = still('5.1', 'mimic');
    fighterIn(battle, 'friend').side = 'foes';
    expect([sees(battle), sees(battle, 'friend')]).toEqual([false, true]);
  });

  it('is noticed by anybody once it has moved by the older rules, and by those who saw it move by the newer', () => {
    for (const [edition, noticed] of [
      ['5.1', [true, true]],
      ['5.2.1', [true, false]],
    ] as const) {
      const battle = still(edition, 'gelatinous-cube');
      const ground = openGround(COLS, COLS);
      const cells = new Uint16Array(ground.cells);
      for (let col = 0; col < COLS; col++) cells[at(col, 10)] = 3;
      battle.ground = { ...ground, cells };
      const foe = fighterIn(battle, 'foe');
      walk(battle, foe, [at(8, 5), at(9, 5)], 15, rolls());
      battle.ground = openGround(COLS, COLS);
      expect([sees(battle), sees(battle, 'friend')], edition).toEqual(noticed);
    }
  });

  it('is not noticed by itself, moving with nobody to see it', () => {
    const battle = still('5.2.1', 'gelatinous-cube');
    const foe = fighterIn(battle, 'foe');
    battle.fighters = [foe];
    walk(battle, foe, [at(8, 5), at(9, 5)], 15, rolls());
    expect(foe.at).toBe(at(9, 5));
    expect(foe.noticedBy).toBeUndefined();
  });

  it('is noticed for what it does, but not for hiding', () => {
    for (const edition of EDITIONS) {
      const acts = (does: (battle: Battle, foe: Fighter) => unknown): boolean => {
        const battle = still(edition, 'gelatinous-cube', { reach: 5 } as never);
        fighterIn(battle, 'me').at = at(7, 5);
        does(battle, fighterIn(battle, 'foe'));
        return stillnessOf(fighterIn(battle, 'foe')) === undefined || fighterIn(battle, 'foe').noticedBy !== undefined;
      };
      const strikes = acts((battle, foe) => {
        const use = usesOf(battle, foe, 'action').find(({ action }) => action.name === 'Pseudopod')!;
        perform(battle, foe, use, { targets: ['me'] }, rolls());
      });
      const dodges = acts((battle, foe) => doPlain(battle, foe, 'dodge', 'action', rolls()));
      const hides = acts((battle, foe) => doPlain(battle, foe, 'hide', 'action', rolls()));
      expect([strikes, dodges, hides], edition).toEqual([true, true, false]);
    }
  });

  it('is found by a look about that comes to enough, for all of the side of the one who looks', () => {
    for (const edition of EDITIONS) {
      const looks = (face: number): boolean[] => {
        const battle = still(edition, 'gelatinous-cube', { skills: { perception: 0 } });
        battle.turn = 'me';
        doPlain(battle, fighterIn(battle, 'me'), 'search', 'action', rolls([face, 20], [face, 20]));
        return [sees(battle), sees(battle, 'friend')];
      };
      expect(looks(14), edition).toEqual([false, false]);
      expect(looks(15), edition).toEqual([true, true]);
    }
  });

  it('is no longer hidden once it is found, and is found by whoever has noticed it by its quiet alone', () => {
    const battle = still('5.2.1', 'gelatinous-cube', { skills: { perception: 0 } });
    const [foe, me] = ['foe', 'me'].map((id) => fighterIn(battle, id));
    foe.hidden = 5;
    expect(isFoundBy(battle, me, foe, 10)).toBe(false);
    foe.noticedBy = ['me'];
    expect([isFoundBy(battle, me, foe, 10), isFoundBy(battle, me, foe, 4)]).toEqual([true, false]);
    findOut(battle, me, foe);
    expect(foe.hidden).toBeUndefined();
    expect(foe.noticedBy).toEqual(['me', 'friend']);
  });

  it('is found by no look about at all where it looks like a thing', () => {
    const battle = still('5.1', 'gargoyle', { skills: { perception: 20 } });
    battle.turn = 'me';
    doPlain(battle, fighterIn(battle, 'me'), 'search', 'action', rolls([20, 20], [20, 20]));
    expect(sees(battle)).toBe(false);
  });

  it('is to be found out as it hides as well as for keeping still', () => {
    const battle = still('5.2.1', 'gelatinous-cube', { passivePerception: 16 });
    const foe = fighterIn(battle, 'foe');
    foe.hidden = 17;
    expect(sees(battle)).toBe(false);
    foe.hidden = 16;
    expect(sees(battle)).toBe(true);
  });
});
