import { type Battle, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { conditionsOf, feetLeft } from '@axe/domain/rules5e/conditions';
import { dismissable } from '@axe/domain/rules5e/dismissing';
import { dispelAt, leftIdOf } from '@axe/domain/rules5e/dispel';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { isInWater, isUnderwater } from '@axe/domain/rules5e/immersion';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 40;
const BANK = 10;
const at = (col: number, row = 10): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const GLOBE = 'freezing-sphere';

/** A board with water 10 feet deep over all but its first ten columns, and those on it given by their places. */
function lake(edition: RulesEdition, others: Readonly<Record<string, readonly [number, number, Partial<Creature>?]>>) {
  const ground = openGround(COLS, 20);
  const waters = new Map([...ground.cells.keys()].filter((cell) => cell % COLS >= BANK).map((cell) => [cell, 10]));
  const battle = battleOf(
    [
      ['me', casterOf({ [GLOBE]: 6 }, { hp: 200 }), 1, 1],
      ...Object.entries(others).map(
        ([id, [col, row, over]]) => [id, dummy({ hp: 300, ...over }), col, row] as [string, Creature, number, number]
      ),
    ],
    { edition, ground: { ...ground, waters } }
  );
  settleStanding(battle, rolls());
  return battle;
}

/** Has the globe fired at a cell by hand. */
function fires(battle: Battle, cell: number) {
  battle.turn = 'me';
  const me = fighterIn(battle, 'me');
  const { key } = handUsesOf(battle, me).find(({ name, way }) => name === GLOBE && way === 'globe-fired')!;
  return doByHand(battle, me, { key, at: cell }, rolls())!;
}

const heldBy = (one: Fighter) => one.effects.filter(({ name }) => name === GLOBE);

describe('a globe of cold that strikes water', () => {
  it.each(BOOKS)('freezes a square 30 feet across of it for a minute, and no dry land (%s)', (edition) => {
    const battle = lake(edition, {});
    const beats = fires(battle, at(20, 8));
    expect(beats.find(({ is }) => is === 'icesOver')).toEqual({ is: 'icesOver', who: 'me', spell: GLOBE, whom: [] });
    const [ice] = battle.standing;
    const cols = ice.cells!.map((cell) => cell % COLS);
    const rows = ice.cells!.map((cell) => Math.floor(cell / COLS));
    expect([
      ice.cells!.length,
      ice.turns,
      Math.max(...cols) - Math.min(...cols),
      Math.max(...rows) - Math.min(...rows),
    ]).toEqual([36, 10, 5, 5]);
    const bank = lake(edition, {});
    fires(bank, at(BANK, 8));
    expect(bank.standing[0].cells!.every((cell) => cell % COLS >= BANK)).toBe(true);
    const dry = lake(edition, {});
    expect(fires(dry, at(5, 8)).some(({ is }) => is === 'icesOver')).toBe(false);
    expect(dry.standing).toEqual([]);
  });

  it.each(BOOKS)(
    'traps those that swim on top of it, and neither those that breathe it nor those off it (%s)',
    (edition) => {
      const battle = lake(edition, {
        foe: [20, 8],
        fish: [21, 8, { traits: [{ name: 'Water Breathing', text: '' }] }],
        far: [26, 8],
        dry: [8, 8],
        drowned: [20, 9],
      });
      fighterIn(battle, 'drowned').dead = true;
      const beats = fires(battle, at(20, 8));
      expect(beats.find(({ is }) => is === 'icesOver')).toMatchObject({ whom: ['foe'] });
      for (const id of ['fish', 'far', 'dry', 'drowned']) expect(heldBy(fighterIn(battle, id))).toEqual([]);
      const foe = fighterIn(battle, 'foe');
      expect([feetLeft(battle, foe), isInWater(battle, foe)]).toEqual([0, false]);
      expect(isUnderwater(battle, fighterIn(battle, 'fish'))).toBe(true);
      expect([...conditionsOf(foe)].includes('restrained')).toBe(edition === '5.2.1');
    }
  );

  it.each([
    ['5.1', 10],
    ['5.2.1', 15],
  ] as const)('is broken free of by the check its edition asks for, with an action (%s)', (edition, bonus) => {
    const battle = lake(edition, { foe: [20, 8, { scores: [30, 10, 10, 10, 10, 10], skills: { athletics: 15 } }] });
    fires(battle, at(20, 8));
    const foe = fighterIn(battle, 'foe');
    battle.turn = 'foe';
    beginTurn(battle, foe, rolls());
    const free = handUsesOf(battle, foe).find(({ key }) => key.includes('escape'))!;
    const beats = doByHand(battle, foe, { key: free.key }, rolls([15, 20]))!;
    expect(beats.find(({ is }) => is === 'save')).toMatchObject({
      ability: 'str',
      check: true,
      dc: 13,
      roll: { bonus },
    });
    expect([heldBy(foe), feetLeft(battle, foe) > 0]).toEqual([[], true]);
  });

  it.each(BOOKS)(
    'bears whoever comes onto it, till it is gone in a minute, with those it holds let go (%s)',
    (edition) => {
      const battle = lake(edition, { foe: [20, 8], dry: [8, 8] });
      fires(battle, at(20, 8));
      const [me, foe, dry] = ['me', 'foe', 'dry'].map((id) => fighterIn(battle, id));
      dry.at = at(19, 8);
      settleStanding(battle, rolls());
      expect(isInWater(battle, dry)).toBe(false);
      battle.standing[0].turns = 1;
      for (let turn = 0; turn < 2; turn++) {
        beginTurn(battle, me, rolls());
        endTurn(battle, me, rolls());
      }
      settleStanding(battle, rolls());
      expect([battle.standing, heldBy(foe), isUnderwater(battle, dry), isUnderwater(battle, foe)]).toEqual([
        [],
        [],
        true,
        true,
      ]);
    }
  );

  it('is no spell any more once it is ice, that anything dispels or its caster ends', () => {
    const battle = lake('5.2.1', { pal: [2, 1] });
    fires(battle, at(20, 8));
    const [ice] = battle.standing;
    const spell = { name: 'dispel-magic', level: 9, plus: 5, dc: 13 };
    dispelAt(battle, fighterIn(battle, 'pal'), spell, leftIdOf(ice), rolls());
    expect([battle.standing, dismissable(battle, fighterIn(battle, 'me'))]).toEqual([[ice], []]);
  });

  it('does not freeze what is frozen already over again', () => {
    const battle = lake('5.2.1', {});
    const me = fighterIn(battle, 'me');
    fires(battle, at(20, 8));
    me.spent = freshTurn();
    me.used = {};
    expect(fires(battle, at(21, 8)).some(({ is }) => is === 'icesOver')).toBe(false);
    expect(battle.standing).toHaveLength(1);
  });
});
