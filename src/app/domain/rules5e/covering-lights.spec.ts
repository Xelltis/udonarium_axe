import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { gainOfLitThing, litThingDeeds } from '@axe/domain/rules5e/covering-lights';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { isLitBySpell, magicDarkness } from '@axe/domain/rules5e/light-sources';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const COLS = 30;
const at = (col: number, row: number) => row * COLS + col;
const LIGHTS = { light: 1, 'continual-flame': 2, darkness: 2, daylight: 3, 'dancing-lights': 1 };

/** A dark hall with a caster of lights, a friend beside it, a foe beside that, and one far off. */
function hall(edition: RulesEdition, foe: Partial<Creature> = {}): { battle: Battle; me: Fighter; pal: Fighter } {
  const battle = battleOf(
    [
      ['me', casterOf(LIGHTS), 5, 5],
      ['pal', dummy(), 6, 5],
      ['foe', dummy(foe), 7, 5],
      ['foe-2', dummy(), 25, 5],
    ],
    { edition, ground: openGround(COLS, 12) }
  );
  battle.ground.cells.fill(GROUND.dark);
  return { battle, me: fighterIn(battle, 'me'), pal: fighterIn(battle, 'pal') };
}

function cast(battle: Battle, who: Fighter, spell: string, way: string, cell?: number): void {
  const { key, asks } = handUsesOf(battle, who).find((one) => one.name === spell && one.way === way)!;
  const aim = cell !== undefined ? { at: cell } : asks === 'nothing' ? {} : { targets: [who.id] };
  doByHand(battle, who, { key, ...aim }, rolls());
  who.spent = freshTurn();
}

const deedsOf = (battle: Battle, who: Fighter, as: 'free' | 'action' = 'free') =>
  litThingDeeds(battle, who, as).map(({ lit }) => lit!.does);

/** Has somebody do one of these things by hand, in its own turn. */
function does(battle: Battle, who: Fighter, name: string): Beat[] | null {
  battle.turn = who.id;
  const use = handUsesOf(battle, who).find((one) => one.name === name && one.isReady);
  return use ? doByHand(battle, who, { key: use.key }, rolls()) : null;
}

describe('a thing a spell of light is on, covered', () => {
  it.each(BOOKS)(
    'sheds nothing till it is bared again, for the one thing handled in a turn at no cost, by %s',
    (edition) => {
      const { battle, me } = hall(edition);
      cast(battle, me, 'continual-flame', 'held');
      expect(isLitBySpell(battle, at(7, 5))).toBe(true);
      expect(does(battle, me, 'cover-light')).toEqual([
        { is: 'litThing', who: 'me', spell: 'continual-flame', does: 'covers' },
      ]);
      expect([isLitBySpell(battle, at(7, 5)), me.spent.handled, me.spent.action]).toEqual([false, true, undefined]);
      expect([deedsOf(battle, me), deedsOf(battle, me, 'action')]).toEqual([[], ['bares', 'puts']]);
      expect(does(battle, me, 'bare-light')).toHaveLength(1);
      expect([isLitBySpell(battle, at(7, 5)), !!me.spent.action]).toEqual([true, true]);
    }
  );

  it.each(BOOKS)('keeps the darkness of one in as well, by %s', (edition) => {
    const { battle, me } = hall(edition);
    if (edition === '5.1') cast(battle, me, 'darkness', 'held');
    else cast(battle, me, 'darkness', 'laid', at(5, 6));
    expect(magicDarkness(battle).has(at(6, 5))).toBe(true);
    does(battle, me, 'cover-light');
    expect(magicDarkness(battle).size).toBe(0);
  });

  it('is put down where one stands and taken up again, its light or its darkness going with it', () => {
    const { battle, me, pal } = hall('5.1');
    cast(battle, me, 'darkness', 'held');
    does(battle, me, 'put-light-down');
    const [left] = battle.standing;
    expect([left.carried, left.centre]).toEqual([undefined, at(5, 5)]);
    me.at = at(20, 5);
    expect([magicDarkness(battle).has(at(5, 5)), magicDarkness(battle).has(at(20, 5))]).toEqual([true, false]);
    expect(deedsOf(battle, me)).toEqual([]);
    expect(deedsOf(battle, pal)).toEqual(['covers', 'takes']);
    expect(does(battle, pal, 'take-light-up')).toHaveLength(1);
    pal.at = at(20, 6);
    expect([magicDarkness(battle).has(at(5, 5)), magicDarkness(battle).has(at(20, 5))]).toEqual([false, true]);
  });

  it('is covered by its own side alone where somebody carries it who can do anything about that', () => {
    const { battle, me, pal } = hall('5.2.1');
    const foe = fighterIn(battle, 'foe');
    cast(battle, me, 'light', 'held');
    expect(deedsOf(battle, pal)).toEqual(['covers']);
    foe.at = at(4, 5);
    expect(deedsOf(battle, foe)).toEqual([]);
    me.effects.push({ name: 'stunned', condition: 'stunned', from: 'foe' });
    expect(deedsOf(battle, foe)).toEqual(['covers']);
    foe.creature = { ...foe.creature, type: 'beast', actions: [] };
    expect(deedsOf(battle, foe)).toEqual([]);
    pal.at = at(9, 9);
    expect(deedsOf(battle, pal)).toEqual([]);
  });

  it('is no light out of the air, nor one a point was lit at', () => {
    const { battle, me } = hall('5.2.1');
    cast(battle, me, 'daylight', 'point', at(6, 6));
    expect(deedsOf(battle, me)).toEqual([]);
    const { key } = handUsesOf(battle, me).find(({ name }) => name === 'dancing-lights')!;
    doByHand(battle, me, { key, points: [at(5, 6)] }, rolls());
    me.spent = freshTurn();
    expect(deedsOf(battle, me)).toEqual([]);
  });

  it('is covered with no fight on as well', () => {
    const { battle, me } = hall('5.1');
    cast(battle, me, 'light', 'held');
    const use = asideUsesOf(battle, me).find(({ name }) => name === 'cover-light')!;
    expect(doAside(battle, me, { key: use.key }, rolls())).toEqual([
      { is: 'litThing', who: 'me', spell: 'light', does: 'covers' },
    ]);
    expect(battle.standing[0].covered).toBe(true);
  });

  it('is worth covering by how many more of one’s own than of the others it keeps from seeing', () => {
    const { battle, me } = hall('5.1');
    cast(battle, me, 'darkness', 'held');
    const [covers] = litThingDeeds(battle, me, 'free');
    expect(gainOfLitThing(battle, me, covers)).toBe(1);
    expect(battle.standing[0].covered).toBeUndefined();
    fighterIn(battle, 'foe-2').at = at(6, 6);
    expect(gainOfLitThing(battle, me, covers)).toBe(0);
    me.creature = { ...me.creature, senses: { truesight: 60 } };
    expect(gainOfLitThing(battle, me, covers)).toBe(-1);
  });
});
