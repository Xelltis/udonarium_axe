import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { cutDeep, partsLost } from '@axe/domain/rules5e/lopping';
import { countDead, deadSeconds, raises } from '@axe/domain/rules5e/raising';
import { restLong } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { tendingOf } from '@axe/domain/rules5e/tending-aside';
import { wornBy } from '@axe/domain/rules5e/weariness';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const DAY_ROUNDS = 14400;

/** One who raises the dead beside a friend who has died, with gold enough for anything. */
function wake(
  spells: Record<string, number>,
  edition: RulesEdition = '5.2.1',
  over: Partial<Creature> = {}
): { battle: Battle; me: Fighter; lost: Fighter } {
  const battle = battleOf(
    [
      ['a', casterOf(spells, { hp: 80, ...over }), 0, 0],
      ['b', dummy({ hp: 40, type: 'humanoid' }), 1, 0],
    ],
    { edition }
  );
  const [me, lost] = ['a', 'b'].map((id) => fighterIn(battle, id));
  Object.assign(lost, { dead: true, hp: 0, diedOn: 1 });
  return { battle, me, lost };
}

/** Whether a spell has anybody to raise as things stand, cast with no fight on. */
function cast({ battle, me }: { battle: Battle; me: Fighter }, spell: string): boolean {
  const { key } = asideUsesOf(battle, me).find(({ name }) => name === spell)!;
  return doAside(battle, me, { key, targets: ['b'] }, rolls()) !== null;
}

