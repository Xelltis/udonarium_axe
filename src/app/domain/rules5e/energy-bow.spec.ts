import { ownAmmoLeft } from '@axe/domain/rules5e/ammo';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { strike } from '@axe/domain/rules5e/blows';
import { bestAim, bestPlan, temperOf } from '@axe/domain/rules5e/choose';
import { climbUp, feetAFoot } from '@axe/domain/rules5e/climbing';
import { energyLadderOf } from '@axe/domain/rules5e/energy-bow';
import { cellsToPutAt, doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { carryChoiceOf } from '@axe/domain/rules5e/hand-carry';
import { partOf } from '@axe/domain/rules5e/item-stores';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { groundAfter } from '@axe/domain/rules5e/snares';
import { strikesThings } from '@axe/domain/rules5e/struck-things';
import { usesOf } from '@axe/domain/rules5e/uses';
import { blowOfItem, BY_POWER } from '@axe/domain/rules5e/weapons';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { armedHero, blowOf } from '@axe/testing/rules5e-weapons';
import { describe, expect, it } from 'vitest';

const BOW = 'energy-bow/Longbow';
const SHOT = blowOfItem(BOW);
const RESTRAINT = `${BY_POWER}${SHOT}`;
const TRANSPORT = partOf(BOW, 'transport');
const FETCH = partOf(BOW, 'fetch');
const LADDER = partOf(BOW, 'ladder');
const cell = (col: number, row: number) => row * 20 + col;

interface Hall {
  readonly things?: readonly { id: string; kind: string; cells: number[] }[];
  readonly kegs?: readonly number[];
  readonly dropped?: readonly { name: string; at: number; on?: string }[];
  readonly friend?: Parameters<typeof dummy>[0];
}

/** An archer with the bow in hand in an open hall, a friend some way off and a foe beyond. */
function hall({ things = [], kegs = [], dropped = [], friend = {} }: Hall = {}): { battle: Battle; me: Fighter } {
  const armed = armedHero('fighter', '5.2.1', [{ of: 'longbow', count: 1 }], {
    level: 1,
    picks: { people: 'dwarf', past: 'criminal' },
  });
  const battle = battleOf([
    ['me', withGear(armed, [BOW], '5.2.1'), 2, 5],
    ['friend', dummy({ hp: 50, ...friend }), 8, 5],
    ['foe', dummy({ hp: 100, ac: 1 }), 12, 5],
  ]);
  battle.floor = { things: () => things as never, doors: new Set(), natural: false, isKnown: () => true };
  battle.snares = kegs.map((from, nth) => ({ id: `keg-${nth}`, kind: 'keg', cells: [], from, tier: 0 }));
  battle.dropped = dropped.map((one) => ({ who: 'foe', ...one }));
  battle.turn = 'me';
  const me = fighterIn(battle, 'me');
  me.grip = [SHOT];
  return { battle, me };
}

const shoved = (beats: readonly Beat[] | null) =>
  (beats ?? []).flatMap((beat) => (beat.is === 'shoves' ? beat.things : []));

/** An open pit so deep at a cell, with somebody at the bottom of it. */
function dig(battle: Battle, at: number, who: Fighter, tier = 1): void {
  battle.snares = [{ id: 'p', kind: 'pit', cells: [at], tier, sprung: 1, known: true }];
  battle.ground = groundAfter(battle.ground, battle.snares);
  who.at = at;
  who.up = -30;
}

describe('a bow of energy', () => {
  it('shoots without any arrows, with force in place of what an arrow deals', () => {
    const { battle, me } = hall();
    const was = ownAmmoLeft(me, 'arrow');
    expect(was).toBeGreaterThan(0);
    const beats = doByHand(battle, me, { key: `action/blow/${SHOT}`, targets: ['foe'] }, rolls([15, 20], [8, 8]));
    expect(Object.keys(dealtTo(beats ?? [], 'foe'))).toEqual(['force']);
    expect([battle.dropped, ownAmmoLeft(me, 'arrow')]).toEqual([[], was]);
  });

  it('holds whoever an arrow of restraint hits and does them no harm', () => {
    const { battle, me } = hall();
    const act = (dice: Parameters<typeof rolls>): Beat[] =>
      doByHand(battle, me, { key: `action/blow/${RESTRAINT}`, targets: ['foe'] }, rolls(...dice)) ?? [];
    const beats = act([
      [15, 20],
      [2, 20],
    ]);
    const foe = fighterIn(battle, 'foe');
    expect(beats.find(({ is }) => is === 'save')).toMatchObject({ who: 'foe', dc: 15 });
    expect([dealtTo(beats, 'foe'), foe.hp]).toEqual([{}, 100]);
    expect(foe.effects).toEqual([expect.objectContaining({ condition: 'restrained', escape: 20 })]);
    me.spent = freshTurn();
    foe.effects = [];
    act([
      [15, 20],
      [19, 20],
    ]);
    expect(foe.effects).toEqual([]);
  });

  it('holds only creatures with that, and has nothing of its own added to it', () => {
    const { battle, me } = hall();
    const shot = blowOf(me.creature, RESTRAINT);
    expect([strikesThings(shot), strikesThings(blowOf(me.creature, SHOT))]).toEqual([false, true]);
    const spell = { name: 'hunts', from: 'me', boon: { hits: [{ dice: '1d6', type: 'fire' as const }] } };
    me.effects.push(spell);
    const beats = strike(battle, me, shot, fighterIn(battle, 'foe'), rolls([15, 20], [2, 20]));
    expect(dealtTo(beats, 'foe')).toEqual({});
    const plain = strike(battle, me, blowOf(me.creature, SHOT), fighterIn(battle, 'foe'), rolls([15, 20]));
    expect(dealtTo(plain, 'foe')).toHaveProperty('fire');
  });

  it('reaches sixty feet with what it brings near and with its ladder, and nothing else of the name does', () => {
    const far = hall();
    const reach = (deed: string): number => {
      const at = cellsToPutAt(far.battle, far.me, `action/deed/${deed}`) ?? [];
      return Math.max(...at.map((one) => (one % 20) - 2));
    };
    far.battle.dropped = Array.from({ length: 17 }, (_, nth) => ({ who: 'foe', name: 'Club', at: cell(3 + nth, 5) }));
    expect(reach(FETCH)).toBe(12);
    expect([energyLadderOf(LADDER)?.id, energyLadderOf('flame-tongue/Longsword:ladder')]).toEqual([LADDER, undefined]);
  });

  it('brings a friend it sees to a place near its bearer, of medium size at the most', () => {
    const { battle, me } = hall();
    const friend = fighterIn(battle, 'friend');
    const sends = (to: number): Beat[] | null =>
      doByHand(battle, me, { key: `action/deed/${TRANSPORT}`, targets: ['friend'], at: to }, rolls());
    expect(sends(cell(5, 5))).toBeNull();
    expect(sends(cell(4, 5))).not.toBeNull();
    expect([friend.at, me.spent.action]).toEqual([cell(4, 5), true]);
    const offers = ({ battle: here, me: who }: ReturnType<typeof hall>): boolean => {
      const use = handUsesOf(here, who).find(({ name }) => name === TRANSPORT)!;
      return (carryChoiceOf(here, who, use, 'friend')?.cells ?? []).includes(cell(4, 5));
    };
    expect([offers(hall()), offers(hall({ friend: { size: 'large' } }))]).toEqual([true, false]);
    const blind = hall();
    fighterIn(blind.battle, 'friend').effects.push({ name: 'hides', from: 'friend', condition: 'invisible' });
    expect(offers(blind)).toBe(false);
  });

  it('is not used so by one that has put the bow away', () => {
    const { battle, me } = hall();
    const names = (): string[] => usesOf(battle, me, 'action').map(({ action }) => action.name);
    expect(names()).toEqual(expect.arrayContaining([TRANSPORT, LADDER]));
    me.grip = [];
    expect(names().filter((name) => [TRANSPORT, FETCH, LADDER].includes(name))).toEqual([]);
  });

  it('fetches a chest, a keg or a weapon that lies there to a place picked near its bearer', () => {
    const chest = { id: 'chest', kind: 'treasureChest', cells: [cell(9, 8)] };
    const lies = { things: [chest], kegs: [cell(10, 8)], dropped: [{ name: 'Club', at: cell(11, 8) }] };
    const fetches = (from: number, to: number) => {
      const make = () => hall(lies).battle;
      return askedThrough(
        make,
        (battle, draw) =>
          shoved(doByHand(battle, fighterIn(battle, 'me'), { key: `action/deed/${FETCH}`, at: from }, draw)),
        rolls(),
        [`${to}`]
      );
    };
    const got = fetches(cell(9, 8), cell(3, 6));
    expect(got.done).toEqual([{ id: 'chest', kind: 'treasureChest', from: cell(9, 8), to: cell(3, 6) }]);
    expect(got.asked[0].options.map(({ cell: at }) => at)).not.toContain(cell(5, 5));
    const keg = fetches(cell(10, 8), cell(2, 6));
    expect(keg.done).toEqual([{ id: 'keg-0', kind: 'keg', from: cell(10, 8), to: cell(2, 6) }]);
    expect(keg.battle.snares).toEqual([expect.objectContaining({ from: cell(2, 6) })]);
    const club = fetches(cell(11, 8), cell(2, 4));
    expect(club.done).toEqual([{ arm: 'Club', from: cell(11, 8), to: cell(2, 4) }]);
    expect(club.battle.dropped).toEqual([expect.objectContaining({ name: 'Club', at: cell(2, 4) })]);
  });

  it('asks which of the things lying in one cell it is to fetch, and nothing where nothing is loose', () => {
    const at = cell(9, 8);
    const things = [{ id: 'chest', kind: 'treasureChest', cells: [at] }];
    const make = () => hall({ things, dropped: [{ name: 'Club', at }] }).battle;
    const { done, asked } = askedThrough(
      make,
      (battle, draw) => shoved(doByHand(battle, fighterIn(battle, 'me'), { key: `action/deed/${FETCH}`, at }, draw)),
      rolls(),
      ['Club', `${cell(3, 5)}`]
    );
    expect(asked[0].options.map(({ id }) => id)).toEqual(['chest', 'Club']);
    expect(done).toEqual([{ arm: 'Club', from: at, to: cell(3, 5) }]);
    const empty = hall({ things: [{ id: 'altar', kind: 'altar', cells: [at] }] });
    expect(cellsToPutAt(empty.battle, empty.me, `action/deed/${FETCH}`)).toEqual([]);
  });

  describe('as it fetches', () => {
    /** The places it may bring a chest to in a hall, and what comes of it with nobody asked. */
    function bringing(lies: Hall, change: (battle: Battle) => void = () => undefined) {
      const at = cell(9, 8);
      const chest = { id: 'chest', kind: 'treasureChest', cells: [at] };
      const make = (): Battle => {
        const { battle } = hall({ ...lies, things: [chest, ...(lies.things ?? [])] });
        change(battle);
        return battle;
      };
      const order = { key: `action/deed/${FETCH}`, at };
      const asked = askedThrough(make, (all, draw) => doByHand(all, fighterIn(all, 'me'), order, draw), rolls(), []);
      const battle = make();
      const beats = doByHand(battle, fighterIn(battle, 'me'), order, rolls());
      return { places: (asked.asked[0]?.options ?? []).map((one) => one.cell), beats, battle };
    }
    const dark = (at: number) => (battle: Battle) => {
      const me = fighterIn(battle, 'me');
      me.creature = { ...me.creature, senses: undefined };
      const cells = battle.ground.cells.map((bits, one) => (one === at ? bits | GROUND.dark : bits));
      battle.ground = { ...battle.ground, cells };
    };

    it('brings a thing to no place that is taken, a hole or out of sight, but to where the dead lie', () => {
      const all = [cell(3, 5), cell(3, 6), cell(2, 6), cell(1, 5)];
      const free = (lies: Hall, change?: (battle: Battle) => void) => {
        const { places } = bringing(lies, change);
        return all.map((at) => places.includes(at));
      };
      expect(free({})).toEqual([true, true, true, true]);
      const falls = (battle: Battle): void => {
        Object.assign(fighterIn(battle, 'friend'), { at: cell(3, 5), hp: 0, dead: true });
      };
      expect(free({}, falls)).toEqual([true, true, true, true]);
      expect(free({}, (battle) => (fighterIn(battle, 'friend').at = cell(3, 5)))).toEqual([false, true, true, true]);
      expect(free({ things: [{ id: 'keg', kind: 'barrel', cells: [cell(3, 6)] }] })).toEqual([true, false, true, true]);
      const holed = (battle: Battle): void => {
        battle.snares = [{ id: 'p', kind: 'pit', cells: [cell(2, 6)], tier: 1, sprung: 1, known: true }];
        battle.ground = groundAfter(battle.ground, battle.snares);
      };
      expect(free({}, holed)).toEqual([true, true, false, true]);
      expect(free({}, dark(cell(1, 5)))).toEqual([true, true, true, false]);
    });

    it('brings it right beside its bearer where nobody is asked', () => {
      const [moved] = shoved(bringing({}).beats);
      expect([1, 2, 3].includes(moved.to % 20) && [4, 5, 6].includes(Math.floor(moved.to / 20))).toBe(true);
    });

    it('brings nothing of two cells, nothing out of sight and no weapon that is stuck in somebody', () => {
      const at = cell(9, 8);
      const isBrought = (lies: Hall, change: (battle: Battle) => void = () => undefined): boolean => {
        const { battle, me } = hall(lies);
        change(battle);
        return (cellsToPutAt(battle, me, `action/deed/${FETCH}`) ?? []).includes(at);
      };
      expect(isBrought({ things: [{ id: 'cart', kind: 'mineCart', cells: [at] }] })).toBe(true);
      expect(isBrought({ things: [{ id: 'cart', kind: 'mineCart', cells: [at, at + 1] }] })).toBe(false);
      expect(isBrought({ things: [{ id: 'cart', kind: 'mineCart', cells: [at] }] }, dark(at))).toBe(false);
      expect(isBrought({ dropped: [{ name: 'Club', at }] })).toBe(true);
      expect(isBrought({ dropped: [{ name: 'Club', at, on: 'foe' }] })).toBe(false);
    });

    it('brings the one thing alone, and leaves the others of its kind where they are', () => {
      const kegs = hall({ kegs: [cell(9, 8), cell(12, 9)] });
      doByHand(kegs.battle, kegs.me, { key: `action/deed/${FETCH}`, at: cell(9, 8) }, rolls());
      expect(kegs.battle.snares?.[1].from).toBe(cell(12, 9));
      expect(kegs.battle.snares?.[0].from).not.toBe(cell(9, 8));
      const clubs = hall({
        dropped: [
          { name: 'Club', at: cell(12, 9) },
          { name: 'Club', at: cell(9, 8) },
        ],
      });
      doByHand(clubs.battle, clubs.me, { key: `action/deed/${FETCH}`, at: cell(9, 8) }, rolls());
      expect(clubs.battle.dropped?.[0].at).toBe(cell(12, 9));
      expect(clubs.battle.dropped?.[1].at).not.toBe(cell(9, 8));
    });
  });

  it('puts a ladder up at the wall of a pit, which whoever is down there climbs out by', () => {
    const { battle, me } = hall();
    const friend = fighterIn(battle, 'friend');
    dig(battle, cell(8, 5), friend);
    const puts = (at: number): Beat[] | null => doByHand(battle, me, { key: `action/spell/${LADDER}/0`, at }, rolls());
    expect(climbUp(battle, friend, 30)).toEqual([]);
    expect(puts(cell(9, 5))).toBeNull();
    expect(puts(cell(8, 5))).not.toBeNull();
    expect(battle.standing).toEqual([expect.objectContaining({ spell: LADDER, turns: 10 })]);
    me.spent = freshTurn();
    expect(puts(cell(8, 5))).toBeNull();
    expect(climbUp(battle, friend, 30)).toEqual([{ is: 'climb', who: 'friend', feet: 15, left: 15 }]);
  });

  it('has a ladder put up by one left to itself where one reaches: down to sixty feet, and as far off', () => {
    const worth = (col: number, deep: number, climbs: { climb?: number } = {}): number => {
      const { battle, me } = hall({ friend: { speed: { walk: 30, ...climbs } } });
      const friend = fighterIn(battle, 'friend');
      dig(battle, cell(col, 9), friend);
      battle.snares = battle.snares?.map((one) => ({ ...one, deep }));
      friend.up = -deep;
      const use = usesOf(battle, me, 'action').find(({ action, cast }) => (cast?.spell.id ?? action.name) === LADDER)!;
      return bestAim(battle, me, use, temperOf(me)).worth;
    };
    expect(worth(8, 30)).toBeGreaterThan(0);
    expect([worth(8, 80), worth(18, 30), worth(8, 30, { climb: 30 })]).toEqual([0, 0, 0]);
  });

  it('is used by one left to itself for a friend shut in a pit', () => {
    const { battle, me } = hall();
    const plan = () => bestPlan(battle, me, 'action', 0, temperOf(me));
    expect(plan()?.use.action.name).not.toBe(LADDER);
    const friend = fighterIn(battle, 'friend');
    dig(battle, cell(8, 5), friend);
    fighterIn(battle, 'foe').at = cell(19, 19);
    battle.ground = {
      ...battle.ground,
      cells: battle.ground.cells.map((bits, at) =>
        Math.floor(at / 20) === 12 ? bits | GROUND.solid | GROUND.opaque : bits
      ),
    };
    expect([LADDER, TRANSPORT]).toContain(plan()?.use.action.name);
    expect(feetAFoot(battle, friend)).toBeDefined();
  });
});
