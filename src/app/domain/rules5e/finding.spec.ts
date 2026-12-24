import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { findingsOf, isFinding, isVenomous, quarryOfWay } from '@axe/domain/rules5e/finding';
import type { FloorThing } from '@axe/domain/rules5e/floor-facts';
import { noteMet } from '@axe/domain/rules5e/met';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { isKnownTo } from '@axe/domain/rules5e/sensing';
import type { Snare } from '@axe/domain/rules5e/snares';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const WALL = GROUND.solid | GROUND.opaque;

/**
 * One with a spell on the left of a wall five cells off with a door in it, and a foe behind the door and another by it.
 */
function room(
  spell: string,
  {
    edition = '5.2.1',
    behind = {},
    beside = {},
    things = [],
    snares = [],
  }: {
    edition?: RulesEdition;
    behind?: Partial<Creature>;
    beside?: Partial<Creature>;
    things?: readonly FloorThing[];
    snares?: Snare[];
  } = {}
): { battle: Battle; me: Fighter } {
  const ground = openGround(COLS, 10);
  for (let row = 0; row < 10; row++) ground.cells[cell(4, row)] = WALL;
  const battle = battleOf(
    [
      ['me', casterOf({ [spell]: 3 }), 1, 1],
      ['foeDoor', dummy(behind), 6, 1],
      ['foeWall', dummy(beside), 6, 8],
    ],
    { edition, ground }
  );
  battle.floor = { things: () => things, doors: new Set([cell(4, 1)]), natural: false, isKnown: () => true };
  battle.snares = snares;
  return { battle, me: fighterIn(battle, 'me') };
}

function cast(battle: Battle, me: Fighter, spell: string, way?: string): void {
  const { key } = asideUsesOf(battle, me).find((use) => use.name === spell && use.way === way && !use.ritual)!;
  expect(doAside(battle, me, { key }, rolls())).not.toBeNull();
  expect(isFinding(me)).toBe(true);
}

