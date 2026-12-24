import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { ETHEREAL, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { canSee, noticesWell } from '@axe/domain/rules5e/conditions';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const HARDY = { hp: 500 };
const COLS = 40;

describe('a robe of eyes', () => {
  describe.each(['5.1', '5.2.1'] as const)('of %s', (edition) => {
    const robed = (creature: Creature = dummy(HARDY)): Creature => withGear(creature, ['robe-of-eyes'], edition);
    const looking = (creature: Creature, others: Parameters<typeof battleOf>[0], dark = false): Battle => {
      const ground = openGround(COLS, 20);
      if (dark) ground.cells.fill(GROUND.dark);
      return battleOf([['me', creature, 0, 5], ...others], { edition, ground });
    };
    const seen = (battle: Battle): string[] => {
      const me = fighterIn(battle, 'me');
      return battle.fighters.filter((one) => one !== me && canSee(battle, me, one)).map(({ id }) => id);
    };
    const others: Parameters<typeof battleOf>[0] = [
      ['foe-near', dummy(HARDY), 24, 5],
      ['foe-far', dummy(HARDY), 25, 5],
    ];

    it('sees in the dark out to 120 feet, and notices the better by sight', () => {
      expect(seen(looking(dummy(HARDY), others, true))).toEqual([]);
      const battle = looking(robed(), others, true);

      expect(seen(battle)).toEqual(['foe-near']);
      const me = fighterIn(battle, 'me');
      expect([noticesWell(battle, me, 'sight'), noticesWell(battle, me, 'hearing')]).toEqual([true, false]);
    });

    it('sees what is invisible, and what is on the ethereal plane, as far', () => {
      const unseen = (battle: Battle): Battle => {
        for (const one of battle.fighters.slice(1)) one.effects.push({ name: 'x', from: 'x', condition: 'invisible' });
        return battle;
      };
      const away = (battle: Battle): Battle => {
        for (const one of battle.fighters.slice(1)) one.within = ETHEREAL;
        return battle;
      };

      expect(seen(unseen(looking(dummy(HARDY), others)))).toEqual([]);
      expect(seen(unseen(looking(robed(), others)))).toEqual(['foe-near']);
      expect(seen(away(looking(dummy(HARDY), others)))).toEqual([]);
      expect(seen(away(looking(robed(), others)))).toEqual(['foe-near']);
    });

    describe('in too much light', () => {
      const lit = (spell: string, aim: object, col: number): { battle: Battle; me: Fighter } => {
        const battle = battleOf(
          [
            ['a', robed(), 5, 5],
            ['foe', casterOf({ [spell]: spell === 'light' ? 0 : 3 }), col, 5],
          ],
          { edition }
        );
        battle.turn = 'foe';
        const foe = fighterIn(battle, 'foe');
        const use = usesOf(battle, foe, 'action').find(
          ({ cast }) => cast?.spell.id === spell && (cast.way ?? 'point') !== 'laid'
        );
        if (!use) throw new Error(`no ${spell}`);
        perform(battle, foe, use, aim, rolls([1, 20]));
        return { battle, me: fighterIn(battle, 'a') };
      };
      const cell = (col: number): number => 5 * 20 + col;
      const isBlind = ({ me }: { me: Fighter }): boolean => me.effects.some((one) => one.condition === 'blinded');

      it('is blinded by daylight called up within 5 feet, and no farther off', () => {
        expect(isBlind(lit('daylight', { at: cell(6) }, 9))).toBe(true);
        expect(isBlind(lit('daylight', { at: cell(7) }, 9))).toBe(false);
      });

      it('is blinded by light cast on it, which is easier to get over', () => {
        if (edition !== '5.1') return;
        const one = lit('light', { targets: ['a'] }, 6);
        expect(isBlind(one)).toBe(true);
        endTurn(one.battle, one.me, rolls([11, 20]));
        expect(isBlind(one)).toBe(false);
      });

      it('sees again on a save as one of its turns ends, against 15', () => {
        const one = lit('daylight', { at: cell(6) }, 9);

        endTurn(one.battle, one.me, rolls([14, 20]));
        expect(isBlind(one)).toBe(true);
        endTurn(one.battle, one.me, rolls([15, 20]));
        expect(isBlind(one)).toBe(false);
      });
    });
  });
});
