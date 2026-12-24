import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { calledStill } from '@axe/domain/rules5e/called-out-of';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { takeStep } from '@axe/domain/rules5e/choose';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { dismissable } from '@axe/domain/rules5e/dismissing';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { hurt } from '@axe/domain/rules5e/harm';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;
const cell = (col: number, row: number): number => row * 20 + col;

/** A caster who has called up one by a spell, with a foe far off. */
function served(
  spell: string,
  slot: number,
  edition: RulesEdition = '5.2.1'
): { battle: Battle; me: Fighter; one: Fighter; foe: Fighter } {
  const battle = battleOf(
    [
      ['me', casterOf({ [spell]: slot }), 2, 2],
      ['foe', dummy({ hp: 200 }), 18, 18],
    ],
    { edition }
  );
  const me = fighterIn(battle, 'me');
  const use = asideUsesOf(battle, me).find(({ name }) => name === spell)!;
  doAside(battle, me, { key: use.key, at: cell(3, 3) }, rolls());
  const one = battle.fighters.find(({ calledBy }) => calledBy === 'me')!;
  return { battle, me, one, foe: fighterIn(battle, 'foe') };
}

/** Walks somebody to a cell at once, and has all that comes of it happen. */
function put(battle: Battle, one: Fighter, at: number): Beat[] {
  one.at = at;
  return settleStanding(battle, rolls());
}

const feet = (battle: Battle, one: Fighter, other: Fighter): number => feetBetween(battle.ground.grid, one, other);
const COMMAND = 'Command Servant';

describe('an unseen servant', () => {
  it.each(EDITIONS)('is an invisible force of one hit point that never attacks nor takes a turn (%s)', (edition) => {
    const { battle, one } = served('unseen-servant', 1, edition);
    expect(one.creature).toMatchObject({ id: 'unseen-servant', ac: 10, hp: 1, size: 'medium' });
    expect(one.creature.scores[0]).toBe(2);
    expect(hasCondition(one, 'invisible')).toBe(true);
    battle.turn = one.id;
    one.spent = freshTurn();
    expect(takeStep(battle, one, rolls())).toBeNull();
    expect(handUsesOf(battle, one).filter(({ isReady }) => isReady)).toEqual([]);
  });

  it.each(EDITIONS)('goes up to 15 feet for a bonus action, once a turn (%s)', (edition) => {
    const { battle, me, one } = served('unseen-servant', 1, edition);
    one.at = cell(4, 4);
    battle.turn = me.id;
    me.spent = freshTurn();
    const command = handUsesOf(battle, me).find(({ name }) => name === COMMAND)!;
    expect(command).toMatchObject({ as: 'bonus', asks: 'place', isReady: true });
    expect(doByHand(battle, me, { key: command.key, at: cell(8, 4) }, rolls())).toBeNull();
    const beats = doByHand(battle, me, { key: command.key, at: cell(7, 4) }, rolls())!;
    expect(beats).toContainEqual(expect.objectContaining({ is: 'walk', who: one.id, feet: 15, how: 'along' }));
    expect(one.at).toBe(cell(7, 4));
    expect(handUsesOf(battle, me).find(({ name }) => name === COMMAND)?.isReady ?? false).toBe(false);
  });

  it('is gone more than 60 feet away and as it is hurt', () => {
    const { battle, me, one } = served('unseen-servant', 1);
    put(battle, me, cell(one.at % 20, 13));
    one.at = cell(one.at % 20, 1);
    expect(put(battle, me, me.at)).toEqual([]);
    expect(one.dead).toBeFalsy();
    put(battle, one, cell(one.at % 20, 0));
    expect(one.dead).toBe(true);

    const other = served('unseen-servant', 1);
    hurt(other.battle, other.one, [{ type: 'fire', amount: 1 }], { name: 'Test' }, rolls());
    expect(other.one.dead).toBe(true);
  });
});

