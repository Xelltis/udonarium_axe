import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { catchesIn, foesOf, freshTurn, friendsOf } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { canSee, conditionsOf } from '@axe/domain/rules5e/conditions';
import { isFitFor } from '@axe/domain/rules5e/fit-for';
import { doByHand, HAND_CRAWL, handUsesOf } from '@axe/domain/rules5e/hand';
import { bring, inflict } from '@axe/domain/rules5e/harm';
import type {
  AttackAction,
  CreatureAction,
  RulesEdition,
  SaveAction,
  Swallowing,
} from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { carryInside, crawlOut, mayCrawlOut, settleInside, swallow } from '@axe/domain/rules5e/swallowing';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform } from '@axe/domain/rules5e/uses';
import { blowInPassing, reachFor, walk } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;
const EDITIONS = ['5.1', '5.2.1'] as const;

/** Somebody in the grip of a creature that swallows, with a friend of theirs a way off. */
function gripped(edition: RulesEdition, monster: string, prey = dummy({ hp: 400 })): Battle {
  const battle = battleOf(
    [
      ['foe', rulesShelf(edition).monster(monster), 5, 5],
      ['me', prey, 4, 5],
      ['friend', dummy({ hp: 200 }), 12, 5],
    ],
    { edition }
  );
  battle.turn = 'foe';
  hold(battle);
  return battle;
}

function hold(battle: Battle): void {
  bring(battle, fighterIn(battle, 'me'), { is: 'grappled', escape: 14 }, { name: 'Grip', by: 'foe' });
}

/** Has the creature swallow whom it holds by what it does that with, with dice that have it come off. */
function swallows(battle: Battle, name = 'Swallow', draw: Draw = rolls([19, 20])): Beat[] {
  const foe = fighterIn(battle, 'foe');
  const { actions = [], bonus = [] } = foe.creature;
  const action = [...actions, ...bonus].find((one) => one.name === name) as CreatureAction;
  const as = bonus.includes(action) ? 'bonus' : 'action';
  foe.spent = freshTurn();
  return perform(battle, foe, { as, action }, { targets: ['me'] }, draw);
}

