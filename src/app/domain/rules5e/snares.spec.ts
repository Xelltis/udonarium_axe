import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { GROUND, groundIs, wayTo } from '@axe/domain/rules5e/battle-ground';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { type Creature, RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { disarm } from '@axe/domain/rules5e/snare-stops';
import {
  blastsFrom,
  calledSnare,
  caughtByBlast,
  findSnares,
  groundAfter,
  isSet,
  type Snare,
  SNARE_KINDS,
  snareCalled,
  spotSnares,
  spring,
  tierOf,
  wadeAfoot,
  wouldNotice,
} from '@axe/domain/rules5e/snares';
import { harmThing, thingIn, tieIdOf } from '@axe/domain/rules5e/struck-things';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { reachFor, walk } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls, seededDraw } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const told = <K extends Beat['is']>(beats: Beat[], is: K): Extract<Beat, { is: K }>[] =>
  beats.filter((beat): beat is Extract<Beat, { is: K }> => beat.is === is);

/** The cell of a column of the second row, of twenty columns. */
const at = (col: number): number => 20 + col;
const along = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, by) => at(from + by));
/** One that carries thieves’ tools, whose dexterity and proficiency add 7 to seeing to a trap. */
const DEFT: Partial<Creature> = {
  scores: [10, 20, 10, 10, 10, 10],
  traits: [{ name: 'Thieves’ Tools', text: '', does: 'thievesTools' }],
};
/** One with an edge to it and no tools, which does for a wire at a disadvantage. */
const EDGED: Partial<Creature> = {
  actions: [
    {
      kind: 'attack',
      name: 'Dagger',
      text: '',
      weapon: true,
      to: 'melee',
      bonus: 2,
      reach: 5,
      hit: { damage: [{ dice: '1d4', type: 'piercing' }] },
    },
  ],
};
const snare = (over: Partial<Snare> = {}): Snare => ({ id: 't', kind: 'pit', cells: [at(4)], tier: 0, ...over });

function alone(one: Snare, over: Partial<Creature> = {}, edition: Battle['edition'] = '5.2.1'): Battle {
  const battle = battleOf([['a', dummy(over), 1, 1]], { edition });
  battle.snares = [one];
  return battle;
}

