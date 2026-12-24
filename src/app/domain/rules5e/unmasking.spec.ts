import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { magicItemOf, potionOf, withGear } from '@axe/domain/rules5e/magic-items';
import type { Creature, CreatureAction, RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const HARDY = { hp: 200 };

/** Something that deals damage with neither a blow nor a spell. */
const BREATH: CreatureAction = {
  kind: 'save',
  name: 'Breath',
  text: '',
  save: 'dex',
  dc: 30,
  range: 30,
  fail: { damage: [{ dice: '2d6', type: 'fire' }] },
};

/** A fight of one, by what it is, with a friend beside it and a foe on the other side of it. */
function fightOf(edition: RulesEdition, creature: Creature): { battle: Battle; me: Fighter } {
  const battle = battleOf(
    [
      ['me', creature, 5, 5],
      ['friend', dummy(HARDY), 4, 5],
      ['foe', dummy(HARDY), 6, 5],
    ],
    { edition }
  );
  const me = fighterIn(battle, 'me');
  me.maxHp = me.hp = 200;
  for (const one of battle.fighters) one.stirred = one.reacted = true;
  return { battle, me };
}

/** Has somebody do something of a name at somebody, a spell with something of it otherwise where that is told. */
function does(battle: Battle, me: Fighter, name: string, target = 'foe', over: Partial<Spell> = {}): Beat[] {
  me.spent = freshTurn();
  me.used = {};
  const use = (['action', 'bonus'] as const)
    .flatMap((as) => usesOf(battle, me, as))
    .find(({ action, cast }) => cast?.spell.id === name || action.name === name);
  if (!use) throw new Error(`no ${name}`);
  const cast = use.cast && { ...use.cast, spell: { ...use.cast.spell, ...over } };
  return perform(battle, me, { ...use, cast }, { targets: [target] }, rolls([15, 20]));
}

/** What a spell of the books lays on whom it is cast on. */
const givenBy = (edition: RulesEdition, spell: string) => rulesShelf(edition).spellOf(spell)!.gives;

/** What is left of being unseen and warded by spells on a caster that does one thing, by an edition. */
function leftAfter(
  edition: RulesEdition,
  name: string,
  target = 'foe',
  { foe = {}, over }: { foe?: Partial<Creature>; over?: Partial<Spell> } = {}
): string[] {
  const spells = { 'cure-wounds': 1, 'hold-person': 2, light: 0 };
  const caster = casterOf(spells, HARDY);
  const { battle, me } = fightOf(edition, { ...caster, actions: [...(caster.actions ?? []), BREATH] });
  Object.assign(fighterIn(battle, 'foe').creature, foe);
  for (const spell of ['invisibility', 'sanctuary']) {
    me.effects.push({ name: spell, from: 'friend', boon: givenBy(edition, spell) });
  }
  does(battle, me, name, target, over);
  return me.effects.map((one) => one.name).filter((one) => one === 'invisibility' || one === 'sanctuary');
}

describe('what lies on somebody only till it does something', () => {
  it.each(EDITIONS)('is over as it strikes, or casts a spell that affects a foe, by %s', (edition) => {
    expect(leftAfter(edition, 'Club')).toEqual([]);
    expect(leftAfter(edition, 'hold-person')).toEqual([]);
  });

  it('is over as it casts one that affects no foe, but for a sanctuary of the older rules', () => {
    expect(leftAfter('5.1', 'cure-wounds', 'friend')).toEqual(['sanctuary']);
    expect(leftAfter('5.2.1', 'cure-wounds', 'friend')).toEqual([]);
  });

  it('is over as it deals damage otherwise by the newer rules alone', () => {
    expect(leftAfter('5.1', 'Breath')).toEqual(['invisibility', 'sanctuary']);
    expect(leftAfter('5.2.1', 'Breath')).toEqual([]);
  });

  it('is not over as what it does deals no damage, to one that takes none of the kind', () => {
    expect(leftAfter('5.2.1', 'Breath', 'foe', { foe: { immune: ['fire'] } })).toEqual(['invisibility', 'sanctuary']);
  });

  it.each(EDITIONS)('is not over as it does to a foe what is no spell, nor attack, nor harm, by %s', (edition) => {
    const left = leftAfter(edition, 'hold-person', 'foe', { over: { notSpell: true } });
    expect(left).toEqual(['invisibility', 'sanctuary']);
  });

  it('is not over by the older rules for a sanctuary as a foe breaks off a spell cast on a friend', () => {
    const { battle, me } = fightOf('5.1', casterOf({ 'cure-wounds': 2 }, HARDY));
    const foe = fighterIn(battle, 'foe');
    foe.creature = casterOf({ counterspell: 3 }, HARDY);
    foe.reacted = false;
    me.effects.push({ name: 'sanctuary', from: 'friend', boon: givenBy('5.1', 'sanctuary') });
    const told = does(battle, me, 'cure-wounds', 'friend');
    expect(told).toContainEqual(expect.objectContaining({ is: 'use', who: 'foe', spell: 'counterspell' }));
    expect(me.effects.map((one) => one.name)).toEqual(['sanctuary']);
  });

  it('is over for a creature of the books as it does what the words of that say', () => {
    const unseenAfter = (edition: RulesEdition, id: string, unseen: string, name: string): boolean => {
      const { battle, me } = fightOf(edition, rulesShelf(edition).monster(id));
      does(battle, me, unseen, 'me');
      const isUnseen = (): boolean => me.effects.some(({ boon }) => boon?.conditions?.includes('invisible'));
      expect(isUnseen()).toBe(true);
      if (name === 'Consume Life') Object.assign(fighterIn(battle, 'foe'), { hp: 0, down: true });
      does(battle, me, name);
      return isUnseen();
    };
    expect(unseenAfter('5.1', 'quasit', 'Invisibility', 'Scare')).toBe(false);
    expect(unseenAfter('5.1', 'will-o-wisp', 'Invisibility', 'Consume Life')).toBe(false);
    expect(unseenAfter('5.2.1', 'will-o-wisp', 'Vanish', 'Consume Life')).toBe(false);
  });

  it('is over for one unseen by a potion or a ring as the words of that say', () => {
    const POTION = 'potion-of-invisibility';
    const gives = (edition: RulesEdition) => {
      const drunk = potionOf(magicItemOf(POTION)!, edition);
      return drunk.kind === 'gives' ? drunk.gives?.endsOnAct : undefined;
    };
    expect(gives('5.1')).toEqual(['attacks', 'casts']);
    expect(gives('5.2.1')).toEqual(['attacks', 'harms', 'casts']);
    const ringed = (edition: RulesEdition): string[] => {
      const { battle, me } = fightOf(edition, withGear(dummy(HARDY), ['ring-of-invisibility'], edition));
      does(battle, me, 'ring-of-invisibility', 'me');
      does(battle, me, 'Club');
      return me.effects.map(({ name }) => name);
    };
    expect(ringed('5.1')).toEqual([]);
    expect(ringed('5.2.1')).toEqual(['ring-of-invisibility']);
  });
});