describe('somebody a creature swallows', () => {
  it('is inside of it, out of its grip, blind and held fast, by the words of either edition', () => {
    for (const edition of EDITIONS) {
      const battle = gripped(edition, 'tarrasque');
      const me = fighterIn(battle, 'me');
      const beats = swallows(battle, 'Swallow', edition === '5.1' ? rolls([19, 20]) : rolls([1, 20]));
      expect(beats).toContainEqual({ is: 'swallowed', who: 'me', by: 'foe', name: 'Swallow' });
      expect(me.within).toBe('foe');
      expect(new Set(conditionsOf(me))).toEqual(new Set(['blinded', 'restrained']));
      expect(footprintOf(battle.ground.grid, fighterIn(battle, 'foe'))).toContain(me.at);
    }
  });

  it('has no hold of whoever swallowed it any more, and is out of hiding', () => {
    const battle = gripped('5.2.1', 'tarrasque');
    const [foe, me] = ['foe', 'me'].map((id) => fighterIn(battle, id));
    bring(battle, foe, { is: 'grappled', escape: 14 }, { name: 'Grip', by: 'me' });
    expect(conditionsOf(foe)).toEqual(['grappled']);
    me.hidden = 20;

    swallows(battle);

    expect(conditionsOf(foe)).toEqual([]);
    expect(me.hidden).toBeUndefined();
  });

  it('is under no condition in there that nothing brings it under, and goes down with what it is in', () => {
    const battle = gripped('5.2.1', 'tarrasque', dummy({ hp: 400, conditionImmune: ['blinded'] }));
    const [foe, me] = ['foe', 'me'].map((id) => fighterIn(battle, id));

    swallows(battle);
    expect(me.effects.flatMap(({ boon }) => boon?.conditions ?? [])).toEqual(['restrained']);
    foe.up = -10;
    carryInside(battle);

    expect(me.up).toBe(-10);
  });

  it('is come at by nobody and comes at nobody but what it is inside of, which does not come at it', () => {
    const battle = gripped('5.2.1', 'purple-worm');
    swallows(battle, 'Swallow', rolls([1, 20]));
    const [foe, me, friend] = ['foe', 'me', 'friend'].map((id) => fighterIn(battle, id));
    expect([foesOf(battle, me), friendsOf(battle, me)]).toEqual([[foe], []]);
    expect([foesOf(battle, foe), friendsOf(battle, friend)]).toEqual([[friend], []]);
    const { grid } = battle.ground;
    expect([feetBetween(grid, me, foe), feetBetween(grid, me, friend)]).toEqual([0, Infinity]);
    expect([canSee(battle, friend, me), canSee(battle, foe, me), canSee(battle, friend, foe)]).toEqual([
      false,
      false,
      true,
    ]);
    expect(footprintOf(grid, me)).toEqual([]);
  });

  it('is hurt by the turns of what it is in, as its turns end, or by its own', () => {
    const hurts = (monster: string, edition: RulesEdition, whose: 'foe' | 'me', when: 'start' | 'end'): number => {
      const battle = gripped(edition, monster, dummy({ hp: 400, size: 'small' }));
      swallows(battle, 'Swallow', rolls([1, 20]));
      const one = fighterIn(battle, whose);
      const told = when === 'start' ? beginTurn(battle, one, rolls()) : endTurn(battle, one, rolls());
      return dealtTo(told, 'me')['acid'] ?? 0;
    };
    const times = (monster: string): number[] => [
      hurts(monster, '5.2.1', 'foe', 'start'),
      hurts(monster, '5.2.1', 'foe', 'end'),
      hurts(monster, '5.2.1', 'me', 'start'),
    ];
    expect(times('purple-worm')).toEqual([5 * 4, 0, 0]);
    expect(times('giant-toad')).toEqual([0, 3 * 4, 0]);
    expect(times('kraken')).toEqual([0, 0, 7 * 4]);
  });
});

