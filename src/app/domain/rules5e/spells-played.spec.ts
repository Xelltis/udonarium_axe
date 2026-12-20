import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { winnerOf } from '@axe/domain/rules5e/battle';
import { strike } from '@axe/domain/rules5e/blows';
import { bestAim, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { feetLeft, GONE, stopHolding } from '@axe/domain/rules5e/conditions';
import { doByHand, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import { askSaves, die, hurt, inflict } from '@axe/domain/rules5e/harm';
import type { AttackAction, ConditionName, Creature, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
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

/**
 * Casts a spell by hand, at a level and at those named, with the dice given and middling ones after them. A spell
 * cast one of several ways is named with the way after a colon.
 */
function cast(
  battle: Battle,
  who: Fighter,
  spell: string,
  level: number,
  targets: string[] | number = [],
  ...faces: (readonly [number, number])[]
) {
  const [id, way] = spell.split(':');
  const { cast: as } = rulesShelf(battle.edition).spellOf(id)!;
  who.spent = { feet: 0, dashed: 0, walks: 0 };
  const aim = typeof targets === 'number' ? { at: targets } : { targets };
  const key = `${as}/spell/${id}/${level}${way ? `/${way}` : ''}`;
  const beats = doByHand(battle, who, { key, ...aim }, rolls(...faces));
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

  it('have one who sees how a foe guards itself strike it the better once, in its next turn, by the older rules', () => {
    const { battle, me, foe, other, friend } = fight('5.1', ['true-strike']);
    const modeOf = (who: Fighter, target: Fighter): string | undefined => {
      const club = who.creature.actions!.find((one) => one.name === 'Club') as AttackAction;
      const beats = strike(battle, who, club, target, rolls([15, 20], [15, 20]));
      return beats.find((beat) => beat.is === 'attack')?.roll.mode;
    };
    other.at = foe.at + battle.ground.grid.cols;
    beginTurn(battle, me, rolls());
    cast(battle, me, 'true-strike', 0, ['foe']);
    expect(foe.effects.map(({ boon }) => boon)).toEqual([
      { easyToHit: true, once: true, ownOnly: true, laterTurns: true },
    ]);
    expect([me.holding, modeOf(me, foe)]).toEqual(['true-strike', 'plain']);
    endTurn(battle, me, rolls());
    beginTurn(battle, friend, rolls());
    expect([modeOf(friend, foe), modeOf(me, foe), foe.effects.length]).toEqual(['plain', 'plain', 1]);
    endTurn(battle, friend, rolls());
    beginTurn(battle, me, rolls());
    expect([modeOf(me, other), foe.effects.length]).toEqual(['plain', 1]);
    expect([modeOf(me, foe), foe.effects.length]).toEqual(['advantage', 0]);
    expect(modeOf(me, foe)).toBe('plain');
  });

  it('have the insight of the older rules gone by the end of the next turn, struck with or not', () => {
    const { battle, me, foe } = fight('5.1', ['true-strike']);
    beginTurn(battle, me, rolls());
    cast(battle, me, 'true-strike', 0, ['foe']);
    endTurn(battle, me, rolls());
    expect(foe.effects.length).toBe(1);
    beginTurn(battle, me, rolls());
    endTurn(battle, me, rolls());
    expect([foe.effects.length, me.holding]).toEqual([0, undefined]);
  });
});

describe('the cantrip of the newer rules that strikes with a weapon', () => {
  /** One who casts by charisma with a club it swings by strength and a sling by no ability at all. */
  function armed(cr = 1) {
    const all = fight('5.2.1', ['true-strike']);
    const actions = all.me.creature.actions!.map((one) =>
      one.kind === 'attack' ? { ...one, plus: one.name === 'Club' ? 2 : 0 } : one
    );
    all.me.creature = { ...all.me.creature, cr, actions };
    return all;
  }

  it('is offered two ways, to deal the harm of the weapon or radiant harm, to one who holds a weapon', () => {
    const { battle, me } = armed();
    const keys = handUsesOf(battle, me).map(({ key }) => key);
    expect(keys.filter((key) => key.includes('true-strike'))).toEqual([
      'action/spell/true-strike/0/weapon',
      'action/spell/true-strike/0/radiant',
    ]);
    const none = fight('5.2.1', ['true-strike']);
    expect(handUsesOf(none.battle, none.me).some(({ key }) => key.includes('true-strike'))).toBe(false);
  });

  it('strikes with the weapon by the ability the spell is cast with, to hit and to harm', () => {
    const { battle, me } = armed();
    const beats = cast(battle, me, 'true-strike:weapon', 0, ['foe'], [15, 20], [4, 6]);
    expect(beats.find((beat) => beat.is === 'attack')).toMatchObject({ far: false, roll: { bonus: 5, total: 20 } });
    expect(dealtTo(beats, 'foe')).toEqual({ bludgeoning: 7 });
  });

  it('deals radiant harm in place of the weapon own where that is chosen', () => {
    const { battle, me } = armed();
    expect(dealtTo(cast(battle, me, 'true-strike:radiant', 0, ['foe'], [15, 20], [4, 6]), 'foe')).toEqual({
      radiant: 7,
    });
  });

  it('strikes with the weapon that reaches a foe far off', () => {
    const { battle, me, foe } = armed();
    foe.at += 4;
    const beats = cast(battle, me, 'true-strike:weapon', 0, ['foe'], [15, 20], [2, 4]);
    expect(beats.find((beat) => beat.is === 'attack')).toMatchObject({ far: true, roll: { bonus: 7 } });
    expect(dealtTo(beats, 'foe')).toEqual({ bludgeoning: 5 });
  });

  it('takes the weapon held in the main hand, and every harm it deals', () => {
    const { battle, me } = armed();
    const club = me.creature.actions!.find((one): one is AttackAction => one.kind === 'attack' && one.name === 'Club')!;
    const burning = { ...club, hit: { damage: [...club.hit!.damage!, { dice: '1d6', type: 'fire' as const }] } };
    const offHand = { ...club, offHand: true, hit: { damage: [{ dice: '1d6', type: 'bludgeoning' as const }] } };
    me.creature = {
      ...me.creature,
      actions: [offHand, burning, ...me.creature.actions!.filter((one) => one !== club)],
    };
    expect(dealtTo(cast(battle, me, 'true-strike:weapon', 0, ['foe'], [15, 20], [4, 6], [2, 6]), 'foe')).toEqual({
      bludgeoning: 7,
      fire: 2,
    });
  });

  it('strikes from afar with the weapon that is not the worse for the distance', () => {
    const { battle, me, foe } = armed();
    const dagger: AttackAction = { ...SLING, name: 'Dagger', range: [20, 60], plus: 0 };
    const piercing = { ...dagger, hit: { damage: [{ dice: '1d4', type: 'piercing' as const }] } };
    me.creature = { ...me.creature, actions: [piercing, ...me.creature.actions!] };
    foe.at += 4;
    const beats = cast(battle, me, 'true-strike:weapon', 0, ['foe'], [15, 20], [2, 4]);
    expect(beats.find((beat) => beat.is === 'attack')).toMatchObject({ far: true, roll: { faces: [15] } });
    expect(dealtTo(beats, 'foe')).toEqual({ bludgeoning: 5 });
  });

  it('is a blow of the weapon, which what wards off magic does not turn and what wards off steel does', () => {
    const ward = { name: 'Ward', text: '', does: 'spellWard' as const };
    const warded = () => {
      const all = armed();
      all.foe.creature = { ...all.foe.creature, resists: ['nonmagical'], traits: [ward] };
      return all;
    };
    const ahead = warded();
    const odds = (way: string) =>
      prospectsOf(ahead.battle, ahead.me, `action/spell/true-strike/0/${way}`, handReach(ahead.battle, ahead.me)).find(
        ({ who }) => who === 'foe'
      );
    expect(odds('weapon')).toMatchObject({ is: 'hit' });
    const [weapon, radiant] = [odds('weapon'), odds('radiant')].map((one) => (one?.is === 'hit' ? one.amount : 0));
    expect(weapon * 2).toBeLessThan(radiant + 1);
    const worths = usesOf(ahead.battle, ahead.me, 'action')
      .filter((use) => use.cast?.spell.id === 'true-strike')
      .map((use) => [use.cast?.way, bestAim(ahead.battle, ahead.me, use, temperOf(ahead.me)).worth] as const);
    expect(worths.map(([way]) => way)).toEqual(['weapon', 'radiant']);
    expect(worths[0][1]).toBeLessThan(worths[1][1]);
    const { battle, me } = warded();
    const beats = cast(battle, me, 'true-strike:weapon', 0, ['foe'], [15, 20], [4, 6]);
    expect(beats.find((beat) => beat.is === 'attack')).toMatchObject({ roll: { faces: [15], mode: 'plain' } });
    expect(dealtTo(beats, 'foe')).toEqual({ bludgeoning: 3 });
    expect(dealtTo(cast(battle, me, 'true-strike:radiant', 0, ['foe'], [15, 20], [4, 6]), 'foe')).toEqual({
      radiant: 7,
    });
  });

  it.each([
    [5, [[5, 6]], { bludgeoning: 7, radiant: 5 }],
    [
      11,
      [
        [5, 6],
        [3, 6],
      ],
      { bludgeoning: 7, radiant: 8 },
    ],
    [
      17,
      [
        [5, 6],
        [3, 6],
        [1, 6],
      ],
      { bludgeoning: 7, radiant: 9 },
    ],
  ] as const)('adds radiant harm as the caster grows, at level %i', (level, more, dealt) => {
    const { battle, me } = armed(level);
    expect(dealtTo(cast(battle, me, 'true-strike:weapon', 0, ['foe'], [15, 20], [4, 6], ...more), 'foe')).toEqual(
      dealt
    );
  });
});

describe('the spells that take a foe out of a fight', () => {
  it.each(EDITIONS)('offer a suggestion two ways, to leave the fight or to stop fighting, %s', (edition) => {
    const { battle, me } = fight(edition, ['suggestion', 'mass-suggestion']);
    const keys = handUsesOf(battle, me)
      .filter(({ name }) => name === 'suggestion' || name === 'mass-suggestion')
      .filter(({ slot }) => slot === 2 || slot === 6)
      .map(({ key, way }) => [key, way]);
    expect(keys).toEqual([
      ['action/spell/suggestion/2/leave', 'leave'],
      ['action/spell/suggestion/2/stop', 'stop'],
      ['action/spell/mass-suggestion/6/leave', 'leave'],
      ['action/spell/mass-suggestion/6/stop', 'stop'],
    ]);
    expect(handUsesOf(battle, me).find(({ key }) => key === 'action/spell/mass-suggestion/6/stop')).toMatchObject({
      asks: 'foe',
      most: 12,
    });
    expect(doByHand(battle, me, { key: 'action/spell/suggestion/2', targets: ['foe'] }, rolls())).toBeNull();
  });

  it.each(EDITIONS)('send one who takes a suggestion to leave away while the spell lasts, %s', (edition) => {
    const { battle, me, foe } = fight(edition, ['suggestion']);
    cast(battle, me, 'suggestion:leave', 2, ['foe'], [20, 20]);
    expect(foe.gone).toBeUndefined();
    cast(battle, me, 'suggestion:leave', 2, ['foe'], [1, 20]);
    expect(foe.gone).toBe(true);
    stopHolding(battle, me);
    expect(foe.gone).toBeUndefined();
  });

  it.each(EDITIONS)('have one told to stop fighting stand by until the side of the caster harms it, %s', (edition) => {
    const { battle, me, foe, friend, other } = fight(edition, ['suggestion']);
    cast(battle, me, 'suggestion:stop', 2, ['foe'], [1, 20]);
    expect(conditionsOf(foe)).toEqual(['charmed', 'incapacitated']);
    hurt(battle, foe, [{ amount: 1, type: 'fire' }], { by: 'foe2', name: 'Club' }, rolls());
    expect(conditionsOf(foe)).toEqual(['charmed', 'incapacitated']);
    hurt(battle, foe, [{ amount: 1, type: 'fire' }], { by: 'friend', name: 'Club' }, rolls());
    expect(conditionsOf(foe)).toEqual([]);
    expect([friend.side, other.side]).toEqual(['party', 'foes']);
  });

  it.each(EDITIONS)('leave one nothing can charm to its own will, %s', (edition) => {
    const { battle, me, foe } = fight(edition, ['suggestion'], { conditionImmune: ['charmed'] });
    expect(() => cast(battle, me, 'suggestion:stop', 2, ['foe'], [1, 20])).toThrow();
    expect(foe.effects).toEqual([]);
  });

  it.each(EDITIONS)('have one who chooses for itself send a foe away rather than stop it, %s', (edition) => {
    const { battle, me } = fight(edition, ['suggestion']);
    const [best] = usesOf(battle, me, 'action')
      .filter((use) => use.cast?.spell.id === 'suggestion')
      .map((use) => ({ way: use.cast?.way, worth: bestAim(battle, me, use, temperOf(me)).worth }))
      .sort((a, b) => b.worth - a.worth);
    expect(best.way).toBe('leave');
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

/** Has a foe lay a condition on somebody with no save, and tells what that one then bears. */
function laid(battle: Battle, on: Fighter, is: ConditionName): string[] {
  inflict(battle, fighterIn(battle, 'foe'), on, { conditions: [{ is }] }, { by: 'foe', name: 'Hex' }, {}, rolls());
  return conditionsOf(on);
}

describe('the spells that guard a friend', () => {
  it.each(EDITIONS)('hearten a friend each turn and keep it from fear, %s', (edition) => {
    const { battle, me, friend } = fight(edition, ['heroism']);
    cast(battle, me, 'heroism', 1, ['friend']);
    expect(friend.tempHp).toBe(0);
    beginTurn(battle, friend, rolls());
    expect(friend.tempHp).toBe(3);
    expect(laid(battle, friend, 'frightened')).toEqual([]);
    expect(laid(battle, friend, 'poisoned')).toEqual(['poisoned']);
    friend.tempHp = 10;
    beginTurn(battle, friend, rolls());
    expect(friend.tempHp).toBe(10);
    beginTurn(battle, me, rolls());
    expect(me.tempHp).toBe(0);
  });

  it.each(EDITIONS)('hearten one more for each level heroism is cast over its own, %s', (edition) => {
    const { battle, me, friend } = fight(edition, ['heroism']);
    expect(() => cast(battle, me, 'heroism', 1, ['friend', 'me'])).toThrow();
    cast(battle, me, 'heroism', 2, ['friend', 'me']);
    beginTurn(battle, me, rolls());
    beginTurn(battle, friend, rolls());
    expect([me.tempHp, friend.tempHp]).toEqual([3, 3]);
  });

  it.each(EDITIONS)('free a friend of what holds it and keep it free, %s', (edition) => {
    const { battle, me, friend } = fight(edition, ['freedom-of-movement']);
    expect(laid(battle, friend, 'restrained')).toEqual(['restrained']);
    laid(battle, friend, 'poisoned');
    cast(battle, me, 'freedom-of-movement', 4, ['friend']);
    expect(conditionsOf(friend)).toEqual(['poisoned']);
    expect(laid(battle, friend, 'paralyzed')).toEqual(['poisoned']);
    expect(laid(battle, friend, 'grappled')).toEqual(['poisoned']);
  });

  it.each(EDITIONS)('shut a mind to harm and to charm, %s', (edition) => {
    const { battle, me, friend } = fight(edition, ['mind-blank']);
    cast(battle, me, 'mind-blank', 8, ['friend']);
    hurt(battle, friend, [{ amount: 10, type: 'psychic' }], { by: 'foe', name: 'Hex' }, rolls());
    expect(friend.hp).toBe(200);
    hurt(battle, friend, [{ amount: 10, type: 'fire' }], { by: 'foe', name: 'Hex' }, rolls());
    expect(friend.hp).toBe(190);
    expect(laid(battle, friend, 'charmed')).toEqual([]);
  });

  it.each(EDITIONS)('halve what poison does to a friend, %s', (edition) => {
    const { battle, me, friend } = fight(edition, ['protection-from-poison']);
    cast(battle, me, 'protection-from-poison', 2, ['friend']);
    hurt(battle, friend, [{ amount: 10, type: 'poison' }], { by: 'foe', name: 'Hex' }, rolls());
    expect(friend.hp).toBe(195);
  });

  it.each(EDITIONS)('keep a warded friend at one hit point, once, %s', (edition) => {
    const { battle, me, friend } = fight(edition, ['death-ward']);
    cast(battle, me, 'death-ward', 4, ['friend']);
    hurt(battle, friend, [{ amount: 50, type: 'fire' }], { by: 'foe', name: 'Hex' }, rolls());
    expect(friend.effects.some((one) => one.boon?.wardsDeath)).toBe(true);
    hurt(battle, friend, [{ amount: 500, type: 'fire' }], { by: 'foe', name: 'Hex' }, rolls());
    expect([friend.hp, !friend.dead, friend.effects.length]).toEqual([1, true, 0]);
    hurt(battle, friend, [{ amount: 500, type: 'fire' }], { by: 'foe', name: 'Hex' }, rolls());
    expect(friend.hp).toBe(0);
  });

  it.each(EDITIONS)('spend the ward in place of a life that is ended outright, %s', (edition) => {
    const { battle, me, friend } = fight(edition, ['death-ward']);
    cast(battle, me, 'death-ward', 4, ['friend']);
    die(battle, friend, rolls());
    expect([friend.hp, !friend.dead, friend.effects.length]).toEqual([200, true, 0]);
    die(battle, friend, rolls());
    expect(friend.dead).toBe(true);
  });

  it.each(EDITIONS)('calm the fear and the charm of several at once, %s', (edition) => {
    const { battle, me, friend } = fight(edition, ['calm-emotions']);
    laid(battle, friend, 'frightened');
    laid(battle, me, 'charmed');
    cast(battle, me, 'calm-emotions', 2, ['friend', 'me']);
    expect([conditionsOf(friend), conditionsOf(me)]).toEqual([[], []]);
    expect(laid(battle, friend, 'frightened')).toEqual([]);
  });
});

describe('what one who chooses for itself makes of a guarding spell', () => {
  /** What casting a spell is worth to the one who casts, as it chooses for itself. */
  function worthOf({ battle, me }: ReturnType<typeof fight>, spell: string): number {
    const use = usesOf(battle, me, 'action').find((one) => one.cast?.spell.id === spell)!;
    return bestAim(battle, me, use, temperOf(me)).worth;
  }

  it.each(EDITIONS)('frees a held friend and leaves a free one be, %s', (edition) => {
    const free = fight(edition, ['freedom-of-movement']);
    const held = fight(edition, ['freedom-of-movement']);
    laid(held.battle, held.friend, 'restrained');
    expect(worthOf(free, 'freedom-of-movement')).toBeLessThanOrEqual(0);
    expect(worthOf(held, 'freedom-of-movement')).toBeGreaterThan(0);
  });

  it.each(EDITIONS)('wards one near death and leaves the hale be, %s', (edition) => {
    const hale = fight(edition, ['death-ward']);
    const hurting = fight(edition, ['death-ward']);
    hurting.friend.hp = 20;
    hurting.me.hp = 1;
    expect(worthOf(hale, 'death-ward')).toBeLessThanOrEqual(0);
    expect(worthOf(hurting, 'death-ward')).toBeGreaterThan(0);
  });

  it.each(EDITIONS)('sees worth in heartening and in shutting the strong away, %s', (edition) => {
    const all = fight(edition, ['heroism', 'maze', 'mind-blank']);
    expect(worthOf(all, 'heroism')).toBeGreaterThan(0);
    expect(worthOf(all, 'mind-blank')).toBeLessThanOrEqual(0);
    expect(worthOf(all, 'maze')).toBeGreaterThan(0);
  });
});

describe('the spells that shut a foe away', () => {
  it.each(EDITIONS.flatMap((edition) => [['maze', 8, edition] as const, ['forcecage', 7, edition] as const]))(
    'have %s take a foe of any strength out of the fight with no save, %s %s',
    (spell, level, edition) => {
      const { battle, me, foe, other } = fight(edition, [spell]);
      cast(battle, me, spell, level, ['foe']);
      expect([foe.gone, other.gone]).toEqual([true, undefined]);
    }
  );

  it.each(EDITIONS)(
    'have one in the maze spend its action on a hard check of its wits, turn by turn, %s',
    (edition) => {
      const { battle, me, foe } = fight(edition, ['maze'], { scores: [10, 10, 10, 14, 10, 10] });
      cast(battle, me, 'maze', 8, ['foe']);
      const lost = beginTurn(battle, foe, rolls([17, 20]));
      expect(lost.find((beat) => beat.is === 'save')).toMatchObject({ ability: 'int', dc: 20, made: false });
      expect(lost.find((beat) => beat.is === 'save')).toMatchObject({ roll: { bonus: 2, total: 19 } });
      expect(lost.find((beat) => beat.is === 'save')).toMatchObject({ name: 'maze' });
      expect([foe.gone, me.holding, foe.spent.action]).toEqual([true, 'maze', undefined]);
      const found = beginTurn(battle, foe, rolls([18, 20]));
      expect(found.map((beat) => beat.is)).toEqual(expect.arrayContaining(['save', 'lose', 'back']));
      expect([foe.gone, me.holding, foe.spent.action]).toEqual([undefined, undefined, true]);
      expect(foe.effects).toEqual([]);
    }
  );

  it('has the skill of looking into things help find the way out by the newer rules, and no skill by the older', () => {
    const keen = { scores: [10, 10, 10, 10, 10, 10], skills: { investigation: 6 } };
    const newer = fight('5.2.1', ['maze'], keen);
    cast(newer.battle, newer.me, 'maze', 8, ['foe']);
    beginTurn(newer.battle, newer.foe, rolls([14, 20]));
    expect(newer.foe.gone).toBeUndefined();
    const older = fight('5.1', ['maze'], keen);
    cast(older.battle, older.me, 'maze', 8, ['foe']);
    beginTurn(older.battle, older.foe, rolls([14, 20]));
    expect(older.foe.gone).toBe(true);
  });

  it('has a minotaur walk out of the maze without a roll by the older rules, and roll as any other by the newer', () => {
    const older = fight('5.1', ['maze'], { id: 'minotaur' });
    cast(older.battle, older.me, 'maze', 8, ['foe']);
    const out = beginTurn(older.battle, older.foe, rolls([1, 20]));
    expect([older.foe.gone, out.some((beat) => beat.is === 'save')]).toEqual([undefined, false]);
    const newer = fight('5.2.1', ['maze'], { id: 'minotaur' });
    cast(newer.battle, newer.me, 'maze', 8, ['foe']);
    beginTurn(newer.battle, newer.foe, rolls([1, 20]));
    expect(newer.foe.gone).toBe(true);
  });

  it('has one that finds the way out of what nobody holds come back, the thing that kept it away gone', () => {
    const { battle, me, foe } = fight('5.1', []);
    foe.gone = true;
    foe.effects.push({ name: GONE, from: me.id, wayOut: { ability: 'int', dc: 10, name: 'a maze' } });
    const found = beginTurn(battle, foe, rolls([10, 20]));
    expect(found.map((beat) => beat.is)).toEqual(expect.arrayContaining(['save', 'back']));
    expect([foe.gone, foe.effects, foe.spent.action]).toEqual([undefined, [], true]);
  });

  it.each(EDITIONS)('leave one in the cage no check to walk out by, %s', (edition) => {
    const { battle, me, foe } = fight(edition, ['forcecage']);
    cast(battle, me, 'forcecage', 7, ['foe']);
    expect(beginTurn(battle, foe, rolls([20, 20])).some((beat) => beat.is === 'save')).toBe(false);
    expect(foe.gone).toBe(true);
  });

  it.each(EDITIONS)('hold a foe no larger than huge in the air where it fails, %s', (edition) => {
    const huge = fight(edition, ['telekinesis'], { size: 'huge' });
    cast(huge.battle, huge.me, 'telekinesis', 5, ['foe'], [20, 20]);
    expect(conditionsOf(huge.foe)).toEqual([]);
    cast(huge.battle, huge.me, 'telekinesis', 5, ['foe'], [1, 20]);
    expect(conditionsOf(huge.foe)).toEqual(['restrained']);
    const vast = fight(edition, ['telekinesis'], { size: 'gargantuan' });
    expect(() => cast(vast.battle, vast.me, 'telekinesis', 5, ['foe'], [1, 20])).toThrow();
  });
});

describe('the spells that take a mind', () => {
  /** A fight in which a foe is confused, its neighbours a hero on one hand and another foe on the other. */
  function confused(edition: RulesEdition) {
    const all = fight(edition, ['confusion']);
    cast(all.battle, all.me, 'confusion', 4, all.other.at, [1, 20], [20, 20]);
    return all;
  }

  /** The cell a fighter stands on, as its column and its row. */
  const placeOf = (battle: Battle, who: Fighter): [number, number] => [
    who.at % battle.ground.grid.cols,
    Math.floor(who.at / battle.ground.grid.cols),
  ];

  it.each(EDITIONS)('scatter the wits of those in a sphere who fail, and no others, %s', (edition) => {
    const { battle, me, foe, other } = fight(edition, ['confusion']);
    cast(battle, me, 'confusion', 4, other.at, [1, 20], [20, 20]);
    const addled = [foe, other].map((one) => one.effects.some(({ boon }) => boon?.addled));
    expect(addled.filter(Boolean)).toHaveLength(1);
    const one = addled[0] ? foe : other;
    expect(one.reacted).toBe(true);
    endTurn(battle, one, rolls([20, 20]));
    expect(one.effects).toEqual([]);
  });

  it.each(EDITIONS)('reach five feet further for each level confusion is cast over its own, %s', (edition) => {
    const far = (level: number): boolean => {
      const { battle, me, foe } = fight(edition, ['confusion']);
      cast(battle, me, 'confusion', level, foe.at + 3, [1, 20], [1, 20]);
      return foe.effects.some(({ boon }) => boon?.addled);
    };
    expect([far(4), far(5)]).toEqual([false, true]);
  });

  it.each(EDITIONS)('send the confused wandering on a 1, with no action left, %s', (edition) => {
    const { battle } = confused(edition);
    const one = battle.fighters.find((each) => each.effects.some(({ boon }) => boon?.addled))!;
    const [col, row] = placeOf(battle, one);
    const beats = beginTurn(battle, one, rolls([1, 10], [1, edition === '5.1' ? 8 : 4]));
    expect(beats).toContainEqual({ is: 'addled', who: one.id, name: 'confusion', face: 1, does: 'wander' });
    expect(placeOf(battle, one)).toEqual([col, row - 5]);
    expect(one.spent).toMatchObject({ action: true, bonus: true });
    expect(takeStep(battle, one, rolls())).toBeNull();
  });

  it('sends the confused one of eight ways by the older rules and one of four by the newer', () => {
    const went = (edition: RulesEdition, face: number): [number, number] => {
      const { battle } = confused(edition);
      const one = battle.fighters.find((each) => each.effects.some(({ boon }) => boon?.addled))!;
      const [col, row] = placeOf(battle, one);
      beginTurn(battle, one, rolls([1, 10], [face, edition === '5.1' ? 8 : 4]));
      const [nowCol, nowRow] = placeOf(battle, one);
      return [Math.sign(nowCol - col), Math.sign(nowRow - row)];
    };
    expect([went('5.1', 2), went('5.1', 4), went('5.1', 5)]).toEqual([
      [1, -1],
      [1, 1],
      [0, 1],
    ]);
    expect([went('5.2.1', 1), went('5.2.1', 3)]).toEqual([
      [0, -1],
      [0, 1],
    ]);
  });

  it.each(EDITIONS)('stop one who wanders at whoever stands in its way, %s', (edition) => {
    const { battle, me, foe } = fight(edition, ['confusion']);
    cast(battle, me, 'confusion', 4, foe.at + 3, [1, 20], [1, 20]);
    cast(battle, me, 'confusion', 5, foe.at + 3, [1, 20], [20, 20]);
    const at = foe.at;
    beginTurn(battle, foe, rolls([1, 10], edition === '5.1' ? [3, 8] : [2, 4]));
    expect(foe.at).toBe(at);
  });

  it.each(EDITIONS)('have the confused do nothing on a 2 to a 6, %s', (edition) => {
    for (const face of [2, 6]) {
      const { battle } = confused(edition);
      const one = battle.fighters.find((each) => each.effects.some(({ boon }) => boon?.addled))!;
      const at = one.at;
      const beats = beginTurn(battle, one, rolls([face, 10]));
      expect(beats).toContainEqual({ is: 'addled', who: one.id, name: 'confusion', face, does: 'still' });
      expect(beats.some((beat) => beat.is === 'attack')).toBe(false);
      expect([one.at, takeStep(battle, one, rolls())]).toEqual([at, null]);
    }
  });

  it.each(EDITIONS)('have the confused strike one in its reach by lot on a 7 or an 8, friend or foe, %s', (edition) => {
    const struck = (face: number, lot: number, of = 2): string[] => {
      const { battle, me, foe } = fight(edition, ['confusion']);
      cast(battle, me, 'confusion', 4, foe.at + 3, [1, 20], [1, 20]);
      cast(battle, me, 'confusion', 5, foe.at + 3, [1, 20], [20, 20]);
      const beats = beginTurn(battle, foe, rolls([face, 10], [lot, of], [15, 20]));
      expect(takeStep(battle, foe, rolls())).toBeNull();
      return beats.flatMap((beat) => (beat.is === 'attack' ? [beat.target] : []));
    };
    expect([struck(7, 1), struck(8, 2), struck(8, 2, 3)]).toEqual([['me'], ['foe2'], ['foe2']]);
  });

  it.each(EDITIONS)('leave the confused free on a 9 or a 10, %s', (edition) => {
    const { battle } = confused(edition);
    const one = battle.fighters.find((each) => each.effects.some(({ boon }) => boon?.addled))!;
    const beats = beginTurn(battle, one, rolls([9, 10]));
    expect(beats).toContainEqual({ is: 'addled', who: one.id, name: 'confusion', face: 9, does: 'free' });
    expect(one.spent.action).toBeUndefined();
    expect(one.spent.bonus).toBe(edition === '5.2.1' ? true : undefined);
    expect(one.reacted).toBe(true);
  });

  it('sets a dancer dancing by the older rules with no save, and has it spend its action to stop', () => {
    const { battle, me, foe } = fight('5.1', ['irresistible-dance']);
    cast(battle, me, 'irresistible-dance', 6, ['foe']);
    const dance = foe.effects.find((one) => one.boon?.speedTimes === 0);
    expect(dance?.boon).toMatchObject({ attacksBadly: true, easyToHit: true, savesBadly: ['dex'] });
    endTurn(battle, foe, rolls([20, 20]));
    expect(foe.effects).toHaveLength(1);
    beginTurn(battle, foe, rolls());
    const failed = takeStep(battle, foe, rolls([1, 20]));
    expect(failed).toContainEqual(expect.objectContaining({ is: 'save', ability: 'wis', made: false }));
    expect([foe.spent.action, foe.effects.length]).toEqual([true, 1]);
    beginTurn(battle, foe, rolls());
    takeStep(battle, foe, rolls([20, 20]));
    expect(foe.effects).toEqual([]);
  });

  it('has a dancer roll its saves of nimbleness for the worse', () => {
    const dexSave = { kind: 'save', name: 'Blast', text: '', save: 'dex', dc: 10, fail: {} } as const;
    const { battle, me, foe } = fight('5.1', ['irresistible-dance']);
    cast(battle, me, 'irresistible-dance', 6, ['foe']);
    const [roll] = askSaves(battle, me, [foe], dexSave, { name: 'Blast' }, rolls([15, 20], [5, 20]));
    expect(roll).toMatchObject({ is: 'save', made: false });
  });

  it('has a dancer by the newer rules dance on a failed save, and only until its next turn ends on a made one', () => {
    const failed = fight('5.2.1', ['irresistible-dance']);
    cast(failed.battle, failed.me, 'irresistible-dance', 6, ['foe'], [1, 20]);
    expect(conditionsOf(failed.foe)).toEqual(['charmed']);
    expect(failed.foe.effects[0]).toMatchObject({ shakes: { ability: 'wis', dc: 13 } });
    expect(failed.foe.effects[0].boon).toMatchObject({ attacksBadly: true, easyToHit: true, speedTimes: 0 });
    const made = fight('5.2.1', ['irresistible-dance']);
    cast(made.battle, made.me, 'irresistible-dance', 6, ['foe'], [20, 20]);
    expect(made.foe.effects.map((one) => one.boon)).toEqual([{ speedTimes: 0, until: 'targetEnd' }]);
    beginTurn(made.battle, made.foe, rolls());
    expect(feetLeft(made.battle, made.foe)).toBe(0);
    endTurn(made.battle, made.foe, rolls());
    expect(made.foe.effects).toEqual([]);
  });

  it.each(EDITIONS)('leave one nothing can charm undanced, %s', (edition) => {
    const { battle, me, foe } = fight(edition, ['irresistible-dance'], { conditionImmune: ['charmed'] });
    expect(() => cast(battle, me, 'irresistible-dance', 6, ['foe'], [1, 20])).toThrow();
    const dance = usesOf(battle, me, 'action').find((use) => use.cast?.spell.id === 'irresistible-dance')!;
    perform(battle, me, dance, { targets: ['foe'] }, rolls([1, 20]));
    expect(foe.effects).toEqual([]);
  });

  it.each(EDITIONS)('have one whose will is taken fight for the caster until a save as it is hurt, %s', (edition) => {
    const { battle, me, foe, other, friend } = fight(edition, ['dominate-person'], { type: 'humanoid' });
    const beats = cast(battle, me, 'dominate-person', 5, ['foe'], [1, 20], [1, 20]);
    expect(beats).toContainEqual({ is: 'sway', who: 'foe', by: 'me', on: true });
    expect([foe.side, foe.home, conditionsOf(foe)]).toEqual(['party', 'foes', ['charmed']]);
    expect(winnerOf(battle)).toBeNull();
    beginTurn(battle, foe, rolls());
    expect(doByHand(battle, foe, { key: CLUB, targets: ['foe2'] }, rolls())).toBeNull();
    expect(foe.spent.action).toBeUndefined();
    const blows = takeStep(battle, foe, rolls([15, 20])) ?? [];
    expect(blows.flatMap((beat) => (beat.is === 'attack' ? [beat.target] : []))).toEqual(['foe2']);
    hurt(battle, foe, [{ amount: 1, type: 'fire' }], { by: 'foe2', name: 'Club' }, rolls([1, 20]));
    expect(foe.side).toBe('party');
    const freed = hurt(battle, foe, [{ amount: 1, type: 'fire' }], { by: 'foe2', name: 'Club' }, rolls([20, 20]));
    expect(freed).toContainEqual({ is: 'sway', who: 'foe', by: 'me', on: false });
    expect([foe.side, foe.home, conditionsOf(foe)]).toEqual(['foes', undefined, []]);
    expect([other.side, friend.side]).toEqual(['foes', 'party']);
  });

  it.each(EDITIONS)('give the save against a taking of the will for the better, in a fight, %s', (edition) => {
    const { battle, me, foe } = fight(edition, ['dominate-monster']);
    cast(battle, me, 'dominate-monster', 8, ['foe'], [1, 20], [20, 20]);
    expect(foe.home).toBeUndefined();
  });

  it.each(EDITIONS)('leave the will of one nothing can charm its own, %s', (edition) => {
    const { battle, me, foe } = fight(edition, ['dominate-monster'], { conditionImmune: ['charmed'] });
    cast(battle, me, 'dominate-monster', 8, ['foe'], [1, 20], [1, 20]);
    expect([foe.side, foe.home, foe.effects]).toEqual(['foes', undefined, []]);
  });

  it.each(EDITIONS)('give a will back as the caster stops holding the spell, %s', (edition) => {
    const { battle, me, foe } = fight(edition, ['dominate-monster']);
    cast(battle, me, 'dominate-monster', 8, ['foe'], [1, 20], [1, 20]);
    expect(foe.side).toBe('party');
    stopHolding(battle, me);
    expect([foe.side, foe.home]).toEqual(['foes', undefined]);
  });

  it.each(EDITIONS)('take the will of men only with the spell for men, %s', (edition) => {
    const beasts = fight(edition, ['dominate-person', 'dominate-monster'], { type: 'beast' });
    expect(() => cast(beasts.battle, beasts.me, 'dominate-person', 5, ['foe'], [1, 20], [1, 20])).toThrow();
    cast(beasts.battle, beasts.me, 'dominate-monster', 8, ['foe'], [1, 20], [1, 20]);
    expect(beasts.foe.side).toBe('party');
  });

  it.each(EDITIONS)(
    'have a hero whose will is taken die no sooner than a hero does, and end no fight, %s',
    (edition) => {
      const battle = battleOf(
        [
          ['foe', caster(edition, 'dominate-monster'), 5, 5],
          ['me', dummy({ hp: 20 }), 6, 5],
        ],
        { edition }
      );
      const [mage, me] = ['foe', 'me'].map((id) => fighterIn(battle, id));
      cast(battle, mage, 'dominate-monster', 8, ['me'], [1, 20], [1, 20]);
      expect([me.side, me.home, winnerOf(battle)]).toEqual(['foes', 'party', 'foes']);
      hurt(battle, me, [{ amount: 25, type: 'fire' }], { by: 'foe', name: 'Club' }, rolls());
      expect([me.dead, me.hp]).toEqual([undefined, 0]);
      me.hp = 5;
      me.effects = me.effects.filter((one) => one.sways);
      mage.dead = true;
      expect([me.side, winnerOf(battle)]).toEqual(['foes', 'party']);
    }
  );

  it.each(EDITIONS)('have a storm of sleet throw down those who fail in it, %s', (edition) => {
    const { battle, me, foe, friend } = fight(edition, ['sleet-storm']);
    cast(battle, me, 'sleet-storm', 3, foe.at, ...Array.from({ length: 4 }, () => [20, 20] as const));
    expect(battle.standing).toHaveLength(1);
    expect([conditionsOf(foe), conditionsOf(friend)]).toEqual([[], []]);
    beginTurn(battle, foe, rolls([1, 20]));
    endTurn(battle, foe, rolls([1, 20]));
    expect(conditionsOf(foe)).toEqual(['prone']);
  });

  it('halves what withers those about one who bears the aura of life, by the newer rules', () => {
    const { battle, me, friend } = fight('5.2.1', ['aura-of-life']);
    cast(battle, me, 'aura-of-life', 4, ['friend', 'me']);
    hurt(battle, friend, [{ amount: 10, type: 'necrotic' }], { by: 'foe', name: 'Hex' }, rolls());
    expect(friend.hp).toBe(195);
    expect(rulesShelf('5.1').spellOf('aura-of-life')).toBeUndefined();
  });
});
