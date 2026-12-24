import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import { type Battle, type Beat, type Fighter, freshTurn, hasCondition } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { canSee, seesTrueForm } from '@axe/domain/rules5e/conditions';
import { hurt } from '@axe/domain/rules5e/harm';
import type { Creature, DamageKind, RulesEdition, Struck } from '@axe/domain/rules5e/rules-data';
import { modifierOf } from '@axe/domain/rules5e/rules-data';
import { walk } from '@axe/domain/rules5e/walking';
import { type Faced, facing, handDoes, heroOf, offered, warlockWith } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const SHADOWS = 'One with Shadows';

/** A warlock of the fifth level that has been taught something, the first there is among those built by chance. */
function taught(what: string, edition: RulesEdition): Creature {
  for (let at = 0; at < 200; at++) {
    const made = adventurerOf('warlock', 5, edition, { spells: rulesShelf(edition).spells, seed: `seed-${at}` });
    if (made.traits?.some(({ name }) => name === what)) return made;
  }
  throw new Error(`nobody is taught ${what}`);
}

describe('Dark One’s Blessing', () => {
  /** The temporary hit points a warlock has once a friend of its fells a foe so many cells off. */
  function fedAt(cells: number, edition: RulesEdition, by = 'friend'): number {
    const battle = battleOf(
      [
        ['me', heroOf('warlock', 5, edition), 1, 5],
        ['foe', dummy({ hp: 5 }), 1 + cells, 5],
        ['friend', dummy(), 2 + cells, 5],
      ],
      { edition }
    );
    const me = fighterIn(battle, 'me');
    hurt(battle, fighterIn(battle, 'foe'), [{ type: 'slashing', amount: 30 }], { by, name: 'Blow' }, rolls());
    return me.tempHp;
  }

  it('feeds on what somebody else fells within 10 feet by the newer rules alone', () => {
    const own = fedAt(6, '5.2.1', 'me');
    expect(own).toBeGreaterThan(5);
    expect([fedAt(2, '5.2.1'), fedAt(3, '5.2.1'), fedAt(2, '5.1')]).toEqual([own, 0, 0]);
  });
});

describe('One with Shadows', () => {
  /** A warlock taught it as its turn begins, in the light or in light so dim. */
  function warlock(edition: RulesEdition, isDim: boolean): Faced {
    const at = facing(taught(SHADOWS, edition), edition);
    if (isDim) at.battle.ground.cells.fill(GROUND.dim);
    return at;
  }

  const isReady = (battle: Battle, who: Fighter, name: string, isFree: boolean): boolean =>
    offered(battle, who, name).some((use) => use.isReady && (use.slot === undefined) === isFree);

  const isInvisible = ({ me }: Faced): boolean => hasCondition(me, 'invisible');

  it('casts Invisibility on the warlock alone without a slot, out of bright light, by the newer rules', () => {
    const [lit, dim] = [warlock('5.2.1', false), warlock('5.2.1', true)];
    expect([lit, dim].map(({ battle, me }) => isReady(battle, me, 'invisibility', true))).toEqual([false, true]);
    handDoes(dim.battle, dim.me, 'invisibility', { targets: ['me'] }, rolls(), ({ slot }) => slot === undefined);
    expect(isInvisible(dim)).toBe(true);
  });

  it('is an action out of bright light by the older rules', () => {
    const [lit, dim] = [warlock('5.1', false), warlock('5.1', true)];
    expect([lit, dim].map(({ battle, me }) => isReady(battle, me, SHADOWS, true))).toEqual([false, true]);
    handDoes(dim.battle, dim.me, SHADOWS);
    expect([isInvisible(dim), dim.me.spent.action]).toEqual([true, true]);
  });

  it.each([
    [
      'moves',
      ({ battle, me }: Faced): Beat[] => walk(battle, me, [me.at, me.at - battle.ground.grid.cols], 30, rolls()),
    ],
    [
      'takes an action',
      ({ battle, me }: Faced) => handDoes(battle, me, 'Dagger', { targets: ['foe'] }, rolls([2, 20], [2, 20])),
    ],
  ])('is over by the older rules once the warlock %s', (_, does) => {
    const at = warlock('5.1', true);
    handDoes(at.battle, at.me, SHADOWS);
    at.me.spent = freshTurn();
    expect(isInvisible(at)).toBe(true);
    does(at);
    expect(isInvisible(at)).toBe(false);
  });

  it('is not over by a bonus action', () => {
    const { battle, me } = facing(heroOf('monk', 5, '5.1'), '5.1');
    me.effects.push({ name: SHADOWS, from: 'me', boon: { endsOnAct: 'stirs' } });
    handDoes(battle, me, 'Patient Defense');
    expect(me.spent.bonus).toBe(true);
    expect(me.effects.map(({ name }) => name)).toContain(SHADOWS);
  });
});

