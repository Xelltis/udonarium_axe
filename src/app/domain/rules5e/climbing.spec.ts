import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import {
  type BattleGround,
  GROUND,
  hasLine,
  hasSight,
  openGround,
  reachesUpTo,
} from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { doByHand, HAND_CLIMB, handUsesOf } from '@axe/domain/rules5e/hand';
import { bring, shove } from '@axe/domain/rules5e/harm';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { groundAfter, type Snare, stepOnSnares } from '@axe/domain/rules5e/snares';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { reachFor, stepTo, walk } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 14;
const at = (col: number, row = 0): number => row * COLS + col;

const told = <K extends Beat['is']>(beats: readonly Beat[], is: K) =>
  beats.filter((beat): beat is Extract<Beat, { is: K }> => beat.is === is);

interface Dug {
  edition?: RulesEdition;
  tier?: number;
  cells?: number[];
  kind?: Snare['kind'];
  others?: [id: string, creature: Creature, col: number, row: number][];
}

/** Somebody at the edge of a pit that stands open, and a foe at the far end of the board. */
function byPit(
  creature: Creature,
  { edition = '5.2.1', tier = 0, cells = [at(2)], kind = 'pit', others = [] }: Dug = {}
) {
  const snare: Snare = { id: 'p', kind, cells, tier, sprung: 1, known: true };
  const ground: BattleGround = openGround(COLS, 3);
  const battle = battleOf([['me', creature, 2, 0], ...others, ['foe', dummy({ hp: 200 }), 13, 2]], {
    edition,
    ground: groundAfter(ground, [snare]),
  });
  battle.snares = [snare];
  battle.round = 2;
  return { battle, snare, me: fighterIn(battle, 'me') };
}

/** Somebody down in the pit on its feet, no harm done. */
function down(creature: Creature, set: Dug = {}) {
  const made = byPit(creature, set);
  made.me.up = -[10, 30, 60, 120][set.tier ?? 0];
  return made;
}

const plain = (over: Partial<Creature> = {}): Creature => dummy({ hp: 200, ...over });
const climber = (): Creature => plain({ speed: { walk: 30, climb: 30 } });

const feetTo = (battle: Battle, who: Fighter, cell: number): number => reachFor(battle, who, 500, 0).feet[cell];

describe('a pit', () => {
  it('is as deep as it is hard, and harms by a die for each ten feet of the fall', () => {
    for (const edition of EDITIONS) {
      const fallen = [0, 1, 2, 3].map((tier) => {
        const { battle, me, snare } = byPit(plain(), { edition, tier });
        snare.sprung = 0;
        battle.ground = openGround(COLS, 3);
        const { beats } = stepOnSnares(battle, me, at(1), rolls());
        const parts = told(beats, 'hurt').flatMap(({ parts: all }) => all.map(({ amount }) => amount));
        return [me.up, ...parts];
      });
      expect(fallen).toEqual([
        [-10, 4],
        [-30, 12],
        [-60, 24],
        [-120, 48],
      ]);
    }
  });

  it('is climbed out of at two feet for each foot of it, or at one by what climbs or flies', () => {
    const out = (creature: Creature): number => {
      const { battle, me } = down(creature, { edition: '5.1' });
      return feetTo(battle, me, at(3));
    };
    const spider = plain({ traits: [{ name: 'Spider Climb', text: '', does: 'spiderClimb' }] });
    const winged = plain({ speed: { walk: 30, fly: 30 } });
    expect([plain(), climber(), spider, winged].map(out)).toEqual([25, 15, 15, 15]);
  });

  it('has walls too smooth by the newer rules for any but what climbs, flies, or has a rope let down to it', () => {
    const { battle, me, snare } = down(plain());
    expect(feetTo(battle, me, at(3))).toBe(Infinity);
    snare.roped = true;
    expect(feetTo(battle, me, at(3))).toBe(25);
    const other = down(climber());
    expect(feetTo(other.battle, other.me, at(3))).toBe(15);
  });

  it('lets somebody go about its floor, and past none of its walls by being pushed', () => {
    const { battle, me } = down(plain(), { edition: '5.1', cells: [at(2), at(3)] });
    expect(feetTo(battle, me, at(3))).toBe(5);
    expect(feetTo(battle, me, at(4))).toBe(30);
    walk(battle, me, [at(2), at(3)], 30, rolls());
    expect([me.at, me.up]).toEqual([at(3), -10]);
    expect(shove(battle, { ...me, at: at(2) } as Fighter, me, 10, { name: 'x' }, rolls())).toEqual([]);
    expect(me.at).toBe(at(3));
  });

  it('is nothing to climb where no fight is on', () => {
    const { battle, me } = down(plain(), { tier: 3 });
    battle.turn = '';
    walk(battle, me, [at(2), at(3)], 30, rolls());
    expect([me.at, me.up]).toEqual([at(3), undefined]);
  });

  it('is left at once by teleporting', () => {
    const { battle, me } = down(plain());
    me.climbing = true;
    stepTo(battle, me, at(3), rolls());
    expect([me.up, me.climbing]).toEqual([undefined, undefined]);
  });
});