describe('getting out of a creature', () => {
  const inside = (edition: RulesEdition, monster: string, over = {}): Battle => {
    const battle = gripped(edition, monster, dummy({ hp: 400, size: 'small', ...over }));
    const isAttack = edition === '5.1';
    const name = edition === '5.1' && (monster === 'kraken' || monster === 'purple-worm') ? 'Bite' : 'Swallow';
    swallows(battle, name, isAttack ? rolls([19, 20], [1, 20]) : rolls([1, 20]));
    expect(fighterIn(battle, 'me').within).toBe('foe');
    return battle;
  };
  const hurtFromInside = (battle: Battle, amount: number, by = 'me'): void => {
    const [foe, one] = [fighterIn(battle, 'foe'), fighterIn(battle, by)];
    const damage = [{ dice: `${amount}`, type: 'force' as const }];
    inflict(battle, one, foe, { damage }, { name: 'Test', by }, {}, rolls());
  };
  const slain = (battle: Battle): void => {
    const foe = fighterIn(battle, 'foe');
    foe.hp = 0;
    foe.dead = true;
    settleInside(battle);
  };

  it('is by being thrown up, once one inside has hurt it enough in one turn and it fails its save as that ends', () => {
    const after = (amounts: number[], face: number, by = 'me'): boolean => {
      const battle = inside('5.2.1', 'purple-worm');
      for (const amount of amounts) hurtFromInside(battle, amount, by);
      endTurn(battle, fighterIn(battle, 'foe'), rolls([face, 20]));
      return fighterIn(battle, 'me').within === undefined;
    };
    expect(after([30], 1)).toBe(true);
    expect(after([15, 15], 1)).toBe(true);
    expect(after([29], 1)).toBe(false);
    expect(after([30], 20)).toBe(false);
    expect(after([30], 1, 'friend')).toBe(false);
  });

  it('counts the harm of each turn by itself', () => {
    const battle = inside('5.2.1', 'purple-worm');
    const foe = fighterIn(battle, 'foe');
    hurtFromInside(battle, 20);
    endTurn(battle, foe, rolls([1, 20]));
    hurtFromInside(battle, 20);
    endTurn(battle, foe, rolls([1, 20]));
    expect(fighterIn(battle, 'me').within).toBe('foe');
  });

  it('leaves the one thrown up prone beside it, seeing and free to go', () => {
    const battle = inside('5.2.1', 'purple-worm');
    hurtFromInside(battle, 30);
    const beats = endTurn(battle, fighterIn(battle, 'foe'), rolls([1, 20]));
    const [foe, me] = [fighterIn(battle, 'foe'), fighterIn(battle, 'me')];
    expect(beats).toContainEqual({ is: 'comesOut', who: 'me', by: 'foe', how: 'thrownUp' });
    expect(conditionsOf(me)).toEqual(['prone']);
    expect(feetBetween(battle.ground.grid, foe, me)).toBe(5);
  });

  it('leaves nobody prone whom nothing lays low, nor the dead, whom nothing harms in there either', () => {
    const steady = inside('5.2.1', 'purple-worm', { conditionImmune: ['prone'] });
    hurtFromInside(steady, 30);
    endTurn(steady, fighterIn(steady, 'foe'), rolls([1, 20]));
    expect([fighterIn(steady, 'me').within, conditionsOf(fighterIn(steady, 'me'))]).toEqual([undefined, []]);
    const battle = inside('5.2.1', 'purple-worm');
    const me = fighterIn(battle, 'me');
    hurtFromInside(battle, 30);
    me.dead = true;
    expect(dealtTo(beginTurn(battle, fighterIn(battle, 'foe'), rolls()), 'me')).toEqual({});
    hurtFromInside(battle, 30, 'friend');
    fighterIn(battle, 'foe').churned = 30;
    endTurn(battle, fighterIn(battle, 'foe'), rolls([1, 20]));
    expect([me.within, me.effects.some(({ condition }) => condition === 'prone')]).toEqual([undefined, false]);
  });

  it('is on one’s own feet once it is dead, blind in there all the same, and prone at the end', () => {
    for (const edition of EDITIONS) {
      const battle = inside(edition, 'tarrasque');
      const me = fighterIn(battle, 'me');
      slain(battle);
      expect(conditionsOf(me)).toEqual(['blinded']);
      battle.turn = 'me';
      me.spent = freshTurn();
      const beats = crawlOut(battle, me);
      const last = edition === '5.1' ? 30 : 20;
      expect(beats).toContainEqual({ is: 'comesOut', who: 'me', by: 'foe', how: 'crawled' });
      expect([me.spent.feet, me.within, conditionsOf(me)]).toEqual([last, undefined, ['prone']]);
    }
  });

  it('takes as many turns as one’s feet need for it', () => {
    const battle = inside('5.1', 'tarrasque', { speed: { walk: 10 } });
    const me = fighterIn(battle, 'me');
    slain(battle);
    battle.turn = 'me';
    for (const left of [20, 10]) {
      me.spent = freshTurn();
      expect(crawlOut(battle, me)).toEqual([{ is: 'crawls', who: 'me', by: 'foe', feet: 10, left }]);
      expect([mayCrawlOut(battle, me), crawlOut(battle, me)]).toEqual([false, []]);
    }
    me.spent = freshTurn();
    crawlOut(battle, me);
    expect([me.within, me.spent.feet]).toEqual([undefined, 10]);
  });

  it('is crawled out of by hand, by one with the feet for it, once what holds them is dead', () => {
    const battle = inside('5.2.1', 'tarrasque');
    const me = fighterIn(battle, 'me');
    battle.turn = 'me';
    me.spent = freshTurn();
    const tile = () => handUsesOf(battle, me).find(({ key }) => key === HAND_CRAWL);
    expect([tile(), doByHand(battle, me, { key: HAND_CRAWL }, rolls())]).toEqual([undefined, null]);
    slain(battle);
    me.spent = { ...freshTurn(), feet: 30 };
    expect([tile()?.isReady, doByHand(battle, me, { key: HAND_CRAWL }, rolls())]).toEqual([false, null]);
    me.spent = freshTurn();
    expect(tile()?.isReady).toBe(true);
    expect(doByHand(battle, me, { key: HAND_CRAWL }, rolls())).toContainEqual({
      is: 'comesOut',
      who: 'me',
      by: 'foe',
      how: 'crawled',
    });
    expect([me.within, tile()]).toEqual([undefined, undefined]);
  });

  it('is not walked out of, dead or alive', () => {
    const battle = inside('5.2.1', 'tarrasque');
    const me = fighterIn(battle, 'me');
    slain(battle);
    battle.turn = 'me';
    me.spent = freshTurn();
    const { feet } = reachFor(battle, me, 60);
    expect([...feet].filter((each) => each < Infinity)).toEqual([0]);
  });

  it('comes of itself where what holds one there is gone for good, or is nothing that dead', () => {
    const called = inside('5.2.1', 'purple-worm');
    fighterIn(called, 'foe').called = { by: 'x' } as unknown as NonNullable<Fighter['called']>;
    slain(called);
    expect([fighterIn(called, 'me').within, conditionsOf(fighterIn(called, 'me'))]).toEqual([undefined, []]);
    const left = inside('5.2.1', 'purple-worm');
    fighterIn(left, 'foe').gone = true;
    settleInside(left);
    expect(fighterIn(left, 'me').within).toBeUndefined();
    const shaped = inside('5.2.1', 'purple-worm');
    fighterIn(shaped, 'foe').creature = dummy();
    settleInside(shaped);
    expect([fighterIn(shaped, 'me').within, conditionsOf(fighterIn(shaped, 'me'))]).toEqual([undefined, []]);
  });

  it('is by a frog’s own doing at the end of its next turn, which bites nobody meanwhile', () => {
    const battle = inside('5.2.1', 'giant-frog');
    const [foe, me, friend] = ['foe', 'me', 'friend'].map((id) => fighterIn(battle, id));
    friend.at = at(6, 5);
    const bite = foe.creature.actions?.find(({ name }) => name === 'Bite') as AttackAction;
    const bites = (): boolean => isFitFor(battle, foe, friend, bite);
    expect(bites()).toBe(false);
    expect(endTurn(battle, foe, rolls())).not.toContainEqual(expect.objectContaining({ is: 'comesOut' }));
    battle.turn = 'foe';
    beginTurn(battle, foe, rolls());
    expect([bites(), blowInPassing(battle, foe, friend)?.name]).toEqual([false, 'Unarmed Strike']);
    const beats = endTurn(battle, foe, rolls());
    expect(dealtTo(beats, 'me')).toEqual({ acid: 2 * 3 });
    expect([me.within, conditionsOf(me)]).toEqual([undefined, ['prone']]);
    foe.spent = freshTurn();
    expect(bites()).toBe(true);
  });

  it('is by a spell that takes one where one need not see, but by none that asks for that, and by none from the tarrasque', () => {
    const goes = (edition: RulesEdition, monster: string, spell: string): boolean => {
      const battle = inside(edition, monster);
      const me = fighterIn(battle, 'me');
      me.creature = casterOf({ [spell]: 4 }, { size: 'small', hp: 400 });
      battle.turn = 'me';
      me.spent = freshTurn();
      const key = handUsesOf(battle, me).find((one) => one.key.includes(spell))?.key;
      if (key) doByHand(battle, me, { key, at: at(15, 15) }, rolls());
      return me.within === undefined && me.at === at(15, 15) && conditionsOf(me).length === 0;
    };
    expect(goes('5.2.1', 'purple-worm', 'dimension-door')).toBe(true);
    expect(goes('5.2.1', 'purple-worm', 'misty-step')).toBe(false);
    expect(goes('5.2.1', 'tarrasque', 'dimension-door')).toBe(false);
    expect(goes('5.1', 'tarrasque', 'dimension-door')).toBe(true);
  });
});

