import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { castAhead, castsOf } from '@axe/domain/rules5e/blows';
import { grant } from '@axe/domain/rules5e/harm';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { BoonGiven, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { IMPROVISED } from '@axe/domain/rules5e/weapons';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

/** An adventurer of a calling at a level, with the spells it chose. */
function hero(role: AdventurerRole, level: number, edition: RulesEdition): Creature {
  return adventurerOf(role, level, edition, { spells: rulesShelf(edition).spells, seed: 'barred' });
}

/** One who casts the spells given and does nothing else. */
function casterOf(edition: RulesEdition, ...ids: string[]): Creature {
  const spells = ids.map((spell) => ({ spell, slot: rulesShelf(edition).spellOf(spell)!.level }));
  const slots = Object.fromEntries(Array.from({ length: 9 }, (_, at) => [at + 1, 4]));
  return dummy({ actions: [{ kind: 'spells', name: 'Spellcasting', text: '', dc: 13, bonus: 5, spells, slots }] });
}

/** Lays on a fighter what keeps it from something, as failing the save against a spell would. */
function bar(battle: Battle, fighter: Fighter, boon: BoonGiven): void {
  grant(battle, fighter, { ...boon, until: 'cured' }, { name: 'feeblemind', by: 'foe' }, rolls());
}

/** What a fighter can do one way, each by the spell it casts or by the name of what it does. */
function doings(battle: Battle, fighter: Fighter, as: 'action' | 'bonus'): string[] {
  return usesOf(battle, fighter, as).map((use) => use.cast?.spell.id ?? use.action.name);
}

/** A fight of the adventurers given, in the edition given, with a foe far off and a pouch of things for the party. */
function party(edition: RulesEdition, ...heroes: [id: string, creature: Creature][]): Battle {
  return battleOf(
    [...heroes.map(([id, creature], at) => [id, creature, 2 + at, 2] as const), ['foe', dummy({ hp: 200 }), 15, 2]],
    { edition, pouch: { 'potion-of-healing': 1, 'bead-of-force': 1 } }
  );
}

/** What anybody may do in the place of a blow, with nothing in hand. */
const BARE = ['Unarmed Strike', 'Grapple', 'Shove (Push)', 'Shove (Prone)'];

const ITEMS = ['potion-of-healing', 'bead-of-force', 'wand-of-paralysis'];
const CHANNELLED = ['Turn Undead', 'Divine Spark (Healing)', 'Divine Spark (Harm)', 'Preserve Life'];

describe('what keeps a fighter from something it does', () => {
  it.each(['5.1', '5.2.1'] as const)(
    'keeps one who casts no spells from each, however cast, but not from what is no spell, %s',
    (edition) => {
      const battle = party(
        edition,
        ['me', hero('druid', 5, edition)],
        ['mage', casterOf(edition, 'fire-bolt', 'shield')]
      );
      const [me, mage] = ['me', 'mage'].map((id) => fighterIn(battle, id));
      const isSpell = (id: string): boolean => {
        const spell = rulesShelf(edition).spellOf(id);
        return spell !== undefined && !spell.notSpell;
      };
      const before = [...doings(battle, me, 'action'), ...doings(battle, me, 'bonus')];
      expect([before.filter(isSpell).length > 0, before.some((id) => id.startsWith('wild-shape'))]).toEqual([
        true,
        true,
      ]);
      expect(castsOf(battle, mage, 'reaction').map((use) => use.cast?.spell.id)).toContain('shield');
      bar(battle, me, { noSpells: true });
      bar(battle, mage, { noSpells: true });
      expect([...doings(battle, me, 'action'), ...doings(battle, me, 'bonus')]).toEqual(
        before.filter((id) => !isSpell(id))
      );
      expect(castsOf(battle, mage, 'reaction')).toEqual([]);
    }
  );

  it('keeps one who activates no magic item, by the older book, from what it takes out of the pouch or holds', () => {
    const cleric = withGear(hero('cleric', 5, '5.1'), ['wand-of-paralysis'], '5.1');
    const battle = party('5.1', ['me', cleric]);
    const me = fighterIn(battle, 'me');
    const before = doings(battle, me, 'action');
    expect(ITEMS.every((id) => before.includes(id))).toBe(true);
    bar(battle, me, { noSpells: true });
    expect(ITEMS.every((id) => doings(battle, me, 'action').includes(id))).toBe(true);
    me.effects = [];
    bar(battle, me, { noMagic: 'items' });
    expect(doings(battle, me, 'action')).toEqual(before.filter((id) => !ITEMS.includes(id)));
  });

  it('keeps one who takes no Magic action, by the newer book, from what it does with its action alone', () => {
    const cleric = withGear(hero('cleric', 5, '5.2.1'), ['wand-of-paralysis'], '5.2.1');
    const battle = party('5.2.1', ['me', cleric]);
    const me = fighterIn(battle, 'me');
    const [action, bonus] = [doings(battle, me, 'action'), doings(battle, me, 'bonus')];
    expect([...ITEMS.slice(1), ...CHANNELLED].every((id) => action.includes(id))).toBe(true);
    expect(bonus).toContain('potion-of-healing');
    bar(battle, me, { noMagic: 'actions' });
    expect(doings(battle, me, 'action')).toEqual(
      usesOf(battle, { ...me, effects: [] }, 'action')
        .filter((use) => !use.cast && !use.action.pouch && !use.action.magic && use.action.name !== ITEMS[2])
        .map((use) => use.action.name)
    );
    expect(doings(battle, me, 'action')).toEqual(['Warhammer', ...BARE, IMPROVISED]);
    expect(doings(battle, me, 'bonus')).toEqual(bonus);
  });

  it.each([
    ['5.1', true],
    ['5.2.1', false],
  ] as const)('has the action Action Surge gives be a Magic action only by the older book, %s', (edition, magic) => {
    const battle = party(edition, ['me', hero('fighter', 5, edition)]);
    const me = fighterIn(battle, 'me');
    me.spent = { ...me.spent, action: true };
    const surge = usesOf(battle, me, 'bonus').find((use) => use.action.kind === 'surge')!;
    perform(battle, me, surge, {}, rolls());
    expect([doings(battle, me, 'action').includes('bead-of-force'), doings(battle, me, 'action').length > 0]).toEqual([
      magic,
      true,
    ]);
  });

  it.each([
    ['5.1', 'items', false, false],
    ['5.2.1', 'actions', false, true],
  ] as const)(
    'has a sun blade made brighter or put away as what activates it, %s',
    (edition, noMagic, resizes, toggles) => {
      const battle = battleOf([['a', withGear(hero('fighter', 5, edition), ['sun-blade/Longsword'], edition), 2, 2]], {
        edition,
      });
      const a = fighterIn(battle, 'a');
      castAhead(battle, a, rolls());
      battle.turn = 'a';
      const blade = (as: 'action' | 'bonus') => usesOf(battle, a, as).some((use) => use.cast?.spell.id === 'sun-blade');
      expect([blade('action'), blade('bonus')]).toEqual([true, true]);
      bar(battle, a, { noMagic });
      expect([blade('action'), blade('bonus')]).toEqual([resizes, toggles]);
    }
  );

  it.each(['5.1', '5.2.1'] as const)(
    'keeps one who casts no spells from reading a scroll, but not from what a thing out of the pouch does as a spell would, %s',
    (edition) => {
      const battle = battleOf(
        [
          ['me', hero('wizard', 5, edition), 2, 2],
          ['foe', dummy({ hp: 200 }), 15, 2],
        ],
        { edition, pouch: { 'spell-scroll/fireball': 1, 'necklace-of-fireballs': 1 } }
      );
      const me = fighterIn(battle, 'me');
      const named = (): string[] => usesOf(battle, me, 'action').map((use) => use.action.name);
      expect(named()).toEqual(expect.arrayContaining(['spell-scroll/fireball', 'necklace-of-fireballs']));
      bar(battle, me, { noSpells: true });
      expect([named().includes('spell-scroll/fireball'), named().includes('necklace-of-fireballs')]).toEqual([
        false,
        true,
      ]);
    }
  );

  it.each(['5.1', '5.2.1'] as const)(
    'keeps one who casts nothing with words from what takes them, a scroll read too, but not from what a wand casts, %s',
    (edition) => {
      const wizard = withGear(hero('wizard', 5, edition), ['wand-of-magic-missiles'], edition);
      const pouch = { 'spell-scroll/fireball': 1, 'spell-scroll/hypnotic-pattern': 1 };
      const battle = battleOf(
        [
          ['me', wizard, 2, 2],
          ['foe', dummy({ hp: 200 }), 10, 2],
        ],
        { edition, pouch }
      );
      const me = fighterIn(battle, 'me');
      const cast = (): Set<string> =>
        new Set(
          usesOf(battle, me, 'action').flatMap((use) => (use.cast ? [`${use.action.name}: ${use.cast.spell.id}`] : []))
        );
      const kept = ['wand-of-magic-missiles: magic-missile', 'spell-scroll/hypnotic-pattern: hypnotic-pattern'];
      const lost = [...cast()].filter((one) => !kept.includes(one));
      expect(cast()).toEqual(new Set([...kept, ...lost]));
      expect(lost).toContain('spell-scroll/fireball: fireball');
      bar(battle, me, { noSpells: 'verbal' });
      const still = lost.filter((one) => rulesShelf(edition).spellOf(one.split(': ')[1])?.wordless);
      expect(cast()).toEqual(new Set([...kept, ...still]));
    }
  );

  it.each([
    ['5.1', { noSpells: true, noMagic: 'items' }, ['moonbeam']],
    ['5.2.1', { noSpells: true, noMagic: 'actions' }, []],
  ] as const)(
    'leaves one who casts no spells what a spell it keeps up does again, but for a Magic action by the newer book, %s',
    (edition, boon, moved) => {
      const battle = battleOf(
        [
          ['me', casterOf(edition, 'moonbeam', 'spiritual-weapon'), 2, 2],
          ['foe', dummy({ hp: 200 }), 15, 2],
        ],
        { edition }
      );
      const me = fighterIn(battle, 'me');
      const kept = { from: 'me', level: 2, dc: 13, bonus: 5, plus: 0, turns: 9, round: 0 };
      battle.standing.push(
        { ...kept, spell: 'moonbeam', centre: 20 * 8 + 8 },
        { ...kept, spell: 'spiritual-weapon', at: 20 * 2 + 3 }
      );
      const again = (as: 'action' | 'bonus'): string[] =>
        usesOf(battle, me, as).flatMap((use) => (use.standing ? [use.standing.spell] : []));
      expect([again('action'), again('bonus')]).toEqual([['moonbeam'], ['spiritual-weapon']]);
      bar(battle, me, boon);
      expect([again('action'), again('bonus')]).toEqual([moved, ['spiritual-weapon']]);
    }
  );

  it.each([
    ['paladin', 9, 'Abjure Foes'],
    ['druid', 3, "Land's Aid"],
    ['ranger', 10, 'Tireless'],
  ] as const)(
    'keeps one who takes no Magic action from what a %s of level %i does as one, by the newer book',
    (role, level, name) => {
      const battle = party('5.2.1', ['me', hero(role, level, '5.2.1')]);
      const me = fighterIn(battle, 'me');
      expect(doings(battle, me, 'action')).toContain(name);
      bar(battle, me, { noMagic: 'actions' });
      expect(doings(battle, me, 'action')).not.toContain(name);
    }
  );
});