describe('one that climbs out of a pit', () => {
  it('is told to come out of it, and pays for the climb with the step', () => {
    const { battle, me } = down(plain(), { edition: '5.1' });
    const beats = walk(battle, me, [at(2), at(3)], 30, rolls());
    expect(beats.map((beat) => beat.is)).toEqual(['climb', 'walk']);
    expect(told(beats, 'climb')).toEqual([{ is: 'climb', who: 'me', feet: 10, left: 0 }]);
    expect([me.at, me.up, me.spent.feet]).toEqual([at(3), undefined, 25]);
  });

  it.each([
    ['giant-frog', '5.1', 0, 15],
    ['giant-frog', '5.2.1', 0, 15],
    ['frog', '5.1', 0, 25],
    ['frog', '5.2.1', 0, Infinity],
    ['giant-frog', '5.1', 1, 65],
  ] as const)('leaps out of it instead where it leaps so high (%s, %s, tier %d)', (id, edition, tier, feet) => {
    const { battle, me } = down(rulesShelf(edition).monster(id), { edition, tier });
    expect(feetTo(battle, me, at(3))).toBe(feet);
    const beats = tier === 0 && feet <= 30 ? walk(battle, me, [at(2), at(3)], 30, rolls()) : [];
    const leaps = id === 'giant-frog' ? { leaps: true } : {};
    const out = { is: 'climb', who: 'me', feet: 10, left: 0, ...leaps };
    expect(told(beats, 'climb')).toEqual(beats.length > 0 ? [out] : []);
  });

  it('leaps out of none with a lid that shut over it again', () => {
    const { battle, me } = down(rulesShelf('5.2.1').monster('giant-frog'));
    battle.ground.cells[at(2)] |= GROUND.lidded;
    expect(feetTo(battle, me, at(3))).toBe(Infinity);
  });

  it('gets as far as its feet take it, holds on there, and goes on from there in its next turn', () => {
    const { battle, me } = down(plain(), { edition: '5.1', tier: 1 });
    expect(told(walk(battle, me, [at(2), at(3)], 30, rolls()), 'climb')).toEqual([
      { is: 'climb', who: 'me', feet: 15, left: 15 },
    ]);
    expect([me.at, me.up, me.spent.feet]).toEqual([at(2), -15, 30]);
    expect(settleStanding(battle, rolls())).toEqual([]);
    me.spent = freshTurn();
    expect(feetTo(battle, me, at(3))).toBe(35);
    walk(battle, me, [at(2), at(3)], 30, rolls());
    expect([me.up, me.spent.feet]).toEqual([0, 30]);
    expect(settleStanding(battle, rolls())).toEqual([]);
    me.spent = freshTurn();
    expect(feetTo(battle, me, at(3))).toBe(5);
    walk(battle, me, [at(2), at(3)], 30, rolls());
    expect([me.at, me.up, me.climbing]).toEqual([at(3), undefined, undefined]);
  });

  it('falls the rest of the way as it loses its hold, and onto the spikes once more', () => {
    for (const [is, kind, harms] of [
      ['prone', 'pit', 1],
      ['paralyzed', 'pit', 1],
      ['frightened', 'pit', 0],
      ['prone', 'spikes', 2],
    ] as const) {
      const { battle, me } = down(plain(), { edition: '5.1', tier: 1, kind });
      walk(battle, me, [at(2), at(3)], 30, rolls());
      bring(battle, me, { is }, { name: 'x', by: 'foe' });
      const beats = settleStanding(battle, rolls());
      expect(told(beats, 'fall').map(({ feet }) => feet)).toEqual(harms > 0 ? [15] : []);
      expect(told(beats, 'hurt').flatMap(({ parts }) => parts)).toHaveLength(harms);
      expect([me.up, me.climbing]).toEqual(harms > 0 ? [-30, undefined] : [-15, true]);
    }
  });

  it('loses its hold as it is pushed along the wall, and keeps it at the brink with no room to come out', () => {
    const wide = down(plain(), { edition: '5.1', tier: 1, cells: [at(2), at(3)] });
    walk(wide.battle, wide.me, [at(2), at(3), at(4)], 40, rolls());
    expect([wide.me.at, wide.me.climbing]).toEqual([at(3), true]);
    shove(wide.battle, { ...wide.me, at: at(4) } as Fighter, wide.me, 5, { name: 'x' }, rolls());
    expect([wide.me.at, wide.me.climbing]).toEqual([at(2), undefined]);
    const { battle, me } = down(plain(), { edition: '5.1', others: [['friend', plain(), 3, 0]] });
    walk(battle, me, [at(2), at(3), at(4)], 30, rolls());
    expect([me.at, me.up, me.climbing]).toEqual([at(2), undefined, true]);
    expect(settleStanding(battle, rolls())).toEqual([]);
  });

  it('does not begin to lying down', () => {
    const { battle, me } = down(climber());
    bring(battle, me, { is: 'prone' }, { name: 'x', by: 'foe' });
    expect(walk(battle, me, [at(2), at(3)], 30, rolls())).toEqual([]);
  });

  it('is had to climb by a hand, for as long as it has feet for any of it', () => {
    const { battle, me, snare } = down(plain({ speed: { walk: 20 } }), { tier: 1 });
    const climb = () => handUsesOf(battle, me).find(({ key }) => key === HAND_CLIMB);
    expect(climb()).toMatchObject({ name: 'Climb', isFree: true, isReady: false });
    expect(doByHand(battle, me, { key: HAND_CLIMB }, rolls())).toBeNull();
    snare.roped = true;
    expect(climb()?.isReady).toBe(true);
    expect(doByHand(battle, me, { key: HAND_CLIMB }, rolls())).toEqual([
      { is: 'climb', who: 'me', feet: 10, left: 20 },
    ]);
    expect(climb()?.isReady).toBe(false);
    me.up = undefined;
    me.at = at(3);
    expect(climb()).toBeUndefined();
  });

  it('climbs by its own choice toward an enemy, over as many turns as it takes', () => {
    const { battle, me } = down(plain(), { edition: '5.1', tier: 1 });
    takeStep(battle, me, rolls());
    expect([me.at, me.up]).toEqual([at(2), -15]);
  });

  it('strikes nobody from down there that its reach does not come up to', () => {
    const { battle, me } = down(plain({ actions: dummy().actions }), {
      tier: 1,
      others: [['foe2', plain(), 3, 0]],
    });
    const beats = takeStep(battle, me, rolls([15, 20])) ?? [];
    expect(told(beats, 'attack')).toEqual([]);
    expect(fighterIn(battle, 'foe2').hp).toBe(200);
  });
});

