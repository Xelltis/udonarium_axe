import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { cursedBy } from '@axe/domain/rules5e/curing';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { itemOfWay, ON_CREATURE } from '@axe/domain/rules5e/identifying';
import { gearOn } from '@axe/domain/rules5e/item-charges';
import { curseOf } from '@axe/domain/rules5e/magic-items';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { cursedThingsBeside, cursedThingsOn, looseCurse } from '@axe/domain/rules5e/uncursing';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const SPELL = 'remove-curse';
const RING = 'ring-of-protection';
const CLOAK = 'cloak-of-protection';

/** Has somebody wear some things, and nothing else. */
function wear(one: Fighter, gear: string[]): void {
  one.creature = { ...one.creature, gear };
}

/** One who ends curses, and a friend beside it whom two cursed things have hold of, who wears a third that is not. */
function party(edition: RulesEdition): { battle: Battle; me: Fighter; pal: Fighter } {
  const battle = battleOf(
    [
      ['me', casterOf({ [SPELL]: 3, 'greater-restoration': 5 }), 5, 5],
      ['pal', dummy(), 6, 5],
      ['far', dummy(), 12, 12],
      ['foe', dummy(), 5, 6],
    ],
    { edition }
  );
  battle.purse = 1000;
  const pal = fighterIn(battle, 'pal');
  wear(pal, [RING, curseOf(RING), CLOAK, curseOf(CLOAK), 'brooch-of-shielding']);
  for (const id of ['far', 'foe']) wear(fighterIn(battle, id), [curseOf('amulet-of-health')]);
  return { battle, me: fighterIn(battle, 'me'), pal };
}

const waysOf = (battle: Battle, me: Fighter) =>
  handUsesOf(battle, me).filter(({ name, slot }) => name === SPELL && slot === 3);

describe('a curse something has hold of somebody by', () => {
  it.each(BOOKS)(
    'is ended on a creature with all the rest of its curses, every attunement broken, by %s',
    (edition) => {
      const { battle, me, pal } = party(edition);
      expect(cursedThingsOn(pal)).toEqual([RING, CLOAK]);
      const [use] = waysOf(battle, me);
      const beats = doByHand(battle, me, { key: use.key, targets: ['pal'] }, rolls());
      expect(beats).toEqual(
        expect.arrayContaining([
          { is: 'uncursed', who: 'pal', name: RING },
          { is: 'uncursed', who: 'pal', name: CLOAK },
        ])
      );
      expect(battle.gearCame).toEqual([
        { who: 'pal', id: RING, as: 'uncursed' },
        { who: 'pal', id: CLOAK, as: 'uncursed' },
      ]);
      expect([cursedThingsOn(pal), gearOn(pal)]).toEqual([[], ['brooch-of-shielding']]);
    }
  );

  it.each(BOOKS)('is ended on one thing by touching that, on somebody of its own within reach, by %s', (edition) => {
    const { battle, me, pal } = party(edition);
    expect(cursedThingsBeside(battle, me)).toEqual([RING, CLOAK]);
    const ways = waysOf(battle, me);
    expect(ways.map(({ way }) => (way ? (itemOfWay(way) ?? way) : way))).toEqual([ON_CREATURE, RING, CLOAK]);
    const beats = doByHand(battle, me, { key: ways[2].key }, rolls());
    expect(beats).toContainEqual({ is: 'uncursed', who: 'pal', name: CLOAK });
    expect(cursedThingsOn(pal)).toEqual([RING]);
  });

  it('is ended the same with no fight on', () => {
    const { battle, me, pal } = party('5.1');
    const use = asideUsesOf(battle, me).find(({ name, way }) => name === SPELL && way && itemOfWay(way) === RING)!;
    doAside(battle, me, { key: use.key }, rolls());
    expect(cursedThingsOn(pal)).toEqual([CLOAK]);
  });

  it('is one of those a spell that ends but one thing has its caster choose of', () => {
    const { battle, me, pal } = party('5.2.1');
    const use = handUsesOf(battle, me).find(({ name, way }) => name === 'greater-restoration' && way === 'curse')!;
    const beats = doByHand(battle, me, { key: use.key, targets: ['pal'] }, rolls())!;
    expect(cursedThingsOn(pal).length).toBe(1);
    expect(beats.filter(({ is }) => is === 'uncursed')).toHaveLength(1);
  });

  it('is none of what has hold of nobody, nor of what ends no curse', () => {
    const { battle, me, pal } = party('5.2.1');
    expect(looseCurse(battle, pal, 'brooch-of-shielding')).toEqual([]);
    expect(looseCurse(battle, me, RING)).toEqual([]);
    expect(cursedBy({ id: 'x', lifts: ['curse'], laidBy: ['undead'] } as never, pal)).toEqual([]);
    expect(cursedBy({ id: 'x', lifts: ['charm'] } as never, pal)).toEqual([]);
    wear(pal, ['brooch-of-shielding']);
    expect(waysOf(battle, me).map(({ way }) => way)).toEqual([undefined]);
  });
});
