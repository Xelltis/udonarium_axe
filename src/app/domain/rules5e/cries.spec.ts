import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { cryingOf, startles } from '@axe/domain/rules5e/cries';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { endedMove } from '@axe/domain/rules5e/startled';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;
const SHRIEK = 'Shriek';
const COLS = 40;
const at = (col: number, row = 0): number => row * COLS + col;

const fungus = (edition: RulesEdition): Creature =>
  rulesShelf(edition).monster(edition === '5.1' ? 'shrieker' : 'shrieker-fungus');
/** A floor with no light of its own but what is brought to it, bright on some of its cells. */
function dimFloor(...bright: readonly number[]): BattleGround {
  const ground = openGround(COLS, 3);
  ground.cells.fill(GROUND.dim);
  for (const cell of bright) ground.cells[cell] = 0;
  return ground;
}

/** A shrieker at the left end of a floor, and others on it by the columns they stand in. */
function garden(
  edition: RulesEdition,
  others: readonly (readonly [string, number, Creature?])[],
  { shrieker = 'foe', ground = dimFloor() }: { shrieker?: string; ground?: BattleGround } = {}
): Battle {
  return battleOf(
    [
      [shrieker, fungus(edition), 0, 0],
      ...others.map(([id, col, creature]) => [id, creature ?? dummy(), col, 0] as const),
    ],
    { edition, ground }
  );
}
const cries = (beats: readonly Beat[]): boolean => beats.some((beat) => beat.is === 'use' && beat.name === SHRIEK);
const shining = (one: Fighter, bright = 10): void =>
  void one.effects.push({ name: 'Torch', from: one.id, boon: { gleams: { bright, dim: bright } } });

describe('what has a shrieker cry out', () => {
  it.each(EDITIONS)('is anybody else alive that near, of its own side too, however near itself (%s)', (edition) => {
    const battle = garden(edition, [
      ['me', 6],
      ['foeAlly', 6],
      ['far', 7],
    ]);
    const [shrieker, me, ally, far] = ['foe', 'me', 'foeAlly', 'far'].map((id) => fighterIn(battle, id));
    expect([me, ally, far, shrieker].map((one) => startles(battle, shrieker, one))).toEqual([true, true, false, false]);
    me.hp = 0;
    expect(startles(battle, shrieker, me)).toBe(true);
    me.dead = true;
    ally.gone = true;
    expect([me, ally].map((one) => startles(battle, shrieker, one))).toEqual([false, false]);
    expect(startles(battle, ally, far)).toBe(false);
  });

  it('is bright light somebody brings that near by the older rules, unless a wall keeps it out', () => {
    const isStartled = (edition: RulesEdition, bright: number, isWalled = false): boolean => {
      const ground = dimFloor();
      if (isWalled) for (const row of [0, 1, 2]) ground.cells[at(8, row)] = GROUND.solid | GROUND.opaque;
      const battle = garden(edition, [['me', 10]], { ground });
      const me = fighterIn(battle, 'me');
      shining(me, bright);
      return startles(battle, fighterIn(battle, 'foe'), me);
    };
    expect([isStartled('5.1', 20), isStartled('5.1', 15), isStartled('5.1', 20, true)]).toEqual([true, false, false]);
    expect(isStartled('5.2.1', 20)).toBe(false);
  });

  it('is bright light that comes that near high above it too', () => {
    const isStartled = (up: number): boolean => {
      const battle = garden('5.1', [['me', 0]]);
      const me = fighterIn(battle, 'me');
      me.up = up;
      shining(me, 20);
      return startles(battle, fighterIn(battle, 'foe'), me);
    };
    expect([isStartled(50), isStartled(60)]).toEqual([true, false]);
  });

  it('is a move by the newer rules, and being there by the older, but for the round a fight comes about in', () => {
    const isHeard = (edition: RulesEdition, round: number): boolean[] => {
      const battle = garden(edition, [
        ['me', 5],
        ['other', 6],
      ]);
      battle.round = round;
      const me = fighterIn(battle, 'me');
      return [cries(beginTurn(battle, me, rolls())), cries(endedMove(battle, me, rolls()))];
    };
    expect(isHeard('5.2.1', 1)).toEqual([true, false]);
    expect(isHeard('5.2.1', 2)).toEqual([false, true]);
    expect(isHeard('5.1', 2)).toEqual([true, false]);
  });
});