describe('a rope let down into a pit', () => {
  const roped = (role: 'fighter' | 'wizard'): Creature =>
    adventurerOf(role, 3, '5.2.1', { spells: rulesShelf('5.2.1').spells });
  const beside = (creature: Creature, col = 3, over: Dug = {}) => {
    const made = down(plain(), { ...over, others: [['friend', creature, col, 0]] });
    const friend = fighterIn(made.battle, 'friend');
    made.battle.turn = 'friend';
    return { ...made, friend };
  };
  const KEY = 'action/plain/rope';
  const offered = (battle: Battle, who: Fighter): boolean =>
    handUsesOf(battle, who).some(({ key, isReady }) => key === KEY && isReady);

  it('is an action of one beside it whose pack has one', () => {
    const { battle, friend, me, snare } = beside(roped('fighter'));
    expect(offered(battle, friend)).toBe(true);
    const beats = doByHand(battle, friend, { key: KEY, targets: ['me'] }, rolls());
    expect(told(beats ?? [], 'use').map(({ name, targets }) => [name, targets])).toEqual([['Let Down a Rope', ['me']]]);
    expect([snare.roped, friend.spent.action, me.up]).toEqual([true, true, -10]);
    friend.spent = freshTurn();
    expect(offered(battle, friend)).toBe(false);
  });

  it('is offered to nobody without one, farther off, down there too, or where it is of no use', () => {
    const wizard = beside(roped('wizard'));
    expect(offered(wizard.battle, wizard.friend)).toBe(false);
    const far = beside(roped('fighter'), 4);
    expect(offered(far.battle, far.friend)).toBe(false);
    const older = beside(roped('fighter'), 3, { edition: '5.1' });
    expect(offered(older.battle, older.friend)).toBe(false);
    const both = beside(roped('fighter'), 3, { cells: [at(2), at(3)] });
    for (const up of [-10, -5]) {
      both.friend.up = up;
      expect(offered(both.battle, both.friend)).toBe(false);
    }
  });

  it('is let down by one of its own choice', () => {
    const { battle, friend, snare } = beside(roped('fighter'));
    for (let steps = 0; steps < 3 && !snare.roped; steps++) takeStep(battle, friend, rolls());
    expect(snare.roped).toBe(true);
  });

  it('is needed by nobody whose own goes where it is told, or that has what makes one climb', () => {
    for (const item of ['rope-of-climbing', 'gloves-of-swimming-and-climbing', 'slippers-of-spider-climbing']) {
      const { battle, me } = down(withGear(plain(), [item], '5.2.1'));
      expect(feetTo(battle, me, at(3))).toBe(item === 'rope-of-climbing' ? 25 : 15);
    }
  });
});

