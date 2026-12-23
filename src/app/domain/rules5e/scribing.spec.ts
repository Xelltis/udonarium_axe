import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { asideUsesOf } from '@axe/domain/rules5e/casting-aside';
import { spellsAfresh } from '@axe/domain/rules5e/choosing-afresh';
import { restLong } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { copyingOf, copyInto, withScribed } from '@axe/domain/rules5e/scribing';
import { heroOf, warlockWith } from '@axe/testing/rules5e-adventurers';
import { battleOf, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const booksOf = ({ actions = [] }: Creature): string[] =>
  actions.flatMap((one) => (one.kind === 'spells' ? [...(one.inscribes?.holds ?? [])] : []));

/** Somebody with a scroll of each of some spells and gold among the party, and no fight on. */
function reading(creature: Creature, edition: RulesEdition, spells: readonly string[], purse = 1000) {
  const battle = battleOf([['me', creature, 5, 5]], { edition });
  battle.spellOf = rulesShelf(edition).spellOf;
  battle.pouch = Object.fromEntries(spells.map((spell) => [`spell-scroll/${spell}`, 1]));
  battle.purse = purse;
  return { battle, me: fighterIn(battle, 'me') };
}

const readyOf = ({ actions = [] }: Creature): string[] =>
  actions.flatMap((one) => (one.kind === 'spells' ? one.spells.map(({ spell }) => spell) : []));

/** The spells of a level on the list of wizards that somebody has neither in its book nor at hand. */
const unknown = (creature: Creature, edition: RulesEdition, level: number, school?: string): string[] =>
  rulesShelf(edition)
    .spells.filter(
      (one) =>
        one.level === level &&
        one.classes?.includes('wizard') &&
        ![...booksOf(creature), ...readyOf(creature)].includes(one.id) &&
        (school === undefined || one.school === school)
    )
    .map(({ id }) => id);
const copied = (battle: Battle, me: Fighter): string[] => copyingOf(battle, me).map(({ spell }) => spell);

describe('a spell copied off a scroll', () => {
  const wizard = (edition: RulesEdition = '5.2.1', level = 5): Creature => heroOf('wizard', level, edition, {}, 'k2x9');

  it('is one of its own list that a wizard has slots for and has not in its book', () => {
    const me = wizard();
    const [low] = unknown(me, '5.2.1', 1);
    const [high] = unknown(me, '5.2.1', 4);
    const one = reading(me, '5.2.1', [low, high, 'cure-wounds', booksOf(me)[0]]);
    expect(copied(one.battle, one.me)).toEqual([low]);
    one.me.dead = true;
    expect(copied(one.battle, one.me)).toEqual([]);
  });

  it('takes two hours and fifty pieces of gold a level, which the party has to have', () => {
    const me = wizard();
    const [second] = unknown(me, '5.2.1', 2);
    const rich = reading(me, '5.2.1', [second], 100);
    expect(copyingOf(rich.battle, rich.me)).toMatchObject([{ spell: second, seconds: 14_400, cost: 100, dc: 12 }]);
    const poor = reading(me, '5.2.1', [second], 99);
    expect(copyingOf(poor.battle, poor.me)).toEqual([]);
  });

  it('takes half of either for an evocation by the older rules', () => {
    const me = wizard('5.1');
    const [bolt] = unknown(me, '5.1', 1, 'evocation');
    const [other] = unknown(me, '5.1', 1).filter((id) => rulesShelf('5.1').spellOf(id)!.school !== 'evocation');
    const { battle, me: who } = reading(me, '5.1', [bolt, other]);
    expect(copyingOf(battle, who).map(({ seconds, cost }) => [seconds, cost])).toEqual([
      [3600, 25],
      [7200, 50],
    ]);
  });

  it('is in the book to be readied where the check comes off, and the scroll and the gold are gone', () => {
    const [spell] = unknown(wizard(), '5.2.1', 1);
    const { battle, me } = reading(wizard(), '5.2.1', [spell]);
    const beats = copyInto(battle, me, spell, rolls([20, 20]));
    expect(beats).toMatchObject([
      { is: 'save', ability: 'int', dc: 11, made: true, check: true },
      { is: 'scribes', who: 'me', spell, made: true },
    ]);
    expect([battle.pouch![`spell-scroll/${spell}`], battle.purse, me.scribed]).toEqual([0, 950, [spell]]);
    expect(copyingOf(battle, me)).toEqual([]);
    restLong(me, '5.2.1');
    const prepares = spellsAfresh(battle, me).find(({ by }) => by === 'prepares')!;
    expect(prepares.comeFor(prepares.gone[0])).toContain(spell);
  });

  it('is lost with the scroll where the check does not', () => {
    const [spell] = unknown(wizard(), '5.2.1', 2);
    const { battle, me } = reading(wizard(), '5.2.1', [spell]);
    expect(copyInto(battle, me, spell, rolls([1, 20])).at(-1)).toMatchObject({ is: 'scribes', made: false });
    expect([battle.pouch![`spell-scroll/${spell}`], battle.purse, me.scribed]).toEqual([0, 900, undefined]);
    expect(copyInto(battle, me, spell, rolls([20, 20]))).toEqual([]);
  });

  it('is a ritual of any list for a warlock with a book of secrets, of up to half its level, to be cast as one', () => {
    const { spells } = rulesShelf('5.1');
    const me = warlockWith('Book of Ancient Secrets', 5, '5.1');
    const rituals = (level: number): string[] =>
      spells.filter((one) => one.level === level && one.ritual && !booksOf(me).includes(one.id)).map(({ id }) => id);
    const [third] = rituals(3);
    const [first] = rituals(1);
    const { battle, me: who } = reading(me, '5.1', [third, first, 'magic-missile']);
    expect(copied(battle, who)).toEqual([third, first]);
    copyInto(battle, who, first, rolls([20, 20]));
    expect(asideUsesOf(battle, who).find(({ name }) => name === first)).toMatchObject({ ritual: true });
  });

  it('is written into nothing by one with no book, and stays once in one that has it', () => {
    const { spellOf } = rulesShelf('5.2.1');
    const cleric = heroOf('cleric', 5);
    expect(withScribed(cleric, ['alarm'], spellOf)).toBe(cleric);
    const me = wizard();
    const [has] = booksOf(me);
    expect(withScribed(me, [has], spellOf)).toBe(me);
    const { battle, me: who } = reading(cleric, '5.2.1', ['alarm']);
    expect(copyingOf(battle, who)).toEqual([]);
  });
});
