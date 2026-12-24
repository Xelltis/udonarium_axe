import { type Battle, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import {
  doByHand,
  type HandOrder,
  handReach,
  handUsesOf,
  mayDo,
  picksWith,
  prospectsOf,
} from '@axe/domain/rules5e/hand';
import { thingPressed, thingsToName } from '@axe/domain/rules5e/hand-things';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { tieIdOf } from '@axe/domain/rules5e/struck-things';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { sectionIdOf } from '@axe/domain/rules5e/wall-sections';
import { heroOf } from '@axe/testing/rules5e-adventurers';
import { battleOf, casterOf, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { does, HIT, met, ONE, under } from '@axe/testing/rules5e-met';

const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;
const SLASH: AttackAction = {
  kind: 'attack',
  name: 'Slash',
  text: '',
  to: 'melee',
  bonus: 4,
  reach: 5,
  hit: { damage: [{ dice: '6', type: 'slashing' }] },
};

/** A friend whose turn it is, `cols` cells off one caught in the webs of a spider, with what it may do. */
function besideWebs(
  friend: Partial<Creature>,
  cols = 1,
  edition: RulesEdition = '5.2.1'
): { battle: Battle; friend: Fighter; a: Fighter; id: string } {
  const at = met(edition, 'giant-spider', {}, { friend });
  does(at, 'Web', edition === '5.1' ? HIT : ONE);
  const { battle, a } = at;
  a.at = cell(8 - cols - 1, 6);
  at.friend.at = cell(8 - 1, 6);
  at.foe.at = cell(18, 18);
  battle.turn = 'friend';
  at.friend.spent = freshTurn();
  return { battle, friend: at.friend, a, id: tieIdOf('a', a.effects[0]) };
}

const prospectsBy = (battle: Battle, who: Fighter, key: string) =>
  prospectsOf(battle, who, key, handReach(battle, who));
const keyOf = (battle: Battle, who: Fighter, name: string): string => {
  const use = handUsesOf(battle, who).find((one) => one.name === name && one.isReady);
  if (!use) throw new Error(`no ${name} to do`);
  return use.key;
};

describe('things a hand strikes at', () => {
  it('has the webs that hold a friend among what a blow may be turned on, and cuts them', () => {
    const { battle, friend, a, id } = besideWebs({ actions: [SLASH] });
    const key = keyOf(battle, friend, 'Slash');
    expect(prospectsBy(battle, friend, key)).toEqual([
      { who: id, from: friend.at, feet: 0, isDaring: false, is: 'hit', chance: 0.75, amount: 6, times: 1 },
    ]);
    const beats = doByHand(battle, friend, { key, targets: [id] }, rolls([10, 20]));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'struck', who: id, broken: true }));
    expect(under(a)).toEqual([]);
  });

  it('walks up to webs out of reach first', () => {
    const { battle, friend, a, id } = besideWebs({ actions: [SLASH] }, 4);
    const key = keyOf(battle, friend, 'Slash');
    const [prospect] = prospectsBy(battle, friend, key);
    expect(prospect).toMatchObject({ who: id, feet: 15 });
    expect(mayDo(battle, friend, { key, targets: [id] })).toBe(false);
    expect(doByHand(battle, friend, { key, targets: [id] }, rolls())).toBeNull();
    doByHand(battle, friend, { key, targets: [id], to: prospect.from }, rolls([10, 20]));
    expect(friend.at).toBe(prospect.from);
    expect(under(a)).toEqual([]);
  });

  it('turns nothing on things that the book has struck at a creature', () => {
    const { battle, friend, id } = besideWebs({ actions: [{ ...SLASH, creaturesOnly: true }] });
    const key = keyOf(battle, friend, 'Slash');
    expect(prospectsBy(battle, friend, key)).toEqual([]);
    expect(doByHand(battle, friend, { key, targets: [id] }, rolls())).toBeNull();
  });

  it('begins an attack of several with a blow at a thing', () => {
    const { battle, friend, a, id } = besideWebs(heroOf('fighter', 5));
    const key = keyOf(battle, friend, 'Longsword');
    const beats = doByHand(battle, friend, { key, targets: [id] }, rolls([10, 20], [4, 8], [4, 8]));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'struck', who: id, broken: true }));
    expect(under(a)).toEqual([]);
    expect(friend.spent.pending?.length).toBeGreaterThan(0);
  });

  it.each([
    ['fire-bolt', true],
    ['sacred-flame', false],
  ])('casts %s at a thing: %s', (spell, isCast) => {
    const { battle, friend, a, id } = besideWebs(casterOf({ [spell]: 0 }));
    const key = keyOf(battle, friend, spell);
    const [prospect] = prospectsBy(battle, friend, key).filter(({ who }) => who === id);
    expect(prospect !== undefined).toBe(isCast);
    const beats = doByHand(battle, friend, { key, targets: [id] }, rolls([15, 20], [3, 10], [1, 4], [1, 4]));
    expect(beats !== null).toBe(isCast);
    if (!isCast) return;
    expect(prospect).toMatchObject({ is: 'hit', amount: 11 });
    expect(under(a)).toEqual([]);
  });

  it('casts what a save would spare from at a thing, that nothing does', () => {
    const { battle, friend, a, id } = besideWebs(casterOf({ 'chain-lightning': 6 }));
    const key = keyOf(battle, friend, 'chain-lightning');
    expect(prospectsBy(battle, friend, key).find(({ who }) => who === id)).toMatchObject({
      is: 'fails',
      chance: 1,
      amount: 45,
    });
    expect(picksWith(battle, friend, key, ['foe'], id)).toEqual(['foe', id]);
    const dice = Array.from({ length: 10 }, () => [1, 8] as const);
    expect(doByHand(battle, friend, { key, targets: [id, id] }, rolls(...dice))).not.toBeNull();
    expect(under(a)).toEqual([]);
  });

  it.each(['5.1', '5.2.1'] as const)('sends a sword of force to a thing from where it hovers, %s', (edition) => {
    const { battle, friend, a, id } = besideWebs(casterOf({ 'arcane-sword': 7 }), 3, edition);
    const foe = fighterIn(battle, 'foe');
    foe.at = cell(8, 6);
    const first = usesOf(battle, friend, 'action').find(({ cast }) => cast?.spell.id === 'arcane-sword')!;
    const dice = Array.from({ length: 6 }, () => [2, 12] as const);
    perform(battle, friend, first, { targets: ['foe'] }, rolls(HIT, ...dice));
    foe.at = cell(18, 18);
    friend.spent = freshTurn();
    battle.round += 1;
    const key = keyOf(battle, friend, 'arcane-sword');
    expect(prospectsBy(battle, friend, key)).toEqual([]);
    doByHand(battle, friend, { key, targets: [id] }, rolls(HIT, ...dice));
    expect(under(a)).toEqual([]);
    expect(battle.standing[0].at).toBe(a.at);
  });

  it('sends a sword of force as far as it flies and one space on, and not through a wall', () => {
    const { battle, friend, a, id } = besideWebs(casterOf({ 'arcane-sword': 7 }), 3);
    const reaches = (col: number): boolean => {
      friend.spent = freshTurn();
      battle.standing = [
        { spell: 'arcane-sword', from: 'friend', at: a.at + col, level: 7, dc: 13, bonus: 5, plus: 3, turns: 9 },
      ];
      const sent = handUsesOf(battle, friend).find((one) => one.name === 'arcane-sword' && one.as === 'bonus')!;
      const beats = doByHand(battle, friend, { key: sent.key, targets: [id] }, rolls([1, 20]));
      return beats?.some((beat) => beat.is === 'attack' && beat.target === id) === true;
    };
    expect([reaches(7), reaches(8)]).toEqual([true, false]);
    const walled = battle.ground.cells.slice();
    for (let row = 0; row < COLS; row++) walled[cell((a.at % COLS) + 2, row)] |= GROUND.solid | GROUND.opaque;
    battle.ground = { ...battle.ground, cells: walled };
    expect(reaches(3)).toBe(false);
  });

  it('strikes at a thing with a blade a spell keeps in hand from where the fighter stands', () => {
    const { battle, friend, a, id } = besideWebs(casterOf({ 'flame-blade': 2 }), 3);
    const kept = { spell: 'flame-blade', from: 'friend', at: a.at, level: 2, dc: 13, bonus: 5, plus: 3, turns: 9 };
    battle.standing = [kept];
    friend.spent = freshTurn();
    const { standing, cast } = usesOf(battle, friend, 'action').find((one) => one.standing === kept)!;
    expect(cast?.spell.id).toBe('flame-blade');
    expect(standing?.at).toBe(a.at);
    const [prospect] = prospectsBy(battle, friend, keyOf(battle, friend, 'flame-blade'));
    expect(prospect).toMatchObject({ who: id, feet: 10 });
    expect(prospect.amount).toBe((3 * 3.5 + 3) * 2);
  });

  it('tells of each ray of a spell of several, and of a save the kinds of harm a thing takes less or more of', () => {
    const rays = besideWebs(casterOf({ 'scorching-ray': 2 }));
    const one = prospectsBy(rays.battle, rays.friend, keyOf(rays.battle, rays.friend, 'scorching-ray'));
    expect(one.find(({ who }) => who === rays.id)).toMatchObject({ amount: 14, times: 3 });
    const bolt = besideWebs(casterOf({ 'chain-lightning': 6 }));
    const [on] = bolt.a.effects;
    on.thing = { ac: 10, hp: 5, halves: true };
    const key = keyOf(bolt.battle, bolt.friend, 'chain-lightning');
    const amount = prospectsBy(bolt.battle, bolt.friend, key).find(({ who }) => who === bolt.id)?.amount;
    expect(amount).toBe(22.5);
  });

  it('has a press on one a blow is not meant for, or beside it, be for what holds that one', () => {
    const { battle, a, id } = besideWebs({ actions: [SLASH] }, 3);
    expect(thingPressed(battle, [id], { who: 'a', cell: a.at })).toBe(id);
    expect(thingPressed(battle, [id], { who: null, cell: a.at })).toBe(id);
    expect(thingPressed(battle, [id], { who: null, cell: a.at + 1 })).toBeUndefined();
    expect(thingPressed(battle, [id], { who: 'friend', cell: null })).toBeUndefined();
    expect(thingPressed(battle, [], { who: 'a', cell: a.at })).toBeUndefined();
  });

  it('has a press be for a wall, but on somebody who is held for what holds them', () => {
    const { battle, a, id } = besideWebs({ actions: [SLASH] }, 3);
    battle.standing.push(ofIce(battle, 'foe', [[a.at]]));
    const wall = sectionIdOf('wall-of-ice', 1, 0);
    expect(thingPressed(battle, [wall, id], { who: 'a', cell: a.at })).toBe(id);
    expect(thingPressed(battle, [wall, id], { who: null, cell: a.at })).toBe(wall);
  });

  it('names those worth it alone in a list: what holds a friend, what a foe has, and a section of each of its walls', () => {
    const { battle, friend, id } = besideWebs({ actions: [SLASH] }, 3);
    const cells = [[cell(2, 2)], [cell(3, 2)]];
    battle.standing.push(ofIce(battle, 'foe', cells), { ...ofIce(battle, 'friend', cells, 2) });
    const roper = battleOf([['foe2', rulesShelf('5.1').monster('roper'), 12, 12]], { edition: '5.1' }).fighters[0];
    battle.fighters.push(roper);
    const all = prospectsOf(battle, friend, keyOf(battle, friend, 'Slash'), {
      ...handReach(battle, friend),
      cells: Array.from({ length: COLS * COLS }, (_, at) => at),
    }).map(({ who }) => who);
    expect(all).toContain(sectionIdOf('wall-of-ice', 2, 0));
    expect(thingsToName(battle, friend, all)).toEqual([
      ...all.filter((who) => who.startsWith('foe')),
      id,
      'had:foe2|Tendril|0',
      sectionIdOf('wall-of-ice', 1, 0),
    ]);
    battle.fighters.forEach((one) => (one.side = 'party'));
    expect(thingsToName(battle, friend, [id, 'had:foe2|Tendril|0'])).toEqual([id]);
    fighterIn(battle, 'a').side = 'foes';
    expect(thingsToName(battle, friend, [id])).toEqual([]);
  });

  it('has nothing to strike of webs that are gone', () => {
    const { battle, friend, a, id } = besideWebs({ actions: [SLASH] });
    const key = keyOf(battle, friend, 'Slash');
    a.effects = [];
    const order: HandOrder = { key, targets: [id] };
    expect(doByHand(battle, friend, order, rolls())).toBeNull();
  });
});

/** The sections of a wall of ice somebody raised, by their cells. */
function ofIce({ edition }: Battle, from: string, cells: readonly number[][], key = 1): Battle['standing'][number] {
  const spell = rulesShelf(edition).spellOf('wall-of-ice')!;
  return {
    spell: spell.id,
    from,
    level: 6,
    dc: 15,
    bonus: 7,
    plus: 4,
    turns: 100,
    wall: {
      key,
      form: 'straight',
      high: 10,
      cells: cells.flat(),
      sections: cells.map((each) => ({ cells: [...each], hp: 30 })),
    },
  };
}