describe('a line into a pit', () => {
  /** Whether one at the bottom of a pit is seen from so many cells past the brink, and from how high. */
  const seen = (tier: number, off: number, up = 0, cells = [at(2)]): boolean => {
    const { battle, me } = down(plain(), { tier, cells });
    const from = { at: Math.max(...cells) + 1 + off, span: 1, ...(up ? { up } : {}) };
    const lines = [
      hasLine(battle.ground, from, me),
      hasLine(battle.ground, me, from),
      hasSight(battle.ground, from, me),
    ];
    expect(new Set(lines).size).toBe(1);
    return lines[0];
  };

  it('goes down from the brink, and from farther back only into one no deeper than it is wide', () => {
    expect([0, 1, 2, 3].map((off) => seen(0, off))).toEqual([true, true, false, false]);
    expect([0, 1].map((off) => seen(1, off))).toEqual([true, false]);
  });

  it('comes from farther off into a wider pit, or from higher up', () => {
    expect(seen(0, 2, 0, [at(1), at(2)])).toBe(true);
    expect([seen(1, 2, 20), seen(1, 2, 60)]).toEqual([false, true]);
  });

  it('is clear between two on the floor of the same one', () => {
    const { battle, me } = down(plain(), { tier: 3, cells: [at(2), at(3)] });
    expect(hasLine(battle.ground, me, { at: at(3), span: 1, up: -120 })).toBe(true);
  });

  it('is what an area that is put down takes to catch one in it', () => {
    const { battle, me } = down(plain(), { tier: 1 });
    const ball = { shape: 'sphere', size: 40, range: 100 } as const;
    const source = { at: at(9), span: 1 };
    expect(reachesUpTo(battle.ground, ball, source, at(3), me)).toBe(true);
    expect(reachesUpTo(battle.ground, ball, source, at(6), me)).toBe(false);
    expect(reachesUpTo(battle.ground, { ...ball, high: 40 }, source, at(3), me)).toBe(false);
  });
});

describe('the spell of climbing', () => {
  it('is laid on one or, with a greater slot by the newer rules, on more', () => {
    for (const edition of EDITIONS) {
      const { battle, me } = down(casterOf({ 'spider-climb': 2 }), { edition });
      const key = 'action/spell/spider-climb/2';
      expect(handUsesOf(battle, me).find((one) => one.key === key)).toMatchObject({ asks: 'ally', most: 1 });
      const more = handUsesOf(battle, me).find((one) => one.key === 'action/spell/spider-climb/3');
      expect(more?.most ?? 1).toBe(edition === '5.1' ? 1 : 2);
      doByHand(battle, me, { key, targets: ['me'] }, rolls());
      expect(feetTo(battle, me, at(3))).toBe(15);
    }
  });
});
