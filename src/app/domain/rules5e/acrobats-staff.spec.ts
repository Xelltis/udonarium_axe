import { staffFormOf } from '@axe/domain/rules5e/acrobats-staff';
import type { Beat } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { checkModeOf } from '@axe/domain/rules5e/conditions';
import { gripOf } from '@axe/domain/rules5e/grips';
import { doByHand } from '@axe/domain/rules5e/hand';
import { partOf } from '@axe/domain/rules5e/item-stores';
import { lightOf } from '@axe/domain/rules5e/kindled-weapons';
import { glowsOf } from '@axe/domain/rules5e/light-sources';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { restShort } from '@axe/domain/rules5e/resting';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { usesOf } from '@axe/domain/rules5e/uses';
import { blowOfItem } from '@axe/domain/rules5e/weapons';
import { rolls } from '@axe/testing/rules5e-fights';
import { armedHero, blowOf, type Dueled, dueling } from '@axe/testing/rules5e-weapons';
import { describe, expect, it } from 'vitest';

const STAFF = 'quarterstaff-of-the-acrobat/Quarterstaff';
const BLOW = blowOfItem(STAFF);
const FORM = partOf(STAFF, 'form');

/** A fighter with the staff in hand, a foe so many cells off. */
function met(cells = 1): Dueled {
  const armed = armedHero('fighter', '5.2.1', [{ of: 'quarterstaff', count: 1 }], {
    level: 5,
    picks: { people: 'dwarf', past: 'criminal' },
  });
  const fight = dueling(withGear(armed, [STAFF], '5.2.1'), '5.2.1', cells);
  fight.battle.turn = 'me';
  fight.me.grip = [BLOW];
  return fight;
}

function turnsInto({ battle, me }: Dueled, way: string): Beat[] | null {
  me.spent = freshTurn();
  return doByHand(battle, me, { key: `bonus/spell/${FORM}/0/${way}` }, rolls());
}

const strikes = ({ battle, me }: Dueled): boolean => {
  me.spent = freshTurn();
  return usesOf(battle, me, 'action').some(({ action }) => action.name === BLOW);
};
const ways = ({ battle, me }: Dueled) => {
  me.spent = freshTurn();
  return usesOf(battle, me, 'bonus').flatMap(({ cast }) => (cast?.spell.id === FORM ? [cast.way] : []));
};

describe('a staff of acrobats', () => {
  it('is turned into a pole, a rod and a staff again with the bonus action', () => {
    const fight = met();
    expect(ways(fight)).toEqual(['pole', 'rod']);
    turnsInto(fight, 'pole');
    expect([fight.me.spent.bonus, ways(fight), strikes(fight)]).toEqual([true, ['staff', 'rod'], false]);
    turnsInto(fight, 'rod');
    expect([ways(fight), strikes(fight)]).toEqual([['staff', 'pole'], false]);
    turnsInto(fight, 'staff');
    expect([ways(fight), strikes(fight)]).toEqual([['pole', 'rod'], true]);
  });

  it('has its bearer do the better at acrobatics as a staff or a pole in their hand', () => {
    const fight = met();
    const { battle, me } = fight;
    const helps = (): boolean => checkModeOf(battle, me, 'dex', 0, 0, 'acrobatics') === 'advantage';
    const found = [helps()];
    turnsInto(fight, 'pole');
    found.push(helps());
    turnsInto(fight, 'rod');
    found.push(helps());
    turnsInto(fight, 'staff');
    me.grip = [];
    found.push(helps());
    expect(found).toEqual([true, true, false, false]);
  });

  it('is thrown and flies back to the hand', () => {
    const { battle, me } = met(6);
    const beats = doByHand(battle, me, { key: `action/blow/${BLOW}`, targets: ['foe'] }, rolls([15, 20]));
    expect(beats?.find(({ is }) => is === 'attack')).toMatchObject({ far: true, hit: true });
    expect([gripOf(battle, me), battle.dropped ?? []]).toEqual([[BLOW], []]);
    expect(blowOf(me.creature, BLOW)).toMatchObject({ returns: true, range: [30, 120] });
  });

  it('goes on shedding its light as it is thrown', () => {
    const { battle, me } = met(6);
    doByHand(battle, me, { key: `bonus/spell/${lightOf(STAFF)}/0` }, rolls());
    expect(glowsOf(battle)).toHaveLength(1);
    doByHand(battle, me, { key: `action/blow/${BLOW}`, targets: ['foe'] }, rolls([15, 20]));
    expect(glowsOf(battle)).toHaveLength(1);
  });

  it('turns aside what flies as well, and has nothing else turn forms', () => {
    const { creature } = met().me;
    expect(creature.reactions?.find(({ name }) => name === partOf(STAFF, 'deflection'))).toMatchObject({ range: 120 });
    expect([staffFormOf(FORM)?.id, staffFormOf('flame-tongue/Longsword:form')]).toEqual([FORM, undefined]);
  });

  it('turns an attack aside once between two rests, as a staff in hand alone', () => {
    const strikesAt = (fight: Dueled, draw: Draw): boolean | undefined => {
      const { battle, me, foe } = fight;
      battle.turn = 'foe';
      foe.spent = freshTurn();
      me.reacted = false;
      const beats = doByHand(battle, foe, { key: 'action/blow/Club', targets: ['me'] }, draw) ?? [];
      return beats.some((one) => one.is === 'use' && one.who === 'me' && one.as === 'reaction');
    };
    const { me } = met();
    const barely = () => rolls([me.creature.ac - 4, 20]);
    const fight = met();
    expect([strikesAt(fight, barely()), strikesAt(fight, barely())]).toEqual([true, false]);
    restShort(fight.me, rolls());
    expect(strikesAt(fight, barely())).toBe(true);
    const asPole = met();
    turnsInto(asPole, 'pole');
    const away = met();
    away.me.grip = [];
    expect([strikesAt(asPole, barely()), strikesAt(away, barely())]).toEqual([false, false]);
  });

  it('is made a staff again by one left to itself, and nothing else', () => {
    const fight = met();
    const worth = (way: string): number => {
      fight.me.spent = freshTurn();
      const use = usesOf(fight.battle, fight.me, 'bonus').find(
        ({ cast }) => cast?.spell.id === FORM && cast.way === way
      );
      return bestAim(fight.battle, fight.me, use!, temperOf(fight.me)).worth;
    };
    expect([worth('pole'), worth('rod')]).toEqual([0, 0]);
    turnsInto(fight, 'pole');
    expect(worth('staff')).toBeGreaterThan(0);
  });
});