describe('what a creature may swallow', () => {
  it('is no more than it has room for at a time', () => {
    for (const [monster, most] of [
      ['behir', 1],
      ['purple-worm', 3],
      ['kraken', 4],
    ] as const) {
      const battle = battleOf(
        [
          ['foe', rulesShelf('5.2.1').monster(monster), 5, 5],
          ...[0, 1, 2, 3, 4].map((n): [string, ReturnType<typeof dummy>, number, number] => [`me${n}`, dummy(), 0, n]),
        ],
        { edition: '5.2.1' }
      );
      battle.turn = 'foe';
      const foe = fighterIn(battle, 'foe');
      const { actions = [], bonus = [] } = foe.creature;
      const action = [...actions, ...bonus].find((one) => one.name === 'Swallow') as SaveAction;
      const asked = action.fail?.swallows as Swallowing;
      const taken = [0, 1, 2, 3, 4].filter(
        (n) => swallow(battle, foe, fighterIn(battle, `me${n}`), asked, 'Swallow').length > 0
      );
      expect([monster, taken.length]).toEqual([monster, most]);
    }
  });

  it('is by the kraken’s bite of the older rules only one it holds, and by the worm’s one that fails a save', () => {
    const bitten = (monster: string, holds: boolean, ...faces: number[]): string | undefined => {
      const battle = gripped('5.1', monster);
      const me = fighterIn(battle, 'me');
      if (!holds) me.effects = [];
      swallows(battle, 'Bite', rolls(...faces.map((face): [number, number] => [face, 20])));
      return me.within;
    };
    expect([bitten('kraken', true, 19), bitten('kraken', false, 19)]).toEqual(['foe', undefined]);
    const worm = (face: number): string | undefined => {
      const battle = gripped('5.1', 'purple-worm');
      const me = fighterIn(battle, 'me');
      me.effects = [];
      swallows(battle, 'Bite', rolls([19, 20], [4, 8], [4, 8], [4, 8], [face, 20]));
      return me.within;
    };
    expect([worm(18), worm(19)]).toEqual(['foe', undefined]);
  });

  it('is one it brings to nothing as it does so, too', () => {
    const battle = gripped('5.1', 'behir');
    const me = fighterIn(battle, 'me');
    me.hp = 5;
    swallows(battle);
    expect([me.hp, me.dead, me.within]).toEqual([0, undefined, 'foe']);
  });
});

