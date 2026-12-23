import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf, freshTurn } from '@axe/domain/rules5e/battle';
import { burdenOf } from '@axe/domain/rules5e/burdens';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { facesOf, type FateCard } from '@axe/domain/rules5e/fateful-cards';
import { shelterOf } from '@axe/domain/rules5e/domes';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { itemBehind, placeOf, withGear } from '@axe/domain/rules5e/magic-items';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];

const hero = (gear: string[], edition: RulesEdition, role: AdventurerRole): Creature => {
  const { spells } = rulesShelf(edition);
  return withGear(adventurerOf(role, 9, edition, { spells, seed: 'odd', clothes: { shield: false } }), gear, edition);
};

interface Set {
  readonly gear?: string[];
  readonly pouch?: Record<string, number>;
  readonly foe?: Partial<Creature>;
  readonly at?: number;
  readonly role?: AdventurerRole;
}

function fight(edition: RulesEdition, { gear = [], pouch, foe, at = 8, role = 'fighter' }: Set) {
  const battle: Battle = battleOf(
    [
      ['me', hero(gear, edition, role), 5, 5],
      ['foe', dummy({ hp: 300, ...foe }), at, 5],
    ],
    { edition }
  );
  if (pouch) battle.pouch = { ...pouch };
  const [me, other] = ['me', 'foe'].map((id) => fighterIn(battle, id));
  if (gear.length > 0) me.grip = gear.filter((id) => placeOf(itemBehind(id)!) === 'hand');
  return { battle, me, foe: other };
}

function keyOf(battle: Battle, me: Fighter, name: RegExp): string {
  battle.turn = me.id;
  const all = handUsesOf(battle, me);
  const found = all.find(({ key, isReady }) => isReady && name.test(key)) ?? all.find(({ key }) => name.test(key));
  if (!found) throw new Error(`no ${name}: ${all.map(({ key }) => key).join(' ')}`);
  return found.key;
}

type Dice = Parameters<typeof rolls>;

function does(battle: Battle, who: Fighter, name: RegExp, on: string[] | number, ...dice: Dice): Beat[] {
  battle.turn = who.id;
  who.spent = freshTurn();
  const key = keyOf(battle, who, name);
  const aim = typeof on === 'number' ? { targets: [], at: on } : { targets: on };
  const beats = doByHand(battle, who, { key, ...aim }, rolls(...dice));
  if (!beats) throw new Error(`${key} cannot be done`);
  return beats;
}

const below = ({ ground }: Battle, { at }: Fighter, rows: number, cols = 0): number =>
  at + rows * ground.grid.cols + cols;

describe.each(EDITIONS)('a deck whose cards befall whoever draws them, by the %s rules', (edition) => {
  const isOlder = edition === '5.1';
  const DECK = isOlder ? 'deck-of-many-things' : 'mysterious-deck';
  const faceOf = (card: FateCard): number => {
    const { faces } = facesOf(edition, true);
    return faces.find(([, one]) => one === card)![0];
  };
  const draws = (card: FateCard, ...dice: Dice) => {
    const met = fight(edition, { gear: [DECK, 'ring-of-protection'] });
    const { sides } = facesOf(edition, true);
    const beats = does(met.battle, met.me, new RegExp(DECK), [], [faceOf(card), sides], ...dice);
    return { ...met, beats };
  };

  it('has thirteen cards or all of them, by the die thrown for it as it is found', () => {
    const cardsIn = (isWhole: boolean): number => new Set(facesOf(edition, isWhole).faces.map(([, card]) => card)).size;
    expect([cardsIn(false), cardsIn(true)]).toEqual([13, 22]);
    const { battle, me } = fight(edition, { gear: [DECK] });
    me.used[`${DECK}:cards`] = 60;
    const { sides, faces } = facesOf(edition, false);
    const beats = does(battle, me, new RegExp(DECK), [], [faces[0][0], sides]);
    expect(beats).toContainEqual(expect.objectContaining({ is: 'wonder', sides, came: faces[0][1] }));
  });

  it('curses with the euryale, shuts away in the donjon and takes the soul with the void', () => {
    expect(boonsOf(draws('euryale').me).some(({ everySave }) => everySave === -2)).toBe(true);
    expect(draws('donjon').me.gone).toBe(true);
    expect(hasCondition(draws('void').me, 'incapacitated')).toBe(true);
  });

  it('grants wishes with the moon, and two points of an ability for good with the star', () => {
    const moon = draws('moon', [2, 3]);
    expect(moon.me.effects.find(({ name }) => name === 'wish')?.boon?.casts?.wishes).toBe(2);
    const star = draws('star');
    expect(star.battle.gearCame).toEqual([{ who: 'me', id: 'gift-of-the-star/str', as: 'learnt' }]);
  });

  it('sends death itself with the skull, half as hard to bring down as who drew it', () => {
    const { battle, me } = draws('skull');
    const death = battle.fighters.find(({ creature }) => creature.id === 'avatar-of-death')!;
    expect([death.side, death.maxHp]).toEqual(['foes', Math.floor(me.maxHp / 2)]);
  });

  it('takes all that is magic with the talons, and brings a knight to serve', () => {
    expect(draws('talons').me.creature.gear).toEqual([]);
    const { battle } = draws('knight');
    expect(battle.fighters.at(-1)).toMatchObject({ side: 'party', calledBy: 'me' });
  });

  it('dulls the wits, and is without a fool that has been drawn', () => {
    const puzzle = draws('puzzle', [3, 4]);
    expect(puzzle.me.effects.some(({ lowers }) => lowers !== undefined)).toBe(true);
    const { sides } = facesOf(edition, true);
    const fool = draws('fool', [faceOf('euryale'), sides]);
    expect([fool.me.used[`${DECK}:fool`], fool.beats.filter(({ is }) => is === 'wonder').length]).toEqual([1, 2]);
  });
});

