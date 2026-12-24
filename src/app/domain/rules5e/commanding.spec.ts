import { PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { ETHEREAL } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { takeStep } from '@axe/domain/rules5e/choose';
import { commandOn, commandToFight } from '@axe/domain/rules5e/commanding';
import { ORDER_NAMES } from '@axe/domain/rules5e/dominating';
import { cellsToPutAt, doByHand, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import type { RemainsKind } from '@axe/domain/rules5e/remains';
import type { AttackAction, OrderSort, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { goesByOrders } from '@axe/domain/rules5e/whose-hand';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const cell = (col: number, row: number): number => row * 20 + col;

const bow: AttackAction = {
  kind: 'attack',
  name: 'Bow',
  text: '',
  to: 'ranged',
  bonus: 5,
  range: [80, 320],
  hit: { damage: [{ dice: '1', type: 'piercing' }] },
};

/** What somebody has been told and has not done yet, taken away, so that it is told nothing. */
function untold(one: Fighter): Fighter {
  one.effects = one.effects.map(({ order: _order, ...effect }) => effect);
  return one;
}

/**
 * A priest with some of the dead it made rise beside it before the fight, told nothing since, and two foes: one near those,
 * where it is told to stand, and one far off.
 */
function commanded(
  edition: RulesEdition,
  { near = [12, 5], many = 1, of = 'corpse' }: { near?: [number, number]; many?: number; of?: RemainsKind } = {}
): Battle {
  const battle = battleOf(
    [
      ['a', casterOf({ 'animate-dead': 3 }, { hp: 300 }), 3, 5],
      ['foe-near', dummy({ hp: 300 }), ...near],
      ['foe-far', dummy({ hp: 300 }), 19, 19],
    ],
    { edition }
  );
  const priest = fighterIn(battle, 'a');
  for (let nth = 0; nth < many; nth++) {
    const at = cell(4, 5 + nth);
    battle.remains = [{ id: `body-${nth}`, at, span: 1, of }];
    const [use] = asideUsesOf(battle, priest).filter(({ name, slot }) => name === 'animate-dead' && slot === 3);
    doAside(battle, priest, { key: use.key, at }, rolls());
  }
  for (const one of made(battle)) untold(one);
  return battle;
}

const made = (battle: Battle): Fighter[] => battle.fighters.filter(({ calledBy }) => calledBy === 'a');

/** The key a hand has for a command, where it may give it as things stand. */
const keyOf = (battle: Battle, order: OrderSort): string | undefined =>
  handUsesOf(battle, fighterIn(battle, 'a')).find(({ name, isReady }) => isReady && name === ORDER_NAMES[order])?.key;

function tell(battle: Battle, order: OrderSort, more: { at?: number; targets?: string[] } = {}): Beat[] {
  battle.turn = 'a';
  const beats = doByHand(battle, fighterIn(battle, 'a'), { key: keyOf(battle, order)!, ...more }, rolls());
  if (!beats) throw new Error(`${order} is no command there is`);
  return beats;
}

function playTurn(battle: Battle, who: Fighter): Beat[] {
  battle.turn = who.id;
  const beats = beginTurn(battle, who, rolls());
  for (let step = takeStep(battle, who, rolls()); step; step = takeStep(battle, who, rolls())) beats.push(...step);
  return [...beats, ...endTurn(battle, who, rolls())];
}

const struckIn = (beats: readonly Beat[]): string[] => [
  ...new Set(beats.flatMap((beat) => (beat.is === 'attack' ? [beat.target] : []))),
];

describe.each(EDITIONS)('those who do as they are commanded, by %s', (edition) => {
  it('fight as those are told to at once that are made with no fight on', () => {
    const battle = battleOf([['a', casterOf({ 'animate-dead': 3 }), 3, 5]], { edition });
    battle.remains = [{ id: 'body', at: cell(4, 5), span: 1, of: 'corpse' }];
    const priest = fighterIn(battle, 'a');
    const [use] = asideUsesOf(battle, priest).filter(({ name, slot }) => name === 'animate-dead' && slot === 3);
    const beats = doAside(battle, priest, { key: use.key, at: cell(4, 5) }, rolls());
    const [zombie] = made(battle);
    expect(beats).toContainEqual({ is: 'order', who: 'a', to: zombie.id, name: 'animate-dead', does: 'fight' });
    expect(commandOn(battle, zombie)).toEqual({ does: 'fight' });
  });

  it('go at nobody while they are told nothing', () => {
    const battle = commanded(edition);
    const [zombie] = made(battle);
    const beats = playTurn(battle, zombie);
    expect([struckIn(beats), zombie.dodging]).toEqual([[], true]);
  });

  it('strike back at whoever is at them or no more than keep out of harm, while they are told nothing', () => {
    const battle = commanded(edition, { near: [5, 5] });
    const [zombie] = made(battle);
    const beats = playTurn(battle, zombie);
    if (edition === '5.1') expect([struckIn(beats), zombie.at]).toEqual([['foe-near'], cell(4, 5)]);
    else {
      expect([struckIn(beats), zombie.dodging]).toEqual([[], true]);
      const threatened = commanded(edition, { near: [9, 5] });
      const [other] = made(threatened);
      const foe = fighterIn(threatened, 'foe-near');
      foe.creature = { ...foe.creature, actions: [bow] };
      playTurn(threatened, other);
      expect(other.at).not.toBe(cell(4, 5));
    }
  });

  it('fight whomever they like once they are told to, till they are told otherwise', () => {
    const battle = commanded(edition, { near: [8, 5] });
    const beats = tell(battle, 'fight');
    const [zombie] = made(battle);
    expect(beats).toEqual([{ is: 'order', who: 'a', to: zombie.id, name: 'animate-dead', does: 'fight' }]);
    expect(fighterIn(battle, 'a').spent.bonus).toBe(true);
    expect(struckIn([...playTurn(battle, zombie), ...playTurn(battle, zombie)])).toEqual(['foe-near']);
    fighterIn(battle, 'a').spent.bonus = undefined;
    tell(battle, 'guard');
    fighterIn(battle, 'foe-near').at = cell(12, 12);
    expect(struckIn(playTurn(battle, zombie))).toEqual([]);
  });

  it('strike the one they are told to and leave the rest be, and are done once that one is beaten', () => {
    const battle = commanded(edition, { near: [6, 5] });
    const [zombie] = made(battle);
    const priest = fighterIn(battle, 'a');
    const whom = prospectsOf(battle, priest, keyOf(battle, 'strike')!, handReach(battle, priest)).map(({ who }) => who);
    expect(whom).toEqual(['foe-near', 'foe-far']);
    tell(battle, 'strike', { targets: ['foe-far'] });
    fighterIn(battle, 'foe-far').at = cell(4, 9);
    expect(struckIn([...playTurn(battle, zombie), ...playTurn(battle, zombie)])).toEqual(['foe-far']);
    Object.assign(fighterIn(battle, 'foe-far'), { hp: 0, dead: true });
    expect(commandOn(battle, zombie)).toBeUndefined();
  });

  it('go where they are told to and strike nobody on the way', () => {
    const battle = commanded(edition, { near: [6, 7] });
    const [zombie] = made(battle);
    const cells = cellsToPutAt(battle, fighterIn(battle, 'a'), keyOf(battle, 'go')!);
    expect([cells.includes(cell(12, 5)), cells.includes(cell(6, 7))]).toEqual([true, false]);
    tell(battle, 'go', { at: cell(6, 5) });
    const beats = playTurn(battle, zombie);
    expect([struckIn(beats), zombie.at]).toEqual([[], cell(6, 5)]);
    expect(commandOn(battle, zombie)).toBeUndefined();
    zombie.at = cell(4, 5);
    expect(commandOn(battle, zombie)).toBeUndefined();
  });

  it('guard a place against those who come near it, and stay by it otherwise', () => {
    const battle = commanded(edition, { near: [19, 5] });
    const [zombie] = made(battle);
    tell(battle, 'hold', { at: cell(6, 5) });
    for (let nth = 0; nth < 2; nth++) expect(struckIn(playTurn(battle, zombie))).toEqual([]);
    expect(zombie.at).toBe(cell(6, 5));
    fighterIn(battle, 'foe-near').at = cell(9, 5);
    expect(struckIn([...playTurn(battle, zombie), ...playTurn(battle, zombie)])).toEqual(['foe-near']);
    fighterIn(battle, 'foe-near').at = cell(19, 5);
    for (let nth = 0; nth < 2; nth++) playTurn(battle, zombie);
    expect(zombie.at).toBe(cell(6, 5));
  });

  it('are played by the hand of whoever made them for the turn it decides all of, and by none otherwise', () => {
    const battle = commanded(edition);
    const [zombie] = made(battle);
    expect(goesByOrders(zombie.effects)).toBe(true);
    tell(battle, 'heed');
    expect(goesByOrders(zombie.effects)).toBe(false);
    battle.turn = zombie.id;
    beginTurn(battle, zombie, rolls());
    endTurn(battle, zombie, rolls());
    expect(goesByOrders(zombie.effects)).toBe(true);
    expect(commandOn(battle, zombie)).toBeUndefined();
  });

  it('are told by whoever made them alone, from sixty feet off at the most, and with a bonus action', () => {
    const battle = commanded(edition);
    const [zombie] = made(battle);
    zombie.at = cell(15, 5);
    expect(keyOf(battle, 'fight')).toBeDefined();
    zombie.at = cell(16, 5);
    expect(keyOf(battle, 'fight')).toBeUndefined();
    zombie.at = cell(4, 5);
    fighterIn(battle, 'a').spent.bonus = true;
    expect(keyOf(battle, 'fight')).toBeUndefined();
  });

  it('are told nothing on another plane, or once they are no more', () => {
    for (const change of [{ within: ETHEREAL }, { hp: 0, dead: true }, { gone: true }]) {
      const battle = commanded(edition);
      expect(keyOf(battle, 'fight')).toBeDefined();
      Object.assign(made(battle)[0], change);
      expect([change, keyOf(battle, 'fight')]).toEqual([change, undefined]);
    }
  });

  it('are told the same thing, as many of them as are picked', () => {
    const told = (picks: number[]): string[] => {
      const ids = (battle: Battle): string[] => made(battle).map(({ id }) => id);
      const all = ids(commanded(edition, { many: 3 }));
      const { done, asked } = askedThrough(
        () => commanded(edition, { many: 3 }),
        (battle) => tell(battle, 'fight'),
        rolls(),
        [...picks.map((nth) => all[nth]), PASS]
      );
      expect(asked[0].about.is).toBe('bidden');
      return done.flatMap((beat) => (beat.is === 'order' ? [`${all.indexOf(beat.to)}`] : []));
    };
    expect(told([])).toEqual(['0', '1', '2']);
    expect(told([1])).toEqual(['1']);
    expect(told([2, 0])).toEqual(['2', '0']);
  });

  it('are told to fight by one that sees to itself, once, and not while there is nobody to fight', () => {
    const battle = commanded(edition);
    const priest = fighterIn(battle, 'a');
    const toldIn = (beats: Beat[]): string[] => beats.flatMap((beat) => (beat.is === 'order' ? [beat.does] : []));
    expect(toldIn(playTurn(battle, priest))).toEqual(['fight']);
    expect(toldIn(playTurn(battle, priest))).toEqual([]);
    const alone = commanded(edition);
    for (const one of alone.fighters) if (one.side === 'foes') Object.assign(one, { hp: 0, dead: true });
    expect(commandToFight(alone, fighterIn(alone, 'a'))).toBeUndefined();
    expect(toldIn(playTurn(alone, fighterIn(alone, 'a')))).toEqual([]);
  });

  it('are told nothing by one that something keeps from any bonus action', () => {
    const battle = commanded(edition);
    const priest = fighterIn(battle, 'a');
    priest.effects = [...priest.effects, { name: 'befuddled', from: 'foe-near', oneOf: 'moveOrAction' }];
    expect([keyOf(battle, 'fight'), commandToFight(battle, priest)]).toEqual([undefined, undefined]);
  });
});

describe('one told nothing that is shot at from afar', () => {
  it('shoots back from where it is by the older rules, and is on its guard by the newer', () => {
    for (const edition of EDITIONS) {
      const battle = commanded(edition, { near: [9, 5], of: 'bones' });
      const [skeleton] = made(battle);
      const foe = fighterIn(battle, 'foe-near');
      expect(struckIn(playTurn(battle, skeleton))).toEqual([]);
      foe.creature = { ...foe.creature, actions: [bow] };
      battle.turn = foe.id;
      const [shot] = usesOf(battle, foe, 'action').filter(({ action }) => action.name === bow.name);
      perform(battle, foe, shot, { targets: [skeleton.id] }, rolls());
      const back = playTurn(battle, skeleton);
      expect([edition, struckIn(back)]).toEqual([edition, edition === '5.1' ? [foe.id] : []]);
      if (edition === '5.1') expect(skeleton.at).toBe(cell(4, 5));
      expect(struckIn(playTurn(battle, skeleton))).toEqual([]);
    }
  });
});