describe('a floating disk', () => {
  it.each(EDITIONS)('stays where it is within 20 feet, and comes after its caster beyond (%s)', (edition) => {
    const { battle, me, one } = served('floating-disk', 1, edition);
    one.at = cell(4, 4);
    put(battle, me, cell(8, 4));
    expect(one.at).toBe(cell(4, 4));
    put(battle, me, cell(12, 4));
    expect(one.at).not.toBe(cell(4, 4));
    expect(feet(battle, one, me)).toBe(20);
  });

  it('carries whoever lies on it, and nobody who stands', () => {
    const { battle, me, one, foe } = served('floating-disk', 1);
    one.at = cell(4, 4);
    foe.at = cell(4, 4);
    foe.hp = 0;
    foe.dead = true;
    put(battle, me, cell(12, 4));
    expect(foe.at).toBe(one.at);
    foe.dead = undefined;
    foe.hp = 5;
    const lay = foe.at;
    put(battle, me, cell(18, 4));
    expect(foe.at).toBe(lay);
    expect(one.at).not.toBe(lay);
  });

  it('is harmed by nothing, and gone where it is left more than 100 feet behind', () => {
    const { battle, me, one } = served('floating-disk', 1);
    hurt(battle, one, [{ type: 'force', amount: 50 }], { name: 'Test' }, rolls());
    expect(one.dead).toBeFalsy();
    one.at = cell(0, 0);
    battle.ground = {
      ...battle.ground,
      cells: battle.ground.cells.map((is, at) =>
        at === cell(1, 0) || at === cell(0, 1) || at === cell(1, 1) ? 1 : is
      ),
    };
    put(battle, me, cell(19, 19));
    expect(one.dead).toBeFalsy();
  });
});

describe('a phantom steed', () => {
  it.each(EDITIONS)('is a riding horse of 100 feet that never attacks, and keeps off the enemies (%s)', (edition) => {
    const { battle, one, foe } = served('phantom-steed', 3, edition);
    expect(one.creature).toMatchObject({ id: 'riding-horse', speed: { walk: 100 }, size: 'large' });
    expect(one.effects[0]).toMatchObject({ binds: true, turns: 600 });
    foe.at = cell(one.at % 20, 8);
    const near = feet(battle, one, foe);
    battle.turn = one.id;
    one.spent = freshTurn();
    expect(handUsesOf(battle, one).some(({ sort }) => sort === 'blow')).toBe(false);
    const beats: Beat[] = [];
    for (let step = takeStep(battle, one, rolls()); step; step = takeStep(battle, one, rolls())) beats.push(...step);
    expect(beats.some(({ is }) => is === 'attack')).toBe(false);
    expect(feet(battle, one, foe)).toBeGreaterThan(near);
  });

  it.each(EDITIONS)('fades as it takes any damage at all (%s)', (edition) => {
    const { battle, one } = served('phantom-steed', 3, edition);
    settleStanding(battle, rolls());
    expect(one.dead).toBeFalsy();
    hurt(battle, one, [{ type: 'fire', amount: 1 }], { name: 'Test' }, rolls());
    const beats = settleStanding(battle, rolls());
    expect(beats).toContainEqual({ is: 'fades', who: one.id, name: 'phantom-steed', turns: 10 });
    expect([one.dead, one.effects.map(({ turns, isFading }) => [turns, isFading])]).toEqual([undefined, [[10, true]]]);
    settleStanding(battle, rolls());
    expect(one.effects).toHaveLength(1);
    hurt(battle, one, [{ type: 'fire', amount: 1 }], { name: 'Test' }, rolls());
    settleStanding(battle, rolls());
    expect(one.dead).toBeFalsy();
  });

  it.each(EDITIONS)('is gone a minute after that, and at once where the harm fells it (%s)', (edition) => {
    const { one } = served('phantom-steed', 3, edition);
    dropEffects(one, ({ binds }) => binds === true);
    expect(one.dead).toBeFalsy();
    expect(dropEffects(one, ({ isFading }) => isFading === true)).toContainEqual({ is: 'vanish', who: one.id });
    expect(one.dead).toBe(true);
    const felled = served('phantom-steed', 3, edition);
    hurt(felled.battle, felled.one, [{ type: 'fire', amount: 99 }], { name: 'Test' }, rolls());
    settleStanding(felled.battle, rolls());
    expect(felled.one.dead).toBe(true);
  });

  it('is no longer sent away by the older rules as it fades already', () => {
    const { battle, me, one } = served('phantom-steed', 3, '5.1');
    expect(dismissable(battle, me)).toMatchObject([{ spell: 'phantom-steed', takes: 'action' }]);
    dropEffects(one, ({ binds }) => binds === true);
    expect([dismissable(battle, me), calledStill(battle, me, 'phantom-steed')]).toEqual([[], []]);
  });
});