describe.each(EDITIONS)('oddments, by the %s rules', (edition) => {
  it('a rod opens a paradise for two hundred days shared out among those who stay there', () => {
    const { battle, me } = fight(edition, { gear: ['rod-of-security'] });
    battle.fighters.push({ ...me, id: 'pal', at: me.at + 1 }, { ...me, id: 'third', at: me.at + 2 });
    does(battle, me, /rod-of-security/, []);
    expect(shelterOf(battle, [me])).toEqual({ as: 'dwelling', spell: 'rod-of-security', seconds: 66 * 24 * 60 * 60 });
  });

  const isOlder = edition === '5.1';

  it('a sphere of annihilation goes where whoever masters it points it, or comes at them', () => {
    const place = () => {
      const met = fight(edition, { gear: ['sphere-of-annihilation'], role: 'wizard', at: 9 });
      does(met.battle, met.me, /sphere-of-annihilation\//, met.me.at + 5);
      return met;
    };
    const { battle, me, foe } = place();
    expect(battle.standing[0].centre).toBe(me.at + 5);
    does(battle, me, /sphere-of-annihilation:moves/, foe.at, [20, 20], [1, 20]);
    const isMoved = battle.standing[0].centre === foe.at;
    expect([isMoved, foe.hp < 300]).toEqual([
      battle.standing[0].centre !== me.at + 3,
      battle.standing[0].centre === foe.at || foe.hp < 300,
    ]);
    const missed = place();
    does(missed.battle, missed.me, /sphere-of-annihilation:moves/, missed.foe.at, [1, 20], [20, 20]);
    expect(missed.battle.standing[0].centre).toBe(missed.me.at + 3);
  });

  it('a bag of beans blows up as it is emptied', () => {
    const { battle, me, foe } = fight(edition, { gear: ['bag-of-beans'], at: 7 });
    does(battle, me, /bag-of-beans:dump/, me.at + 1);
    expect([foe.hp < 300, me.creature.gear?.length]).toEqual([true, isOlder ? 0 : 1]);
  });

  it('a deck of illusions leaves the image of what is on the card, whose sight fools whoever sees it', () => {
    const { battle, me } = fight(edition, { gear: ['deck-of-illusions'] });
    const beats = does(battle, me, /deck-of-illusions/, below(battle, me, 3), [1, isOlder ? 34 : 100]);
    expect(beats).toContainEqual(expect.objectContaining({ is: 'wonder', came: 'adult-red-dragon' }));
    expect(battle.standing.map(({ spell, dc }) => [spell, dc])).toEqual([['wonder-image-15', 15]]);
  });

  it('shackles keep whoever is bound by them on their plane, and are at hand again once they are off', () => {
    const { battle, me, foe } = fight(edition, { gear: ['dimensional-shackles'], at: 6 });
    foe.effects.push({ name: 'x', from: 'me', condition: 'incapacitated' });
    does(battle, me, /dimensional-shackles$/, ['foe']);
    expect([boonsOf(foe).some(({ planebound }) => planebound), me.used['dimensional-shackles']]).toEqual([true, 1]);
    does(battle, me, /dimensional-shackles:takes-off/, []);
    expect([boonsOf(foe).some(({ planebound }) => planebound), me.used['dimensional-shackles']]).toEqual([false, 0]);
  });

  it('a fortress grows where nobody is left standing', () => {
    const { battle, me, foe } = fight(edition, { gear: ['instant-fortress'], at: 7 });
    does(battle, me, /instant-fortress/, me.at + 1);
    settleStanding(battle, rolls());
    expect([foe.hp < 300, battle.standing[0].fills]).toEqual([isOlder, { at: me.at + 1, span: 4 }]);
  });

  it('an orb of a dragon lends its spells to whoever has power over it, and has power over whoever has not', () => {
    const peered = (face: number) => {
      const met = fight(edition, { gear: ['dragon-orb'] });
      does(met.battle, met.me, /dragon-orb:peer/, [], [face, 20], [face, 20]);
      met.me.spent = freshTurn();
      const all = handUsesOf(met.battle, met.me);
      return { ...met, isLent: all.some(({ key, isReady }) => isReady && /death-ward.*dragon-orb/.test(key)) };
    };
    const [over, under] = [peered(20), peered(1)];
    expect([over.isLent, hasCondition(over.me, 'charmed')]).toEqual([true, false]);
    expect([under.isLent, hasCondition(under.me, 'charmed')]).toEqual([false, true]);
  });

  it('a robe of useful items gives what its patches stand for', () => {
    const { battle, me } = fight(edition, { gear: ['robe-of-useful-items'], pouch: {} });
    battle.goods = {};
    does(battle, me, /robe-of-useful-items:rope/, []);
    does(battle, me, /robe-of-useful-items:patch/, [], [60, 100]);
    expect([battle.goods, battle.pouch, me.used['robe-of-useful-items:rope']]).toEqual([
      { rope: 1 },
      { 'potion-of-healing': 4 },
      1,
    ]);
  });

  it('a book read for six days has its reader the better for it for good', () => {
    const { battle, me } = fight(edition, { pouch: { 'tome-of-understanding': 1 } });
    battle.leisure = true;
    does(battle, me, /tome-of-understanding/, []);
    expect([battle.gearCame, battle.pouch]).toEqual([[{ who: 'me', id: 'gift-of-a-book/wis', as: 'learnt' }], {}]);
    const read = withGear(hero([], edition, 'fighter'), ['gift-of-a-book/wis'], edition);
    expect(read.scores[4] - hero([], edition, 'fighter').scores[4]).toBe(2);
  });

  it('a bag of holding bears what is in it', () => {
    const { me } = fight(edition, { gear: ['bag-of-holding'] });
    const bare = fight(edition, {}).me;
    const shared = { copper: 100 * 50 * 100 };
    const loadOf = (one: Fighter) => burdenOf([one], shared, edition, () => undefined).load;
    expect(loadOf(bare) - loadOf(me)).toBe(100);
  });
});

it('a hat of many spells has a wizard cast one they do not know, or something else altogether', () => {
  const hat = 'hat-of-many-spells';
  const pulled = (level: number, ...dice: Dice) => {
    const met = fight('5.2.1', { gear: [hat], role: 'wizard' });
    met.battle.turn = 'me';
    const key = handUsesOf(met.battle, met.me).find(
      (one) => one.isReady && one.key.includes(hat) && one.slot === level && one.asks === 'nothing' && !one.chants
    )!.key;
    met.me.spent = freshTurn();
    const beats = doByHand(met.battle, met.me, { key, targets: [] }, rolls(...dice))!;
    return { ...met, beats, slots: met.me.used[`slot:${level}`] };
  };
  const made = pulled(1, [20, 20]);
  expect([made.beats.some(({ is }) => is === 'wonder'), made.me.used[hat], made.slots]).toEqual([false, 1, 1]);
  const missed = pulled(5, [1, 20], [53, 100]);
  expect(missed.beats).toContainEqual(expect.objectContaining({ is: 'wonder', came: 'awed' }));
  expect([hasCondition(missed.me, 'stunned'), missed.me.used[hat], missed.slots]).toEqual([true, 0, 1]);
});