describe('a trap stepped on', () => {
  it('drops whoever steps on its lid to the bottom, where they lie and their walk ends', () => {
    const battle = alone(snare());
    const who = fighterIn(battle, 'a');
    const beats = walk(battle, who, along(1, 7), 30, rolls([4, 6]));
    expect(told(beats, 'walk').map(({ way }) => way)).toEqual([along(1, 4)]);
    expect(told(beats, 'hurt')).toMatchObject([{ who: 'a', amount: 4, name: 'snare-pit' }]);
    expect(hasCondition(who, 'prone')).toBe(true);
    expect([who.at, who.up, who.spent.feet]).toEqual([at(4), -10, 15]);
    expect(groundIs(battle.ground, at(4), GROUND.gap)).toBe(true);
  });

  it('leaves one who falls on their feet again while no fight is on', () => {
    const battle = alone(snare());
    battle.turn = '';
    walk(battle, fighterIn(battle, 'a'), along(1, 7), 30, rolls([4, 6]));
    expect(hasCondition(fighterIn(battle, 'a'), 'prone')).toBe(false);
  });

  it('is stepped over by those who live there, and flown over', () => {
    const battle = battleOf([
      ['foe', dummy(), 1, 1],
      ['a', dummy({ speed: { walk: 30, fly: 30 } }), 1, 3],
    ]);
    battle.snares = [snare({ cells: [at(4), 64] })];
    const beats = [
      ...walk(battle, fighterIn(battle, 'foe'), along(1, 7), 30, rolls()),
      ...walk(battle, fighterIn(battle, 'a'), [61, 62, 63, 64, 65], 30, rolls()),
    ];
    expect(told(beats, 'sprung')).toEqual([]);
  });

  it('is walked round by the party once they know of it, and once the floor is open by all, or leapt over', () => {
    const wall = Array.from({ length: 20 }, (_, row) => row * 20 + 4).filter((cell) => cell !== at(4));
    const weak = { scores: [9, 10, 10, 10, 10, 10] };
    const battle = battleOf([
      ['a', dummy({ scores: [4, 10, 10, 10, 10, 10] }), 1, 1],
      ['foe', dummy({ scores: [4, 10, 10, 10, 10, 10] }), 1, 3],
    ]);
    const leaping = (id: string): number => {
      const who = fighterIn(battle, id);
      const own = who.creature;
      who.creature = { ...own, ...weak };
      const feet = feetPast(id);
      who.creature = own;
      return feet;
    };
    for (const cell of wall) battle.ground.cells[cell] |= GROUND.solid;
    const trap = snare();
    battle.snares = [trap];
    const feetPast = (id: string): number => reachFor(battle, fighterIn(battle, id), 200, 0).feet[at(6)];
    expect([feetPast('a'), feetPast('foe')]).toEqual([25, 25]);
    trap.known = true;
    expect([feetPast('a'), feetPast('foe')]).toEqual([Infinity, 25]);
    expect([leaping('a'), leaping('foe')]).toEqual([25, 25]);
    trap.sprung = 1;
    battle.ground = groundAfter(battle.ground, [trap]);
    expect([feetPast('a'), feetPast('foe')]).toEqual([Infinity, Infinity]);
    expect([leaping('a'), leaping('foe')]).toEqual([25, 25]);
  });

  it('holds one under a net, with what it takes to get out of it', () => {
    const battle = alone(snare({ kind: 'net', tier: 1 }));
    const who = fighterIn(battle, 'a');
    const beats = walk(battle, who, along(1, 7), 30, rolls([2, 20]));
    expect(told(beats, 'save')).toMatchObject([{ ability: 'dex', dc: 12, made: false }]);
    expect(who.effects).toMatchObject([
      { condition: 'restrained', escape: 12, from: 'a', thing: { ac: 10, hp: 5, immune: ['bludgeoning'] } },
    ]);
    expect(who.at).toBe(at(4));
  });

  it('holds everybody under a net of the older rules, knocks down those not strong enough, and is cut open or apart', () => {
    const battle = battleOf(
      [
        ['a', dummy(), 3, 1],
        ['b', dummy(), 5, 1],
        ['foe', dummy(), 9, 1],
      ],
      { edition: '5.1' }
    );
    battle.snares = [snare({ kind: 'net', over: along(4, 5) })];
    for (const { creature } of battle.fighters) creature.passivePerception = 8;
    const [a, b] = [fighterIn(battle, 'a'), fighterIn(battle, 'b')];
    const beats = walk(battle, a, along(3, 4), 30, rolls([2, 20], [19, 20]));
    expect(told(beats, 'save')).toMatchObject([
      { who: 'a', ability: 'str', dc: 10, made: false },
      { who: 'b', ability: 'str', dc: 10, made: true },
    ]);
    expect([a, b, fighterIn(battle, 'foe')].map(({ effects }) => effects.map(({ condition }) => condition))).toEqual([
      ['prone', 'restrained'],
      ['restrained'],
      [],
    ]);
    const cut = (who: typeof a, type: 'slashing' | 'fire', amount: number): boolean => {
      const held = who.effects.find(({ condition }) => condition === 'restrained')!;
      const net = thingIn(battle, tieIdOf(who.id, held))!;
      expect(net.ac).toBe(10);
      harmThing(battle, net, [{ type, amount }], { by: who.id, name: 'x' });
      return !hasCondition(who, 'restrained');
    };
    expect([cut(a, 'fire', 5), cut(a, 'slashing', 4), cut(a, 'slashing', 1)]).toEqual([false, false, true]);
    expect(hasCondition(b, 'restrained')).toBe(true);
    expect(cut(b, 'fire', 10)).toBe(true);
  });

  it('has a creature as large as a house get clear of a net with no roll, and no other, by the newer rules', () => {
    const caught = (size: 'large' | 'huge', edition: Battle['edition']): [number, boolean] => {
      const battle = alone(snare({ kind: 'net', cells: [at(5)] }), { size, passivePerception: 8 }, edition);
      const who = fighterIn(battle, 'a');
      const beats = walk(battle, who, along(1, 4), 30, rolls([1, 20], [1, 20]));
      expect(told(beats, 'sprung')).toHaveLength(1);
      return [told(beats, 'save').length, hasCondition(who, 'restrained')];
    };
    expect([caught('huge', '5.2.1'), caught('large', '5.2.1')]).toEqual([
      [0, false],
      [1, true],
    ]);
    expect(caught('huge', '5.1')).toEqual([1, true]);
  });

  it('sends its darts all along the path of them by the newer rules, at each in it by itself', () => {
    const battle = battleOf([
      ['a', dummy({ hp: 90 }), 3, 1],
      ['b', dummy({ hp: 90 }), 4, 6],
      ['foe', dummy({ hp: 90 }), 4, 9],
      ['off', dummy({ hp: 90 }), 5, 6],
      ['behind', dummy({ hp: 90 }), 4, 14],
    ]);
    battle.ground.cells[12 * 20 + 4] |= GROUND.solid;
    battle.snares = [snare({ kind: 'darts' })];
    const volley = [
      [1, 3],
      [2, 4],
    ] as const;
    const thrown = rolls(...volley, [19, 20], ...volley, [1, 20], ...volley, [1, 20]);
    const beats = walk(battle, fighterIn(battle, 'a'), along(3, 4), 30, thrown);
    expect(told(beats, 'save').map(({ who, made }) => [who, made])).toEqual([
      ['a', true],
      ['b', false],
      ['foe', false],
    ]);
    expect(told(beats, 'hurt').map(({ who }) => who)).toEqual(['b', 'foe']);
  });

  it('breathes fire at whoever begins a turn on its plate by the newer rules, with any of the space it takes up', () => {
    const burnt = (edition: Battle['edition'], size: 'medium' | 'huge', col: number): string[] => {
      const battle = battleOf([['a', dummy({ hp: 90, size }), col, 1]], { edition });
      battle.ground.cells[at(1)] |= GROUND.solid;
      battle.snares = [snare({ kind: 'statue', from: at(1), known: true, sprung: 1, last: 'before' })];
      battle.round = 3;
      return told(beginTurn(battle, fighterIn(battle, 'a'), rolls()), 'sprung').map(({ who }) => who);
    };
    expect([burnt('5.2.1', 'medium', 4), burnt('5.2.1', 'medium', 5), burnt('5.1', 'medium', 4)]).toEqual([
      ['a'],
      [],
      [],
    ]);
    expect([burnt('5.2.1', 'huge', 2), burnt('5.2.1', 'huge', 5)]).toEqual([['a'], []]);
  });

  it('gives way under any of the space of one of those the party goes with, however large that is', () => {
    const battle = battleOf([
      ['a', dummy(), 1, 4],
      ['bear', dummy({ hp: 90, size: 'huge' }), 1, 0],
    ]);
    battle.snares = [snare({ cells: [at(5)] })];
    const bear = fighterIn(battle, 'bear');
    const beats = walk(battle, bear, [1, 2, 3, 4], 30, rolls());
    expect(told(beats, 'sprung')).toMatchObject([{ who: 'bear', name: calledSnare('pit') }]);
    expect([bear.at, bear.up]).toEqual([3, -10]);
  });

  it('goes on being walked on by one who gets clear of it', () => {
    const battle = alone(snare({ kind: 'net' }));
    walk(battle, fighterIn(battle, 'a'), along(1, 7), 30, rolls([19, 20]));
    expect(fighterIn(battle, 'a').at).toBe(at(7));
  });

  it('brings a ceiling down on everybody under it, foes with them, and leaves the going slow', () => {
    const battle = battleOf([
      ['a', dummy(), 3, 1],
      ['foe', dummy(), 5, 1],
      ['foe2', dummy(), 9, 1],
    ]);
    battle.snares = [snare({ kind: 'roof', over: along(4, 5) })];
    const beats = walk(battle, fighterIn(battle, 'a'), along(3, 4), 30, rolls([5, 10], [5, 10], [2, 20], [19, 20]));
    expect(told(beats, 'hurt').map(({ who, amount }) => [who, amount])).toEqual([
      ['a', 10],
      ['foe', 5],
    ]);
    expect(groundIs(battle.ground, at(5), GROUND.rough)).toBe(true);
  });

  it('breathes fire from the statue over whoever is before it, again in the next turn', () => {
    const battle = battleOf([
      ['a', dummy({ hp: 90 }), 5, 1],
      ['b', dummy({ hp: 90 }), 3, 1],
      ['c', dummy({ hp: 90 }), 12, 1],
    ]);
    battle.ground.cells[at(1)] |= GROUND.solid;
    const statue = snare({ kind: 'statue', from: at(1) });
    battle.snares = [statue];
    const who = fighterIn(battle, 'a');
    const stepOn = (): string[] => {
      delete statue.known;
      return told(walk(battle, who, [at(5), at(4)], 30, rolls()), 'hurt').map((one) => one.who);
    };
    expect(stepOn().sort()).toEqual(['a', 'b']);
    who.at = at(5);
    expect(stepOn()).toEqual([]);
    battle.round++;
    who.at = at(5);
    expect(stepOn()).toHaveLength(2);
  });

  it('breathes fire and blasts no higher up than they go out', () => {
    const struck = (kind: 'statue' | 'keg', up: number): string[] => {
      const battle = battleOf([
        ['a', dummy({ hp: 90 }), 4, 1],
        ['b', dummy({ hp: 90 }), 3, 1],
      ]);
      battle.ground.cells[at(1)] |= GROUND.solid;
      const b = fighterIn(battle, 'b');
      b.up = up;
      b.effects.push({ name: 'telekinesis', from: 'a', holdsUp: true });
      const trap = kind === 'statue' ? snare({ kind, from: at(1) }) : snare({ kind, from: at(5), cells: [at(5)] });
      battle.snares = [trap];
      const seen = blastsFrom(battle, [at(5)]).flatMap((blast) => caughtByBlast(battle, blast).map(({ id }) => id));
      return [...seen, ...told(spring(battle, trap, fighterIn(battle, 'a'), rolls()), 'save').map((one) => one.who)];
    };
    expect([struck('statue', 15), struck('statue', 20), struck('keg', 10), struck('keg', 15)]).toEqual([
      ['a', 'b'],
      ['a'],
      ['a', 'b', 'a', 'b'],
      ['a', 'a'],
    ]);
  });

  it('runs out of darts after three goes, and after one by the older rules', () => {
    const left = RULES_EDITIONS.map((edition) => {
      const battle = alone(snare({ kind: 'darts' }), { hp: 900 }, edition);
      const who = fighterIn(battle, 'a');
      let goes = 0;
      for (; battle.round < 9; battle.round++) {
        delete battle.snares![0].known;
        who.at = at(3);
        goes += told(walk(battle, who, [at(3), at(4)], 30, rolls()), 'sprung').length;
      }
      expect(isSet(edition, battle.snares![0])).toBe(false);
      return [edition, goes];
    });
    expect(Object.fromEntries(left)).toEqual({ '5.1': 1, '5.2.1': 3 });
  });

  it('shoots each dart of the older rules at anybody by the plate, by what it takes to hit them', () => {
    const battle = battleOf(
      [
        ['a', dummy({ hp: 200 }), 3, 1],
        ['far', dummy(), 9, 1],
      ],
      { edition: '5.1' }
    );
    battle.snares = [snare({ kind: 'darts' })];
    const beats = walk(battle, fighterIn(battle, 'a'), along(3, 4), 30, rolls([1, 2], [4, 20], [1, 4], [3, 20]));
    const shots = told(beats, 'attack');
    expect(shots).toHaveLength(4);
    expect(new Set(shots.map(({ target }) => target))).toEqual(new Set(['a']));
    expect(shots[0]).toMatchObject({ ac: 12, hit: true, roll: { total: 12 } });
    expect(told(beats, 'save')[0]).toMatchObject({ ability: 'con', dc: 15, made: false });
  });

  it('pricks whoever opens the lock it is in, who is sick for an hour', () => {
    const battle = alone(snare({ kind: 'needle', cells: [] }));
    battle.turn = '';
    const who = fighterIn(battle, 'a');
    const beats = spring(battle, battle.snares![0], who, rolls([7, 10], [3, 20]));
    expect(told(beats, 'hurt')).toMatchObject([{ amount: 7, name: 'snare-needle' }]);
    expect(who.effects).toMatchObject([{ condition: 'poisoned', until: 'hour', turns: 600, from: 'a' }]);
  });

  it('frays the mind of whoever sets foot on a sign for that, and flings them out of the world, for no other to see', () => {
    const battle = battleOf([
      ['a', dummy({ hp: 90 }), 1, 1],
      ['b', dummy({ hp: 90 }), 4, 2],
    ]);
    battle.turn = 'a';
    battle.snares = [snare({ kind: 'terrors', cells: [at(3)] }), snare({ id: 'r', kind: 'rift', cells: [at(5)] })];
    const [who, other] = battle.fighters;
    const first = walk(battle, who, along(1, 4), 30, rolls([5, 20]));
    expect(told(first, 'save')).toMatchObject([{ who: 'a', dc: 15, name: 'snare-terrors', made: false }]);
    expect(who.effects).toMatchObject([{ condition: 'frightened', spot: at(3) }]);
    who.effects = [];
    const nines = Array.from({ length: 9 }, (): [number, number] => [2, 6]);
    const second = walk(battle, who, along(4, 8), 30, rolls(...nines, [20, 20]));
    expect(told(second, 'hurt')).toMatchObject([{ who: 'a', amount: 9, name: 'snare-rift' }]);
    expect(told(second, 'walk').map(({ way }) => way.at(-1))).toEqual([at(5)]);
    expect([who.gone, who.at, other.hp, other.effects]).toEqual([true, at(5), 90, []]);
  });

  it('deals with everybody by every kind, edition and level without a hitch', () => {
    for (const edition of RULES_EDITIONS)
      for (const kind of SNARE_KINDS)
        for (let tier = 0; tier < 4; tier++) {
          const battle = alone(
            snare({ kind, tier, from: at(1), cells: kind === 'needle' ? [] : [at(4)] }),
            {},
            edition
          );
          const beats = spring(battle, battle.snares![0], fighterIn(battle, 'a'), seededDraw(tier + 1));
          expect(beats[0], `${edition} ${kind} ${tier}`).toMatchObject({ is: 'sprung', name: calledSnare(kind) });
          expect(battle.fighters).toHaveLength(1);
        }
  });
});

