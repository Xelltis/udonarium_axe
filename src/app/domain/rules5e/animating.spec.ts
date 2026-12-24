import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND, groundIs, openGround } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { placeSpotsBy, placesPutBy } from '@axe/domain/rules5e/hand-places';
import { hurt } from '@axe/domain/rules5e/harm';
import { looseMade, type ObjectAbout } from '@axe/domain/rules5e/loose-objects';
import type { AttackAction, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { letDown, settleStanding } from '@axe/domain/rules5e/standing-settle';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const SPELL = 'animate-objects';
const COLS = 40;
const cell = (col: number, row: number): number => row * COLS + col;

/** A thing that stands with its first cell at a column and a row, as many across and down as is said. */
function thing(kind: string, col: number, row: number, across = 1, down = across): ObjectAbout {
  const cells = Array.from({ length: across * down }, (_, nth) =>
    cell(col + (nth % across), row + Math.floor(nth / across))
  );
  return { id: `${kind}-${col}-${row}`, kind, cells, at: cells[0], span: Math.max(across, down), bars: GROUND.solid };
}

/** A caster of the spell at a slot in a hall with some things that stand about it, and a foe off to the right. */
function hall(edition: RulesEdition, objects: readonly ObjectAbout[], slot = 5): Battle {
  const battle = battleOf(
    [
      ['a', casterOf({ [SPELL]: slot }, { hp: 200, scores: [10, 10, 10, 10, 18, 10] }), 5, 10],
      ['foe', dummy({ hp: 400 }), 30, 10],
    ],
    { edition, ground: openGround(COLS, 20) }
  );
  const cells = battle.ground.cells.slice();
  for (const one of objects) for (const at of one.cells) cells[at] |= one.bars;
  battle.ground = { ...battle.ground, cells };
  battle.objects = objects;
  return battle;
}

const keyOf = (battle: Battle): string =>
  handUsesOf(battle, fighterIn(battle, 'a')).find(({ name, isReady }) => isReady && name === SPELL)!.key;
const alive = (battle: Battle): Fighter[] => battle.fighters.filter(({ calledBy, dead }) => calledBy === 'a' && !dead);
const cast = (battle: Battle, points: number[]): Beat[] | null =>
  doByHand(battle, fighterIn(battle, 'a'), { key: keyOf(battle), points }, rolls());
const sizes = (battle: Battle): string[] => alive(battle).map(({ creature }) => creature.size);

/** Has harm come to one, and whatever comes of that. */
function harm(battle: Battle, one: Fighter, amount: number): Beat[] {
  const beats = hurt(battle, one, [{ type: 'force', amount }], { name: 'harm' }, rolls());
  return [...beats, ...settleStanding(battle, rolls())];
}

describe('life put into the things of a place', () => {
  it('is put into a thing where that stands, by the numbers of its size, and into little ones for all that is left', () => {
    const chest = thing('treasureChest', 9, 10);
    const table = thing('gamingTable', 12, 10, 2);
    const older = hall('5.1', [chest, table]);
    const told = cast(older, [chest.at, table.at])!;
    const [first, second, ...rest] = alive(older);
    expect([first.creature.size, first.at, first.maxHp, first.creature.ac]).toEqual(['small', chest.at, 25, 16]);
    expect([second.creature.size, second.at, second.maxHp, second.span]).toEqual(['large', table.at, 50, 2]);
    expect(rest.map(({ creature }) => creature.size)).toEqual(Array(5).fill('tiny'));
    expect(told.flatMap((beat) => (beat.is === 'summon' ? [beat.thing] : []))).toEqual([
      chest.id,
      table.id,
      ...Array(5).fill(undefined),
    ]);
    const newer = hall('5.2.1', [chest, table]);
    expect(cast(newer, [chest.at, table.at])).not.toBeNull();
    expect(alive(newer).map(({ creature, maxHp }) => [creature.size, maxHp])).toEqual([
      ['small', 10],
      ['large', 20],
      ['tiny', 10],
    ]);
  });

  it('counts each thing for as much as its size, more of them by a higher slot in the older rules alone', () => {
    const tables = [thing('gamingTable', 10, 4, 2), thing('gamingTable', 13, 4, 2), thing('gamingTable', 16, 4, 2)];
    const points = tables.map(({ at }) => at);
    const isMet = (edition: RulesEdition, slot: number, many: number, little = 0): boolean => {
      const battle = hall(edition, tables, slot);
      const near = Array.from({ length: little }, (_, nth) => cell(8 + nth, 12));
      return placesPutBy(battle, fighterIn(battle, 'a'), keyOf(battle), [...points.slice(0, many), ...near])!.isFit;
    };
    expect([isMet('5.1', 5, 2, 2), isMet('5.1', 5, 2, 3), isMet('5.1', 5, 3), isMet('5.1', 6, 3)]).toEqual([
      true,
      false,
      false,
      true,
    ]);
    expect([isMet('5.2.1', 5, 2), isMet('5.2.1', 5, 2, 1), isMet('5.2.1', 6, 2, 1)]).toEqual([true, false, false]);
  });

  it('is put into one thing no more than once, and into nothing out of reach or behind a wall', () => {
    const table = thing('gamingTable', 10, 10, 2);
    const far = thing('crate', 35, 10);
    const hidden = thing('crate', 8, 2);
    const battle = hall('5.1', [table, far, hidden]);
    const cells = battle.ground.cells.slice();
    for (let col = 0; col < COLS; col++) cells[cell(col, 4)] |= GROUND.solid | GROUND.opaque;
    battle.ground = { ...battle.ground, cells };
    expect(cast(battle, [table.at, table.at + 1])).toBeNull();
    const spots = placeSpotsBy(battle, fighterIn(battle, 'a'), keyOf(battle));
    expect(table.cells.every((at) => spots.includes(at))).toBe(true);
    expect([spots.includes(far.at), spots.includes(hidden.at)]).toEqual([false, false]);
    expect(placesPutBy(battle, fighterIn(battle, 'a'), keyOf(battle), [table.at])!.taken.cells).toEqual(table.cells);
  });

  it('gives one legs or the air to go about in, and by the older rules neither to what is fast to a wall', () => {
    const speeds = (edition: RulesEdition, kind: string): (number | undefined)[] => {
      const one = thing(kind, 9, 10);
      const battle = hall(edition, [one]);
      cast(battle, [one.at]);
      const made = alive(battle).find(({ madeOf }) => madeOf);
      return made ? [made.creature.speed.walk, made.creature.speed.fly] : [];
    };
    expect([speeds('5.1', 'stool'), speeds('5.1', 'barrel'), speeds('5.1', 'hangingChains')]).toEqual([
      [30, undefined],
      [0, 30],
      [0, undefined],
    ]);
    expect([speeds('5.2.1', 'barrel'), speeds('5.2.1', 'hangingChains')]).toEqual([[30, undefined], []]);
  });

  it('has a rack of blades cut where the older rules leave that to be ruled, and anything else crush', () => {
    const kindOf = (kind: string): unknown => {
      const one = thing(kind, 9, 10);
      const battle = hall('5.1', [one]);
      cast(battle, [one.at]);
      const [slam] = alive(battle)[0].creature.actions as AttackAction[];
      return slam.hit?.damage?.[0].type;
    };
    expect([kindOf('weaponRack'), kindOf('barrel')]).toEqual(['slashing', 'bludgeoning']);
  });

  it('leaves the ground a thing stood on open, and that where it is once it is over barred again', () => {
    const crate = thing('crate', 9, 10);
    const battle = hall('5.2.1', [crate]);
    const isBarred = (at: number): boolean => groundIs(battle.ground, at, GROUND.solid);
    expect(isBarred(crate.at)).toBe(true);
    cast(battle, [crate.at]);
    const one = alive(battle)[0];
    expect([isBarred(crate.at), battle.objects]).toEqual([false, []]);
    one.at = cell(20, 5);
    const beats = [...letDown(battle, fighterIn(battle, 'a'), rolls()), ...settleStanding(battle, rolls())];
    expect(beats).toContainEqual({ is: 'vanish', who: one.id, leaves: { harm: 0 } });
    expect([isBarred(crate.at), isBarred(cell(20, 5))]).toEqual([false, true]);
    expect(battle.objects).toEqual([{ ...crate, cells: [cell(20, 5)], at: cell(20, 5) }]);
  });

  it('has the harm left over once that life is gone come to the thing itself, which may break of it', () => {
    const { hp } = looseMade('crate')!;
    const fall = (over: number): { beats: Beat[]; battle: Battle } => {
      const crate = thing('crate', 9, 10);
      const battle = hall('5.1', [{ ...crate, struckAs: 'fix:thing:crate:c' }]);
      cast(battle, [crate.at]);
      return { beats: harm(battle, alive(battle)[0], 40 + over), battle };
    };
    const whole = fall(hp - 1);
    expect(whole.beats).toContainEqual(expect.objectContaining({ is: 'vanish', leaves: { harm: hp - 1 } }));
    expect(whole.battle.objects?.map((one) => one.harm)).toEqual([hp - 1]);
    expect(whole.battle.worn).toEqual({ 'fix:thing:crate:c': hp - 1 });
    const broken = fall(hp);
    expect(broken.beats).toContainEqual(expect.objectContaining({ leaves: { harm: hp, isBroken: true } }));
    expect(broken.battle.objects).toEqual([]);
    expect(groundIs(broken.battle.ground, cell(9, 10), GROUND.solid)).toBe(false);
  });

  it('is of more use put into large things by the newer rules and into little ones by the older, for one by itself', () => {
    const things = [thing('gamingTable', 10, 4, 2), thing('gamingTable', 25, 9, 2), thing('crate', 12, 12)];
    const made = (edition: RulesEdition): string[] => {
      const battle = hall(edition, things);
      for (const one of fighterIn(battle, 'a').creature.actions!) if (one.kind === 'spells') one.slots = { 5: 1 };
      for (let n = 0; n < 6 && alive(battle).length < 1; n++) takeStep(battle, fighterIn(battle, 'a'), rolls());
      return sizes(battle);
    };
    expect(made('5.2.1')).toEqual(['large', 'large']);
    expect(made('5.1')).toEqual(Array(10).fill('tiny'));
  });

  it('is put into little things alone where nothing stands about', () => {
    const battle = hall('5.2.1', []);
    cast(battle, [cell(8, 10)]);
    expect(sizes(battle)).toEqual(Array(4).fill('tiny'));
  });
});
