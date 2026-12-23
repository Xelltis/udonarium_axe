import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { castsOf } from '@axe/domain/rules5e/blows';
import type { ChoiceMade, ClassPicks } from '@axe/domain/rules5e/class-choices';
import { ABILITIES, type Ability, modifierOf, proficiencyOf, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { choicesFor, heroOf } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rulesShelf } from '@axe/testing/rules5e-fights';

const SEED = 'k2x9';
const TAKEN: ClassPicks = {
  'grows@4': 'magic-initiate',
  'initiate-list@4': 'wizard',
  'initiate-by@4': 'cha',
  'initiate-cantrip@4.1': 'fire-bolt',
  'initiate-cantrip@4.2': 'ray-of-frost',
  'initiate-spell@4': 'magic-missile',
};

const asked = (role: AdventurerRole, level: number, picks: ClassPicks, edition: RulesEdition = '5.2.1') =>
  choicesFor(role, level, edition, picks, SEED);
const find = (choices: readonly ChoiceMade[], id: string): ChoiceMade | undefined =>
  choices.find((one) => one.id === id);
const spellsOf = (role: AdventurerRole, level: number, picks: ClassPicks) =>
  heroOf(role, level, '5.2.1', picks, SEED).actions!.flatMap((one) => (one.kind === 'spells' ? one.spells : []));

function castsIn(role: AdventurerRole, level: number, picks: ClassPicks) {
  const me = heroOf(role, level, '5.2.1', picks, SEED);
  const battle = battleOf([
    ['me', me, 5, 5],
    ['foe', dummy(), 9, 5],
  ]);
  battle.spellOf = rulesShelf('5.2.1').spellOf;
  return { battle, me: fighterIn(battle, 'me') };
}

describe('one who took a feat for some magic', () => {
  it('has two cantrips and a spell of the first level of one list, of which its player chooses all', () => {
    const choices = asked('fighter', 4, TAKEN);
    expect(find(choices, 'initiate-list@4')!.of).toEqual(['cleric', 'druid', 'wizard']);
    expect(find(choices, 'initiate-by@4')!.of).toEqual(['int', 'wis', 'cha']);
    const { spellOf } = rulesShelf('5.2.1');
    for (const [id, level] of [
      ['initiate-cantrip@4.1', 0],
      ['initiate-spell@4', 1],
    ] as const) {
      const { of } = find(choices, id)!;
      expect(of.length).toBeGreaterThan(5);
      expect(of.every((one) => spellOf(one)!.level === level && spellOf(one)!.classes!.includes('wizard'))).toBe(true);
    }
    const known = spellsOf('fighter', 4, TAKEN).map(({ spell }) => spell);
    expect(known).toEqual(expect.arrayContaining(['fire-bolt', 'ray-of-frost', 'magic-missile']));
  });

  it('casts them by the ability it chose, whatever its calling casts by', () => {
    const { battle, me } = castsIn('wizard', 4, { ...TAKEN, 'initiate-list@4': 'cleric' });
    const by = (ability: Ability) => 8 + proficiencyOf(4) + modifierOf(me.creature.scores[ABILITIES.indexOf(ability)]);
    const picks = { ...TAKEN, 'initiate-list@4': 'cleric', 'initiate-cantrip@4.1': 'sacred-flame' };
    const own = castsIn('wizard', 4, picks);
    const dcOf = (spell: string) =>
      castsOf(own.battle, own.me, 'action').find(({ cast }) => cast?.spell.id === spell)!.cast!.dc;
    expect(by('cha')).not.toBe(by('int'));
    expect(dcOf('sacred-flame')).toBe(by('cha'));
    expect(castsOf(battle, me, 'action').length).toBeGreaterThan(0);
  });

  it('casts the spell once for nothing between long rests', () => {
    const { battle, me } = castsIn('fighter', 4, TAKEN);
    const casts = () => castsOf(battle, me, 'action').filter(({ cast }) => cast?.spell.id === 'magic-missile');
    expect(casts()).toHaveLength(1);
    const [{ cast }] = casts();
    expect(cast!.slot ?? cast!.level).toBe(1);
  });

  it('may have one of them make way for another of its list as it gains a level, and has it from there on', () => {
    const swap = { ...TAKEN, 'initiate-out@4~5': 'fire-bolt', 'initiate-in@4~5': 'light' };
    const [out, come] = ['initiate-out@4~5', 'initiate-in@4~5'].map((id) => find(asked('fighter', 6, swap), id)!);
    expect(out.of).toEqual(['keep', 'fire-bolt', 'ray-of-frost', 'magic-missile']);
    expect([out.isTrade, come.isTrade, out.from]).toEqual([true, true, 5]);
    expect(come.of).not.toContain('ray-of-frost');
    expect(come.of).not.toContain('magic-missile');
    const at = (level: number) => spellsOf('fighter', level, swap).map(({ spell }) => spell);
    expect(at(4)).toContain('fire-bolt');
    expect(at(6)).toContain('light');
    expect(at(6)).not.toContain('fire-bolt');
    expect(find(asked('fighter', 6, TAKEN), 'initiate-in@4~5')).toBeUndefined();
  });

  it('has a spell of the first level make way for another of that level alone', () => {
    const swap = { ...TAKEN, 'initiate-out@4~5': 'magic-missile', 'initiate-in@4~5': 'sleep' };
    const { spellOf } = rulesShelf('5.2.1');
    const { of, value } = find(asked('fighter', 6, swap), 'initiate-in@4~5')!;
    expect(value).toBe('sleep');
    expect(new Set(of.map((one) => spellOf(one)!.level))).toEqual(new Set([1]));
  });

  it('has cantrips of its own calling for those of a list of that calling, and of no other', () => {
    const cantrip = (list: string, spell: string) =>
      spellsOf('druid', 4, { ...TAKEN, 'initiate-list@4': list, 'initiate-cantrip@4.1': spell }).find(
        (one) => one.spell === spell && one.by === 'cha'
      );
    expect(cantrip('druid', 'shillelagh')).toMatchObject({ of: 'druid' });
    expect(cantrip('cleric', 'sacred-flame')).toBeDefined();
    expect(cantrip('cleric', 'sacred-flame')!.of).toBeUndefined();
  });

  it('has to take another list for the same feat again', () => {
    const picks = { ...TAKEN, 'grows@6': 'magic-initiate' };
    expect(find(asked('fighter', 6, picks), 'initiate-list@6')!.of).toEqual(['cleric', 'druid']);
  });
});

describe('the cantrip an elf has by its people', () => {
  it('is one of a wizard, cast by intelligence whatever its calling casts by', () => {
    const [choice] = asked('ranger', 1, {}, '5.1').filter(({ id }) => id === 'people-cantrip');
    const { spellOf } = rulesShelf('5.1');
    expect(choice.of.every((one) => spellOf(one)!.level === 0 && spellOf(one)!.classes!.includes('wizard'))).toBe(true);
    const elf = heroOf('ranger', 5, '5.1', { 'people-cantrip': 'fire-bolt' }, SEED);
    const known = elf.actions!.flatMap((one) => (one.kind === 'spells' ? one.spells : []));
    expect(known.find(({ spell }) => spell === 'fire-bolt')?.by).toBe('int');
  });
});
