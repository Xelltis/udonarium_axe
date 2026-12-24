import type { Battle, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { cureAtRest } from '@axe/domain/rules5e/rest-cures';
import { restLong } from '@axe/domain/rules5e/resting';
import { LAY_ON_HANDS_POOL } from '@axe/domain/rules5e/roles/paladin';
import type { Creature, Readying, RulesEdition, SmallAction, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';
import { heroOf } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const CURSE: EffectOn = { name: 'Claw', from: 'foe', ails: 'curse', until: 'cured', boon: { noRest: 'any' } };

/** One that casts the spells named, each from the level of slot told, with so many slots of each level left. */
function caster(spells: Readonly<Record<string, number>>, slots: Record<string, number>): Creature {
  const casting: SpellsAction = {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: 'wis',
    dc: 13,
    bonus: 5,
    spells: Object.entries(spells).flatMap(([spell, least]) =>
      Object.keys(slots).flatMap((slot) => (Number(slot) >= least ? [{ spell, slot: Number(slot) }] : []))
    ),
    slots,
  };
  return dummy({ actions: [casting, ...dummy().actions!] });
}

/** One that prepares the spells named, and may ready what lifts a curse or cures a disease in place of any of them. */
function preparing(
  spells: Readonly<Record<string, number>>,
  slots: Record<string, number>,
  more: Partial<Readying> = {}
): Creature {
  const casting: SpellsAction = {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: 'wis',
    dc: 13,
    bonus: 5,
    spells: Object.entries(spells).map(([spell, slot]) => ({ spell, slot })),
    slots,
    readies: { cures: ['lesser-restoration', 'remove-curse'], spares: Object.keys(spells), ...more },
  };
  return dummy({ actions: [casting, ...dummy().actions!] });
}

/** The spells somebody casts, by their ids. */
const readyOf = ({ creature: { actions = [] } }: Fighter): string[] =>
  actions.flatMap((one) => (one.kind === 'spells' ? one.spells.map(({ spell }) => spell) : []));

function party(
  edition: RulesEdition,
  mine: Creature,
  ...ills: EffectOn[]
): { battle: Battle; me: Fighter; ill: Fighter } {
  const battle = battleOf(
    [
      ['me', mine, 1, 1],
      ['ill', dummy({ hp: 100 }), 15, 15],
    ],
    { edition }
  );
  const [me, ill] = ['me', 'ill'].map((id) => fighterIn(battle, id));
  ill.effects.push(...ills);
  return { battle, me, ill };
}

describe('what a party cures of one another at a rest', () => {
  it.each(EDITIONS)('is a curse, by the lowest slot that does, however far apart they stand (%s)', (edition) => {
    const { battle, me, ill } = party(edition, caster({ 'remove-curse': 3 }, { 3: 1, 4: 1 }), CURSE);
    const beats = cureAtRest(battle, rolls());
    expect(ill.effects).toEqual([]);
    expect([me.used['slot:3'], me.used['slot:4'], me.at]).toEqual([1, undefined, battle.fighters[0].at]);
    expect(beats.map(({ is }) => is)).toEqual(['use', 'boon']);
  });

  it('is by whoever has the lowest slot for it, whoever comes first', () => {
    const { battle, me, ill } = party('5.1', caster({ 'remove-curse': 3 }, { 4: 1 }), CURSE);
    battle.fighters.push({
      ...ill,
      id: 'other',
      effects: [],
      used: {},
      creature: caster({ 'remove-curse': 3 }, { 3: 1 }),
    });
    cureAtRest(battle, rolls());
    expect([me.used, fighterIn(battle, 'other').used, ill.effects]).toEqual([{}, { 'slot:3': 1 }, []]);
  });

  it('is of nobody but those of the party who live', () => {
    const { battle, me, ill } = party('5.1', caster({ 'remove-curse': 3 }, { 3: 2 }), CURSE);
    ill.dead = true;
    battle.fighters.push({ ...ill, id: 'foe', dead: undefined, side: 'foes', effects: [{ ...CURSE }] });
    expect([cureAtRest(battle, rolls()), me.used]).toEqual([[], {}]);
  });

  it('is out of a pool of healing as well, for as much of it as the cure costs and no hit points', () => {
    const { battle, me, ill } = party('5.1', heroOf('paladin', 1, '5.1'), { ...CURSE, ails: 'disease', boon: {} });
    ill.hp = 50;
    cureAtRest(battle, rolls());
    expect([ill.effects, ill.hp, me.used[LAY_ON_HANDS_POOL]]).toEqual([[], 50, 5]);
    ill.effects.push({ ...CURSE, ails: 'disease', boon: {} });
    me.used[LAY_ON_HANDS_POOL] = 1;
    cureAtRest(battle, rolls());
    expect([ill.effects.length, me.used[LAY_ON_HANDS_POOL]]).toEqual([1, 1]);
  });

  it('is of its caster too, and one after another as long as there are slots', () => {
    const { battle, me, ill } = party('5.1', caster({ 'remove-curse': 3 }, { 3: 1 }), CURSE);
    me.effects.push({ ...CURSE });
    cureAtRest(battle, rolls());
    expect([me.effects, ill.effects.length]).toEqual([[], 1]);
  });

  it('is a disease by the older rules, and hit points taken for good, each by the spell for it', () => {
    const spells = caster({ 'lesser-restoration': 2, 'greater-restoration': 5 }, { 2: 1, 5: 1 });
    const { battle, me, ill } = party('5.1', spells, { ...CURSE, ails: 'disease', boon: {} });
    Object.assign(ill, { maxHp: 90, sapped: [{ name: 'Slam', from: 'foe', amount: 10, till: 'magic' }] });
    cureAtRest(battle, rolls());
    expect([ill.effects, ill.maxHp, me.used]).toEqual([[], 100, { 'slot:2': 1, 'slot:5': 1 }]);
  });

  it('is nothing a long rest sees the end of', () => {
    const spells = caster({ 'lesser-restoration': 2, 'greater-restoration': 5 }, { 2: 3, 5: 3 });
    const { battle, me, ill } = party(
      '5.2.1',
      spells,
      { name: 'dart', from: 'foe', condition: 'poisoned', turns: 4800 },
      { name: 'cold', from: 'foe', condition: 'exhaustion' },
      { name: 'dust', from: 'foe', condition: 'blinded', until: 'longRest' },
      { name: 'fog', from: 'foe', condition: 'deafened', until: 'shortRest' }
    );
    Object.assign(ill, { maxHp: 90, sapped: [{ name: 'Drain', from: 'foe', amount: 10, till: 'rest' }] });
    expect(cureAtRest(battle, rolls())).toEqual([]);
    expect([me.used, ill.effects.length, exhaustionOf(ill)]).toEqual([{}, 4, 1]);
    ill.effects[0].turns = 4801;
    cureAtRest(battle, rolls());
    expect([me.used, ill.effects.length]).toEqual([{ 'slot:2': 1 }, 3]);
  });

  it('is by a touch as well, of those the touch is for alone: a disease of others, and no kind it does nothing to', () => {
    const touch: SmallAction = { kind: 'heal', name: 'Touch', text: '', range: 5, lifts: ['disease'], perDay: 3 };
    const curedBy = (more: Partial<SmallAction>, type = 'humanoid'): number[] => {
      const { battle, me, ill } = party('5.1', dummy({ actions: [{ ...touch, ...more }] }), {
        ...CURSE,
        ails: 'disease',
      });
      me.effects.push({ ...CURSE, ails: 'disease' });
      Object.assign(ill, { creature: { ...ill.creature, type } });
      cureAtRest(battle, rolls());
      return [me, ill].map(({ effects }) => effects.length);
    };
    expect(curedBy({})).toEqual([0, 0]);
    expect(curedBy({ on: 'others' })).toEqual([1, 0]);
    expect(curedBy({ on: 'self' })).toEqual([0, 1]);
    expect(curedBy({ spares: ['undead'] }, 'undead')).toEqual([0, 1]);
  });

  it('is seen to as the rest is over by one who readies what cures it in place of another spell for the day', () => {
    const { battle, me, ill } = party('5.1', preparing({ bless: 1, 'cure-wounds': 1 }, { 1: 1, 3: 1, 4: 1 }), CURSE);
    expect(cureAtRest(battle, rolls())).toEqual([]);
    expect(ill.effects).toHaveLength(1);
    const beats = cureAtRest(battle, rolls(), true);
    expect(beats.map(({ is }) => is)).toEqual(['readied', 'use', 'boon']);
    expect(beats[0]).toEqual({ is: 'readied', who: 'me', spell: 'remove-curse', instead: 'bless' });
    expect([ill.effects, me.used, readyOf(me)]).toEqual([[], { 'slot:3': 1 }, ['remove-curse', 'cure-wounds']]);
    expect(me.readied).toEqual([{ spell: { spell: 'remove-curse', slot: 3 }, instead: { spell: 'bless', slot: 1 } }]);
    restLong(me, '5.1');
    expect([me.readied, readyOf(me)]).toEqual([undefined, ['bless', 'cure-wounds']]);
  });

  it('is done with what is at hand before anything is readied, and with one readied as long as that has slots', () => {
    const { battle, me, ill } = party('5.1', preparing({ bless: 1 }, { 3: 1, 4: 1 }), CURSE);
    me.effects.push({ ...CURSE, boon: {} });
    battle.fighters.push({ ...ill, id: 'other', effects: [{ ...CURSE }] });
    const beats = cureAtRest(battle, rolls(), true);
    expect(beats.filter(({ is }) => is === 'readied')).toHaveLength(1);
    expect(battle.fighters.map(({ effects }) => effects.length)).toEqual([0, 0, 1]);
    const known = party('5.1', preparing({ 'remove-curse': 3, bless: 1 }, { 3: 1 }), CURSE);
    expect(cureAtRest(known.battle, rolls(), true).map(({ is }) => is)).toEqual(['use', 'boon']);
  });

  it('is readied for by whoever can by the lowest slot, and by nobody whom a curse keeps from resting', () => {
    const by = (change: (me: Fighter) => void): string[] => {
      const { battle, me, ill } = party('5.1', preparing({ bless: 1 }, { 4: 1 }), CURSE);
      const other = { ...ill, id: 'other', effects: [], creature: preparing({ bless: 1 }, { 3: 1 }) };
      battle.fighters.push(other);
      change(other);
      expect(me.readied).toBeUndefined();
      return cureAtRest(battle, rolls(), true).flatMap((beat) => (beat.is === 'readied' ? [beat.who] : []));
    };
    expect(by(() => undefined)).toEqual(['other']);
    expect(by((other) => (other.used = { 'slot:3': 1 }))).toEqual(['me']);
    expect(by((other) => other.effects.push({ name: 'x', from: 'foe', noRest: 'longRest', turns: 5 }))).toEqual(['me']);
  });

  it('is readied for no oftener than one may change its spells at a rest, and never where it has nothing to give up', () => {
    const sick: EffectOn = { ...CURSE, name: 'Bite', ails: 'disease', boon: {} };
    const left = (more: Partial<Readying>): number => {
      const { battle, ill } = party('5.1', preparing({ bless: 1, bane: 1 }, { 2: 1, 3: 1 }, more), CURSE, sick);
      cureAtRest(battle, rolls(), true);
      return ill.effects.length;
    };
    expect([left({}), left({ most: 1 }), left({ spares: ['bless'] }), left({ spares: [] })]).toEqual([0, 1, 1, 2]);
  });

  it('is left be where nobody can see to it: with no slot left, or helpless, or dead', () => {
    const helpless = (change: (me: Fighter) => void): number => {
      const { battle, me, ill } = party('5.1', caster({ 'remove-curse': 3 }, { 3: 1 }), CURSE);
      change(me);
      cureAtRest(battle, rolls());
      return ill.effects.length;
    };
    expect(helpless(() => undefined)).toBe(0);
    expect(helpless((me) => (me.used = { 'slot:3': 1 }))).toBe(1);
    expect(helpless((me) => me.effects.push({ name: 'x', from: 'foe', condition: 'paralyzed', turns: 5 }))).toBe(1);
    expect(helpless((me) => (me.dead = true))).toBe(1);
  });
});