describe('raising the dead', () => {
  it.each(BOOKS)('counts how long somebody has been dead through a fight and after it, by %s', (edition) => {
    const { battle, lost } = wake({ revivify: 3 }, edition);
    battle.round = 4;
    expect(deadSeconds(battle, lost)).toBe(18);
    countDead(battle);
    lost.diedOn = undefined;
    battle.round = 1;
    expect(deadSeconds(battle, lost)).toBe(18);
    wearBetweenFights(battle, 7, rolls());
    expect(lost.deadFor).toBe(60);
    const spell = rulesShelf(edition).spellOf('revivify')!;
    expect(raises(battle, spell, lost)).toBe(true);
    wearBetweenFights(battle, 1, rolls());
    expect(raises(battle, spell, lost)).toBe(false);
  });

  it('counts none of the rounds of a fight for a body kept as it was', () => {
    const { battle, lost } = wake({ revivify: 3 });
    battle.round = 4;
    lost.deadFor = 6;
    lost.effects.push({ name: 'gentle-repose', from: 'a', boon: { reposes: true } });
    expect(deadSeconds(battle, lost)).toBe(6);
  });

  it.each(BOOKS)('gives back a hit point within a minute by the first of the spells, by %s', (edition) => {
    const fresh = wake({ revivify: 3 }, edition);
    fresh.battle.goods = { 'material/diamond/300': 1 };
    expect(cast(fresh, 'revivify')).toBe(true);
    expect([fresh.lost.dead, fresh.lost.hp, fresh.battle.goods]).toEqual([undefined, 1, {}]);
    const late = wake({ revivify: 3 }, edition);
    late.lost.deadFor = 66;
    expect(cast(late, 'revivify')).toBe(false);
  });

  it.each([
    ['raise-dead', 5, 10 * 86_400, 1, 4],
    ['resurrection', 7, 36_500 * 86_400, 40, 4],
    ['true-resurrection', 9, 73_000 * 86_400, 40, 0],
  ] as const)(
    'raises by %s one who died that long ago and no longer, with what it leaves on them',
    (...[id, level, within, hp, ordeal]) => {
      for (const edition of BOOKS) {
        const party = wake({ [id]: level }, edition);
        party.lost.deadFor = within + 6;
        expect(cast(party, id)).toBe(false);
        party.lost.deadFor = within;
        expect(cast(party, id)).toBe(true);
        expect([party.lost.dead, party.lost.deadFor, party.lost.hp]).toEqual([undefined, undefined, hp]);
        expect(wornBy(party.battle, party.lost)).toEqual({ d20: ordeal, feet: 0 });
      }
    }
  );

  it('eases the ordeal of coming back by one with each long rest, and no other way', () => {
    const party = wake({ 'raise-dead': 5 });
    cast(party, 'raise-dead');
    const { battle, lost } = party;
    wearBetweenFights(battle, DAY_ROUNDS * 3, rolls());
    expect(wornBy(battle, lost).d20).toBe(4);
    const left = [1, 2, 3, 4].map(() => {
      restLong(lost, '5.2.1');
      return wornBy(battle, lost).d20;
    });
    expect(left).toEqual([3, 2, 1, 0]);
    expect(lost.effects.some(({ name }) => name === 'raise-dead')).toBe(false);
  });

  it('takes the poison out of whom it raises, and the diseases by the older rules or the greatest of them', () => {
    const ails = (edition: RulesEdition, id: string, level: number): string[] => {
      const party = wake({ [id]: level }, edition);
      party.lost.effects.push(
        { name: 'venom', from: 'foe', condition: 'poisoned', until: 'cured' },
        { name: 'plague', from: 'foe', until: 'cured', ails: 'disease' },
        { name: 'hex', from: 'foe', until: 'cured', ails: 'curse' }
      );
      cast(party, id);
      return party.lost.effects.map(({ name }) => name).filter((name) => ['venom', 'plague', 'hex'].includes(name));
    };
    expect(ails('5.1', 'raise-dead', 5)).toEqual(['hex']);
    expect(ails('5.2.1', 'raise-dead', 5)).toEqual(['plague', 'hex']);
    expect(ails('5.2.1', 'true-resurrection', 9)).toEqual([]);
  });

  it('gives a head back by what makes the body anew alone, and a body to dust by the greatest alone', () => {
    const raisedBy = (id: string, how: Partial<Fighter>): boolean => {
      const { battle, lost } = wake({ [id]: 5 });
      return raises(battle, rulesShelf('5.2.1').spellOf(id)!, Object.assign(lost, how));
    };
    const all = ['revivify', 'raise-dead', 'resurrection', 'true-resurrection'];
    expect(all.map((id) => raisedBy(id, { headless: true }))).toEqual([false, false, true, true]);
    expect(all.map((id) => raisedBy(id, { dust: true }))).toEqual([false, false, false, true]);
  });

  it.each(BOOKS)('wears whoever raises one dead for a year by it till a long rest, by %s', (edition) => {
    const year = 365 * 86_400;
    const taxed = (id: string, level: number, deadFor: number): Fighter => {
      const party = wake({ [id]: level, bless: 1 }, edition);
      party.lost.deadFor = deadFor;
      expect(cast(party, id)).toBe(true);
      return party.me;
    };
    expect(taxed('resurrection', 7, year - 6).effects).toEqual([]);
    expect(taxed('true-resurrection', 9, year * 2).effects).toEqual([]);
    const me = taxed('resurrection', 7, year);
    const [{ boon }] = me.effects;
    expect(boon).toMatchObject({ noSpells: true, attacksBadly: true, checksBadly: true });
    expect(boon?.savesBadly).toHaveLength(6);
    restLong(me, edition);
    expect(me.effects).toEqual([]);
  });

  it.each(BOOKS)('gives back what was cut off the dead by what makes the body anew alone, by %s', (edition) => {
    const whole = (id: string, level: number): boolean => {
      const party = wake({ [id]: level }, edition);
      const { battle, lost } = party;
      lost.dead = undefined;
      cutDeep(battle, lost, { lops: true }, { name: 'Sharp Sword', by: 'a' }, rolls([20, 20]));
      lost.dead = true;
      expect(cast(party, id)).toBe(true);
      return partsLost(lost) === 0;
    };
    expect([whole('raise-dead', 5), whole('resurrection', 7)]).toEqual([false, true]);
  });

  it.each(BOOKS)('stops the time of the dead whose body is kept as it was, for ten days, by %s', (edition) => {
    const party = wake({ revivify: 3, 'gentle-repose': 2 }, edition);
    const { battle, lost } = party;
    lost.deadFor = 30;
    expect(cast(party, 'gentle-repose')).toBe(true);
    wearBetweenFights(battle, DAY_ROUNDS * 9, rolls());
    expect([lost.deadFor, raises(battle, rulesShelf(edition).spellOf('revivify')!, lost)]).toEqual([30, true]);
    wearBetweenFights(battle, DAY_ROUNDS * 2, rolls());
    expect(lost.deadFor).toBe(30 + DAY_ROUNDS * 6);
    expect(lost.effects.some(({ name }) => name === 'gentle-repose')).toBe(false);
  });

  it.each([
    ['5.1', [3, 100], 3, 'dragonborn'],
    ['5.1', [77, 100], 77, 'human'],
    ['5.1', [100, 100], 100, 'tiefling'],
    ['5.2.1', [1, 10], 6, 'goliath'],
  ] as const)(
    'makes a new body by a druid’s spell, of a people a die says, by %s for %o',
    (...[edition, die, face, as]) => {
      const party = wake({ reincarnate: 5 }, edition);
      const { battle, me, lost } = party;
      battle.goods = { 'material/rare-oils': 2000 };
      lost.headless = true;
      lost.deadFor = 9 * 86_400;
      const { key } = asideUsesOf(battle, me).find(({ name }) => name === 'reincarnate')!;
      const beats = doAside(battle, me, { key, targets: ['b'] }, rolls(die, [6, 10]))!;
      expect([lost.dead, lost.hp, partsLost(lost), battle.goods?.['material/rare-oils']]).toEqual([
        undefined,
        40,
        0,
        1000,
      ]);
      const wrought = { is: 'reborn', face, as };
      expect(beats).toContainEqual({ is: 'works', who: 'b', name: 'reincarnate', wrought });
      expect(lost.effects.some(({ boon }) => boon?.ordeal)).toBe(false);
    }
  );

  it.each(BOOKS)('makes a new body for none but humanoids, dead no longer than ten days, by %s', (edition) => {
    const beast = wake({ reincarnate: 5 }, edition);
    beast.lost.creature = { ...beast.lost.creature, type: 'beast' };
    const late = wake({ reincarnate: 5 }, edition);
    late.lost.deadFor = 10 * 86_400 + 6;
    const dust = wake({ reincarnate: 5 }, edition);
    dust.lost.dust = true;
    expect([beast, late, dust].map((party) => cast(party, 'reincarnate'))).toEqual([false, false, false]);
  });

  it.each(BOOKS)('raises nobody undead by the first of the spells that raise, nor by the next, by %s', (edition) => {
    const raised = (spell: string, level: number, type: Creature['type']): boolean => {
      const party = wake({ [spell]: level }, edition);
      party.lost.creature = { ...party.lost.creature, type };
      return cast(party, spell);
    };
    expect([raised('raise-dead', 5, 'undead'), raised('raise-dead', 5, 'beast')]).toEqual([false, true]);
    expect([raised('resurrection', 7, 'undead'), raised('resurrection', 7, 'beast')]).toEqual([false, true]);
  });

  it('is what one who acts by itself does before all else, or keeps the body for it where it cannot', () => {
    const party = wake({ revivify: 3, 'gentle-repose': 2, 'cure-wounds': 1 });
    const [battle, me] = [party.battle, party.me];
    expect(tendingOf(battle, me)).toMatchObject({ targets: ['b'], key: expect.stringContaining('revivify') });
    battle.goods = {};
    const order = tendingOf(battle, me)!;
    expect(order).toMatchObject({ targets: ['b'], key: expect.stringContaining('gentle-repose') });
    doAside(battle, me, order, rolls());
    expect(tendingOf(battle, me)).toBeNull();
  });
});
