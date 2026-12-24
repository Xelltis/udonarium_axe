import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { quarryOfWay } from '@axe/domain/rules5e/finding';
import type { FloorThing } from '@axe/domain/rules5e/floor-facts';
import { restLong } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Snare } from '@axe/domain/rules5e/snares';
import { type Asked, askingOf, type Learnt, LONGEST_QUESTION, mayAsk } from '@axe/domain/rules5e/telling';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 30;
const cell = (col: number, row: number): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const CHEST: FloorThing = { id: 'c', kind: 'treasureChest', cells: [cell(20, 5)], riches: true };

/** One with a spell in the corner of a wide hall, a foe at the far end of it, and gold enough for anything. */
function hall(
  spell: string,
  {
    edition = '5.2.1',
    foe = {},
    things = [],
    snares = [],
    natural = false,
  }: {
    edition?: RulesEdition;
    foe?: Partial<Creature>;
    things?: readonly FloorThing[];
    snares?: Snare[];
    natural?: boolean;
  } = {}
): { battle: Battle; me: Fighter } {
  const battle = battleOf(
    [
      ['me', casterOf({ [spell]: 5 }, { hp: 60 }), 1, 1],
      ['pal', dummy(), 2, 1],
      ['foe', dummy(foe), 28, 18],
    ],
    { edition, ground: openGround(COLS, 20) }
  );
  battle.floor = { things: () => things, doors: new Set(), natural, isKnown: () => true };
  battle.snares = snares;
  return { battle, me: fighterIn(battle, 'me') };
}

const learntIn = (beats: readonly Beat[]): Learnt[] =>
  beats.flatMap((one) => (one.is === 'learns' ? [one.learnt] : []));

function ask(
  { battle, me }: { battle: Battle; me: Fighter },
  spell: string,
  {
    at,
    target,
    asked,
    way,
    draw = rolls(),
  }: { at?: number; target?: string; asked?: Partial<Asked>; way?: string; draw?: () => number } = {}
): Learnt[] {
  me.used = Object.fromEntries(Object.entries(me.used).filter(([name]) => !name.startsWith('slot:')));
  const { key } = asideUsesOf(battle, me).find((use) => use.name === spell && use.way === way && !use.ritual)!;
  const order = {
    key,
    ...(at === undefined ? {} : { at }),
    ...(target ? { targets: [target] } : {}),
    ...(asked ? { asked: { of: [], words: [], ...asked } } : {}),
  };
  return learntIn(doAside(battle, me, order, draw)!);
}