describe('an area about a creature with somebody inside', () => {
  it('spares whoever is in there, and one laid in there harms the creature and nobody without', () => {
    const battle = gripped('5.2.1', 'purple-worm');
    const [foe, me, friend] = ['foe', 'me', 'friend'].map((id) => fighterIn(battle, id));
    swallows(battle, 'Swallow', rolls([1, 20]));
    friend.at = at(8, 5);
    const all = new Set(battle.ground.cells.keys());
    expect([foe, me, friend].map((one) => catchesIn(battle, friend, all, one))).toEqual([true, false, true]);
    expect([foe, me, friend].map((one) => catchesIn(battle, me, all, one))).toEqual([true, true, false]);
  });

  it('goes with the creature, with whoever is in there', () => {
    const battle = gripped('5.2.1', 'purple-worm');
    const [foe, me] = ['foe', 'me'].map((id) => fighterIn(battle, id));
    swallows(battle, 'Swallow', rolls([1, 20]));
    foe.spent = freshTurn();
    walk(battle, foe, [at(5, 5), at(6, 5), at(7, 5)], 50, rolls());
    expect(footprintOf(battle.ground.grid, foe)).toContain(me.at);
    expect(me.at).toBe(at(8, 6));
  });
});

describe('one inside of a creature that acts by itself', () => {
  const plays = (battle: Battle, who: string, draw = rolls()): Beat[] => {
    const one = fighterIn(battle, who);
    battle.turn = who;
    one.spent = freshTurn();
    const beats: Beat[] = [];
    for (let step = 0; step < 12; step++) {
      const next = takeStep(battle, one, draw);
      if (!next) break;
      beats.push(...next);
    }
    return beats;
  };

  it('strikes at what it is in, which has its turn for the others', () => {
    const battle = gripped('5.2.1', 'purple-worm');
    swallows(battle, 'Swallow', rolls([1, 20]));
    expect(plays(battle, 'me')).toContainEqual(expect.objectContaining({ is: 'attack', target: 'foe' }));
    const struck = plays(battle, 'foe').flatMap((beat) => (beat.is === 'attack' ? [beat.target] : []));
    expect(new Set(struck)).toEqual(new Set(['friend']));
  });

  it('is swallowed by one that holds it, sooner than bitten again', () => {
    const battle = gripped('5.2.1', 'purple-worm');
    plays(battle, 'foe', rolls([1, 20]));
    expect(fighterIn(battle, 'me').within).toBe('foe');
  });

  it('makes for the way out of a dead one, with its action too where it has to', () => {
    const battle = gripped('5.1', 'tarrasque', dummy({ hp: 400, speed: { walk: 20 } }));
    swallows(battle);
    const foe = fighterIn(battle, 'foe');
    foe.hp = 0;
    foe.dead = true;
    settleInside(battle);
    plays(battle, 'me');
    expect(fighterIn(battle, 'me').within).toBeUndefined();
  });

  it('leaves a live one by a spell that asks for no sight', () => {
    const battle = gripped('5.2.1', 'purple-worm', casterOf({ 'dimension-door': 4 }, { hp: 400 }));
    swallows(battle, 'Swallow', rolls([1, 20]));
    plays(battle, 'me');
    expect(fighterIn(battle, 'me').within).toBeUndefined();
  });

  it('takes a friend who is in there too along by such a spell, and none who is out of there', () => {
    for (const isIn of [true, false]) {
      const battle = gripped('5.2.1', 'purple-worm', casterOf({ 'dimension-door': 4 }, { hp: 400 }));
      swallows(battle, 'Swallow', rolls([1, 20]));
      const [me, friend, foe] = ['me', 'friend', 'foe'].map((one) => fighterIn(battle, one));
      const { fail } = foe.creature
        .actions!.concat(foe.creature.bonus ?? [])
        .find(({ name }) => name === 'Swallow') as SaveAction;
      if (isIn) swallow(battle, foe, friend, fail?.swallows as Swallowing, 'Swallow');
      else friend.at = me.at - battle.ground.grid.cols;
      const before = friend.at;
      battle.turn = 'me';
      me.spent = freshTurn();
      takeStep(battle, me, rolls());
      expect([me.within, friend.within]).toEqual([undefined, undefined]);
      expect({ isIn, feet: feetBetween(battle.ground.grid, me, friend), isMoved: friend.at !== before }).toEqual(
        isIn ? { isIn, feet: 5, isMoved: true } : { isIn, feet: expect.any(Number), isMoved: false }
      );
    }
  });
});

describe('teleporting to where one need not see', () => {
  it('harms one that would come to where somebody unseen stands, and does not take it there', () => {
    const battle = battleOf(
      [
        ['me', casterOf({ 'dimension-door': 4 }, { hp: 100 }), 2, 2],
        ['foe', dummy(), 12, 12],
      ],
      { edition: '5.2.1' }
    );
    const [me, foe] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe')];
    const key = handUsesOf(battle, me).find((one) => one.key.includes('dimension-door'))?.key ?? '';
    expect(doByHand(battle, me, { key, at: foe.at }, rolls())).toBeNull();
    foe.hidden = 30;
    const beats = doByHand(battle, me, { key, at: foe.at }, rolls()) ?? [];
    expect([dealtTo(beats, 'me'), me.at]).toEqual([{ force: 4 * 4 }, at(2, 2)]);
  });
});
