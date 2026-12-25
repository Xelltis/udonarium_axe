import { lineOfUse, lineOfWeapon } from '@axe/application/adventure/hand-about';
import type { HandTurn } from '@axe/application/adventure/hand-turn.service';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { RARITIES } from '@axe/domain/rules5e/gear-kit';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import { partOf } from '@axe/domain/rules5e/item-stores';
import { gearOf, magicItemOf, withGear } from '@axe/domain/rules5e/magic-items';
import { MAGIC_WEAPONS } from '@axe/domain/rules5e/magic-weapons';
import { type Creature, RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { blowOfItem, BY_POWER, itemOfBlow } from '@axe/domain/rules5e/weapons';
import { APP_LANGUAGES } from '@axe/testing/app-words';
import { fighterIn, rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { armedHero, dueling } from '@axe/testing/rules5e-weapons';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

const KINDS = ['longsword', 'mace', 'warhammer', 'dagger', 'javelin', 'longbow', 'greatclub', 'quarterstaff'] as const;
const LANGUAGES = APP_LANGUAGES;

/** A dwarf paladin of an edition who carries one of each. */
const PALADINS = Object.fromEntries(
  RULES_EDITIONS.map((edition) => [
    edition,
    armedHero(
      'paladin',
      edition,
      [...KINDS, 'scimitar' as const].map((of) => ({ of, count: 1 })),
      { level: 5, picks: { people: 'dwarf', past: 'criminal' } }
    ),
  ])
) as Readonly<Record<RulesEdition, Creature>>;

/** The turn of a dwarf paladin with one magic weapon more than those they carry, that weapon in hand. */
function turnWith(id: string, edition: RulesEdition, words: RulesWords): HandTurn {
  const { battle, me } = dueling(withGear(PALADINS[edition], [id], edition), edition);
  battle.turn = 'me';
  me.grip = [blowOfItem(id)];
  return { board: { words }, battle, current: { fighter: me }, uses: handUsesOf(battle, me) } as unknown as HandTurn;
}

/** One of every magic weapon there is in an edition, whichever weapon it is. */
function weaponsOf(edition: RulesEdition): string[] {
  const found = RARITIES.flatMap((rarity) => gearOf(rarity, edition, [PALADINS[edition]]));
  const byBase = new Map(found.map((id) => [magicItemOf(id)?.base ?? '', id]));
  return [...byBase].flatMap(([base, id]) => (Object.hasOwn(MAGIC_WEAPONS, base) ? [id] : []));
}

/** What a turn offers by the magic weapon in hand. */
const usesBy = (id: string, { uses }: HandTurn): HandTurn['uses'] =>
  uses.filter(({ name }) => itemOfBlow(name) === id || name.startsWith(id));

describe('the words for magic weapons', () => {
  it.each(LANGUAGES.flatMap((language) => RULES_EDITIONS.map((edition) => [language, edition] as const)))(
    'name in %s all that any of them does, and tell what, %s',
    (language, edition) => {
      const t = createSyncTranslate(language);
      const words = new RulesWords(t, language === 'ja' ? rulesNames() : null, rulesShelf(edition).spellOf);
      const ids = weaponsOf(edition);
      expect(ids.length).toBeGreaterThan(20);
      for (const id of ids) {
        const turn = turnWith(id, edition, words);
        const { fighter } = turn.current;
        const { actions = [], bonus = [], reactions = [], traits = [] } = fighter.creature;
        const named = [...actions, ...bonus, ...reactions, ...traits].map(({ name }) => name);
        const told = [
          ...named.map((name) => words.doing(name)),
          words.itemDoes(id),
          ...[...actions, ...bonus, ...reactions].map((one) => words.line(one)),
          ...usesBy(id, turn).flatMap((use) => [lineOfUse(turn, use), lineOfWeapon(turn, use)]),
        ];
        expect([id, told.filter((line) => /feature\.|\{\{|undefined|[a-z]\/[A-Z]/.test(line))]).toEqual([id, []]);
      }
    }
  );

  it('name each part of what one does, and a blow by its power as one', () => {
    const words = new RulesWords(createSyncTranslate('ja'), rulesNames(), rulesShelf('5.2.1').spellOf);
    const [bow, javelin] = ['energy-bow/Longbow', 'javelin-of-lightning/Javelin'];
    expect(
      [partOf(bow, 'ladder'), `${BY_POWER}${blowOfItem(bow)}`, `${BY_POWER}${blowOfItem(javelin)}`].map((name) => [
        words.doing(name),
        words.action(name),
      ])
    ).toEqual(
      ['光矢の弓（長弓）（矢の梯子）', '光矢の弓（長弓）（縛めの矢）', '稲妻の投げ槍（投げ槍）（稲妻）'].map((one) => [
        one,
        one,
      ])
    );
  });

  it('tell what a weapon does beside the numbers of a blow with it, but not of one that is only better', () => {
    const words = new RulesWords(createSyncTranslate('ja'), rulesNames(), rulesShelf('5.2.1').spellOf);
    const lineWith = (id: string): string => {
      const turn = turnWith(id, '5.2.1', words);
      return lineOfWeapon(
        turn,
        turn.uses.find(({ name }) => name === blowOfItem(id))!
      );
    };
    expect(lineWith('dagger-of-venom/Dagger')).toBe(words.itemDoes('dagger-of-venom/Dagger'));
    expect(lineWith('weapon-1/Longsword')).toBe('');
    const plain = turnWith('weapon-1/Longsword', '5.2.1', words);
    expect(plain.uses.map((use) => lineOfWeapon(plain, use)).join('')).toBe('');
  });

  it('tell of a bolt nobody rolls to hit with by who saves against it, and of what is brought near by how near', () => {
    const words = new RulesWords(createSyncTranslate('ja'), rulesNames(), rulesShelf('5.2.1').spellOf);
    const lineOf = (id: string, name: string): string => {
      const { battle, me } = dueling(withGear(PALADINS['5.2.1'], [id], '5.2.1'), '5.2.1');
      const { actions = [] } = fighterIn(battle, me.id).creature;
      return words.line(actions.find((one) => one.name === name)!);
    };
    const javelin = 'javelin-of-lightning/Javelin';
    expect(lineOf(javelin, `${BY_POWER}${blowOfItem(javelin)}`)).toBe(
      '射程120フィート、そこまでの直線にいる全員（狙った相手も）、難易度13の敏捷力セーヴ、失敗すると4d6電撃、成功で半分'
    );
    const bow = 'energy-bow/Longbow';
    expect(lineOf(bow, partOf(bow, 'transport'))).toContain('望む中型以下の者を、自分から10フィート以内');
    expect(lineOf(bow, partOf(bow, 'fetch'))).toContain('だれも持っていない物を、自分から10フィート以内');
  });
});
