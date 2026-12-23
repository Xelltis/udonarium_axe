import { seeToAfter } from '@axe/domain/rules5e/aftermath';
import { batter, roundsToBatter } from '@axe/domain/rules5e/battering';
import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND, groundIs, openGround } from '@axe/domain/rules5e/battle-ground';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { doAside } from '@axe/domain/rules5e/casting-aside';
import { dismissable } from '@axe/domain/rules5e/dismissing';
import { dispelAt, leftIdOf } from '@axe/domain/rules5e/dispel';
import { HAND_UNHOLD } from '@axe/domain/rules5e/hand';
import { outlastFight } from '@axe/domain/rules5e/lasting-areas';
import { lastingWalls } from '@axe/domain/rules5e/lasting-stone';
import { clearAfterFight } from '@axe/domain/rules5e/resting';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { ROUNDS_WITHOUT_END, RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { endSpell } from '@axe/domain/rules5e/save-holds';
import { harmThing, thingsOfWalls } from '@axe/domain/rules5e/struck-things';
import { wearOff } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import type { WallLaid } from '@axe/domain/rules5e/walls';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 24;
const cell = (col: number, row: number) => row * COLS + col;
const ACROSS: WallLaid = { points: [cell(10, 4), cell(10, 9)] };

describe('a wall of stone held for its whole time', () => {
  /** A caster who has raised a wall of a spell, with one foe behind it. */
  function raised(spell = 'wall-of-stone', wall = ACROSS, edition: RulesEdition = '5.2.1'): Battle {
    const battle = battleOf(
      [
        ['a', casterOf({ [spell]: 5, 'dispel-magic': 3 }, { hp: 60 }), 4, 6],
        ['foe', dummy({ hp: 60 }), 16, 6],
      ],
      { edition, ground: openGround(COLS, 14) }
    );
    battle.turn = 'a';
    battle.round = 3;
    const a = fighterIn(battle, 'a');
    a.spent = freshTurn();
    const use = usesOf(battle, a, 'action').find(({ cast }) => cast?.spell.id === spell && cast.way !== 'thin')!;
    perform(battle, a, use, { wall }, rolls());
    return battle;
  }

  /** Has the fight won. */
  function win(battle: Battle): Beat[] {
    Object.assign(fighterIn(battle, 'foe'), { hp: 0, dead: true });
    const { beats } = seeToAfter(battle, rolls());
    clearAfterFight([fighterIn(battle, 'a')], battle.standing);
    return beats;
  }

  it.each(RULES_EDITIONS)('goes on as a spell its caster holds past a fight that is won, by %s', (edition) => {
    const battle = raised('wall-of-stone', ACROSS, edition);
    const a = fighterIn(battle, 'a');
    battle.standing[0].turns = 40;
    expect(win(battle)).not.toContainEqual(expect.objectContaining({ is: 'outlasts' }));
    expect(battle.standing).toMatchObject([{ held: true, turns: 40 }]);
    expect(battle.standing[0].forGood).toBeUndefined();
    expect(a.holding).toBe('wall-of-stone');

    wearBetweenFights(battle, 39, rolls());
    expect(battle.standing).toMatchObject([{ held: true, turns: 1 }]);
    expect(wearBetweenFights(battle, 1, rolls())).toContainEqual({ is: 'outlasts', who: 'a', spell: 'wall-of-stone' });
    expect(battle.standing).toMatchObject([{ forGood: true, held: undefined, turns: ROUNDS_WITHOUT_END }]);
    expect(a.holding).toBeUndefined();
  });

  it('may be let go of by its caster after the fight, and is gone', () => {
    const battle = raised();
    win(battle);
    const a = fighterIn(battle, 'a');
    doAside(battle, a, { key: HAND_UNHOLD }, rolls());
    expect([battle.standing, a.holding]).toEqual([[], undefined]);
    expect(groundIs(battle.ground, cell(10, 6), GROUND.solid)).toBe(false);
  });

  it('stays for good where the last of its time goes by as the party sees to itself after a fight', () => {
    const battle = raised();
    battle.standing[0].turns = 5;
    expect(outlastFight(battle, 5)).toContainEqual({ is: 'outlasts', who: 'a', spell: 'wall-of-stone' });
    expect(battle.standing).toMatchObject([{ forGood: true }]);
    expect(fighterIn(battle, 'a').holding).toBeUndefined();
  });

  it('is gone with the fight where its caster has let go of it', () => {
    const battle = raised();
    fighterIn(battle, 'a').holding = undefined;
    expect(win(battle)).not.toContainEqual(expect.objectContaining({ is: 'outlasts' }));
    expect(battle.standing).toEqual([]);
  });

  it('leaves a wall of force to be held on, as long as it lasts', () => {
    const battle = raised('wall-of-force');
    win(battle);
    expect(battle.standing).toMatchObject([{ held: true }]);
    expect(battle.standing[0].forGood).toBeUndefined();
    expect(fighterIn(battle, 'a').holding).toBe('wall-of-force');
  });

  it('stays once ten minutes have gone by, and no sooner, with no fight on', () => {
    const battle = raised();
    battle.leisure = true;
    wearBetweenFights(battle, 99, rolls());
    expect(battle.standing).toMatchObject([{ held: true, turns: 1 }]);
    expect(wearBetweenFights(battle, 1, rolls())).toContainEqual(expect.objectContaining({ is: 'outlasts' }));
    expect(battle.standing).toMatchObject([{ forGood: true }]);
    wearBetweenFights(battle, 5000, rolls());
    expect(battle.standing).toHaveLength(1);
  });

  it('stays as its last round is over in a fight, and shuts its cells as before', () => {
    const battle = raised();
    battle.standing[0].turns = 1;
    expect(wearOff(battle, 'a', rolls())).toContainEqual({ is: 'outlasts', who: 'a', spell: 'wall-of-stone' });
    expect(groundIs(battle.ground, cell(10, 6), GROUND.solid)).toBe(true);
    expect(fighterIn(battle, 'a').holding).toBeUndefined();
  });

  it('is neither dispelled nor put an end to by its caster', () => {
    const battle = raised();
    const a = fighterIn(battle, 'a');
    const by = { name: 'dispel-magic', level: 9, dc: 20, plus: 9 };
    battle.standing[0].turns = 1;
    wearOff(battle, 'a', rolls());
    expect(dispelAt(battle, a, by, leftIdOf(battle.standing[0]), rolls())).toEqual([]);
    expect(dismissable(battle, a)).toEqual([]);
    expect(battle.standing).toHaveLength(1);

    const held = raised();
    dispelAt(held, fighterIn(held, 'a'), by, leftIdOf(held.standing[0]), rolls());
    expect(held.standing).toEqual([]);
  });

  it('stays as another its caster raised since is ended', () => {
    const battle = raised();
    battle.standing[0].turns = 1;
    wearOff(battle, 'a', rolls());
    const [stone] = battle.standing;
    battle.standing.push({ ...structuredClone(stone), forGood: undefined, held: true, turns: 50 });
    fighterIn(battle, 'a').holding = 'wall-of-stone';
    endSpell(battle, 'a', 'wall-of-stone');
    expect(battle.standing).toEqual([stone]);
    expect(fighterIn(battle, 'a').holding).toBeUndefined();
  });

  it('is told of among the upright walls that stay only once it does, one laid flat being none', () => {
    const battle = raised();
    expect(lastingWalls(battle.standing)).toEqual([]);
    outlastFight(battle, 100);
    expect(lastingWalls(battle.standing)).toEqual(battle.standing);
    battle.standing[0].wall!.flat = true;
    expect(lastingWalls(battle.standing)).toEqual([]);
  });

  it('is struck to pieces a section at a time once it stays, as hard as the book has it', () => {
    const battle = raised();
    outlastFight(battle, 100);
    const [first, second] = thingsOfWalls(battle);
    expect([first.ac, first.hp, first.isPlain]).toEqual([15, 180, true]);
    harmThing(battle, first, [{ type: 'bludgeoning', amount: 180 }], { by: 'a', name: 'club' });
    expect(thingsOfWalls(battle).map(({ id }) => id)).not.toContain(first.id);
    expect(thingsOfWalls(battle)[0].id).toBe(second.id);
    expect([first, second].map(({ spots }) => groundIs(battle.ground, spots[0].at, GROUND.solid))).toEqual([
      false,
      true,
    ]);
  });

  it('is battered by somebody beside it with no fight on, a section of it and no more', () => {
    const battle = raised();
    outlastFight(battle, 100);
    const [first, second] = thingsOfWalls(battle);
    const foe = fighterIn(battle, 'foe');
    battle.turn = '';
    expect(roundsToBatter(battle, foe, first.id)).toBe(Infinity);
    foe.at = first.spots[0].at + 1;
    expect(roundsToBatter(battle, foe, first.id)).toBeGreaterThan(1);
    const { beats } = batter(battle, foe, first.id, rolls());
    expect(beats).toMatchObject([{ is: 'burst', who: 'foe', thing: first.id, made: true }]);
    expect(thingsOfWalls(battle)[0].id).toBe(second.id);
  });
});
