import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canReact, canSnap, freshTurn, takeReaction } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { dominatedBy, isGripped, ORDER_NAMES, orderOn } from '@axe/domain/rules5e/dominating';
import { cellsToPutAt, doByHand, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import { hurt } from '@axe/domain/rules5e/harm';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { handOver } from '@axe/domain/rules5e/whose-hand';
import { type AskedThrough, askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const HARDY = { hp: 200 };

/** A mage who has just brought a foe under its power, with two more of that one's side about, on the mage's turn. */
function dominated(edition: RulesEdition, spell = 'dominate-person'): Battle {
  const battle = battleOf(
    [
      ['mage', casterOf({ [spell]: 9 }, HARDY), 4, 5],
      ['foe', dummy(spell === 'dominate-beast' ? { ...HARDY, type: 'beast' } : HARDY), 8, 5],
      ['foe-near', dummy(HARDY), 10, 5],
      ['foe-far', dummy(HARDY), 14, 5],
    ],
    { edition }
  );
  const [mage] = battle.fighters;
  battle.turn = mage.id;
  const use = usesOf(battle, mage, 'action').find(({ cast }) => cast?.spell.id === spell)!;
  perform(battle, mage, use, { targets: ['foe'] }, rolls([1, 20], [1, 20]));
  return battle;
}

const some = (battle: Battle, id: string): Fighter => fighterIn(battle, id);
/** The keys a hand has for ordering whoever is in the power of the mage, by what each orders. */
function orders(battle: Battle): Record<string, string> {
  const names = Object.values(ORDER_NAMES);
  const uses = handUsesOf(battle, some(battle, 'mage')).filter(({ name }) => names.includes(name));
  return Object.fromEntries(uses.map(({ name, key }) => [name, key]));
}

/** Plays the whole turn of somebody as one left to itself does, and tells all that came of it. */
function playTurn(battle: Battle, id: string, draw = rolls()): Beat[] {
  const who = some(battle, id);
  const beats = beginTurn(battle, who, draw);
  for (let step = takeStep(battle, who, draw); step; step = takeStep(battle, who, draw)) beats.push(...step);
  return beats;
}

const struckIn = (beats: readonly Beat[]): string[] => [
  ...new Set(beats.flatMap((beat) => (beat.is === 'attack' ? [beat.target] : []))),
];

describe('one in the power of another', () => {
  it.each(EDITIONS)('fights for the side of whoever it is, by each of the spells, by %s', (edition) => {
    for (const spell of ['dominate-beast', 'dominate-person', 'dominate-monster']) {
      const battle = dominated(edition, spell);
      const foe = some(battle, 'foe');
      expect([foe.side, foe.home, foe.master?.id]).toEqual(['party', 'foes', 'mage']);
      expect(dominatedBy(battle, some(battle, 'mage'))?.who).toBe(foe);
    }
  });

  it.each(EDITIONS)(
    'strikes nobody but whom it was ordered to strike, and goes to where they are, by %s',
    (edition) => {
      const battle = dominated(edition);
      const { [ORDER_NAMES.strike]: key } = orders(battle);
      const mage = some(battle, 'mage');
      expect(prospectsOf(battle, mage, key, handReach(battle, mage)).map(({ who }) => who)).toEqual([
        'foe-near',
        'foe-far',
      ]);
      const beats = doByHand(battle, mage, { key, targets: ['foe-far'] }, rolls());
      expect(beats).toEqual([
        { is: 'order', who: 'mage', to: 'foe', name: 'dominate-person', does: 'strike', at: 'foe-far' },
      ]);
      expect(mage.spent.bonus).toBeUndefined();
      endTurn(battle, mage, rolls());
      expect(struckIn(playTurn(battle, 'foe'))).toEqual(['foe-far']);
    }
  );

  it.each(EDITIONS)('goes where it was ordered to, dashing, and stays there on its guard, by %s', (edition) => {
    const sentTo = (to: number): AskedThrough<Beat[]> =>
      askedThrough(
        () => {
          const battle = dominated(edition);
          const mage = some(battle, 'mage');
          const { [ORDER_NAMES.go]: key } = orders(battle);
          const cells = cellsToPutAt(battle, mage, key);
          expect([8, 9, 10, 14].map((col) => cells.includes(col + 5 * 20))).toEqual([false, true, false, false]);
          expect(cells).toContain(to);
          doByHand(battle, mage, { key, at: to }, rolls());
          endTurn(battle, mage, rolls());
          return battle;
        },
        (battle, draw) => playTurn(battle, 'foe', draw),
        rolls()
      );
    const far = sentTo(5 + 14 * 20);
    const foe = some(far.battle, 'foe');
    expect([foe.at, foe.dodging, struckIn(far.done)]).toEqual([5 + 14 * 20, undefined, []]);
    expect(orderOn(far.battle, dominatedBy(far.battle, some(far.battle, 'mage'))!)).toBeUndefined();
    const near = sentTo(5 + 7 * 20);
    expect([some(near.battle, 'foe').at, some(near.battle, 'foe').dodging]).toEqual([5 + 7 * 20, true]);
    const farther = dominated(edition);
    const { [ORDER_NAMES.go]: key } = orders(farther);
    doByHand(farther, some(farther, 'mage'), { key, at: 5 + 19 * 20 }, rolls());
    playTurn(farther, 'foe');
    expect(feetBetween(farther.ground.grid, some(farther, 'foe'), { at: 5 + 19 * 20, span: 1 })).toBe(10);
  });

  it.each(EDITIONS)('looks after itself where it was ordered to, or told nothing, by %s', (edition) => {
    const battle = dominated(edition);
    const { [ORDER_NAMES.guard]: key } = orders(battle);
    doByHand(battle, some(battle, 'mage'), { key }, rolls());
    endTurn(battle, some(battle, 'mage'), rolls());
    const beats = playTurn(battle, 'foe');
    expect([some(battle, 'foe').dodging, struckIn(beats)]).toEqual([true, []]);
  });

  it('is told by one left to itself to strike the nearest, as its own turn begins or that one’s ends', () => {
    const [older, newer] = EDITIONS.map((edition) => dominated(edition));
    const ofTelling = (beats: readonly Beat[]) => beats.filter(({ is }) => is === 'order');
    expect(ofTelling(endTurn(older, some(older, 'mage'), rolls()))).toEqual([]);
    expect(ofTelling(playTurn(older, 'foe'))).toMatchObject([{ does: 'strike', at: 'foe-near' }]);
    expect(ofTelling(endTurn(newer, some(newer, 'mage'), rolls()))).toMatchObject([{ does: 'strike', at: 'foe-near' }]);
    expect(ofTelling(playTurn(newer, 'foe'))).toEqual([]);
  });

  it('is told to strike the nearest however hurt another is, and of two as near the more hurt', () => {
    const toldOf = (far: number): Beat | undefined => {
      const battle = dominated('5.2.1');
      Object.assign(some(battle, 'foe-far'), { hp: 5, at: far });
      return endTurn(battle, some(battle, 'mage'), rolls()).find(({ is }) => is === 'order');
    };
    expect(toldOf(14 + 5 * 20)).toMatchObject({ at: 'foe-near' });
    expect(toldOf(8 + 7 * 20)).toMatchObject({ at: 'foe-far' });
  });

  it('is told to strike nobody it does not see', () => {
    const battle = dominated('5.2.1');
    some(battle, 'foe-near').effects.push({ name: 'x', from: 'x', condition: 'invisible' });
    const beats = endTurn(battle, some(battle, 'mage'), rolls());
    expect(beats.find(({ is }) => is === 'order')).toMatchObject({ at: 'foe-far' });
  });

  it('is told anew in the middle of its turn, as whom it was to strike is beaten, by the older rules alone', () => {
    const struck = EDITIONS.map((edition) => {
      const battle = dominated(edition);
      const near = some(battle, 'foe-near');
      endTurn(battle, some(battle, 'mage'), rolls());
      const foe = some(battle, 'foe');
      beginTurn(battle, foe, rolls());
      if (edition === '5.1') takeStep(battle, foe, rolls());
      near.hp = 0;
      near.dead = true;
      const beats: Beat[] = [];
      for (let step = takeStep(battle, foe, rolls()); step; step = takeStep(battle, foe, rolls())) beats.push(...step);
      return struckIn(beats);
    });
    expect(struck).toEqual([['foe-far'], []]);
  });

  it('is told by the hand that plays whoever has it in their power, which is asked where it was told nothing', () => {
    const told = (edition: RulesEdition, picks: string[]): AskedThrough<Beat[]> =>
      askedThrough(
        () => dominated(edition),
        (battle, draw) => [...endTurn(battle, some(battle, 'mage'), draw), ...playTurn(battle, 'foe', draw)],
        rolls(),
        picks
      );
    for (const edition of EDITIONS) {
      const { asked, done } = told(edition, ['strike/foe-far']);
      const [{ who, about, options }] = asked;
      expect([who, about]).toEqual(['mage', { is: 'orders', who: 'foe', name: 'dominate-person' }]);
      expect(options.map(({ id }) => id)).toEqual(['strike/foe-near', 'strike/foe-far', 'guard']);
      expect(struckIn(done)).toEqual(['foe-far']);
      const quiet = told(edition, []);
      expect(quiet.asked).toHaveLength(1);
      expect([struckIn(quiet.done), some(quiet.battle, 'foe').dodging]).toEqual([[], true]);
    }
  });

  it('is told nothing by one who is out cold, or gone, or on another plane', () => {
    const ways: ((mage: Fighter) => void)[] = [
      (mage) => void (mage.hp = 0),
      (mage) => void (mage.gone = true),
      (mage) => void (mage.within = 'ethereal'),
      (mage) => mage.effects.push({ name: 'x', from: 'x', condition: 'unconscious' }),
    ];
    for (const way of ways) {
      const battle = dominated('5.1');
      way(some(battle, 'mage'));
      expect(dominatedBy(battle, some(battle, 'mage'))).toBeUndefined();
    }
    const battle = dominated('5.1');
    some(battle, 'foe').gone = true;
    expect(dominatedBy(battle, some(battle, 'mage'))).toBeUndefined();
  });

  it('saves again as it is hurt, and is its own again', () => {
    const battle = dominated('5.2.1');
    const foe = some(battle, 'foe');
    hurt(battle, foe, [{ type: 'slashing', amount: 1 }], { by: 'foe-near', name: 'x' }, rolls([20, 20]));
    expect([foe.side, foe.home]).toEqual(['foes', undefined]);
    expect(orders(battle)).toEqual({});
  });
});

describe('total control of one in one’s power', () => {
  /** A fight in which the mage has just taken total control of whoever is in its power. */
  function gripped(): Battle {
    const battle = dominated('5.1');
    const mage = some(battle, 'mage');
    mage.spent = freshTurn();
    const beats = doByHand(battle, mage, { key: orders(battle)[ORDER_NAMES.control] }, rolls());
    expect(beats).toEqual([{ is: 'order', who: 'mage', to: 'foe', name: 'dominate-person', does: 'control' }]);
    return battle;
  }

  it('is there by the older rules alone, for an action, till the end of the next turn of whoever took it', () => {
    const newer = dominated('5.2.1');
    some(newer, 'mage').spent = freshTurn();
    expect(ORDER_NAMES.control in orders(newer)).toBe(false);
    const battle = gripped();
    const [mage, foe] = [some(battle, 'mage'), some(battle, 'foe')];
    expect([mage.spent.action, isGripped(foe), handOver('foe', foe.effects)]).toEqual([true, true, 'mage']);
    expect(orders(battle)).toEqual({});
    mage.spent = freshTurn();
    expect(Object.keys(orders(battle))).toEqual([ORDER_NAMES.control]);
    doByHand(battle, mage, { key: orders(battle)[ORDER_NAMES.control] }, rolls());
    expect(foe.effects.filter(({ boon }) => boon?.gripped)).toHaveLength(1);
    endTurn(battle, mage, rolls());
    playTurn(battle, 'foe');
    endTurn(battle, foe, rolls());
    beginTurn(battle, mage, rolls());
    expect(isGripped(foe)).toBe(true);
    endTurn(battle, mage, rolls());
    expect([isGripped(foe), handOver('foe', foe.effects)]).toEqual([false, undefined]);
  });

  it('is told of as taking an action, where the orders take nothing', () => {
    const battle = dominated('5.1');
    const mage = some(battle, 'mage');
    mage.spent = freshTurn();
    const free = (name: string) => handUsesOf(battle, mage).find((one) => one.name === name)?.isFree ?? false;
    const { strike, go, guard, control } = ORDER_NAMES;
    expect([strike, go, guard, control].map(free)).toEqual([true, true, true, false]);
  });

  it('has its turns played by that one’s hand, at whomever that likes, and by nobody else’s', () => {
    const battle = gripped();
    const foe = some(battle, 'foe');
    endTurn(battle, some(battle, 'mage'), rolls());
    beginTurn(battle, foe, rolls());
    foe.at = some(battle, 'foe-near').at - 1;
    const blow = handUsesOf(battle, foe).find(({ name }) => name === 'Club')!;
    expect(doByHand(battle, foe, { key: blow.key, targets: ['foe-near'] }, rolls())).not.toBeNull();
    foe.effects = foe.effects.filter(({ boon }) => !boon?.gripped);
    foe.spent = freshTurn();
    expect(doByHand(battle, foe, { key: blow.key, targets: ['foe-near'] }, rolls())).toBeNull();
  });

  it('is no hand of another’s over one who does what it was told in words', () => {
    expect(handOver('foe', [{ name: 'suggestion', from: 'mage', boon: { worded: true } }])).toBe('foe');
    expect(handOver('foe', [{ name: 'suggestion', from: 'mage' }])).toBeUndefined();
  });

  it('is over with what has it in that one’s power', () => {
    const battle = gripped();
    const foe = some(battle, 'foe');
    dropEffects(foe, ({ condition }) => condition === 'charmed');
    expect([isGripped(foe), foe.home]).toEqual([false, undefined]);
  });
});

describe('the reactions of one in the power of another', () => {
  it('take the reaction of that one as well by the newer rules, and by the older under total control alone', () => {
    const [older, newer] = EDITIONS.map((edition) => dominated(edition));
    const both = (battle: Battle): [Fighter, Fighter] => [some(battle, 'foe'), some(battle, 'mage')];
    for (const battle of [older, newer]) takeReaction(some(battle, 'foe'));
    expect([both(older), both(newer)].map((two) => two.map(({ reacted }) => reacted === true))).toEqual([
      [true, false],
      [true, true],
    ]);
    const [foe, mage] = both(dominated('5.2.1'));
    mage.reacted = true;
    expect([canReact(foe), canSnap(foe)]).toEqual([false, false]);
    const [free, master] = both(dominated('5.1'));
    master.reacted = true;
    expect(canReact(free)).toBe(true);
    free.effects.push({ name: 'dominate-person', from: 'mage', boon: { gripped: true } });
    expect(canReact(free)).toBe(false);
    master.reacted = undefined;
    takeReaction(free);
    expect(master.reacted).toBe(true);
  });

  it('are taken so as somebody leaves its reach', () => {
    const battle = dominated('5.2.1');
    const [foe, near] = [some(battle, 'foe'), some(battle, 'foe-near')];
    foe.at = near.at - 1;
    battle.turn = near.id;
    const beats = walk(battle, near, [near.at + 1, near.at + 2], 30, rolls());
    expect(struckIn(beats)).toEqual(['foe-near']);
    expect([foe.reacted, some(battle, 'mage').reacted]).toEqual([true, true]);
  });
});