describe('Fiendish Resilience', () => {
  const fiend = (edition: RulesEdition, kind?: string, level = 10): Creature =>
    heroOf('warlock', level, edition, kind ? { 'fiendish-resilience': kind } : {}, 'k2x9');
  /** What of twenty points of a kind of damage gets through to a warlock, off a weapon that is magical or not, or none. */
  function through(edition: RulesEdition, kind: string, type: DamageKind, metal?: 'magic' | 'silvered'): number {
    const { battle, me } = facing(fiend(edition, kind), edition);
    const struck: Struck = { by: 'weapon', ...(metal === 'silvered' ? { metal } : {}) };
    const from = { by: 'foe', name: 'Blow', magical: metal === 'magic', struck };
    hurt(battle, me, [{ type, amount: 20 }], from, rolls());
    return me.maxHp - me.hp;
  }

  it('halves the kind of damage it chose, and no other', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      expect([through(edition, 'fire', 'fire'), through(edition, 'fire', 'cold')]).toEqual([10, 20]);
      expect(through(edition, 'cold', 'cold')).toBe(10);
    }
  });

  it('lets what a magical weapon or one of silver deals through by the older rules alone', () => {
    expect(through('5.1', 'slashing', 'slashing', 'magic')).toBe(20);
    expect(through('5.1', 'slashing', 'slashing', 'silvered')).toBe(20);
    expect(through('5.2.1', 'slashing', 'slashing', 'silvered')).toBe(10);
    expect(through('5.1', 'slashing', 'slashing')).toBe(10);
    expect(through('5.2.1', 'slashing', 'slashing', 'magic')).toBe(10);
  });

  it('comes at the tenth level, and by the newer rules is of any kind but force', () => {
    expect(fiend('5.1', 'fire', 9).withstands).toBeUndefined();
    expect(fiend('5.1', 'force').withstands).toEqual(['force']);
    expect(fiend('5.2.1', 'force').resists).not.toContain('force');
  });
});

describe('Pact of the Tome', () => {
  it('has three cantrips and two rituals more ready by the newer rules, cast as spells of a warlock', () => {
    const { spellOf } = rulesShelf('5.2.1');
    const spellsOf = (creature: Creature) =>
      creature.actions!.flatMap((one) => (one.kind === 'spells' ? one.spells : [])).map(({ spell }) => spell);
    const reader = taught('Pact of the Tome', '5.2.1');
    const changes = reader.actions!.flatMap((one) => (one.kind === 'spells' ? (one.changes ?? []) : []));
    const [cantrips, rituals] = changes.map(({ gone }) => gone);
    expect(cantrips.map((id) => spellOf(id)!.level)).toEqual([0, 0, 0]);
    expect(rituals.map((id) => [spellOf(id)!.level, spellOf(id)!.ritual])).toEqual([
      [1, true],
      [1, true],
    ]);
    expect(spellsOf(reader)).toEqual(expect.arrayContaining([...cantrips, ...rituals]));
    expect(new Set(spellsOf(reader).filter((id) => cantrips.includes(id))).size).toBe(3);
  });
});

