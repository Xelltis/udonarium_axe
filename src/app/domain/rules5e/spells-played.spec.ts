import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { doByHand, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import { hurt } from '@axe/domain/rules5e/harm';
import type { AttackAction, Creature, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.2.1', '5.1'];
const CLUB = 'action/blow/Club';
const SLING: AttackAction = {
  kind: 'attack',
  name: 'Sling',
  text: '',
  to: 'ranged',
  bonus: 4,
  range: [30, 120],
  hit: { damage: [{ dice: '1d4', type: 'bludgeoning' }] },
};

/** One who casts the spells given at their own levels, with slots of every level to cast them higher. */
function caster(edition: RulesEdition, ...ids: string[]): Creature {
  const spells: SpellsAction = {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: 'cha',
    dc: 13,
    bonus: 5,
    spells: ids.map((spell) => ({ spell, slot: rulesShelf(edition).spellOf(spell)!.level })),
    slots: Object.fromEntries(Array.from({ length: 9 }, (_, at) => [at + 1, 4])),
  };
  return dummy({ scores: [10, 10, 10, 10, 10, 16], actions: [...dummy().actions!, SLING, spells] });
}

/** A fight of one who casts beside a friend, against a foe next to it and another further off. */
function fight(edition: RulesEdition, ids: readonly string[], foe: Partial<Creature> = {}) {
  const battle = battleOf(
    [
      ['me', caster(edition, ...ids), 5, 5],
      ['foe', dummy({ hp: 200, ...foe }), 6, 5],
      ['foe2', dummy({ hp: 200, ...foe }), 7, 5],
      ['friend', dummy({ hp: 200 }), 4, 5],
    ],
    { edition }
  );
  const [me, enemy, other, friend] = ['me', 'foe', 'foe2', 'friend'].map((id) => fighterIn(battle, id));
  return { battle, me, foe: enemy, other, friend };
}

/** Casts a spell by hand, at a level and at those named, with the dice given and middling ones after them. */
function cast(
  battle: Battle,
  who: Fighter,
  spell: string,
  level: number,
  targets: string[] | number = [],
  ...faces: (readonly [number, number])[]
) {
  const { cast: as } = rulesShelf(battle.edition).spellOf(spell)!;
  who.spent = { feet: 0, dashed: 0, walks: 0 };
  const aim = typeof targets === 'number' ? { at: targets } : { targets };
  const beats = doByHand(battle, who, { key: `${as}/spell/${spell}/${level}`, ...aim }, rolls(...faces));
  if (!beats) throw new Error(`${spell} could not be cast`);
  return beats;
}

/** What a blow deals to the first foe, by the kinds of harm. */
function blow(battle: Battle, who: Fighter, key = CLUB): Record<string, number> {
  who.spent.action = false;
  return dealtTo(doByHand(battle, who, { key, targets: ['foe'] }, rolls([15, 20])) ?? [], 'foe');
}

/** Thirteen d6 that each come up 4, as the bead rolls from a slot one level over its own. */
const THIRTEEN_FOURS = Array.from({ length: 13 }, () => [4, 6] as const);

const conditionsOf = (who: Fighter): string[] =>
  who.effects.flatMap(({ condition, boon }) => [...(condition ? [condition] : []), ...(boon?.conditions ?? [])]).sort();

describe('the spells that add to a blow', () => {
  it.each(EDITIONS)('have one made larger strike harder with its weapon, %s', (edition) => {
    const { battle, me, foe, friend } = fight(edition, ['enlarge-reduce']);
    cast(battle, me, 'enlarge-reduce', 2, ['friend']);
    expect(me.holding).toBe('enlarge-reduce');
    battle.turn = 'friend';
    friend.at = foe.at - battle.ground.grid.cols;
    expect(blow(battle, friend)).toEqual({ bludgeoning: 9 });
    battle.turn = 'me';
    expect(blow(battle, me)).toEqual({ bludgeoning: 6 });
  });

  it('brand the next thing a weapon hits, near or far, by the older rules', () => {
    const { battle, me, foe } = fight('5.1', ['branding-smite']);
    cast(battle, me, 'branding-smite', 3);
    expect([me.spent.bonus, me.used]).toEqual([true, { 'slot:3': 1 }]);
    foe.at += 4;
    expect(blow(battle, me, 'action/blow/Sling')).toEqual({ bludgeoning: 3, radiant: 12 });
    expect(blow(battle, me, 'action/blow/Sling')).toEqual({ bludgeoning: 3 });
  });

  it.each([
    ['shining-smite', 2, { bludgeoning: 6, radiant: 8 }],
    ['searing-smite', 1, { bludgeoning: 6, fire: 4 }],
    ['searing-smite', 3, { bludgeoning: 6, fire: 12 }],
  ] as const)('have %s at level %i burn what a weapon hits from near, once', (spell, level, dealt) => {
    const { battle, me, foe } = fight('5.2.1', [spell]);
    cast(battle, me, spell, level);
    foe.at += 4;
    expect(blow(battle, me, 'action/blow/Sling')).toEqual({ bludgeoning: 3 });
    foe.at -= 4;
    expect(blow(battle, me)).toEqual(dealt);
    expect(blow(battle, me)).toEqual({ bludgeoning: 6 });
  });

  it('have the spirits about a caster add what its foe bears worst to each blow from near, by the newer rules', () => {
    const { battle, me, foe } = fight('5.2.1', ['conjure-minor-elementals'], { resists: ['acid', 'cold', 'fire'] });
    cast(battle, me, 'conjure-minor-elementals', 5);
    expect(blow(battle, me)).toEqual({ bludgeoning: 6, lightning: 15 });
    expect(blow(battle, me)).toEqual({ bludgeoning: 6, lightning: 15 });
    foe.at += 4;
    expect(blow(battle, me, 'action/blow/Sling')).toEqual({ bludgeoning: 3 });
    expect(rulesShelf('5.1').spellOf('conjure-minor-elementals')!.kind).toBe('summon');
  });

  it('have one who sees how a foe guards itself strike the better once, by the older rules', () => {
    const { battle, me } = fight('5.1', ['true-strike']);
    cast(battle, me, 'true-strike', 0);
    expect(me.effects.map(({ boon }) => boon)).toEqual([{ attacksWell: true, once: true }]);
    blow(battle, me);
    expect(me.effects).toEqual([]);
    expect(rulesShelf('5.2.1').spellOf('true-strike')!.kind).toBe('text');
  });
});

describe('the spells that take a foe out of a fight', () => {
  it.each(EDITIONS)('have one who takes a suggestion stand by until it is hurt, %s', (edition) => {
    const { battle, me, foe } = fight(edition, ['suggestion', 'mass-suggestion']);
    expect(handUsesOf(battle, me).find(({ key }) => key === 'action/spell/mass-suggestion/6')).toMatchObject({
      asks: 'foe',
      most: 12,
    });
    cast(battle, me, 'suggestion', 2, ['foe'], [20, 20]);
    expect(conditionsOf(foe)).toEqual([]);
    cast(battle, me, 'suggestion', 2, ['foe'], [1, 20]);
    expect(conditionsOf(foe)).toEqual(['charmed', 'incapacitated']);
    hurt(battle, foe, [{ amount: 1, type: 'fire' }], { by: 'me', name: 'Club' }, rolls());
    expect(conditionsOf(foe)).toEqual([]);
  });

  it.each(EDITIONS)('charm a beast and nothing else with the friendship of animals, %s', (edition) => {
    const beasts = fight(edition, ['animal-friendship'], { type: 'beast' });
    const men = fight(edition, ['animal-friendship']);
    const key = 'action/spell/animal-friendship/1';
    const offered = ({ battle, me }: ReturnType<typeof fight>): string[] =>
      prospectsOf(battle, me, key, handReach(battle, me)).map(({ who }) => who);
    expect(offered(beasts)).toEqual(['foe', 'foe2']);
    expect(offered(men)).toEqual([]);
    const worth = ({ battle, me }: ReturnType<typeof fight>): number =>
      bestAim(
        battle,
        me,
        usesOf(battle, me, 'action').find((use) => use.cast?.spell.id === 'animal-friendship')!,
        temperOf(me)
      ).worth;
    expect(worth(beasts)).toBeGreaterThan(0);
    expect(worth(men)).toBeLessThanOrEqual(0);
    cast(beasts.battle, beasts.me, 'animal-friendship', 1, ['foe'], [1, 20]);
    expect(conditionsOf(beasts.foe)).toEqual(['charmed']);
  });

  it.each(EDITIONS)('shut a foe no larger than large away in a sphere while it is held, %s', (edition) => {
    const { battle, me, foe } = fight(edition, ['resilient-sphere']);
    cast(battle, me, 'resilient-sphere', 4, ['foe'], [20, 20]);
    expect(foe.gone).toBeUndefined();
    cast(battle, me, 'resilient-sphere', 4, ['foe'], [1, 20]);
    expect(foe.gone).toBe(true);
    const huge = fight(edition, ['resilient-sphere'], { size: 'huge' });
    const order = { key: 'action/spell/resilient-sphere/4', targets: ['foe'] };
    expect(doByHand(huge.battle, huge.me, order, rolls([1, 20]))).toBeNull();
    expect(huge.foe.gone).toBeUndefined();
    const sphere = usesOf(huge.battle, huge.me, 'action').find((use) => use.cast?.spell.id === 'resilient-sphere')!;
    perform(huge.battle, huge.me, sphere, { targets: ['foe'] }, rolls([1, 20]));
    expect(huge.foe.gone).toBeUndefined();
    expect(bestAim(huge.battle, huge.me, sphere, temperOf(huge.me)).worth).toBeLessThanOrEqual(0);
    const held = fight(edition, ['resilient-sphere']);
    const again = usesOf(held.battle, held.me, 'action').find((use) => use.cast?.spell.id === 'resilient-sphere')!;
    expect(bestAim(held.battle, held.me, again, temperOf(held.me)).worth).toBeGreaterThan(0);
  });

  it('shatter a mind by the older rules, hurting it whether it holds or not', () => {
    for (const face of [1, 20]) {
      const { battle, me } = fight('5.1', ['feeblemind']);
      expect(dealtTo(cast(battle, me, 'feeblemind', 8, ['foe'], [face, 20]), 'foe'), `${face}`).toEqual({
        psychic: 16,
      });
    }
    expect(rulesShelf('5.2.1').spellOf('feeblemind')).toBeUndefined();
  });

  it('have a cloud of stench by the older rules cost whoever fails in it its action', () => {
    expect(rulesShelf('5.1').spellOf('stinking-cloud')).toMatchObject({
      kind: 'save',
      save: 'con',
      area: { shape: 'sphere', size: 20 },
      fail: { loses: 'action' },
      stays: { as: 'zone' },
    });
  });
});

describe('the spells that burn and mend', () => {
  it.each(EDITIONS)('burst a bead of fire over all near it, more from a higher slot, %s', (edition) => {
    const { battle, me, foe, other } = fight(edition, ['delayed-blast-fireball']);
    const beats = cast(battle, me, 'delayed-blast-fireball', 8, other.at, ...THIRTEEN_FOURS, [1, 20], [20, 20]);
    const dealt = [dealtTo(beats, foe.id).fire, dealtTo(beats, other.id).fire].sort((a, b) => a - b);
    expect(dealt).toEqual([26, 52]);
  });

  it.each(EDITIONS)('mend seventy, and ten more for each level of slot over the sixth, %s', (edition) => {
    const { battle, me, friend } = fight(edition, ['heal', 'mass-heal']);
    friend.hp = 10;
    cast(battle, me, 'heal', 6, ['friend']);
    expect(friend.hp).toBe(80);
    cast(battle, me, 'heal', 8, ['friend']);
    expect(friend.hp).toBe(170);
    friend.hp = 1;
    me.hp = 1;
    cast(battle, me, 'mass-heal', 9, ['friend', 'me']);
    expect([friend.hp, me.hp]).toEqual([200, 20]);
  });

  it('mend all there is to mend with a word, by the newer rules', () => {
    const { battle, me, friend } = fight('5.2.1', ['power-word-heal']);
    friend.hp = 1;
    cast(battle, me, 'power-word-heal', 9, ['friend']);
    expect(friend.hp).toBe(200);
    expect(rulesShelf('5.1').spellOf('power-word-heal')).toBeUndefined();
  });

  it.each(EDITIONS)('hide one who misleads until it attacks, %s', (edition) => {
    const { battle, me } = fight(edition, ['mislead']);
    cast(battle, me, 'mislead', 5);
    expect(conditionsOf(me)).toEqual(['invisible']);
    blow(battle, me);
    expect(conditionsOf(me)).toEqual([]);
  });
});