describe('filth on the floor', () => {
  const FILTH: Partial<Snare> = { kind: 'filth', known: true, cells: [at(3), at(4)] };
  const sick = (battle: Battle, id = 'a'): boolean =>
    fighterIn(battle, id).effects.some(({ name }) => name === 'Sewer Plague');
  const HUMAN: Partial<Creature> = { type: 'humanoid' };

  it('may give the plague of the sewers once to whoever walks into it, whose way it does not end', () => {
    const battle = alone(snare(FILTH), HUMAN);
    const a = fighterIn(battle, 'a');
    const beats = walk(battle, a, along(1, 6), 30, rolls([1, 20]));

    expect(told(beats, 'sprung').map(({ name }) => name)).toEqual(['snare-filth']);
    expect(told(beats, 'save').map(({ made }) => made)).toEqual([false]);
    expect([a.at, sick(battle)]).toEqual([at(6), true]);
  });

  it('is nothing to one who cannot catch it', () => {
    const battle = alone(snare(FILTH), { type: 'construct' });
    expect(walk(battle, fighterIn(battle, 'a'), along(1, 6), 30, rolls([1, 20])).map(({ is }) => is)).toEqual(['walk']);
  });

  it('is gone round by the party as long as there is a way, and by nobody else', () => {
    const battle = battleOf([
      ['a', dummy(HUMAN), 1, 1],
      ['foe', dummy(HUMAN), 1, 1],
    ]);
    battle.snares = [snare(FILTH)];
    const wayOf = (id: string, to: number): number[] => wayTo(reachFor(battle, fighterIn(battle, id), 60), to);
    const [mine, theirs] = ['a', 'foe'].map((id) => wayOf(id, at(6)));

    expect(mine.some((cell) => battle.snares![0].cells.includes(cell))).toBe(false);
    expect(theirs).toEqual(along(1, 6));
    expect(wayOf('a', at(4)).at(-1)).toBe(at(4));
    expect(reachFor(battle, fighterIn(battle, 'a'), 60).dread[at(4)]).toBeGreaterThan(0);
  });

  it('is caught afoot once for as long as one stands in it, and again as one comes back into it', () => {
    const battle = alone(snare(FILTH), HUMAN);
    const [[filth], a] = [battle.snares!, fighterIn(battle, 'a')];
    const wading = (at: number, face: number): [number, boolean] => {
      a.at = at;
      const [beats, isOther] = wadeAfoot(battle, filth, [a], rolls([face, 20]));
      return [told(beats, 'save').length, isOther];
    };

    expect(wading(at(2), 1)).toEqual([0, false]);
    expect(wading(at(3), 20)).toEqual([1, true]);
    expect(wading(at(4), 1)).toEqual([0, false]);
    expect(wading(at(5), 1)).toEqual([0, true]);
    expect(filth.trod).toBeUndefined();
    expect(wading(at(4), 1)).toEqual([1, true]);
    expect(sick(battle)).toBe(true);
  });
});

