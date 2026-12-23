import { type Battle, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { areaOfSpell, castSpell, mayPutAreaAt } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { canSee } from '@axe/domain/rules5e/conditions';
import {
  cellsToPutAt,
  doByHand,
  handReach,
  handUsesOf,
  picksWith,
  picksWithout,
  prospectsOf,
} from '@axe/domain/rules5e/hand';
import { bring } from '@axe/domain/rules5e/harm';
import { type ConditionName, METAL_CLAD, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { usesOf } from '@axe/domain/rules5e/uses';
import { mayStepTo } from '@axe/domain/rules5e/walking';
import { layWall } from '@axe/domain/rules5e/walls';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const cellAt = (col: number, row: number): number => row * 20 + col;

interface Met {
  battle: Battle;
  me: Fighter;
  lay: (who: string, ...conditions: ConditionName[]) => void;
}

/** One who knows a spell, with a foe three cells off, a friend beside it, and whoever else stands on its row. */
function met(edition: RulesEdition, spell: string, slot: number, foes: Record<string, number> = { foe: 8 }): Met {
  const known = casterOf({ [spell]: slot }, { hp: 100 });
  const battle = battleOf(
    [
      ['me', known, 5, 5],
      ['friend', dummy({ hp: 100 }), 5, 6],
      ...Object.entries(foes).map(([id, col]) => [id, dummy({ hp: 200 }), col, 5] as const),
    ],
    { edition }
  );
  battle.leisure = true;
  const lay: Met['lay'] = (who, ...conditions) => {
    for (const is of conditions) bring(battle, fighterIn(battle, who), { is }, { name: 'x', by: 'nobody' });
  };
  return { battle, me: fighterIn(battle, 'me'), lay };
}

/** Whether a spell is cast by hand at some, the first of its ways where it has several. */
function casts({ battle, me }: Met, spell: string, targets: string[]): boolean {
  me.spent = freshTurn();
  const found = handUsesOf(battle, me).find(({ key }) => key.includes(`spell/${spell}/`));
  return found !== undefined && doByHand(battle, me, { key: found.key, targets }, rolls()) !== null;
}

describe('a spell cast at a creature its caster can see', () => {
  it.each(EDITIONS)('is cast at nobody by one who is blinded, but at whoever it touches (%s)', (edition) => {
    const seeing = met(edition, 'hold-person', 2);
    expect(casts(seeing, 'hold-person', ['foe'])).toBe(true);
    const blind = met(edition, 'hold-person', 2);
    blind.lay('me', 'blinded');
    expect(casts(blind, 'hold-person', ['foe'])).toBe(false);
    const touching = met(edition, 'inflict-wounds', 1, { foe: 6 });
    touching.lay('me', 'blinded');
    expect(casts(touching, 'inflict-wounds', ['foe'])).toBe(true);
  });

  it.each(EDITIONS)('goes at no one unseen, unless its caster sees such as are (%s)', (edition) => {
    const hidden = met(edition, 'hold-person', 2);
    hidden.lay('foe', 'invisible');
    expect(casts(hidden, 'hold-person', ['foe'])).toBe(false);
    hidden.me.effects.push({ name: 'see-invisibility', from: 'me', boon: { seesInvisible: true } });
    expect(casts(hidden, 'hold-person', ['foe'])).toBe(true);
  });

  it('is cast at no one unseen in the very space of its caster, who feels them there no better', () => {
    const { battle, me, lay } = met('5.2.1', 'hold-person', 2, { foe: 5 });
    const foe = fighterIn(battle, 'foe');
    expect(canSee(battle, me, foe)).toBe(true);
    lay('foe', 'invisible');
    expect(canSee(battle, me, foe)).toBe(false);
    const other = met('5.2.1', 'hold-person', 2, { foe: 5 });
    other.lay('me', 'blinded');
    expect([
      canSee(other.battle, other.me, fighterIn(other.battle, 'foe')),
      canSee(other.battle, other.me, other.me),
    ]).toEqual([false, true]);
  });

  it.each(EDITIONS)('mends nobody its caster does not see, but its caster (%s)', (edition) => {
    const blind = met(edition, 'healing-word', 1);
    blind.lay('me', 'blinded');
    for (const one of ['me', 'friend']) fighterIn(blind.battle, one).hp = 10;
    expect(casts(blind, 'healing-word', ['friend'])).toBe(false);
    expect(casts(blind, 'healing-word', ['me'])).toBe(true);
  });

  it.each(EDITIONS)('is cast by one that casts it by itself at the foe it sees alone (%s)', (edition) => {
    const one = met(edition, 'hold-person', 2, { foe: 8, foe2: 9 });
    const aimed = () => {
      const use = usesOf(one.battle, one.me, 'action').find(({ cast }) => cast?.spell.id === 'hold-person')!;
      return bestAim(one.battle, one.me, use, temperOf(one.me)).aim.targets;
    };
    one.lay('foe', 'invisible');
    expect(aimed()).toEqual(['foe2']);
  });

  it('may be cast at one its caster but hears where the newer rules let it', () => {
    const mocks = (edition: RulesEdition, ...conditions: ConditionName[]): boolean => {
      const one = met(edition, 'vicious-mockery', 0);
      one.lay('me', ...conditions);
      return casts(one, 'vicious-mockery', ['foe']);
    };
    expect([mocks('5.1'), mocks('5.1', 'blinded')]).toEqual([true, false]);
    expect([mocks('5.2.1', 'blinded'), mocks('5.2.1', 'deafened')]).toEqual([true, true]);
    expect(mocks('5.2.1', 'blinded', 'deafened')).toBe(false);
  });

  it('burns on through the metal it heats, seen again or not', () => {
    for (const edition of EDITIONS) {
      const one = met(edition, 'heat-metal', 2);
      const foe = fighterIn(one.battle, 'foe');
      foe.creature = { ...foe.creature, tags: ['armoured', METAL_CLAD] };
      expect(casts(one, 'heat-metal', ['foe'])).toBe(true);
      one.lay('me', 'blinded');
      one.me.spent = freshTurn();
      one.battle.round += 1;
      const again = usesOf(one.battle, one.me, 'bonus').find(({ cast }) => cast?.spell.id === 'heat-metal')!;
      const was = foe.hp;
      castSpell(one.battle, one.me, again, {}, rolls());
      expect([edition, foe.hp < was]).toEqual([edition, true]);
    }
  });
});

describe('a spell put at a place its caster can see', () => {
  it.each(EDITIONS)('is put nowhere by one who is blinded, where another is that asks no sight (%s)', (edition) => {
    const cells = (spell: string, slot: number, ...conditions: ConditionName[]): number => {
      const one = met(edition, spell, slot);
      one.lay('me', ...conditions);
      const { key } = handUsesOf(one.battle, one.me).find((each) => each.key.includes(`spell/${spell}/`))!;
      return cellsToPutAt(one.battle, one.me, key).length;
    };
    expect(cells('black-tentacles', 4)).toBeGreaterThan(0);
    expect(cells('black-tentacles', 4, 'blinded')).toBe(0);
    expect(cells('fireball', 3, 'blinded')).toBeGreaterThan(0);
    expect(cells('misty-step', 2)).toBeGreaterThan(0);
    expect(cells('misty-step', 2, 'blinded')).toBe(0);
    expect(cells('dimension-door', 4, 'blinded')).toBeGreaterThan(0);
  });

  it.each(EDITIONS)('is put at no cell it is too dark for its caster to see (%s)', (edition) => {
    const { battle, me } = met(edition, 'misty-step', 2);
    const cells = battle.ground.cells.slice();
    cells[cellAt(5, 9)] |= GROUND.dark;
    battle.ground = { ...battle.ground, cells };
    const area = areaOfSpell(rulesShelf(edition).spellOf('black-tentacles')!)!;
    const each = (col: number, row: number) => [
      mayPutAreaAt(battle, me, area, cellAt(col, row)),
      mayStepTo(battle, me, cellAt(col, row), 30),
      mayStepTo(battle, me, cellAt(col, row), 30, true),
    ];
    expect(each(5, 9)).toEqual([false, false, true]);
    expect(each(6, 9)).toEqual([true, true, true]);
  });

  it.each(EDITIONS)('is a wall laid about a middle it sees, and a gate all of which it sees (%s)', (edition) => {
    const { battle, me } = met(edition, 'prismatic-wall', 9, {});
    const fault = (id: string, dark: readonly number[]) => {
      const cells = openGround(20, 20).cells.slice();
      for (const col of dark) cells[cellAt(col, 9)] |= GROUND.dark;
      battle.ground = { ...battle.ground, cells };
      const spell = rulesShelf(edition).spellOf(id)!;
      return layWall(battle, me, spell, { points: [cellAt(8, 9), cellAt(11, 9)] }).fault;
    };
    for (const id of ['prismatic-wall', 'gate']) expect([id, fault(id, [])]).toEqual([id, undefined]);
    const middle = edition === '5.1' ? 'unseen' : undefined;
    expect([fault('prismatic-wall', [9]), fault('prismatic-wall', [11])]).toEqual([middle, undefined]);
    expect([fault('gate', [9]), fault('gate', [11])]).toEqual(['unseen', 'unseen']);
  });
});

describe('lightning that goes on from the first it strikes', () => {
  const CHAIN = 'chain-lightning';
  const hurtBy = (one: Met, targets: string[]): string[] => {
    const use = usesOf(one.battle, one.me, 'action').find(({ cast }) => cast?.spell.id === CHAIN)!;
    castSpell(one.battle, one.me, use, { targets }, rolls());
    return one.battle.fighters.filter(({ hp, maxHp }) => hp < maxHp).map(({ id }) => id);
  };

  it.each(EDITIONS)('goes to those within 30 feet of that one alone (%s)', (edition) => {
    const one = met(edition, CHAIN, 6, { foe: 9, 'foe-near': 15, 'foe-far': 16 });
    expect(casts(one, CHAIN, ['foe', 'foe-far'])).toBe(false);
    expect(casts(one, CHAIN, ['foe', 'foe-near'])).toBe(true);
    expect(
      hurtBy(met(edition, CHAIN, 6, { foe: 9, 'foe-near': 15, 'foe-far': 16 }), ['foe', 'foe-near', 'foe-far'])
    ).toEqual(['foe', 'foe-near']);
  });

  it.each(EDITIONS)('has to be cast at one its caster sees, and goes on to others unseen (%s)', (edition) => {
    const one = met(edition, CHAIN, 6, { foe: 9, foe2: 11 });
    one.lay('foe2', 'invisible');
    expect(casts(one, CHAIN, ['foe2', 'foe'])).toBe(false);
    expect(casts(one, CHAIN, ['foe', 'foe2'])).toBe(true);
    const other = met(edition, CHAIN, 6, { foe: 9, foe2: 11 });
    other.lay('foe2', 'invisible');
    expect(hurtBy(other, ['foe2', 'foe'])).toEqual(['foe']);
    const again = met(edition, CHAIN, 6, { foe: 9, foe2: 11 });
    again.lay('foe2', 'invisible');
    expect(hurtBy(again, ['foe', 'foe2'])).toEqual(['foe', 'foe2']);
  });

  it.each(EDITIONS)('goes round no corner from that one, but past what its caster is behind (%s)', (edition) => {
    const one = met(edition, CHAIN, 6, { foe: 9, foe2: 11 });
    const cells = one.battle.ground.cells.slice();
    for (let row = 0; row < 20; row++) cells[cellAt(10, row)] |= GROUND.solid | GROUND.opaque;
    one.battle.ground = { ...one.battle.ground, cells };
    expect(casts(one, CHAIN, ['foe', 'foe2'])).toBe(false);
    expect(casts(one, CHAIN, ['foe'])).toBe(true);
  });

  it('shows, once the first is picked, whom it goes on to from there', () => {
    const { battle, me, lay } = met('5.2.1', CHAIN, 6, { foe: 9, foe2: 14, foe3: 17 });
    lay('foe2', 'invisible');
    const { key } = handUsesOf(battle, me).find((each) => each.key.includes(CHAIN))!;
    const shown = (first?: string) =>
      prospectsOf(battle, me, key, handReach(battle, me), { first }).map(({ who }) => who);
    expect(shown().sort()).toEqual(['foe', 'foe3']);
    expect(shown('foe').sort()).toEqual(['foe', 'foe2']);
    expect(shown('foe3').sort()).toEqual(['foe2', 'foe3']);
  });

  it('keeps the first of those picked, and nobody once that one is put out', () => {
    const { battle, me } = met('5.2.1', CHAIN, 6, { a: 9, b: 10, c: 11, d: 12 });
    const { key } = handUsesOf(battle, me).find((each) => each.key.includes(CHAIN))!;
    expect(picksWith(battle, me, key, ['a', 'b', 'c'], 'd', 3)).toEqual(['a', 'c', 'd']);
    expect(picksWith(battle, me, key, ['a'], 'd', 3)).toEqual(['a', 'd']);
    expect(picksWithout(battle, me, key, ['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
    expect(picksWithout(battle, me, key, ['a', 'b', 'c'], 'a')).toEqual([]);
    expect(picksWithout(battle, me, 'action/plain/dodge', ['a', 'b'], 'a')).toEqual(['b']);
    expect(picksWith(battle, me, 'action/plain/dodge', ['a', 'b'], 'c', 2)).toEqual(['b', 'c']);
  });

  it.each(EDITIONS)('is begun by one that casts it by itself where the most are near one it sees (%s)', (edition) => {
    const one = met(edition, CHAIN, 6, { foe: 6, foe2: 13, foe3: 15, foe4: 17 });
    one.lay('foe4', 'invisible');
    const use = usesOf(one.battle, one.me, 'action').find(({ cast }) => cast?.spell.id === CHAIN)!;
    const { targets = [] } = bestAim(one.battle, one.me, use, temperOf(one.me)).aim;
    expect(['foe2', 'foe3']).toContain(targets[0]);
    expect([...targets].sort()).toEqual(['foe2', 'foe3', 'foe4']);
  });
});
