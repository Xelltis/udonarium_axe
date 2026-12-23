import type { ClassPicks } from '@axe/domain/rules5e/class-choices';
import { dragonOf } from '@axe/domain/rules5e/origins/dragons';
import type { CreatureAction, RulesEdition, SaveAction, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { usesOf } from '@axe/domain/rules5e/uses';
import { choicesFor, facing, handDoes, heroOf, knowing } from '@axe/testing/rules5e-adventurers';
import { rolls } from '@axe/testing/rules5e-fights';

const DRAGONS = ['red', 'black', 'blue', 'brass', 'bronze', 'copper', 'gold', 'green', 'silver', 'white'];

/** The breaths a dragonborn of a level has, of the dragons it chose. */
function breathsOf(edition: RulesEdition, ancestry?: string, level = 5): SaveAction[] {
  const { actions = [] } = heroOf('paladin', level, edition, ancestry ? { 'draconic-ancestry': ancestry } : {});
  return actions.filter(
    (one: CreatureAction): one is SaveAction => one.kind === 'save' && one.name.startsWith('Breath Weapon')
  );
}

const optionsOf = (role: 'paladin' | 'sorcerer', level: number, edition: RulesEdition, id: string) =>
  choicesFor(role, level, edition).find((one) => one.id === id)?.of;

describe('the dragons somebody comes of', () => {
  it('are the red ones where nothing is chosen, or nothing there is', () => {
    expect(dragonOf({}, 'kin')).toEqual({ breathes: 'fire', save: 'dex', shape: 'cone' });
    expect(dragonOf({ kin: 'pink-dragon' }, 'kin')).toEqual(dragonOf({}, 'kin'));
    expect(dragonOf({ kin: 'copper-dragon' }, 'kin').breathes).toBe('acid');
  });
});

describe('a dragonborn', () => {
  it('chooses its dragons at the first level by either edition', () => {
    const all = DRAGONS.map((one) => `${one}-dragon`);
    expect(optionsOf('paladin', 1, '5.2.1', 'draconic-ancestry')).toEqual(all);
    expect(optionsOf('paladin', 1, '5.1', 'draconic-ancestry')).toEqual(all);
  });

  it('breathes what those do, and resists that alone', () => {
    const kinds = { red: 'fire', black: 'acid', blue: 'lightning', green: 'poison', white: 'cold' };
    for (const edition of ['5.1', '5.2.1'] as const)
      for (const [dragon, type] of Object.entries(kinds)) {
        const ancestry = `${dragon}-dragon`;
        const of = breathsOf(edition, ancestry).flatMap(({ fail }) => (fail?.damage ?? []).map((roll) => roll.type));
        expect(new Set(of), `${edition} ${dragon}`).toEqual(new Set([type]));
        expect(heroOf('paladin', 5, edition, { 'draconic-ancestry': ancestry }).resists).toEqual([type]);
      }
  });

  it('breathes in a cone or a line as its dragons do by the older rules, saved against as theirs is', () => {
    const told = DRAGONS.map((one) => {
      const [{ area, save }] = breathsOf('5.1', `${one}-dragon`);
      return `${area?.shape} ${area?.size}${area?.width ? `x${area.width}` : ''} ${save}`;
    });
    expect(told).toEqual([
      'cone 15 dex',
      'line 30x5 dex',
      'line 30x5 dex',
      'line 30x5 dex',
      'line 30x5 dex',
      'line 30x5 dex',
      'cone 15 dex',
      'cone 15 con',
      'cone 15 con',
      'cone 15 con',
    ]);
  });

  it('breathes in either at each use by the newer rules, saved against by dexterity whatever its dragons', () => {
    const breaths = breathsOf('5.2.1', 'silver-dragon');
    expect(breaths.map(({ area, save }) => [area?.shape, save])).toEqual([
      ['cone', 'dex'],
      ['line', 'dex'],
    ]);
  });
});

describe('a dragonborn by the newer rules', () => {
  const flies = (level: number): boolean =>
    heroOf('fighter', level, '5.2.1', { people: 'dragonborn' }).traits?.some(
      ({ name }) => name === 'Draconic Flight'
    ) ?? false;

  it('comes by its wings at the fifth level', () => {
    expect([4, 5].map(flies)).toEqual([false, true]);
  });

  it('breathes in place of one of its attacks alone once it attacks more than once with an action', () => {
    const breathes = (level: number) => {
      const { battle, me } = facing(heroOf('fighter', level, '5.2.1', { people: 'dragonborn' }), '5.2.1');
      const isBreath = ({ name }: { name: string }) => name.startsWith('Breath Weapon');
      const uses = usesOf(battle, me, 'action').map(({ action }) => action);
      const swaps = (me.creature.actions ?? []).flatMap((one) => (one.kind === 'multi' ? (one.swap?.of ?? []) : []));
      return [uses.some(isBreath), swaps.some((name) => isBreath({ name }))];
    };
    expect([breathes(4), breathes(5)]).toEqual([
      [true, false],
      [false, true],
    ]);
  });
});

describe('a sorcerer of the blood of dragons', () => {
  /** What a sorcerer of a level deals with a spell all its dice of which come up as they do by default. */
  function dealt(edition: RulesEdition, spell: string, picks: ClassPicks): number {
    const me = knowing(heroOf('sorcerer', 6, edition, picks), [{ spell }]);
    const { battle, me: caster, foe } = facing(me, edition, { saves: [-20, -20, -20, -20, -20, -20] });
    handDoes(battle, caster, spell, { targets: ['foe'] }, rolls());
    return 200 - foe.hp;
  }

  it('chooses its dragons at the first level by the older rules, and what it is close to at the sixth by the newer', () => {
    expect(optionsOf('sorcerer', 1, '5.1', 'dragon-ancestor')).toHaveLength(10);
    expect(optionsOf('sorcerer', 20, '5.2.1', 'dragon-ancestor')).toBeUndefined();
    expect(optionsOf('sorcerer', 5, '5.2.1', 'elemental-affinity')).toBeUndefined();
    const elements = ['fire', 'acid', 'cold', 'lightning', 'poison'];
    expect(optionsOf('sorcerer', 6, '5.2.1', 'elemental-affinity')).toEqual(elements);
    expect(optionsOf('sorcerer', 20, '5.1', 'elemental-affinity')).toBeUndefined();
  });

  it('deals more with spells of that kind alone', () => {
    const plus = Math.floor((heroOf('sorcerer', 6, '5.1').scores[5] - 10) / 2);
    const blue = { 'dragon-ancestor': 'blue-dragon' };
    const more = dealt('5.1', 'fire-bolt', {}) - dealt('5.1', 'fire-bolt', blue);
    expect(more).toBe(plus);
    const cold = { 'elemental-affinity': 'cold' };
    expect(dealt('5.2.1', 'fire-bolt', {}) - dealt('5.2.1', 'fire-bolt', cold)).toBe(plus);
  });

  it('resists it for good by the newer rules, and for an hour for a point by the older', () => {
    const resists = (level: number, picks: ClassPicks) => heroOf('sorcerer', level, '5.2.1', picks).resists;
    expect([resists(5, {}), resists(6, {}), resists(6, { 'elemental-affinity': 'acid' })]).toEqual([
      undefined,
      ['fire'],
      ['acid'],
    ]);
    const older = heroOf('sorcerer', 6, '5.1', { 'dragon-ancestor': 'silver-dragon' });
    expect(older.resists).toBeUndefined();
    expect(older.traits?.find(({ name }) => name === 'Elemental Affinity')).toMatchObject({
      deals: 'cold',
      onCast: { kind: 'cold', gives: { resists: ['cold'], until: 'hour' } },
    });
  });

  it('casts with the spells it knows whatever it comes of', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const cast = heroOf('sorcerer', 6, edition).actions?.find((one): one is SpellsAction => one.kind === 'spells');
      expect(cast?.spells.length).toBeGreaterThan(0);
    }
  });
});
