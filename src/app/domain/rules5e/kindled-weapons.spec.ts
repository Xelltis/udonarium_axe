import type { CarriedWeapon } from '@axe/domain/rules5e/arming';
import { askingWith } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { castAhead } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { dropHeld } from '@axe/domain/rules5e/dropped-weapons';
import { doByHand } from '@axe/domain/rules5e/hand';
import { handleOne } from '@axe/domain/rules5e/hands';
import { lightOf } from '@axe/domain/rules5e/kindled-weapons';
import { glowsOf } from '@axe/domain/rules5e/light-sources';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { restLong } from '@axe/domain/rules5e/resting';
import { RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { usesOf } from '@axe/domain/rules5e/uses';
import { blowOfItem } from '@axe/domain/rules5e/weapons';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { dealtTo, rolls } from '@axe/testing/rules5e-fights';
import { armedHero, type Dueled, dueling } from '@axe/testing/rules5e-weapons';
import { describe, expect, it } from 'vitest';

const TONGUE = 'flame-tongue/Longsword';
const SHARP = 'sword-of-sharpness/Longsword';
const STAFF = 'quarterstaff-of-the-acrobat/Quarterstaff';

/** A fighter with a magic weapon in hand, or one put away, a foe beside. */
function met(id: string, edition: RulesEdition, isHeld = true): Dueled {
  const of = id.split('/')[1].toLowerCase() as CarriedWeapon['of'];
  const armed = armedHero('fighter', edition, [{ of, count: 1 }], {
    level: 5,
    picks: { people: 'dwarf', past: 'criminal' },
  });
  const fight = dueling(withGear(armed, [id], edition), edition);
  fight.battle.turn = 'me';
  fight.me.grip = isHeld ? [blowOfItem(id)] : [];
  return fight;
}

function speaks(battle: Battle, me: Fighter, id: string, draw: Draw = rolls()): Beat[] | null {
  const key = `bonus/spell/${lightOf(id)}/0`;
  return doByHand(battle, me, { key }, draw);
}

function blows({ battle, me }: Dueled, id: string, draw: Draw): Beat[] {
  me.spent = freshTurn();
  return doByHand(battle, me, { key: `action/blow/${blowOfItem(id)}`, targets: ['foe'] }, draw) ?? [];
}

const shed = (battle: Battle) => glowsOf(battle).map((glow) => glow.shed);

function inTheDark(battle: Battle): void {
  const ground = openGround(20, 20);
  battle.ground = { ...ground, cells: ground.cells.map(() => GROUND.dark) };
}

describe('a flame tongue', () => {
  it.each(RULES_EDITIONS)('burns only once its word is spoken with the bonus action, by %s', (edition) => {
    const fight = met(TONGUE, edition);
    const { battle, me } = fight;
    expect(dealtTo(blows(fight, TONGUE, rolls([15, 20])), 'foe')).not.toHaveProperty('fire');
    expect(speaks(battle, me, TONGUE)).not.toBeNull();
    expect(me.spent.bonus).toBe(true);
    expect(shed(battle)).toEqual([{ bright: 40, dim: 40 }]);
    const burnt = blows(fight, TONGUE, rolls([15, 20], [4, 8], [3, 6], [2, 6]));
    expect(dealtTo(burnt, 'foe')).toMatchObject({ fire: 5 });
    me.spent = freshTurn();
    speaks(battle, me, TONGUE);
    expect(shed(battle)).toEqual([]);
    expect(dealtTo(blows(fight, TONGUE, rolls([15, 20])), 'foe')).not.toHaveProperty('fire');
  });

  it('burns none by what is struck with the other hand', () => {
    const fight = met(TONGUE, '5.2.1');
    const { battle, me } = fight;
    speaks(battle, me, TONGUE);
    me.grip = [blowOfItem(TONGUE), 'Longsword'];
    me.spent = freshTurn();
    const beats = doByHand(battle, me, { key: 'action/blow/Longsword', targets: ['foe'] }, rolls([15, 20])) ?? [];
    expect(dealtTo(beats, 'foe')).toHaveProperty('slashing');
    expect(dealtTo(beats, 'foe')).not.toHaveProperty('fire');
    expect(shed(battle)).toHaveLength(1);
  });

  it('sets itself alight, and no weapon in the other hand that strikes harder', () => {
    const TINY = 'flame-tongue/Shortsword';
    const fight = met(TINY, '5.2.1');
    const { battle, me } = fight;
    me.creature = withGear(
      armedHero('fighter', '5.2.1', [{ of: 'longsword', count: 1 }], { picks: { people: 'dwarf', past: 'criminal' } }),
      [TINY],
      '5.2.1'
    );
    me.grip = [blowOfItem(TINY), 'Longsword'];
    speaks(battle, me, TINY);
    expect(me.effects.flatMap(({ boon }) => (boon?.arms ? [boon.arms.weapon] : []))).toEqual([blowOfItem(TINY)]);
  });

  it('is lit in hand alone, and goes out as it is put away, let fall or laid down for the night', () => {
    const away = met(TONGUE, '5.2.1', false);
    expect(speaks(away.battle, away.me, TONGUE)).toBeNull();
    const ways: ((one: Dueled) => void)[] = [
      ({ battle, me }) => handleOne(battle, me, blowOfItem(TONGUE), false),
      ({ battle, me }) => dropHeld(battle, me),
      ({ me }) => restLong(me, '5.2.1'),
    ];
    for (const way of ways) {
      const fight = met(TONGUE, '5.2.1');
      speaks(fight.battle, fight.me, TONGUE);
      expect(shed(fight.battle)).toHaveLength(1);
      way(fight);
      expect(shed(fight.battle)).toEqual([]);
    }
  });

  it('goes out as it is put away, and a spell that lasts on a weapon does not', () => {
    const { battle, me } = met(TONGUE, '5.2.1');
    speaks(battle, me, TONGUE);
    me.grip = [blowOfItem(TONGUE), 'Longsword'];
    me.effects.push({ name: 'magic-weapon', from: 'me', boon: { arms: { weapon: 'Longsword', magical: true } } });
    for (const name of [blowOfItem(TONGUE), 'Longsword']) {
      me.spent = freshTurn();
      handleOne(battle, me, name, false);
    }
    expect([me.grip, me.effects.flatMap(({ boon }) => (boon?.arms ? [boon.arms.weapon] : []))]).toEqual([
      [],
      ['Longsword'],
    ]);
  });

  it('is lit by one left to itself with a foe at hand, and not put out again', () => {
    const { battle, me, foe } = met(TONGUE, '5.2.1');
    const worth = (): number => {
      me.spent = freshTurn();
      const use = usesOf(battle, me, 'bonus').find(({ cast }) => cast?.spell.id === lightOf(TONGUE));
      return bestAim(battle, me, use!, temperOf(me)).worth;
    };
    expect(worth()).toBeGreaterThan(5);
    const { at } = foe;
    foe.at = at + 13;
    expect(worth()).toBe(0);
    foe.at = at;
    speaks(battle, me, TONGUE);
    expect(worth()).toBe(0);
  });
});

describe('a sword of sharpness', () => {
  it('sheds light at a word by the older rules, at no cost, and none by the newer', () => {
    const { battle, me } = met(SHARP, '5.1');
    speaks(battle, me, SHARP);
    expect([shed(battle), me.spent.bonus ?? false, me.spent.action ?? false]).toEqual([
      [{ bright: 10, dim: 10 }],
      false,
      false,
    ]);
    speaks(battle, me, SHARP);
    expect(shed(battle)).toEqual([]);
    const newer = met(SHARP, '5.2.1');
    expect(speaks(newer.battle, newer.me, SHARP)).toBeNull();
  });

  it('is of no worth to light to one left to itself', () => {
    const { battle, me } = met(SHARP, '5.1');
    const use = usesOf(battle, me, 'bonus').find(({ cast }) => cast?.spell.id === lightOf(SHARP));
    expect(bestAim(battle, me, use!, temperOf(me)).worth).toBe(0);
  });
});

describe('the light of a staff of acrobats', () => {
  it('is dim, and lit with the bonus action', () => {
    const { battle, me } = met(STAFF, '5.2.1');
    speaks(battle, me, STAFF);
    expect([shed(battle), me.spent.bonus]).toEqual([[{ bright: 0, dim: 10 }], true]);
  });

  it('is asked about as a fight begins in the dark', () => {
    const through = (picks: string[]) =>
      askedThrough(
        () => {
          const fight = met(STAFF, '5.2.1');
          inTheDark(fight.battle);
          return fight.battle;
        },
        (battle, draw) => castAhead(battle, battle.fighters[0], draw),
        rolls(),
        picks
      );
    const lit = through([lightOf(STAFF)]);
    expect(lit.asked.map(({ about }) => about.is)).toEqual(['kindles']);
    expect(shed(lit.battle)).toEqual([{ bright: 0, dim: 10 }]);
    expect(shed(through([]).battle)).toEqual([]);
  });

  it('is not asked about in the light, nor with the staff put away', () => {
    const { battle, me } = met(STAFF, '5.2.1');
    battle.asking = askingWith(() => false, []);
    castAhead(battle, me, rolls());
    inTheDark(battle);
    me.grip = [];
    castAhead(battle, me, rolls());
    expect(shed(battle)).toEqual([]);
  });

  it('is lit by one left to itself where it is dark', () => {
    const { battle, me } = met(STAFF, '5.2.1');
    inTheDark(battle);
    castAhead(battle, me, rolls());
    expect(shed(battle)).toHaveLength(1);
    handleOne(battle, me, blowOfItem(STAFF), false);
    expect(shed(battle)).toEqual([]);
  });
});
