import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn, isDown, isUnbeaten, isUp, winnerOf } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { mayChange } from '@axe/domain/rules5e/changing';
import { takeStep } from '@axe/domain/rules5e/choose';
import { heal, hurt } from '@axe/domain/rules5e/harm';
import { settleRest } from '@axe/domain/rules5e/misty-escape';
import type { DamageKind, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { HIT, under } from '@axe/testing/rules5e-met';

const EDITIONS = ['5.1', '5.2.1'] as const;
const COLS = 20;
const at = (col: number, row = 5): number => row * COLS + col;

/** A vampire at column 12 whose resting place is at column 4 of the same row, with a hero right by it. */
function hunted(
  edition: RulesEdition,
  { ground = openGround(COLS, 20), rests = at(4) }: { ground?: BattleGround; rests?: number } = {}
): { battle: Battle; foe: Fighter; hero: Fighter } {
  const battle = battleOf(
    [
      ['foe', rulesShelf(edition).monster('vampire'), 12, 5],
      ['hero', dummy({ hp: 500 }), 13, 5],
    ],
    { edition, ground }
  );
  const foe = fighterIn(battle, 'foe');
  foe.rests = rests;
  battle.turn = 'hero';
  return { battle, foe, hero: fighterIn(battle, 'hero') };
}

function dealt(battle: Battle, target: Fighter, amount: number, type: DamageKind = 'force', from: object = {}): Beat[] {
  const thrown = { dice: '', faces: [], total: amount };
  return hurt(battle, target, [{ type, amount, thrown }] as never, { by: 'hero', name: 'x', ...from }, rolls());
}

/** A vampire brought down away from its resting place. */
function escaped(edition: RulesEdition, over: Parameters<typeof hunted>[1] = {}) {
  const found = hunted(edition, over);
  return { ...found, beats: dealt(found.battle, found.foe, 500) };
}

/** One that lies helpless in its resting place, with a hero beside it. */
function home(edition: RulesEdition) {
  const found = escaped(edition);
  wearBetweenFights(found.battle, 2, rolls());
  found.hero.at = at(5);
  return found;
}

const GONE_HOME = { is: 'escapes', who: 'foe', name: 'Misty Escape', as: 'home' };

describe.each(EDITIONS)('a vampire brought down, by the rules of %s', (edition) => {
  it('gets away as mist in place of dying, and can neither change back nor be harmed any more', () => {
    const { battle, foe, beats } = escaped(edition);
    expect(beats).toContainEqual({ is: 'escapes', who: 'foe', name: 'Misty Escape', as: 'away' });
    expect(beats).toContainEqual({ is: 'changes', who: 'foe', into: 'mist', span: 1 });
    expect([foe.dead, foe.hp, foe.shift, foe.escaped]).toEqual([undefined, 0, 'mist', { left: 1200 }]);
    expect([isUp(foe), isDown(foe), isUnbeaten(foe), winnerOf(battle)]).toEqual([false, false, false, 'party']);
    expect(mayChange(battle, foe, 'true')).toBe(false);
    const more = dealt(battle, foe, 500);
    expect([foe.dead, foe.failed, more.some(({ is }) => is === 'dead')]).toEqual([undefined, undefined, false]);
  });

  it('gets away from the shape of a bat, and stays the mist it is already', () => {
    for (const shift of ['bat', 'mist']) {
      const { battle, foe } = hunted(edition);
      foe.shift = shift;
      const beats = dealt(battle, foe, 500, 'force', { magical: true, unresisted: true });
      if (foe.hp > 0) beats.push(...dealt(battle, foe, 500, 'force', { magical: true }));
      expect([foe.dead, foe.hp, foe.shift], shift).toEqual([undefined, 0, 'mist']);
      expect(beats.filter(({ is }) => is === 'changes').length, shift).toBe(shift === 'mist' ? 0 : 1);
    }
  });

  it('dies in its resting place, in sunlight, in water that runs, and where something keeps it in its shape', () => {
    const inRest = hunted(edition, { rests: at(12) });
    dealt(inRest.battle, inRest.foe, 500);

    const inWater = hunted(edition);
    const { ground } = inWater.battle;
    inWater.battle.ground = { ...ground, waters: new Map([[at(12), 5]]), running: new Set([at(12)]) };
    dealt(inWater.battle, inWater.foe, 500);

    const held = hunted(edition);
    held.foe.effects.push({ name: 'moonbeam', from: 'hero', keepsShape: true });
    dealt(held.battle, held.foe, 500);
    expect([inRest.foe.dead, inWater.foe.dead, held.foe.dead]).toEqual([true, true, true]);
    expect([inRest.foe.escaped, inWater.foe.shift]).toEqual([undefined, undefined]);
  });

  it('goes twenty feet a turn toward its resting place, and lies there in its true shape, paralysed', () => {
    const { battle, foe } = escaped(edition);
    const first = beginTurn(battle, foe, rolls());
    expect(first).toContainEqual({
      is: 'walk',
      who: 'foe',
      way: [at(12), at(11), at(10), at(9), at(8)],
      feet: 20,
      how: 'fly',
    });
    expect([foe.at, foe.escaped]).toEqual([at(8), { left: 1199 }]);
    expect(takeStep(battle, foe, rolls())).toBeNull();
    endTurn(battle, foe, rolls());
    const second = beginTurn(battle, foe, rolls());
    expect(second).toContainEqual(GONE_HOME);
    expect([foe.at, foe.shift, foe.hp, under(foe)]).toEqual([at(4), undefined, 0, ['paralyzed']]);
    expect([isUnbeaten(foe), winnerOf(battle)]).toEqual([true, null]);
  });

  it('comes under a shut door on its way, and through no wall', () => {
    const ground = openGround(COLS, 20);
    for (let row = 0; row < 20; row++) ground.cells[at(8, row)] = GROUND.solid;
    const walled = escaped(edition, { ground });
    wearBetweenFights(walled.battle, 100, rolls());
    expect([walled.foe.at, walled.foe.escaped]).toEqual([at(12), { left: 1100 }]);

    const cells = ground.cells.slice();
    cells[at(8, 5)] = GROUND.door;
    const { battle, foe } = escaped(edition, { ground: { ...ground, cells } });
    wearBetweenFights(battle, 100, rolls());
    expect([foe.at, foe.escaped]).toEqual([at(4), { lain: 98 }]);
  });

  it('is destroyed where it has not come there in two hours', () => {
    const ground = openGround(COLS, 20);
    for (let row = 0; row < 20; row++) ground.cells[at(8, row)] = GROUND.solid;
    const { battle, foe } = escaped(edition, { ground });
    expect(wearBetweenFights(battle, 1199, rolls()).some(({ is }) => is === 'dead')).toBe(false);
    const beats = wearBetweenFights(battle, 1, rolls());
    expect(beats).toContainEqual({ is: 'escapes', who: 'foe', name: 'Misty Escape', as: 'late' });
    expect(beats).toContainEqual({ is: 'dead', who: 'foe' });
    expect([foe.dead, foe.escaped]).toEqual([true, undefined]);
  });

  it('regains a hit point once it has lain there for an hour, and is helpless no more', () => {
    const { battle, foe } = home(edition);
    wearBetweenFights(battle, 599, rolls());
    expect([foe.hp, foe.escaped, under(foe)]).toEqual([0, { lain: 599 }, ['paralyzed']]);
    wearBetweenFights(battle, 1, rolls());
    expect([foe.hp, foe.escaped, under(foe), isUp(foe)]).toEqual([1, undefined, [], true]);
    wearBetweenFights(battle, 3, rolls());
    expect(foe.hp).toBe(edition === '5.1' ? 61 : 1);
  });

  it('is up again as anything else gives it hit points', () => {
    const { battle, foe } = home(edition);
    heal(battle, foe, 12, 'x', 'foe');
    expect([foe.hp, foe.escaped, under(foe)]).toEqual([12, undefined, []]);
  });

  it('is destroyed by three wounds more as it lies there, one that strikes home counting twice', () => {
    const { battle, foe } = home(edition);
    dealt(battle, foe, 5, 'force', { loss: true });
    expect(foe.failed).toBeUndefined();
    expect(dealt(battle, foe, 5)).toContainEqual({ is: 'deathSave', who: 'foe', saved: 0, failed: 1, made: false });
    expect(foe.dead).toBeUndefined();
    dealt(battle, foe, 5, 'force', { crit: true });
    expect([foe.failed, foe.dead, winnerOf(battle)]).toEqual([3, true, 'party']);

    const other = home(edition);
    dealt(other.battle, other.foe, other.foe.maxHp);
    expect(other.foe.dead).toBe(true);
  });

  it('is gone for by a hero who plays himself as it lies there, and by nobody as mist', () => {
    const lying = home(edition);
    lying.hero.at = at(9);
    beginTurn(lying.battle, lying.hero, rolls());
    const beats: Beat[] = [];
    for (let step = 0; step < 6; step++) beats.push(...(takeStep(lying.battle, lying.hero, rolls(HIT)) ?? []));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'attack', who: 'hero', target: 'foe' }));

    const { battle, hero } = escaped(edition);
    beginTurn(battle, hero, rolls());
    expect(takeStep(battle, hero, rolls())?.some(({ is }) => is === 'attack') ?? false).toBe(false);
  });

  it('gets away anew each time it is brought down outside its resting place', () => {
    const { battle, foe } = home(edition);
    wearBetweenFights(battle, 600, rolls());
    foe.at = at(10);
    foe.spent = freshTurn();
    dealt(battle, foe, 500);
    expect([foe.dead, foe.escaped]).toEqual([undefined, { left: 1200 }]);
  });
});

describe('the resting place of a creature', () => {
  it('is where it is first, for one it matters to alone', () => {
    const restOf = (edition: RulesEdition, monster: string): number | undefined => {
      const battle = battleOf([['foe', rulesShelf(edition).monster(monster), 3, 5]], { edition });
      const foe = fighterIn(battle, 'foe');
      settleRest(foe);
      foe.at = at(9);
      settleRest(foe);
      return foe.rests;
    };
    expect(EDITIONS.map((edition) => restOf(edition, 'vampire'))).toEqual([at(3), at(3)]);
    expect(EDITIONS.map((edition) => restOf(edition, 'vampire-spawn'))).toEqual([at(3), undefined]);
    expect(restOf('5.1', 'goblin')).toBeUndefined();
  });

  it('is nowhere for one that has none, which the time it has runs out on', () => {
    const { battle, foe } = hunted('5.2.1');
    foe.rests = undefined;
    dealt(battle, foe, 500);
    wearBetweenFights(battle, 1200, rolls());
    expect([foe.at, foe.dead]).toEqual([at(12), true]);
  });
});
