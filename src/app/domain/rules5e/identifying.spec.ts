import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { isTouching, itemOfWay, ON_CREATURE } from '@axe/domain/rules5e/identifying';
import { asUnknown } from '@axe/domain/rules5e/item-names';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Learnt } from '@axe/domain/rules5e/telling';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const SPELL = 'identify';
const WAND = 'wand-of-magic-missiles';
const RING = 'ring-of-protection';

/** One who knows the spell, with something in the pouch, a friend beside it that wears something and one farther off. */
function party(edition: RulesEdition, pouch: Record<string, number> = {}, worn: readonly string[] = []): Battle {
  const battle = battleOf(
    [
      ['me', casterOf({ [SPELL]: 5 }), 1, 1],
      ['pal', withGear(dummy(), worn, edition), 2, 1],
      ['far', withGear(dummy(), ['cloak-of-protection'], edition), 6, 6],
      ['foe', withGear(dummy(), ['brooch-of-shielding'], edition), 1, 2],
    ],
    { edition, pouch }
  );
  return battle;
}

const waysOf = (battle: Battle, me: Fighter) =>
  asideUsesOf(battle, me).filter(({ name, ritual }) => name === SPELL && !ritual);

function cast(battle: Battle, way: string | undefined, at?: string): Learnt[] {
  const me = fighterIn(battle, 'me');
  me.used = {};
  const { key } = waysOf(battle, me).find((use) => use.way === way)!;
  const beats = doAside(battle, me, { key, ...(at ? { targets: [at] } : {}) }, rolls())!;
  return beats.flatMap((beat) => (beat.is === 'learns' ? [beat.learnt] : []));
}

describe('a thing magic told what it is by a spell', () => {
  it.each(BOOKS)(
    'is one the party carries, or somebody of it within reach wears, or it is a creature, by %s',
    (edition) => {
      const battle = party(edition, { [WAND]: 1, rations: 3 }, [RING]);
      const ways = waysOf(battle, fighterIn(battle, 'me')).map(({ way }) => way!);
      expect(ways.map((way) => itemOfWay(way) ?? way)).toEqual([ON_CREATURE, RING, WAND]);
      expect(ways.every(isTouching)).toBe(true);
      expect([isTouching('seek-tree'), itemOfWay(ON_CREATURE)]).toEqual([false, undefined]);
    }
  );

  it.each(BOOKS)('is known by its own name from then on, by %s', (edition) => {
    const veiled = asUnknown(WAND);
    const battle = party(edition, { [veiled]: 1 });
    expect(cast(battle, `touch@${veiled}`)).toEqual([
      { is: 'item', item: WAND, stores: [{ name: expect.any(String), left: 7, most: 7 }], spells: [] },
    ]);
    expect(battle.gearCame).toEqual([{ who: 'me', id: veiled, as: 'known' }]);
  });

  it('is one somebody beside has on without knowing it as well, which does nothing to them till then', () => {
    const battle = party('5.2.1');
    const veiled = asUnknown(RING);
    battle.idleGear = { pal: [veiled], far: [asUnknown(WAND)] };
    const ways = waysOf(battle, fighterIn(battle, 'me')).map(({ way }) => way!);
    expect(ways).toEqual([ON_CREATURE, `touch@${veiled}`]);
    expect(cast(battle, `touch@${veiled}`)).toEqual([{ is: 'item', item: RING, stores: [], spells: [] }]);
    expect(battle.gearCame).toEqual([{ who: 'me', id: veiled, as: 'known' }]);
  });

  it('tells what is left in it, of one in the pouch and of one that is worn', () => {
    const [store] = (cast(party('5.2.1', { [WAND]: 1 }), `touch@${WAND}`)[0] as Extract<Learnt, { is: 'item' }>).stores;
    const kept = party('5.2.1', { [WAND]: 1 });
    kept.pouchKept = { [WAND]: [{ [store.name]: { used: 3 } }] };
    expect(cast(kept, `touch@${WAND}`)).toMatchObject([{ stores: [{ left: 4, most: 7 }] }]);
    const worn = party('5.2.1', {}, [WAND]);
    fighterIn(worn, 'pal').used[store.name] = 5;
    expect(cast(worn, `touch@${WAND}`)).toMatchObject([{ stores: [{ left: 2, most: 7 }] }]);
    expect(worn.gearCame).toBeUndefined();
  });

  it.each([
    ['one that is magic', ['weapon-1/Club'], 'weapon-1/Club'],
    ['a plain one', [], 'Club'],
  ])('tells the spells that fill a weapon it is cast on, %s', (_, worn, item) => {
    const battle = party('5.2.1', {}, worn);
    const pal = fighterIn(battle, 'pal');
    pal.effects.push(
      { name: 'shillelagh', from: 'pal', boon: { arms: { weapon: 'Club' } } },
      { name: 'magic-weapon', from: 'pal', boon: { arms: { weapon: 'Spear' } } }
    );
    expect(waysOf(battle, fighterIn(battle, 'me')).map(({ way }) => way)).toEqual([
      ON_CREATURE,
      `touch@${item}`,
      'touch@Spear',
    ]);
    expect(cast(battle, `touch@${item}`)).toEqual([{ is: 'item', item, stores: [], spells: ['shillelagh'] }]);
  });

  it.each(BOOKS)('is not told of where the spell is cast on a creature, whose spells are, by %s', (edition) => {
    const battle = party(edition, {}, [RING]);
    fighterIn(battle, 'pal').effects.push({ name: 'bless', from: 'me', boon: { ac: 1 } });
    expect(cast(battle, ON_CREATURE, 'pal')).toEqual([{ is: 'spells', on: 'pal', spells: ['bless'] }]);
  });
});
