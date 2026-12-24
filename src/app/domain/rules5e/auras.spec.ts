import type { Battle } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { findingsOf } from '@axe/domain/rules5e/finding';
import type { FloorThing } from '@axe/domain/rules5e/floor-facts';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Snare } from '@axe/domain/rules5e/snares';
import type { Learnt } from '@axe/domain/rules5e/telling';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const WALL = GROUND.solid | GROUND.opaque;
const SPELL = 'detect-magic';

/** One who senses magic on the left of a wall, a friend and a foe beside it, and another foe past the wall. */
function room(edition: RulesEdition, things: readonly FloorThing[] = [], snares: Snare[] = []): Battle {
  const ground = openGround(COLS, 10);
  for (let row = 0; row < 10; row++) ground.cells[cell(9, row)] = WALL;
  const battle = battleOf(
    [
      ['me', casterOf({ [SPELL]: 3 }), 1, 1],
      ['pal', withGear(dummy(), ['ring-of-protection'], edition), 2, 1],
      ['foeSeen', dummy(), 3, 3],
      ['foePast', dummy(), 11, 1],
    ],
    { edition, ground }
  );
  battle.floor = { things: () => things, doors: new Set(), natural: false, isKnown: () => true };
  battle.snares = snares;
  return battle;
}

/** Has the one who senses magic cast the spell and look for the auras about it, and answers what it learnt by that. */
function look(battle: Battle): Learnt[] {
  const me = fighterIn(battle, 'me');
  for (const way of [undefined, 'auras']) {
    const { key } = asideUsesOf(battle, me).find((use) => use.name === SPELL && use.way === way && !use.ritual)!;
    const beats = doAside(battle, me, { key }, rolls())!;
    if (way) return beats.flatMap((beat) => (beat.is === 'learns' ? [beat.learnt] : []));
  }
  return [];
}

const bless = { name: 'bless', from: 'foeSeen', boon: { ac: 1 } };

describe('the auras of magic', () => {
  it.each(BOOKS)('are seen about whoever bears magic, one’s own with them, and tell its schools, by %s', (edition) => {
    const battle = room(edition);
    fighterIn(battle, 'foeSeen').effects.push(bless, { ...bless, name: 'mage-armor' }, { ...bless, name: 'shield' });
    fighterIn(battle, 'foePast').effects.push(bless);
    expect(look(battle)).toEqual([
      {
        is: 'auras',
        auras: [
          { who: 'pal', schools: [] },
          { who: 'foeSeen', schools: ['enchantment', 'abjuration'] },
        ],
      },
    ]);
  });

  it.each(BOOKS)('are seen about things and traps that are magic, and what spells left, by %s', (edition) => {
    const things: FloorThing[] = [
      { id: 's', kind: 'shrine', cells: [cell(5, 5)], magic: 'itself' },
      { id: 'c', kind: 'treasureChest', cells: [cell(5, 6)], magic: 'within' },
      { id: 'f', kind: 'fountain', cells: [cell(8, 8)], magic: 'itself' },
    ];
    const statue = { id: 't', kind: 'statue', cells: [cell(4, 7)] } as unknown as Snare;
    const battle = room(edition, things, [statue]);
    fighterIn(battle, 'pal').creature = dummy();
    battle.standing.push({
      spell: 'web',
      from: 'foeSeen',
      dc: 13,
      bonus: 5,
      plus: 3,
      turns: 10,
      level: 2,
      cells: [cell(4, 5)],
    });
    battle.standing.push({
      spell: 'fog-cloud',
      from: 'foeSeen',
      dc: 13,
      bonus: 5,
      plus: 3,
      turns: 10,
      level: 2,
      cells: [cell(12, 5)],
    });
    expect(look(battle)).toEqual([
      {
        is: 'auras',
        auras: [
          { spell: 'web', schools: ['conjuration'] },
          { snare: 'statue', schools: ['evocation'] },
          { thing: 'shrine', schools: [] },
        ],
      },
    ]);
  });

  it('are none about somebody unseen, nor farther off than thirty feet, nor of the spell that shows them', () => {
    const battle = room('5.2.1');
    fighterIn(battle, 'pal').creature = dummy();
    const foe = fighterIn(battle, 'foeSeen');
    foe.effects.push(bless, { name: 'veil', from: 'foeSeen', condition: 'invisible' });
    expect(look(battle)).toEqual([{ is: 'auras', auras: [] }]);
    foe.effects.pop();
    foe.at = cell(7, 8);
    expect(look(battle)).toEqual([{ is: 'auras', auras: [] }]);
    foe.at = cell(7, 7);
    expect(look(battle)).toEqual([{ is: 'auras', auras: [{ who: 'foeSeen', schools: ['enchantment'] }] }]);
  });

  it.each(BOOKS)('take an action to look for, on a turn after the spell was cast, by %s', (edition) => {
    const battle = room(edition);
    const me = fighterIn(battle, 'me');
    battle.turn = 'me';
    const auras = () => handUsesOf(battle, me).find(({ name, way }) => name === SPELL && way === 'auras');
    expect(auras()).toBeUndefined();
    const { key } = handUsesOf(battle, me).find(({ name }) => name === SPELL)!;
    doByHand(battle, me, { key }, rolls());
    expect(findingsOf(battle, me)).toEqual([]);
    expect(auras()?.isReady).toBe(false);
    me.spent = { feet: 0, dashed: 0, walks: 0 };
    expect(auras()?.isReady).toBe(true);
    doByHand(battle, me, { key: auras()!.key }, rolls());
    expect(me.spent.action).toBe(true);
    fighterIn(battle, 'foeSeen').effects.push(bless);
    expect(findingsOf(battle, me)).toMatchObject([{ sort: 'magic', cells: [cell(3, 3)] }]);
  });
});