describe('a trap nobody has stepped on', () => {
  it('is noticed by eyes sharp enough for it', () => {
    const sees = (edition: Battle['edition'], one: Snare, passivePerception: number): boolean => {
      const battle = alone(one, { passivePerception }, edition);
      return wouldNotice(battle, one, fighterIn(battle, 'a'));
    };
    const [darts, wire] = [snare({ kind: 'darts' }), snare({ kind: 'net' })];
    expect([14, 15].map((sharp) => sees('5.2.1', darts, sharp))).toEqual([false, true]);
    expect([14, 15].map((sharp) => sees('5.1', snare(), sharp))).toEqual([false, true]);
    expect([10, 11].map((sharp) => sees('5.2.1', wire, sharp))).toEqual([false, true]);
    expect([9, 10].map((sharp) => sees('5.1', wire, sharp))).toEqual([false, true]);
  });

  it('is found by eyes alone in no way the rules have one think it out', () => {
    const sees = (edition: Battle['edition'], one: Snare): boolean => {
      const battle = alone(one, { passivePerception: 40 }, edition);
      battle.turn = '';
      return wouldNotice(battle, one, fighterIn(battle, 'a'));
    };
    expect([sees('5.2.1', snare()), sees('5.2.1', snare({ kind: 'stone' }))]).toEqual([false, false]);
    expect([sees('5.1', snare({ kind: 'needle' })), sees('5.2.1', snare({ kind: 'needle' }))]).toEqual([false, true]);
    expect([sees('5.2.1', snare({ pored: [14, 1] })), sees('5.2.1', snare({ pored: [15, 1] }))]).toEqual([false, true]);
  });

  it('has the poison on the spikes of a pit come to whoever those go into alone, by the older rules', () => {
    const fallen = (over: Partial<Creature>, poisoned?: true): Beat[] => {
      const spikes = snare({ kind: 'spikes', ...(poisoned ? { poisoned } : {}) });
      const battle = alone(spikes, { hp: 200, ...over }, '5.1');
      return spring(battle, spikes, fighterIn(battle, 'a'), rolls());
    };
    const isPoisoned = (beats: Beat[]): boolean =>
      told(beats, 'save').some(({ ability }) => ability === 'con') &&
      told(beats, 'hurt').some(({ parts }) => parts.some(({ type }) => type === 'poison'));

    expect([
      isPoisoned(fallen({}, true)),
      isPoisoned(fallen({})),
      isPoisoned(fallen({ immune: ['piercing'] }, true)),
    ]).toEqual([true, false, false]);
  });

  it('is noticed, looked for, and seen to the worse by one who is poisoned', () => {
    const venom = (battle: Battle) => {
      const who = fighterIn(battle, 'a');
      who.effects.push({ name: 'venom', from: 'x', condition: 'poisoned' });
      return who;
    };
    const glance = (poisoned: boolean): boolean => {
      const battle = alone(snare({ kind: 'darts' }), { passivePerception: 15 });
      const who = poisoned ? venom(battle) : fighterIn(battle, 'a');
      return wouldNotice(battle, battle.snares![0], who, false);
    };
    expect([glance(false), glance(true)]).toEqual([true, false]);
    const trap = snare({ kind: 'darts', look: [12, 11] });
    const looks = (poisoned: boolean, hidden?: number): boolean => {
      const battle = alone({ ...trap }, { passivePerception: 13 });
      battle.turn = '';
      const who = poisoned ? venom(battle) : fighterIn(battle, 'a');
      who.hidden = hidden;
      return wouldNotice(battle, trap, who);
    };
    expect([looks(false), looks(true), looks(true, 18)]).toEqual([true, false, true]);
    const battle = alone(snare({ kind: 'net', known: true, cells: [at(2)] }), DEFT, '5.1');
    const [tried] = disarm(battle, battle.snares![0], venom(battle), rolls([8, 20], [3, 20]));
    expect(tried).toMatchObject({
      is: 'disarm',
      roll: { faces: [8, 3], mode: 'disadvantage', total: 10 },
      made: false,
    });
  });

  it('is looked for by whoever is by it, all by the one roll, and the better where they go quietly', () => {
    const trap = snare({ kind: 'darts', cells: [at(8)], look: [11, 12] });
    const sees = (col: number, over: Partial<Creature> = {}, hidden?: number, edition: Battle['edition'] = '5.2.1') => {
      const battle = alone({ ...trap }, { passivePerception: 13, ...over }, edition);
      battle.turn = '';
      const who = fighterIn(battle, 'a');
      [who.at, who.hidden] = [at(col), hidden];
      return spotSnares(battle).length > 0;
    };
    expect([sees(6), sees(6, { passivePerception: 14 }), sees(5, { passivePerception: 14 })]).toEqual([
      false,
      true,
      false,
    ]);
    expect([sees(6, {}, 18), sees(6, {}, 18, '5.1')]).toEqual([true, false]);
    expect(sees(2, { passivePerception: 15 })).toBe(true);
  });

  it('is not looked for by the way in the middle of a fight, but by an action', () => {
    const battle = alone(snare({ kind: 'darts', look: [20, 20] }), { passivePerception: 13 });
    const who = fighterIn(battle, 'a');
    who.at = at(3);
    expect(spotSnares(battle)).toEqual([]);
    expect(findSnares(battle, who, () => 14)).toEqual([]);
    expect(findSnares(battle, who, () => 15)).toMatchObject([{ is: 'spotted', clues: ['holes', 'plate'] }]);
    expect([battle.snares![0].known, battle.snares![0].found]).toEqual([true, ['holes', 'plate']]);
  });

  it('stops whoever notices it on their way before they step on it, and is told of once', () => {
    const battle = alone(snare({ cells: [at(8)] }), { passivePerception: 15 }, '5.1');
    const who = fighterIn(battle, 'a');
    const beats = walk(battle, who, along(1, 10), 60, rolls());
    expect(told(beats, 'spotted')).toEqual([
      { is: 'spotted', who: 'a', name: 'snare-pit', cells: [at(8)], clues: ['worn'] },
    ]);
    expect(told(beats, 'walk').map(({ way }) => way)).toEqual([along(1, 2), along(2, 7)]);
    expect(told(beats, 'sprung')).toEqual([]);
    expect(told(walk(battle, who, [at(7), at(6)], 60, rolls()), 'spotted')).toEqual([]);
  });

  it('keeps the party from stepping on it once it has gone off before their eyes', () => {
    const battle = alone(snare({ kind: 'darts' }), { hp: 900 });
    const who = fighterIn(battle, 'a');
    walk(battle, who, along(3, 4), 30, rolls());
    who.at = at(3);
    battle.round++;
    expect(told(walk(battle, who, along(3, 4), 30, rolls()), 'sprung')).toEqual([]);
    expect(who.at).toBe(at(3));
  });

  it('is noticed by none of those who live there, and by nobody who is down', () => {
    const battle = battleOf([
      ['foe', dummy({ passivePerception: 30 }), 1, 1],
      ['a', dummy({ passivePerception: 30 }), 1, 3],
    ]);
    battle.snares = [snare({ kind: 'darts' })];
    fighterIn(battle, 'a').hp = 0;
    expect(spotSnares(battle)).toEqual([]);
    fighterIn(battle, 'a').hp = 1;
    expect(spotSnares(battle)).toHaveLength(1);
  });

  it('is seen to without a roll where the rules ask none', () => {
    const battle = alone(snare({ known: true, cells: [at(2)] }));
    const [trap] = battle.snares!;
    expect(disarm(battle, trap, fighterIn(battle, 'a'), rolls())).toEqual([
      { is: 'disarm', who: 'a', name: 'snare-pit', by: 'wedge', made: true },
    ]);
    expect(isSet('5.2.1', trap)).toBe(false);
    expect(told(walk(battle, fighterIn(battle, 'a'), along(1, 5), 30, rolls()), 'sprung')).toEqual([]);
  });

  it('is scraped off the floor with an edge once a sign is known for what is woven into it', () => {
    const sign = snare({ kind: 'terrors', known: true, found: ['sign'] });
    const battle = alone(sign, EDGED);
    const who = fighterIn(battle, 'a');
    who.at = at(3);
    expect(told(disarm(battle, sign, who, rolls(), 'scrape'), 'disarm').some(({ made }) => made)).toBe(false);
    sign.found = ['sign', 'sign-weave'];
    expect(told(disarm(battle, sign, who, rolls(), 'scrape'), 'disarm')).toMatchObject([{ who: 'a', made: true }]);
    expect(sign.off).toBe(true);
  });

  it('is seen to by a nimble hand where they ask one, and goes off at a clumsy one', () => {
    const tryIt = (over: Partial<Creature>, ...faces: (readonly [number, number])[]) => {
      const battle = alone(snare({ kind: 'net', known: true, cells: [at(2)] }), { ...EDGED, ...over }, '5.1');
      const beats = disarm(battle, battle.snares![0], fighterIn(battle, 'a'), rolls(...faces));
      return { beats, isStillSet: isSet('5.1', battle.snares![0]) };
    };
    const nimble = tryIt(DEFT, [8, 20]);
    expect(nimble.beats).toMatchObject([{ is: 'disarm', dc: 15, roll: { total: 15 }, made: true }]);
    expect(nimble.isStillSet).toBe(false);
    const clumsy = tryIt({}, [18, 20], [14, 20]);
    expect(clumsy.beats[0]).toMatchObject({ roll: { mode: 'disadvantage', total: 14 }, made: false });
    expect(clumsy.beats[1]).toMatchObject({ is: 'sprung', name: 'snare-net' });
  });

  it('strikes as hard as the level it was set for', () => {
    expect([1, 4, 5, 10, 11, 16, 17, 20].map(tierOf)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it('goes by a name no action has', () => {
    expect(SNARE_KINDS.map((kind) => snareCalled(calledSnare(kind)))).toEqual([...SNARE_KINDS]);
    expect([snareCalled('net'), snareCalled('Net')]).toEqual([null, null]);
  });
});
