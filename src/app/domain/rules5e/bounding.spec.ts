import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import { type Battle, type BattleSide, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { boundsOf } from '@axe/domain/rules5e/bounding';
import { takeStep } from '@axe/domain/rules5e/choose';
import { conditionsOf, speedOf } from '@axe/domain/rules5e/conditions';
import { longJumpOf } from '@axe/domain/rules5e/gait';
import { cellsToPutAt, doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { bring } from '@axe/domain/rules5e/harm';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { Creature, RulesEdition, SmallAction } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];

const SIGNS: Readonly<Record<string, number>> = {
  '.': 0,
  '#': GROUND.solid | GROUND.opaque,
  '+': GROUND.door | GROUND.opaque,
  o: GROUND.gap,
  ',': GROUND.rough,
};

const COLS = 14;

/** A board as it is drawn, a sign for each cell. */
function drawn(...rows: string[]): BattleGround {
  const ground = openGround(COLS, rows.length);
  rows.forEach((row, down) => [...row].forEach((sign, across) => (ground.cells[down * COLS + across] = SIGNS[sign])));
  return ground;
}

const at = (col: number, row = 0): number => row * COLS + col;

/** Somebody at the left of a board, whose turn it is, and a foe at the right of it. */
function on(
  ground: BattleGround,
  creature: Creature,
  { edition = '5.2.1' as RulesEdition, there = [13, 0] as [col: number, row: number], foe = dummy({ hp: 200 }) } = {}
): { battle: Battle; me: Fighter; foe: Fighter } {
  const battle = battleOf(
    [
      ['me', creature, 0, 0],
      ['foe', foe, ...there],
    ],
    { edition, ground }
  );
  battle.round = 2;
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
}

const LEAP: SmallAction = { kind: 'leap', name: 'Leap', text: '', feet: 30, costs: 10 };
const leaper = (over: Partial<Creature> = {}): Creature => dummy({ hp: 200, bonus: [LEAP], ...over });

/** The columns of the first row a fighter may leap to at one bound. */
function reached(battle: Battle, me: Fighter, leap: Pick<SmallAction, 'feet' | 'costs'> = LEAP): number[] {
  const to = boundsOf(battle, me, leap);
  return Array.from({ length: COLS }, (_, col) => col).filter((col) => to(at(col)) !== undefined);
}

/** What somebody may do at once of a name, of its action or its bonus action. */
const useOf = (battle: Battle, who: Fighter, name: string) =>
  (['action', 'bonus'] as const).flatMap((as) => usesOf(battle, who, as)).find(({ action }) => action.name === name);

const told = <K extends Beat['is']>(beats: readonly Beat[], is: K) =>
  beats.filter((beat): beat is Extract<Beat, { is: K }> => beat.is === is);

describe('a leap at one bound', () => {
  it('goes to any cell as near as it reaches, over a drop as over ground, and to none it may not stop on', () => {
    const { battle, me } = on(drawn('...ooo........'), leaper());
    expect(reached(battle, me)).toEqual([1, 2, 6]);
  });

  it('takes the feet it says and no more, however far it goes, and none are left for it where there are fewer', () => {
    const { battle, me } = on(drawn('.ooooo........'), leaper());
    const to = boundsOf(battle, me, LEAP);
    expect(to(at(6))).toEqual({ cells: [1, 2, 3, 4, 5, 6].map((col) => at(col)), gap: 25, feet: 10 });
    me.spent.feet = 20;
    expect(reached(battle, me)).toEqual([6]);
    me.spent.feet = 25;
    expect(reached(battle, me)).toEqual([]);
  });

  it('goes past no wall, no shut door and no foe, and comes down on nobody', () => {
    const past = (row: string, there: number): number[] => {
      const { battle, me } = on(drawn(row), leaper(), { there: [there, 0] });
      return reached(battle, me);
    };
    expect(past('...#..........', 13)).toEqual([1, 2]);
    expect(past('...+..........', 13)).toEqual([1, 2]);
    expect(past('..............', 3)).toEqual([1, 2]);
  });

  it('is over the head of a friend, though not onto it', () => {
    const { battle, me, foe } = on(drawn('..............'), leaper(), { there: [3, 0] });
    foe.side = me.side as BattleSide;
    expect(reached(battle, me)).toEqual([1, 2, 4, 5, 6]);
  });

  it('is taken by nobody lying down or held', () => {
    const { battle, me } = on(drawn('..............'), leaper());
    bring(battle, me, { is: 'prone' }, { name: 'x', by: 'foe' });
    expect(reached(battle, me)).toEqual([]);
    me.effects = [];
    bring(battle, me, { is: 'restrained' }, { name: 'x', by: 'foe' });
    expect(reached(battle, me)).toEqual([]);
  });

  it('is told as one, takes the bonus action, and draws the blow of one whose reach it leaves', () => {
    const { battle, me, foe } = on(drawn('..............', '..............'), leaper(), { there: [0, 1] });
    const use = useOf(battle, me, 'Leap');
    const beats = use ? perform(battle, me, use, { at: at(6) }, rolls()) : [];
    expect(told(beats, 'walk').map(({ how, feet, way }) => [how, feet, way.at(-1)])).toEqual([['leap', 10, at(6)]]);
    expect([me.at, me.spent.bonus !== undefined, me.spent.feet, foe.reacted]).toEqual([at(6), true, 10, true]);
  });

  it('may end in a fall where it comes down on hard ground', () => {
    const { battle, me } = on(drawn('.....,........'), leaper());
    const use = useOf(battle, me, 'Leap');
    if (use) perform(battle, me, use, { at: at(5) }, rolls([1, 20]));
    expect([me.at, conditionsOf(me).includes('prone')]).toEqual([at(5), true]);
  });

  it('has nobody who only walks onto hard ground keep its feet by a check', () => {
    const ground = openGround(20, 20);
    ground.cells[at(6, 5)] = GROUND.rough;
    const battle = battleOf([['me', dummy(), 5, 5]], { ground });
    const beats = walk(battle, fighterIn(battle, 'me'), [at(5, 5), at(6, 5)], 30, rolls([1, 20]));
    expect(beats.map(({ is }) => is)).toEqual(['walk']);
    expect(fighterIn(battle, 'me').at).toBe(at(6, 5));
  });

  it('is offered to a hand with the cells it goes to', () => {
    const { battle, me } = on(drawn('..ooo.........'), leaper());
    const key = handUsesOf(battle, me).find(({ name }) => name === 'Leap')?.key ?? '';
    expect(cellsToPutAt(battle, me, key)).toEqual([1, 5, 6].map((col) => at(col)));
    expect(doByHand(battle, me, { key, at: at(3) }, rolls())).toBeNull();
    expect(doByHand(battle, me, { key, at: at(5) }, rolls())).not.toBeNull();
    expect(me.at).toBe(at(5));
  });
});

describe('one with more than one way to leap so', () => {
  it('leaps by the farthest, once on each of its turns, and at twice the feet where each counts for two', () => {
    const { battle, me } = on(
      drawn('..............'),
      dummy({
        hp: 200,
        traits: [10, 30, 20].map((feet) => ({ name: `x${feet}`, text: '', boon: { leap: { feet, costs: 10 } } })),
      })
    );
    const jump = useOf(battle, me, 'Jump');
    expect(jump?.action).toMatchObject({ feet: 30 });
    battle.standing.push({
      spell: 'spirit-guardians',
      from: 'foe',
      level: 3,
      dc: 13,
      bonus: 5,
      plus: 0,
      turns: 10,
    });
    fighterIn(battle, 'foe').at = at(8);
    expect(boundsOf(battle, me, LEAP)(at(6))?.feet).toBe(20);
  });
});

describe('one that leaps at one bound by its own choice', () => {
  it('leaps where that brings it nearer an enemy than its feet would, and over a drop nothing leads round', () => {
    for (const row of ['..............', '..oooo........']) {
      const { battle, me } = on(drawn(row), leaper());
      takeStep(battle, me, rolls());
      expect([me.at, me.spent.feet]).toEqual([at(6), 10]);
    }
  });

  it('does not where the leap saves it fewer feet than it takes', () => {
    const short = leaper({ speed: { walk: 10 }, bonus: [{ ...LEAP, feet: 10 }] });
    const { battle, me } = on(drawn('..............'), short, { there: [6, 0] });
    takeStep(battle, me, rolls());
    expect([me.at, me.spent.bonus]).toEqual([at(2), undefined]);
  });

  it('comes over a drop to the nearest side of an enemy there is room by', () => {
    const { battle, me, foe } = on(drawn('.oooo.........', '..ooo.oooooooo'), leaper(), { there: [5, 1] });
    battle.fighters.push({ ...structuredClone(foe), id: 'friend', side: me.side, at: at(5) });
    takeStep(battle, me, rolls());
    expect([me.at, me.spent.bonus]).toEqual([at(6), true]);
    const between = on(drawn('.ooooo.o.ooooo', '..oooooooooooo'), leaper(), { there: [7, 0] });
    takeStep(between.battle, between.me, rolls());
    expect(between.me.at).toBe(at(6));
  });

  it('does not where it is as near on foot, or where the leap would bring it no nearer', () => {
    const { battle, me } = on(drawn('..............'), leaper(), { there: [3, 0] });
    takeStep(battle, me, rolls());
    expect([me.at, me.spent.bonus]).toEqual([at(2), undefined]);
  });
});

describe('the leaps of the monsters', () => {
  it('are bonus actions that take ten feet of moving', () => {
    const shelf = rulesShelf('5.2.1');
    const far = ['bulette', 'giant-ape', 'half-dragon', 'hezrou', 'lamia'].map((id) => {
      const leap = shelf.monster(id).bonus?.find(({ kind }) => kind === 'leap') as SmallAction | undefined;
      return [id, leap?.feet, leap?.costs];
    });
    expect(far).toEqual([
      ['bulette', 30, 10],
      ['giant-ape', 30, 10],
      ['half-dragon', 30, 10],
      ['hezrou', 30, 10],
      ['lamia', 30, 10],
    ]);
  });
});

describe('a creature a spell of leaping is on', () => {
  /** Has somebody cast it on a friend beside, whose turn it is then. */
  const cast = (edition: RulesEdition, slot = 1) => {
    const battle = battleOf(
      [
        ['me', casterOf({ jump: 1 }), 0, 0],
        ['friend', dummy({ hp: 50 }), 1, 0],
        ['foe', dummy({ hp: 200 }), 13, 0],
      ],
      { edition, ground: drawn('..............') }
    );
    const me = fighterIn(battle, 'me');
    const friend = fighterIn(battle, 'friend');
    const use = (['action', 'bonus'] as const)
      .flatMap((as) => usesOf(battle, me, as))
      .find((one) => one.cast?.spell.id === 'jump' && one.cast.slot === slot);
    const beats = use ? perform(battle, me, use, { targets: slot > 1 ? ['friend', 'me'] : ['friend'] }, rolls()) : [];
    battle.turn = 'friend';
    beginTurn(battle, friend, rolls());
    return { battle, me, friend, use, beats };
  };

  it('leaps three times as far by the older rules, which is an action to cast', () => {
    const { friend, use } = cast('5.1');
    expect(use?.as).toBe('action');
    expect([longJumpOf(friend).running, longJumpOf(dummyFighter()).running]).toEqual([30, 10]);
  });

  it('leaps thirty feet for ten once on each of its turns by the newer, at no action of its own', () => {
    const { battle, friend, use } = cast('5.2.1');
    expect(use?.as).toBe('bonus');
    const leap = useOf(battle, friend, 'Jump');
    if (leap) perform(battle, friend, leap, { at: at(7) }, rolls());
    expect([friend.at, friend.spent.feet, friend.spent.bonus]).toEqual([at(7), 10, undefined]);
    expect(useOf(battle, friend, 'Jump')).toBeUndefined();
    endTurn(battle, friend, rolls());
    friend.spent = freshTurn();
    beginTurn(battle, friend, rolls());
    expect(useOf(battle, friend, 'Jump')).toBeDefined();
  });

  it('is one of two with a slot of the second level by the newer rules', () => {
    const { me, friend } = cast('5.2.1', 2);
    expect([me, friend].map((one) => one.effects.some(({ name }) => name === 'jump'))).toEqual([true, true]);
  });
});

/** Somebody plain in a fight of its own. */
function dummyFighter(): Fighter {
  return fighterIn(battleOf([['me', dummy({ hp: 50 }), 0, 0]]), 'me');
}

describe('what has one leap well', () => {
  const leaping = (creature: Creature, edition: RulesEdition) => {
    const battle = battleOf(
      [
        ['me', creature, 0, 0],
        ['foe', dummy({ hp: 200 }), 13, 0],
      ],
      { edition, ground: drawn('..............') }
    );
    const me = fighterIn(battle, 'me');
    return { battle, me };
  };

  it('is the boots, that make one as quick as a man besides', () => {
    for (const edition of EDITIONS) {
      const slow = dummy({ speed: { walk: 25 }, hp: 50 });
      const { battle, me } = leaping(withGear(slow, ['boots-of-striding-and-springing'], edition), edition);
      expect(speedOf(battle, me)).toBe(30);
      if (edition === '5.1') expect(longJumpOf(me).running).toBe(30);
      else expect(useOf(battle, me, 'Jump')).toBeDefined();
      const quick = leaping(
        withGear(dummy({ speed: { walk: 40 }, hp: 50 }), ['boots-of-striding-and-springing'], edition),
        edition
      );
      expect(speedOf(quick.battle, quick.me)).toBe(40);
    }
  });

  it('is the ring, which casts the spell on whoever wears it alone, as often as it likes', () => {
    for (const edition of EDITIONS) {
      const { battle, me } = leaping(withGear(dummy({ hp: 50 }), ['ring-of-jumping'], edition), edition);
      const use = usesOf(battle, me, 'bonus').find((one) => one.cast?.spell.id === 'jump');
      if (use) perform(battle, me, use, { targets: ['me'] }, rolls());
      expect(me.effects.map(({ name }) => name)).toContain('jump');
      me.spent = freshTurn();
      expect(usesOf(battle, me, 'bonus').some((one) => one.cast?.spell.id === 'jump')).toBe(true);
    }
  });

  it('is the step of a monk, which costs a point only for more than a dash by the newer rules', () => {
    for (const edition of EDITIONS) {
      const { battle, me } = leaping(adventurerOf('monk', 5, edition, { spells: rulesShelf(edition).spells }), edition);
      const before = longJumpOf(me).running;
      const names = usesOf(battle, me, 'bonus')
        .map(({ action }) => action.name)
        .filter((name) => name.startsWith('Step of the Wind'));
      const far = names.map((name) => {
        me.effects = [];
        me.spent = freshTurn();
        const use = useOf(battle, me, name);
        if (use) perform(battle, me, use, {}, rolls());
        return [name, me.spent.dashed > 0, me.spent.slipped === true, longJumpOf(me).running / before];
      });
      expect(far).toEqual(
        edition === '5.1'
          ? [
              ['Step of the Wind', true, false, 2],
              ['Step of the Wind (Disengage)', false, true, 2],
            ]
          : [
              ['Step of the Wind', true, false, 1],
              ['Step of the Wind (Focus)', true, true, 2],
            ]
      );
    }
  });

  it('is being a thief or a champion', () => {
    const farOf = (role: 'rogue' | 'fighter', edition: RulesEdition) => {
      const creature = adventurerOf(role, 7, edition, { spells: rulesShelf(edition).spells });
      const { me } = leaping(creature, edition);
      const [str, dex] = creature.scores;
      const mod = (score: number): number => Math.floor((score - 10) / 2);
      return { running: longJumpOf(me).running, str, dex, mod };
    };
    const newer = farOf('rogue', '5.2.1');
    expect(newer.running).toBe(newer.dex);
    const older = farOf('rogue', '5.1');
    expect(older.running).toBe(older.str + older.mod(older.dex));
    const champion = farOf('fighter', '5.1');
    expect(champion.running).toBe(champion.str + champion.mod(champion.str));
  });
});
