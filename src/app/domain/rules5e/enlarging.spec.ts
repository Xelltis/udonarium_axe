import { checkOddsOf } from '@axe/domain/rules5e/ability-checks';
import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { footprintOf, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { ridersOf, withRiders } from '@axe/domain/rules5e/blow-riders';
import { strike } from '@axe/domain/rules5e/blows';
import { bestPlan, temperOf } from '@axe/domain/rules5e/choose';
import { stopHolding } from '@axe/domain/rules5e/conditions';
import { isSqueezed } from '@axe/domain/rules5e/gait';
import { isSizedBlow } from '@axe/domain/rules5e/growing';
import { handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import { averageHarm } from '@axe/domain/rules5e/harm';
import type { AttackAction, Creature, CreatureAction, MultiAction, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const SPELL = 'enlarge-reduce';
const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;

const blow = (over: Partial<AttackAction> = {}): AttackAction => ({
  kind: 'attack',
  name: 'Maul',
  text: '',
  to: 'melee',
  bonus: 4,
  by: 'str',
  hit: { damage: [{ dice: '1d8', type: 'bludgeoning' }] },
  ...over,
});
const CHILL: AttackAction['hit'] = { damage: [{ dice: '4d6', type: 'necrotic' }] };
const FIST = blow({ name: 'Unarmed Strike', plus: 0 });
const TWICE: MultiAction = { kind: 'multi', name: 'Multiattack', text: '', steps: [{ of: ['Maul'], times: 2 }] };

/** A caster of the spell, a friend of it by its side, and a foe thirty feet off that one's other side. */
function room(edition: RulesEdition, foe: Partial<Creature> = {}, over: Parameters<typeof battleOf>[1] = {}): Battle {
  return battleOf(
    [
      ['a', casterOf({ [SPELL]: 2 }, { hp: 40 }), 3, 10],
      ['b', dummy({ hp: 60, actions: [blow(), FIST] }), 5, 10],
      ['foe', dummy({ hp: 90, actions: [blow(), FIST], ...foe }), 8, 10],
    ],
    { edition, ...over }
  );
}

/** Has the caster cast the spell one way on somebody, the saves against it coming up as told. */
function cast(battle: Battle, way: 'enlarge' | 'reduce', who: string, ...faces: number[]): Beat[] {
  return castBy(battle, 'a', way, who, ...faces);
}

/** Has one who knows the spell cast it one way on somebody. */
function castBy(battle: Battle, by: string, way: 'enlarge' | 'reduce', who: string, ...faces: number[]): Beat[] {
  const caster = fighterIn(battle, by);
  caster.spent = freshTurn();
  const use = usesOf(battle, caster, 'action').find((one) => one.cast?.spell.id === SPELL && one.cast.way === way);
  if (!use) throw new Error(`no ${way}`);
  return perform(battle, caster, use, { targets: [who] }, rolls(...faces.map((face) => [face, 20] as const)));
}

/** Ends the spell, with all that comes of it. */
function end(battle: Battle): Beat[] {
  return [...stopHolding(battle, fighterIn(battle, 'a')), ...settleStanding(battle, rolls())];
}

const sizeOf = ({ creature, span }: Fighter): [string, number] => [creature.size, span];
const AGAINST = { name: '', by: undefined };
const oddsOf = (battle: Battle, who: Fighter) => [
  saveOddsOf(battle, who, 'str', AGAINST).mode,
  checkOddsOf(battle, who, { ability: 'str' }).mode,
  saveOddsOf(battle, who, 'dex', AGAINST).mode,
];

describe('a creature made larger by the spell', () => {
  it.each(BOOKS)('is a size larger with no save where it is willing, and the better with strength (%s)', (edition) => {
    const battle = room(edition);
    const b = fighterIn(battle, 'b');
    const beats = cast(battle, 'enlarge', 'b');
    expect(beats.some(({ is }) => is === 'save')).toBe(false);
    expect(beats).toContainEqual({ is: 'grow', who: 'b', span: 2 });
    expect([sizeOf(b), oddsOf(battle, b)]).toEqual([
      ['large', 2],
      ['advantage', 'advantage', 'plain'],
    ]);
    expect(end(battle)).toContainEqual({ is: 'grow', who: 'b', span: 1 });
    expect([sizeOf(b), oddsOf(battle, b)]).toEqual([
      ['medium', 1],
      ['plain', 'plain', 'plain'],
    ]);
  });

  it.each(BOOKS)('deals a d4 more with its weapons, two where a hit is critical (%s)', (edition) => {
    const battle = room(edition);
    const [b, foe] = [fighterIn(battle, 'b'), fighterIn(battle, 'foe')];
    cast(battle, 'enlarge', 'b');
    foe.at = b.at + 2;
    expect(dealtTo(strike(battle, b, blow(), foe, rolls([15, 20], [5, 8], [3, 4])), 'foe')).toEqual({ bludgeoning: 8 });
    const telling = strike(battle, b, blow(), foe, rolls([20, 20], [5, 8], [5, 8], [3, 4], [2, 4]));
    expect(dealtTo(telling, 'foe')).toEqual({ bludgeoning: 15 });
  });

  it('strikes harder with its bare hands by the newer rules alone', () => {
    const dealt = BOOKS.map((edition) => {
      const battle = room(edition);
      const [b, foe] = [fighterIn(battle, 'b'), fighterIn(battle, 'foe')];
      cast(battle, 'enlarge', 'b');
      foe.at = b.at + 2;
      return dealtTo(strike(battle, b, FIST, foe, rolls([15, 20], [5, 8], [3, 4])), 'foe').bludgeoning;
    });
    expect(dealt).toEqual([5, 8]);
  });

  it('stays as large as it was where there is no space for more, and has the rest of it for all that', () => {
    const ground = openGround(COLS, COLS);
    ground.cells.fill(GROUND.solid);
    for (const col of [3, 4, 5, 6, 7, 8]) ground.cells[cell(col, 10)] = 0;
    const battle = room('5.1', {}, { ground });
    const [b, foe] = [fighterIn(battle, 'b'), fighterIn(battle, 'foe')];
    expect(cast(battle, 'enlarge', 'b').some(({ is }) => is === 'grow')).toBe(false);
    expect([sizeOf(b), oddsOf(battle, b)[0]]).toEqual([['medium', 1], 'advantage']);
    foe.at = b.at + 1;
    const own = b.creature.actions![0] as AttackAction;
    expect(own.hit).toEqual(blow().hit);
    expect(dealtTo(strike(battle, b, own, foe, rolls([15, 20], [5, 8], [3, 4])), 'foe')).toEqual({ bludgeoning: 8 });
  });
});

describe('a creature made smaller by the spell', () => {
  it.each(BOOKS)('is a size smaller where it fails its save, and the worse with strength (%s)', (edition) => {
    const battle = room(edition);
    const foe = fighterIn(battle, 'foe');
    const beats = cast(battle, 'reduce', 'foe', 2);
    expect(beats).toContainEqual(expect.objectContaining({ is: 'save', who: 'foe', ability: 'con', made: false }));
    expect(beats).toContainEqual({ is: 'grow', who: 'foe', span: 1, size: 'small' });
    expect([sizeOf(foe), oddsOf(battle, foe)]).toEqual([
      ['small', 1],
      ['disadvantage', 'disadvantage', 'plain'],
    ]);
    expect(end(battle)).toContainEqual({ is: 'grow', who: 'foe', span: 1, size: 'medium' });
    expect(sizeOf(foe)).toEqual(['medium', 1]);
  });

  it.each(['enlarge', 'reduce'] as const)('is as it was where it makes its save (%s)', (way) => {
    const battle = room('5.2.1');
    const foe = fighterIn(battle, 'foe');
    cast(battle, way, 'foe', 19);
    expect([sizeOf(foe), foe.effects]).toEqual([['medium', 1], []]);
  });

  it('is no smaller than Tiny, and no larger than Gargantuan', () => {
    for (const [size, way] of [
      ['tiny', 'reduce'],
      ['gargantuan', 'enlarge'],
    ] as const) {
      const battle = room('5.2.1', { size });
      cast(battle, way, 'foe', 2);
      const { creature, effects } = fighterIn(battle, 'foe');
      expect([creature.size, effects.map(({ boon }) => boon?.grows)]).toEqual([
        size,
        [way === 'enlarge' ? 'larger' : 'smaller'],
      ]);
    }
  });

  it('deals a d4 less with its weapons, once for a critical hit too, and never less than 1', () => {
    const battle = room('5.2.1');
    const [b, foe] = [fighterIn(battle, 'b'), fighterIn(battle, 'foe')];
    cast(battle, 'reduce', 'foe', 2);
    b.at = foe.at - 1;
    const struck = (...faces: [number, number][]) => dealtTo(strike(battle, foe, blow(), b, rolls(...faces)), 'b');
    expect(struck([15, 20], [6, 8], [4, 4])).toEqual({ bludgeoning: 2 });
    expect(struck([20, 20], [6, 8], [6, 8], [4, 4])).toEqual({ bludgeoning: 8 });
    expect(struck([15, 20], [2, 8], [4, 4])).toEqual({ bludgeoning: 1 });
    const mixed = blow({
      hit: {
        damage: [
          { dice: '1d8', type: 'bludgeoning' },
          { dice: '1d6', type: 'fire' },
        ],
      },
    });
    const both = strike(battle, foe, mixed, b, rolls([15, 20], [1, 8], [5, 6], [3, 4]));
    expect(dealtTo(both, 'b')).toEqual({ bludgeoning: 0, fire: 3 });
  });

  it('deals as much as ever with what is no weapon of its', () => {
    const battle = room('5.1');
    const foe = fighterIn(battle, 'foe');
    cast(battle, 'reduce', 'foe', 2);
    const struck = { far: false, spell: false, mode: 'plain' } as const;
    const lessOf = (action: AttackAction) => ridersOf(battle, foe, undefined, action, struck).less;
    expect([lessOf(blow()), lessOf(FIST), lessOf(blow({ spell: true }))]).toEqual(['1d4', undefined, undefined]);
  });

  it('is counted on to deal the less for it', () => {
    const battle = room('5.2.1');
    const [b, foe] = [fighterIn(battle, 'b'), fighterIn(battle, 'foe')];
    const averages = () => {
      const riders = ridersOf(battle, foe, b, blow(), { far: false, spell: false, mode: 'plain' });
      return averageHarm(battle, withRiders(blow().hit!, riders), foe, b, {});
    };
    expect(averages()).toBe(4.5);
    cast(battle, 'reduce', 'foe', 2);
    expect(averages()).toBe(2);
  });
});

describe('a creature as large as it was again', () => {
  const LARGE = { size: 'large' } as const;
  /** A foe that is Large, made Medium for now in a room with some of its cells walled off. */
  function made(edition: RulesEdition, open?: readonly [number, number][]): { battle: Battle; foe: Fighter } {
    const ground = openGround(COLS, COLS);
    const battle = room(edition, LARGE, { ground });
    const foe = fighterIn(battle, 'foe');
    cast(battle, 'reduce', 'foe', 2);
    expect(sizeOf(foe)).toEqual(['medium', 1]);
    if (open) {
      const cells = ground.cells.slice().fill(GROUND.solid);
      for (const [col, row] of open) cells[cell(col, row)] = 0;
      battle.ground = { ...battle.ground, cells };
    }
    return { battle, foe };
  }

  it('is where it was with the space free there, and to a side of that where somebody is in it', () => {
    const { battle, foe } = made('5.2.1');
    expect(end(battle).some(({ is }) => is === 'walk')).toBe(false);
    expect([sizeOf(foe), foe.at]).toEqual([['large', 2], cell(8, 10)]);
    const beside = made('5.2.1');
    fighterIn(beside.battle, 'b').at = cell(9, 10);
    expect(end(beside.battle)).toContainEqual(
      expect.objectContaining({ is: 'walk', who: 'foe', way: [cell(8, 10), cell(7, 10)], feet: 0 })
    );
    expect([beside.foe.at, beside.foe.outgrew]).toEqual([cell(7, 10), undefined]);
  });

  it('lies where it is with no life left in it, whoever stands there', () => {
    const { battle, foe } = made('5.2.1');
    fighterIn(battle, 'b').at = cell(9, 10);
    foe.dead = true;
    end(battle);
    expect([sizeOf(foe), foe.at]).toEqual([['large', 2], cell(8, 10)]);
  });

  it('has all the room it takes up rather than draw itself in, where there is some to a side', () => {
    const { battle, foe } = made('5.2.1');
    const cells = battle.ground.cells.slice();
    for (const row of [10, 11]) cells[cell(9, row)] = GROUND.solid;
    battle.ground = { ...battle.ground, cells };
    end(battle);
    expect([foe.at, isSqueezed(battle, foe)]).toEqual([cell(7, 10), false]);
  });

  it('draws itself in where it is between walls, whatever room there is further off', () => {
    const { battle, foe } = made('5.1', [
      [6, 10],
      [7, 10],
      [8, 10],
      [9, 10],
      [10, 10],
      [11, 10],
      [12, 10],
      [11, 11],
      [12, 11],
    ]);
    end(battle);
    expect([sizeOf(foe), isSqueezed(battle, foe)]).toEqual([['large', 2], true]);
    expect(footprintOf(battle.ground.grid, foe)).toContain(cell(8, 10));
  });

  it('comes to the nearest space with room for it where there is none about it at all', () => {
    const { battle, foe } = made('5.1', [
      [7, 10],
      [8, 10],
      [9, 10],
      [10, 10],
      [11, 10],
      [10, 11],
      [11, 11],
    ]);
    fighterIn(battle, 'b').at = cell(7, 10);
    fighterIn(battle, 'a').at = cell(9, 10);
    end(battle);
    expect([sizeOf(foe), foe.at]).toEqual([['large', 2], cell(10, 10)]);
  });

  it.each(['a', 'b'])('comes to such a space too as it is made larger with no room for more, by %s', (by) => {
    const { battle, foe } = made('5.1', [
      [7, 10],
      [8, 10],
      [9, 10],
      [10, 10],
      [11, 10],
      [10, 11],
      [11, 11],
    ]);
    fighterIn(battle, 'b').at = cell(7, 10);
    fighterIn(battle, 'a').at = cell(9, 10);
    fighterIn(battle, 'b').creature = casterOf({ [SPELL]: 2 }, { hp: 60 });
    castBy(battle, by, 'enlarge', 'foe', 2);
    settleStanding(battle, rolls());
    expect([sizeOf(foe), foe.at]).toEqual([['large', 2], cell(10, 10)]);
  });
});

describe('the spell that makes one larger or smaller', () => {
  it('has the last of it alone be on whoever it is cast on twice', () => {
    const battle = room('5.2.1');
    const b = fighterIn(battle, 'b');
    cast(battle, 'enlarge', 'b');
    cast(battle, 'reduce', 'b');
    expect([sizeOf(b), b.effects.length, oddsOf(battle, b)[0]]).toEqual([['small', 1], 1, 'disadvantage']);
    end(battle);
    expect(sizeOf(b)).toEqual(['medium', 1]);
  });

  it('does nothing by the older rules to a golem, whose form nothing alters', () => {
    const sizes = BOOKS.map((edition) => {
      const battle = room(edition, rulesShelf(edition).monster('clay-golem'));
      cast(battle, 'reduce', 'foe', 1, 1);
      return fighterIn(battle, 'foe').creature.size;
    });
    expect(sizes).toEqual(['large', 'medium']);
  });

  it('tells what is as large as whoever strikes with it from what is not', () => {
    const table: [string, AttackAction, boolean, boolean][] = [
      ['a claw', blow({ name: 'Claw' }), true, true],
      ['a chilling touch', blow({ name: 'Touch', hit: CHILL }), true, true],
      ['a bow', blow({ name: 'Longbow', to: 'ranged', weapon: true, hit: CHILL }), true, true],
      ['a rock', blow({ name: 'Rock', to: 'ranged' }), true, true],
      ['a hand', FIST, false, true],
      ['a spell', blow({ to: 'melee', spell: true }), false, false],
      ['a ray', blow({ to: 'ranged', hit: CHILL }), false, false],
    ];
    expect(table.map(([what, action]) => [what, ...BOOKS.map((edition) => isSizedBlow(edition, action))])).toEqual(
      table.map(([what, , older, newer]) => [what, older, newer])
    );
  });

  it.each(BOOKS)('may be laid by hand on anybody in sight either way, a foe alone rolling (%s)', (edition) => {
    const battle = room(edition);
    const a = fighterIn(battle, 'a');
    const uses = handUsesOf(battle, a).filter(({ key }) => key.includes(`/${SPELL}/`));
    expect(uses.map(({ way, asks }) => [way, asks])).toEqual([
      ['enlarge', 'anyone'],
      ['reduce', 'anyone'],
    ]);
    const reach = { ...handReach(battle, a), cells: [] };
    const seen = prospectsOf(battle, a, uses[1].key, reach).map(({ who, chance }) => [who, (chance ?? 1) < 1]);
    expect(Object.fromEntries(seen)).toMatchObject({ a: false, b: false, foe: true });
  });

  it('is cast of one’s own accord on a friend that strikes often, and on a foe that does', () => {
    const actions: CreatureAction[] = [TWICE, blow()];
    const choice = (battle: Battle, by = 'a') => {
      const caster = fighterIn(battle, by);
      const plan = bestPlan(battle, caster, 'action', 0, temperOf(caster));
      return [plan?.use.cast?.way, plan?.aim.targets];
    };
    const battle = room('5.2.1', { actions: [] });
    fighterIn(battle, 'b').creature = dummy({ hp: 60, actions });
    expect(choice(battle)).toEqual(['enlarge', ['b']]);
    const alone = room('5.2.1', { actions });
    alone.fighters = alone.fighters.filter(({ id }) => id !== 'b');
    fighterIn(alone, 'a').creature.actions = fighterIn(alone, 'a').creature.actions?.filter(
      ({ kind }) => kind === 'spells'
    );
    expect(choice(alone)).toEqual(['reduce', ['foe']]);
    fighterIn(alone, 'foe').creature = dummy({ hp: 90, actions: [] });
    expect(choice(alone)).toEqual([undefined, undefined]);
    const learned = room('5.2.1', { actions: [] });
    fighterIn(learned, 'b').creature = casterOf({ [SPELL]: 2 }, { hp: 60 });
    fighterIn(learned, 'a').creature = fighterIn(alone, 'a').creature;
    expect(choice(learned)).toEqual([undefined, undefined]);
    for (const id of ['a', 'b']) fighterIn(learned, id).creature = dummy({ hp: 60, actions: [] });
    fighterIn(learned, 'foe').creature = fighterIn(alone, 'a').creature;
    learned.turn = 'foe';
    expect(choice(learned, 'foe')).toEqual([undefined, undefined]);
    fighterIn(learned, 'b').creature = dummy({ hp: 60, actions });
    expect(choice(learned, 'foe')).toEqual(['reduce', ['b']]);
  });
});
