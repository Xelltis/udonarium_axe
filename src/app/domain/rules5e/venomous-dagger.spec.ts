import { type Beat, freshTurn } from '@axe/domain/rules5e/battle';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { pickUp } from '@axe/domain/rules5e/dropped-weapons';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { partOf } from '@axe/domain/rules5e/item-stores';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { type Creature, RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { usesOf } from '@axe/domain/rules5e/uses';
import { blowOfItem } from '@axe/domain/rules5e/weapons';
import { dealtTo, rolls } from '@axe/testing/rules5e-fights';
import { armedHero, type Dueled, dueling } from '@axe/testing/rules5e-weapons';
import { describe, expect, it } from 'vitest';

const DAGGER = 'dagger-of-venom/Dagger';
const VENOM = partOf(DAGGER, 'venom');
const HIT: [number, number] = [15, 20];
const MISS: [number, number] = [1, 20];
/** What the dagger deals, and its poison. */
const DICE: [number, number][] = [
  [3, 4],
  [5, 10],
  [6, 10],
];
const FAIL: [number, number] = [2, 20];
const SAVED: [number, number] = [19, 20];

/** A fighter with a dagger of venom in hand, a foe so many cells off. */
function met(edition: RulesEdition, cells = 1, foe: Partial<Creature> = {}): Dueled {
  const picks = { people: 'dwarf', past: 'criminal' };
  const armed = armedHero('fighter', edition, [{ of: 'dagger', count: 1 }], { level: 5, picks });
  const fight = dueling(withGear(armed, [DAGGER], edition), edition, cells, foe);
  fight.battle.turn = 'me';
  fight.me.grip = [blowOfItem(DAGGER)];
  fight.foe.reacted = true;
  return fight;
}

/** Coats the dagger in a turn of its own. */
function coat({ battle, me }: Dueled, edition: RulesEdition): Beat[] | null {
  me.spent = freshTurn();
  return doByHand(battle, me, { key: `${edition === '5.1' ? 'action' : 'bonus'}/spell/${VENOM}/0` }, rolls());
}

/** Strikes with the dagger in a turn of its own. */
function strikes({ battle, me }: Dueled, draw: Draw, by = blowOfItem(DAGGER)): Beat[] {
  me.spent = freshTurn();
  return doByHand(battle, me, { key: `action/blow/${by}`, targets: ['foe'] }, draw) ?? [];
}

describe('a dagger of venom', () => {
  it('counts for more with one left to itself once it is coated', () => {
    const fight = met('5.2.1');
    const worth = (): number => {
      fight.me.spent = freshTurn();
      const use = usesOf(fight.battle, fight.me, 'action').find(({ action }) => action.name === blowOfItem(DAGGER))!;
      return bestAim(fight.battle, fight.me, use, temperOf(fight.me)).worth;
    };
    const plain = worth();
    coat(fight, '5.2.1');
    expect(worth()).toBeGreaterThan(plain + 3);
  });

  it('is coated with an action by the older rules and a bonus action by the newer, once till dawn', () => {
    for (const edition of RULES_EDITIONS) {
      const fight = met(edition);
      expect(coat(fight, edition)).not.toBeNull();
      expect([fight.me.spent.action ?? false, fight.me.spent.bonus ?? false]).toEqual([
        edition === '5.1',
        edition !== '5.1',
      ]);
      expect(fight.me.used).toMatchObject({ [DAGGER]: 1 });
      expect(coat(fight, edition)).toBeNull();
    }
  });

  it.each(RULES_EDITIONS)('poisons the first creature hit with it alone, where that fails its save (%s)', (edition) => {
    const fight = met(edition);
    expect(dealtTo(strikes(fight, rolls(HIT)), 'foe')).not.toHaveProperty('poison');
    coat(fight, edition);
    expect(strikes(fight, rolls(MISS)).some(({ is }) => is === 'save')).toBe(false);
    const beats = strikes(fight, rolls(HIT, ...DICE, FAIL));
    expect(beats.find(({ is }) => is === 'save')).toMatchObject({ who: 'foe', ability: 'con', dc: 15, made: false });
    expect(dealtTo(beats, 'foe')).toHaveProperty('poison', 11);
    expect(fight.foe.effects).toContainEqual(expect.objectContaining({ condition: 'poisoned', turns: 10 }));
    expect(strikes(fight, rolls(HIT)).some(({ is }) => is === 'save')).toBe(false);
  });

  it('does nothing more to one that makes its save, and is off the blade by that hit as well', () => {
    const fight = met('5.2.1');
    coat(fight, '5.2.1');
    const beats = strikes(fight, rolls(HIT, ...DICE, SAVED));
    expect(dealtTo(beats, 'foe')).not.toHaveProperty('poison');
    expect(fight.foe.effects).toEqual([]);
    expect(strikes(fight, rolls(HIT)).some(({ is }) => is === 'save')).toBe(false);
  });

  it('stays coated as it is thrown and misses, for whoever threw it to take up again', () => {
    const fight = met('5.2.1', 4);
    coat(fight, '5.2.1');
    strikes(fight, rolls(MISS));
    expect(fight.battle.dropped?.map(({ name }) => name)).toEqual([blowOfItem(DAGGER)]);
    [fight.me.at, fight.foe.at] = [fight.foe.at, fight.foe.at + 1];
    fight.me.spent = freshTurn();
    pickUp(fight.battle, fight.me, blowOfItem(DAGGER));
    expect(strikes(fight, rolls(HIT, ...DICE, FAIL)).some(({ is }) => is === 'save')).toBe(true);
  });

  it('stays on it as another weapon hits', () => {
    const fight = met('5.2.1');
    coat(fight, '5.2.1');
    expect(strikes(fight, rolls(HIT), 'Dagger').some(({ is }) => is === 'attack')).toBe(true);
    fight.me.grip = [blowOfItem(DAGGER)];
    expect(strikes(fight, rolls(HIT, ...DICE, FAIL)).some(({ is }) => is === 'save')).toBe(true);
  });

  it('dries off within a minute, and coats nothing but itself', () => {
    const fight = met('5.2.1');
    coat(fight, '5.2.1');
    expect(fight.me.effects).toContainEqual(expect.objectContaining({ name: VENOM, turns: 10 }));
    fight.me.grip = [];
    fight.me.used = {};
    fight.me.spent = freshTurn();
    const offered = handUsesOf(fight.battle, fight.me).find(({ name }) => name === VENOM);
    expect(offered?.isReady ?? false).toBe(false);
  });

  it('is worth coating to one left to itself but against those no poison harms', () => {
    const worth = (foe: Partial<Creature> = {}, cells = 1): number => {
      const { battle, me } = met('5.2.1', cells, foe);
      const use = usesOf(battle, me, 'bonus').find(({ cast }) => cast?.spell.id === VENOM);
      return bestAim(battle, me, use!, temperOf(me)).worth;
    };
    expect(worth()).toBeGreaterThan(5);
    expect(worth({ saves: [0, 0, 10, 0, 0, 0] })).toBeLessThan(worth() / 2);
    expect(worth({ immune: ['poison'], conditionImmune: ['poisoned'] })).toBe(0);
    expect(worth({}, 14)).toBe(0);
  });
});