describe('finding what is about', () => {
  it.each(BOOKS)('finds the unearthly past a door and not past a wall, by %s', (edition) => {
    const { battle, me } = room('detect-evil-and-good', {
      edition,
      behind: { type: 'fiend' },
      beside: { type: 'fiend' },
      things: [{ id: 's', kind: 'shrine', cells: [cell(2, 3)], magic: 'itself', hallowed: true }],
    });
    cast(battle, me, 'detect-evil-and-good');
    const [door, wall] = ['foeDoor', 'foeWall'].map((id) => fighterIn(battle, id));
    expect([isKnownTo(battle, me, door), isKnownTo(battle, me, wall)]).toEqual([true, false]);
    expect(findingsOf(battle, me)).toEqual([
      expect.objectContaining({ by: 'detect-evil-and-good', sort: 'hallowed', cells: [cell(2, 3)] }),
    ]);
  });

  it('knows no beast by the same', () => {
    const { battle, me } = room('detect-evil-and-good', { behind: { type: 'beast' } });
    cast(battle, me, 'detect-evil-and-good');
    expect(isKnownTo(battle, me, fighterIn(battle, 'foeDoor'))).toBe(false);
  });

  it.each(BOOKS)('senses that there is magic, and where in sight once its auras are looked for, by %s', (edition) => {
    const { battle, me } = room('detect-magic', {
      edition,
      things: [
        { id: 'f', kind: 'holyFountain', cells: [cell(2, 2)], magic: 'itself', hallowed: true },
        { id: 'c', kind: 'treasureChest', cells: [cell(3, 3)], magic: 'within', riches: true },
        { id: 'e', kind: 'crate', cells: [cell(3, 5)] },
      ],
      snares: [
        { id: 't', kind: 'statue', cells: [cell(1, 5)], from: cell(0, 5), tier: 0 },
        { id: 'p', kind: 'pit', cells: [cell(1, 7)], tier: 0 },
      ],
    });
    cast(battle, me, 'detect-magic');
    expect(findingsOf(battle, me)).toEqual([{ by: 'detect-magic', sort: 'magic' }]);
    cast(battle, me, 'detect-magic', 'auras');
    const found = findingsOf(battle, me);
    expect(found.map((one) => ('sort' in one ? (one.cells ?? 'about') : one.of))).toEqual([
      [cell(0, 5)],
      [cell(2, 2)],
      'about',
    ]);
  });

  it('tells nothing of magic past so many feet, nor of its own', () => {
    const { battle, me } = room('detect-magic', {
      things: [{ id: 'f', kind: 'holyFountain', cells: [cell(1, 9)], magic: 'itself' }],
    });
    cast(battle, me, 'detect-magic');
    me.at = cell(1, 0);
    expect(findingsOf(battle, me)).toEqual([]);
  });

  it.each(BOOKS)('finds poison where it is, on creatures, in traps and on needles in locks, by %s', (edition) => {
    const { battle, me } = room('detect-poison-and-disease', {
      edition,
      behind: {
        actions: [
          {
            kind: 'attack',
            name: 'Bite',
            text: '',
            to: 'melee',
            bonus: 4,
            reach: 5,
            hit: { damage: [{ dice: '1d4', type: 'poison' }] },
          },
        ],
      },
      things: [{ id: 'c', kind: 'treasureChest', cells: [cell(3, 3)], needle: true }],
      snares: [
        { id: 'd', kind: 'darts', cells: [cell(1, 4)], tier: 0 },
        { id: 'n', kind: 'net', cells: [cell(1, 5)], tier: 0 },
      ],
    });
    cast(battle, me, 'detect-poison-and-disease');
    const cells = findingsOf(battle, me).map((one) => ('sort' in one ? one.cells : undefined));
    expect(cells).toEqual([[cell(6, 1)], [cell(1, 4)], [cell(3, 3)]]);
  });

  it.each(BOOKS)('finds what gives a sickness, on creatures, on the floor and in the water, by %s', (edition) => {
    const { battle, me } = room('detect-poison-and-disease', {
      edition,
      things: [
        { id: 'f', kind: 'holyFountain', cells: [cell(3, 3)], foul: true },
        { id: 'g', kind: 'holyFountain', cells: [cell(3, 5)] },
      ],
      snares: [
        { id: 'filth', kind: 'filth', cells: [cell(1, 4)], tier: 0 },
        { id: 's', kind: 'spikes', cells: [cell(1, 6)], tier: 0, poisoned: true },
        { id: 't', kind: 'spikes', cells: [cell(2, 6)], tier: 0 },
      ],
    });
    fighterIn(battle, 'foeDoor').carries = 'sewer-plague';
    cast(battle, me, 'detect-poison-and-disease');
    const cells = findingsOf(battle, me).flatMap((one) => ('sort' in one ? one.cells : []));
    expect(new Set(cells)).toEqual(new Set([cell(6, 1), cell(1, 4), cell(1, 6), cell(3, 3)]));
  });

  it('takes no plain blow for a poisonous one', () => {
    expect(isVenomous(dummy())).toBe(false);
  });

  /** What may be looked for by the spell that finds a creature, by the ways to cast it. */
  const soughtBy = (battle: Battle, me: Fighter): unknown[] =>
    asideUsesOf(battle, me).flatMap(({ name, way, ritual }) =>
      name === 'locate-creature' && way && !ritual ? [quarryOfWay(way)] : []
    );

  it.each(BOOKS)('looks for a creature its caster knows, or the kind of one seen up close, by %s', (edition) => {
    const { battle, me } = room('locate-creature', { edition, behind: { id: 'slime' }, beside: { id: 'slime' } });
    expect(noteMet(battle)).toBe(false);
    expect(soughtBy(battle, me)).toEqual([]);
    battle.ground = { ...battle.ground, cells: battle.ground.cells.map((one, at) => (at === cell(4, 1) ? 0 : one)) };
    const slime = fighterIn(battle, 'foeDoor');
    const near = slime.at;
    slime.at = near + 6;
    expect(noteMet(battle)).toBe(false);
    slime.at = near;
    expect(noteMet(battle)).toBe(true);
    expect(noteMet(battle)).toBe(false);
    expect(soughtBy(battle, me)).toEqual([{ kind: 'slime' }, { one: 'foeDoor' }]);

    cast(battle, me, 'locate-creature', 'seek-kind@slime');
    const wayTo = (): unknown[] => findingsOf(battle, me).map((one) => ('of' in one ? [one.way, one.feet] : []));
    expect(wayTo()).toEqual([['east', 25]]);
    me.at = cell(6, 5);
    expect(wayTo()).toEqual([['south', 15]]);

    cast(battle, me, 'locate-creature', 'seek-one@foeDoor');
    expect(wayTo()).toEqual([['north', 20]]);
    fighterIn(battle, 'foeDoor').effects.push({ name: 'x', from: 'me', condition: 'petrified' });
    expect(wayTo()).toEqual([[undefined, undefined]]);
  });

  it('finds no creature past running water ten feet wide by the older book alone', () => {
    const ways = BOOKS.map((edition) =>
      [1, 2].map((wide) => {
        const { battle, me } = room('locate-creature', { edition, behind: { id: 'slime' } });
        battle.ground.cells[cell(4, 1)] = 0;
        noteMet(battle);
        const stream = Array.from({ length: wide }, (_, nth) => cell(2 + nth, 1));
        battle.ground = { ...battle.ground, running: new Set(stream) };
        cast(battle, me, 'locate-creature', 'seek-one@foeDoor');
        const [found] = findingsOf(battle, me);
        return 'of' in found && found.feet !== undefined;
      })
    );
    expect(ways).toEqual([
      [true, false],
      [true, true],
    ]);
  });

  it('knows the way to the nearest thing of a kind nobody has opened yet', () => {
    const { battle, me } = room('locate-object', {
      things: [{ id: 'c', kind: 'treasureChest', cells: [cell(12, 1), cell(13, 1)] }],
    });
    cast(battle, me, 'locate-object', 'seek-treasureChest');
    expect(findingsOf(battle, me)).toMatchObject([{ by: 'locate-object', of: 'treasureChest', way: 'east', feet: 55 }]);
  });
});