describe('Witch Sight', () => {
  /** A warlock that has learnt it with a foe so many cells off that something keeps out of sight. */
  function watching(cells: number, veil: string, more: Partial<Fighter['effects'][number]> = {}) {
    const battle = battleOf(
      [
        ['me', warlockWith('Witch Sight', 15, '5.1'), 1, 5],
        ['foe', dummy({ hp: 50 }), 1 + cells, 5],
      ],
      { edition: '5.1' }
    );
    const [me, foe] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe')];
    foe.effects.push({ name: veil, from: 'foe', condition: 'invisible', ...more });
    return { battle, me, foe };
  }

  it('sees within 30 feet whom a spell of illusion keeps out of sight', () => {
    const seen = [6, 7].map((cells) => {
      const { battle, me, foe } = watching(cells, 'invisibility');
      return canSee(battle, me, foe);
    });
    expect(seen).toEqual([true, false]);
  });

  it('sees no one that is out of sight by something else than such magic, or by that as well', () => {
    const { battle, me, foe } = watching(3, 'Shadow Stealth');
    expect(canSee(battle, me, foe)).toBe(false);
    foe.effects.push({ name: 'invisibility', from: 'foe', condition: 'invisible' });
    expect(canSee(battle, me, foe)).toBe(false);
  });

  it('sees what one that is disguised truly looks like, as nobody else does', () => {
    const { battle, me, foe } = watching(3, 'disguise-self', { condition: undefined, boon: { disguised: { dc: 15 } } });
    expect(seesTrueForm(battle, me, foe)).toBe(true);
    foe.at = 5 * 20 + 9;
    expect(seesTrueForm(battle, me, foe)).toBe(false);
    foe.effects = [];
    expect(seesTrueForm(battle, me, foe)).toBe(true);
    me.creature = heroOf('warlock', 15, '5.1');
    foe.at = 5 * 20 + 4;
    foe.effects.push({ name: 'disguise-self', from: 'foe', boon: { disguised: { dc: 15 } } });
    expect(seesTrueForm(battle, me, foe)).toBe(false);
  });
});

describe('Lessons of the First Ones', () => {
  it('has a warlock act the sooner by its proficiency bonus, and swap its place in the order', () => {
    const one = warlockWith('Lessons of the First Ones', 5);
    const plain = heroOf('warlock', 5);
    expect(one.initiative - modifierOf(one.scores[1])).toBe(3);
    expect(plain.initiative - modifierOf(plain.scores[1])).toBe(0);
    expect(one.traits?.some(({ does }) => does === 'swapsInitiative')).toBe(true);
  });
});

describe('Agonizing Blast and Repelling Blast taken for a cantrip of a weapon', () => {
  /** What its foe loses to True Strike, and how far along the board it is then, by one taught this with two others. */
  function struckBy(art: string): { lost: number; col: number } {
    const others = { 'invocation@1.1': 'eldritch-mind', 'invocation@2.1': 'armor-of-shadows' };
    const me = heroOf('warlock', 2, '5.2.1', { 'cantrip@1.1': 'true-strike', ...others, 'invocation@2.2': art });
    const { battle, foe } = facing(me);
    const from = foe.hp;
    handDoes(battle, fighterIn(battle, 'me'), 'true-strike', { targets: ['foe'] }, rolls([15, 20]));
    return { lost: from - foe.hp, col: foe.at % battle.ground.grid.cols };
  }

  it('hurt more with the blow, and push the one it hits', () => {
    const plain = struckBy('devils-sight');
    expect(plain.col).toBe(6);
    const { scores = [] } = heroOf('warlock', 2, '5.2.1');
    expect(struckBy('agonizing-blast+true-strike')).toEqual({ lost: plain.lost + modifierOf(scores[5]), col: 6 });
    expect(struckBy('repelling-blast+true-strike')).toEqual({ lost: plain.lost, col: 8 });
  });
});