describe('a bright light with nobody by it', () => {
  /** A ball of fire sent along the floor from one column to another, by somebody far from the shrieker. */
  const rolled = (edition: RulesEdition, from: number, to: number, isTheirs = true): boolean[] => {
    const id = isTheirs ? 'me' : 'foeMage';
    const caster = casterOf({ 'flaming-sphere': 2 });
    const battle = garden(edition, [[id, 20, caster]]);
    battle.round = 2;
    battle.turn = id;
    const one = fighterIn(battle, id);
    const cast = handUsesOf(battle, one).find(({ name }) => name === 'flaming-sphere')!;
    const beats = doByHand(battle, one, { key: cast.key, at: at(from) }, rolls()) ?? [];
    endTurn(battle, one, rolls());
    beginTurn(battle, one, rolls());
    const shift = handUsesOf(battle, one).find(({ name, as }) => name === 'flaming-sphere' && as === 'bonus')!;
    const moved = doByHand(battle, one, { key: shift.key, at: at(to) }, rolls()) ?? [];
    expect(moved.some(({ is }) => is === 'shift')).toBe(true);
    return [cries(beats), cries(moved)];
  };

  it('has it cry out as that comes near by the newer rules, and as its light does by the older', () => {
    expect([rolled('5.2.1', 11, 7), rolled('5.2.1', 11, 6)]).toEqual([
      [false, false],
      [false, true],
    ]);
    expect([rolled('5.1', 16, 11), rolled('5.1', 16, 10)]).toEqual([
      [false, false],
      [false, true],
    ]);
  });

  it('leaves one to itself still where it is of its own side', () => {
    expect([rolled('5.2.1', 11, 6, false), rolled('5.1', 16, 10, false)]).toEqual([
      [false, false],
      [false, false],
    ]);
  });
});

describe('a shrieker a hand has', () => {
  type Doing = (battle: Battle) => Beat[];
  const settled = (make: () => Battle, doing: Doing, picks: readonly string[] = []) =>
    askedThrough(make, doing, rolls(), picks);
  const about = (make: () => Battle, doing: Doing) => settled(make, doing).asked.map((one) => one.about);

  it('may cry out at one of its own side, asked of that as it moves, or by the older rules on its own turn', () => {
    for (const edition of EDITIONS) {
      const make = (): Battle =>
        garden(
          edition,
          [
            ['ally', 4],
            ['other', 5],
          ],
          { shrieker: 'me' }
        );
      const moving: Doing = (battle) => endedMove(battle, fighterIn(battle, 'ally'), rolls());
      expect(about(make, moving)).toEqual([{ is: 'close', who: 'ally' }]);
      expect(cries(settled(make, moving).done)).toBe(false);
      expect(cries(settled(make, moving, [SHRIEK]).done)).toBe(true);
      const starts =
        (who: string): Doing =>
        (battle) =>
          beginTurn(battle, fighterIn(battle, who), rolls());
      expect(about(make, starts('ally'))).toEqual([]);
      expect(about(make, starts('me'))).toEqual(edition === '5.1' ? [{ is: 'close', who: 'ally' }] : []);
    }
  });

  it('may cry out at the light of the place it is in by the older rules, on its own turn', () => {
    const starts: Doing = (battle) => beginTurn(battle, fighterIn(battle, 'me'), rolls());
    const lit = (edition: RulesEdition, col: number) => (): Battle =>
      garden(edition, [], { shrieker: 'me', ground: dimFloor(at(col)) });
    expect(about(lit('5.1', 6), starts)).toEqual([{ is: 'lit', who: 'me' }]);
    expect(about(lit('5.1', 7), starts)).toEqual([]);
    expect(about(lit('5.2.1', 6), starts)).toEqual([]);
  });
});

describe('how long a shrieker cries by the older rules', () => {
  const passes = (battle: Battle, turns: number): void => {
    const shrieker = fighterIn(battle, 'foe');
    for (let turn = 0; turn < turns; turn++) {
      beginTurn(battle, shrieker, rolls([2, 4]));
      endTurn(battle, shrieker, rolls());
    }
  };
  /** One that cries out at something, and whether it still does some turns after that has gone. */
  const isStillCrying = (
    criesAt: string,
    left: (battle: Battle) => void,
    turns: number,
    ground = dimFloor()
  ): boolean => {
    const battle = garden(
      '5.1',
      [
        ['foeAlly', 4],
        ['foeOther', 4],
      ],
      { ground }
    );
    fighterIn(battle, 'foe').effects.push({ name: SHRIEK, from: 'foe', criesAt });
    passes(battle, 3);
    expect(cryingOf(fighterIn(battle, 'foe'))).toBeDefined();
    left(battle);
    passes(battle, turns);
    return cryingOf(fighterIn(battle, 'foe')) !== undefined;
  };

  it('is till what it cried out at is gone and for the turns rolled after, whoever else of its side stays', () => {
    const goes = (id: string) => (battle: Battle) => void (fighterIn(battle, id).at = at(30));
    expect([isStillCrying('foeAlly', goes('foeAlly'), 1), isStillCrying('foeAlly', goes('foeAlly'), 3)]).toEqual([
      true,
      false,
    ]);
    expect(isStillCrying('foeAlly', goes('foeOther'), 6)).toBe(true);
  });

  it('is for as long as there is bright light, where it cried out at that', () => {
    const darkens = (battle: Battle): void => void battle.ground.cells.fill(GROUND.dim);
    expect(isStillCrying('', () => undefined, 6, dimFloor(at(3)))).toBe(true);
    expect(isStillCrying('', darkens, 3, dimFloor(at(3)))).toBe(false);
  });
});