describe('spells that tell their caster something', () => {
  it.each(BOOKS)(
    'tells what danger the traps in sight are, not where, and none the party knows of, by %s',
    (edition) => {
      const snares: Snare[] = [
        { id: '1', kind: 'pit', cells: [cell(5, 1)], tier: 0 },
        { id: '2', kind: 'pit', cells: [cell(6, 1)], tier: 0 },
        { id: '3', kind: 'net', cells: [cell(7, 1)], tier: 0, known: true },
        { id: '4', kind: 'keg', cells: [], from: cell(8, 1), tier: 0 },
        { id: '5', kind: 'darts', cells: [cell(28, 1)], tier: 0 },
        { id: '6', kind: 'roof', cells: [cell(1, 5)], tier: 0 },
      ];
      const asked = hall('find-traps', { edition, snares });
      for (let col = 0; col < COLS; col++) asked.battle.ground.cells[cell(col, 3)] = GROUND.solid | GROUND.opaque;
      expect(ask(asked, 'find-traps')).toEqual([{ is: 'traps', kinds: ['pit'] }]);
      asked.battle.snares = [];
      expect(ask(asked, 'find-traps')).toEqual([{ is: 'traps', kinds: [] }]);
    }
  );

  it.each(BOOKS)(
    'tells of what a spell laid for whoever comes there as well, none it knows of itself, by %s',
    (edition) => {
      const asked = hall('find-traps', { edition });
      const laid = (spell: string, col: number, over: Partial<StandingSpell> = {}): StandingSpell => ({
        spell,
        from: 'foe',
        level: 3,
        dc: 13,
        bonus: 5,
        plus: 3,
        turns: 100,
        centre: cell(col, 1),
        cells: [cell(col, 1)],
        ...over,
      });
      asked.battle.standing = [
        laid('glyph-of-warding', 5, { glyph: { within: 0 } }),
        laid('alarm', 6),
        laid('symbol', 28, { glyph: { within: 0 } }),
        laid('web', 8),
      ];
      expect(ask(asked, 'find-traps')).toEqual([{ is: 'traps', kinds: [], spells: ['glyph-of-warding', 'alarm'] }]);
      asked.battle.standing = [laid('alarm', 6, { from: 'me' })];
      expect(ask(asked, 'find-traps')).toEqual([{ is: 'traps', kinds: [] }]);
    }
  );

  it.each(BOOKS)('reads whether going to a place bodes well or ill, by %s', (edition) => {
    const asked = hall('augury', { edition, things: [CHEST, { ...CHEST, id: 'd', cells: [cell(22, 18)] }] });
    const omens = [cell(20, 4), cell(29, 13), cell(25, 18), cell(2, 10)].map((at) => {
      asked.me.used = {};
      return ask(asked, 'augury', { at })[0];
    });
    expect(omens).toEqual(['weal', 'woe', 'both', 'neither'].map((omen) => ({ is: 'omen', omen })));
  });

  it('is asked again before a long rest at odds of a random answer by the older book, and of none by the newer', () => {
    const answers = BOOKS.map((edition) => {
      const asked = hall('augury', { edition, things: [CHEST] });
      const at = cell(20, 4);
      const once = ask(asked, 'augury', { at });
      const luckily = ask(asked, 'augury', { at, draw: rolls([26, 100]) });
      const twice = ask(asked, 'augury', { at, draw: rolls([50, 100], [2, 4]) });
      restLong(asked.me, edition);
      return [once, luckily, twice, ask(asked, 'augury', { at, draw: rolls([1, 100]) })].map(([one]) => one);
    });
    const [weal, woe, silence] = [
      { is: 'omen', omen: 'weal' },
      { is: 'omen', omen: 'woe' },
      { is: 'nothing', why: 'silence' },
    ];
    expect(answers).toEqual([
      [weal, weal, woe, weal],
      [weal, weal, silence, weal],
    ]);
  });

  it.each(BOOKS)('answers a god’s one question, for the incense of an offering, by %s', (edition) => {
    const asked = hall('divination', { edition, things: [{ id: 'stairs', kind: 'stairs', cells: [cell(1, 15)] }] });
    asked.battle.goods = { 'material/fine-incense': 10_000 };
    expect(ask(asked, 'divination', { asked: { of: ['stairs'] } })).toEqual([
      { is: 'where', of: 'stairs', way: 'south' },
    ]);
    expect(asked.battle.goods?.['material/fine-incense']).toBe(9_975);
    asked.me.used = {};
    expect(ask(asked, 'divination', { asked: { of: ['lever'] } })).toEqual([{ is: 'none', of: 'lever' }]);
    asked.me.used = {};
    const words = 'Who built this place?';
    expect(ask(asked, 'divination', { asked: { words: [words] } })).toEqual([{ is: 'asked', words }]);
  });

  it('has a question in words be answered at random in turn, and tells so', () => {
    const asked = hall('divination', { edition: '5.1' });
    const words = ['Who built this place?'];
    ask(asked, 'divination', { asked: { words } });
    expect(ask(asked, 'divination', { asked: { words }, draw: rolls([25, 100]) })).toEqual([
      { is: 'asked', words: words[0], astray: true },
    ]);
  });

  it.each(BOOKS)('answers yes or no to the three questions its caster picks, by %s', (edition) => {
    const asked = hall('commune', { edition, things: [CHEST] });
    const words = ['Is the king a liar?'];
    expect(ask(asked, 'commune', { asked: { of: ['riches', 'traps'], words } })).toEqual([
      { is: 'whether', of: 'riches', any: true },
      { is: 'whether', of: 'traps', any: false },
      { is: 'asked', words: words[0] },
    ]);
  });

  it('may be asked something, as much as it answers, nothing twice, and in words where it takes those', () => {
    const { battle } = hall('commune');
    const [god, land] = ['commune', 'commune-with-nature'].map((id) => askingOf(battle.spellOf(id)!)!);
    const said = 'Is it far?';
    const may = (of: readonly string[], words: readonly string[] = [], by = god): boolean =>
      mayAsk(by, { of, words } as Asked);
    expect([may(['foes', 'traps'], [said]), may(['foes']), may([], [said])]).toEqual([true, true, true]);
    expect([may([]), may(['foes', 'traps'], [said, said]), may(['foes', 'foes'])]).toEqual([false, false, false]);
    expect([may(['portals']), may([], [' ']), may([], ['x'.repeat(LONGEST_QUESTION + 1)])]).toEqual([
      false,
      false,
      false,
    ]);
    expect([may(['portals'], [], land), may([], [said], land)]).toEqual([true, false]);
  });

  it.each(BOOKS)('answers nothing to one whose mind breaks as it calls to another plane, by %s', (edition) => {
    const failed = hall('contact-other-plane', { edition });
    expect(ask(failed, 'contact-other-plane', { draw: rolls([1, 20]) })).toEqual([]);
    expect(failed.me.hp).toBeLessThan(60);
    const heard = hall('contact-other-plane', { edition });
    expect(ask(heard, 'contact-other-plane', { draw: rolls([20, 20]) })).toHaveLength(5);
  });

  it.each(BOOKS)('knows the land about only where nature made it, by %s', (edition) => {
    const asked = { of: ['water', 'mighty', 'commonBeast'] } as const;
    const foe = { type: 'fiend', cr: 12 } as const;
    expect(ask(hall('commune-with-nature', { edition, foe }), 'commune-with-nature', { asked })).toEqual([
      { is: 'nothing', why: 'built' },
    ]);
    const cave = hall('commune-with-nature', { edition, foe, natural: true });
    cave.battle.ground = { ...cave.battle.ground, waters: new Map([[cell(1, 6), 3]]) };
    expect(ask(cave, 'commune-with-nature', { asked })).toEqual([
      { is: 'where', of: 'water', way: 'south' },
      { is: 'where', of: 'mighty', way: 'southEast' },
      { is: 'none', of: 'commonBeast' },
    ]);
  });

  it('knows which beasts there are the most of about, and leaves what no floor tells to whoever runs it', () => {
    const rat = { id: 'rat', type: 'beast' } as const;
    const cave = hall('commune-with-nature', { foe: rat, natural: true });
    const pack = battleOf([
      ['bat', dummy({ id: 'bat', type: 'beast' }), 10, 1],
      ['rats', dummy(rat), 12, 1],
    ]).fighters;
    cave.battle.fighters.push(...pack.map((one) => ({ ...one, side: 'foes' as const })));
    const asked = { of: ['commonBeast', 'commonPlant', 'settlements'] } as const;
    expect(ask(cave, 'commune-with-nature', { asked })).toEqual([
      { is: 'common', of: 'commonBeast', creature: 'rat' },
      { is: 'asked', of: 'commonPlant' },
      { is: 'asked', of: 'settlements' },
    ]);
  });

  it.each(BOOKS)(
    'tells the way to the nearest beast of the kind asked after, or that there is none, by %s',
    (edition) => {
      const asked = hall('locate-animals-or-plants', { edition, foe: { id: 'wolf', type: 'beast' } });
      const seek = (way: string): Learnt[] => ask(asked, 'locate-animals-or-plants', { way });
      expect(seek('seek-kind@wolf')).toEqual([{ is: 'where', of: { kind: 'wolf' }, way: 'southEast', feet: 135 }]);
      expect(seek('seek-kind@rat')).toEqual([{ is: 'none', of: { kind: 'rat' } }]);
    }
  );

  it.each(BOOKS)(
    'tells the way to a great tree, and asks after beasts and plants of the book alone, by %s',
    (edition) => {
      const asked = hall('locate-animals-or-plants', { edition });
      asked.battle.ground.trees = [{ at: cell(8, 1), span: 1 }];
      expect(ask(asked, 'locate-animals-or-plants', { way: 'seek-tree' })).toEqual([
        { is: 'where', of: 'tree', way: 'east', feet: 35 },
      ]);
      const kinds = asideUsesOf(asked.battle, asked.me).flatMap(({ name, way, ritual }) =>
        name === 'locate-animals-or-plants' && way && !ritual ? [quarryOfWay(way)] : []
      );
      const all = asked.battle.bestiary!.all.filter(({ type }) => type === 'beast' || type === 'plant');
      expect(kinds).toEqual(['tree', ...new Set(all.map(({ id }) => id))].map((one, n) => (n ? { kind: one } : one)));
    }
  );

  it('knows the lore of a legend about, and of nobody else', () => {
    expect(ask(hall('legend-lore'), 'legend-lore')).toEqual([{ is: 'nothing', why: 'legend' }]);
    const foe: Partial<Creature> = {
      type: 'undead',
      legendary: dummy().actions,
      vulnerable: ['radiant'],
      immune: ['poison', 'nonmagical'],
    };
    expect(ask(hall('legend-lore', { foe }), 'legend-lore')).toEqual([
      { is: 'legend', type: 'undead', weak: ['radiant'], proof: ['poison'] },
    ]);
  });

  it('makes out the spells on one touched', () => {
    const asked = hall('identify');
    fighterIn(asked.battle, 'pal').effects.push({ name: 'bless', from: 'me' }, { name: 'prone', from: 'foe' });
    expect(ask(asked, 'identify', { target: 'pal' })).toEqual([{ is: 'spells', on: 'pal', spells: ['bless'] }]);
  });
});
