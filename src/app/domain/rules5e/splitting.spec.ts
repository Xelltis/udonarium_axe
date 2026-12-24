import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { footprintOf, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { hurt } from '@axe/domain/rules5e/harm';
import type { DamageKind, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;
const OOZES = ['black-pudding', 'ochre-jelly'] as const;

function alone(edition: RulesEdition, monster: string): Battle {
  return battleOf(
    [
      ['foe', rulesShelf(edition).monster(monster), 5, 5],
      ['a', dummy(), 12, 5],
    ],
    { edition }
  );
}

function struck(battle: Battle, amount: number, type: DamageKind, id = 'foe'): Beat[] {
  const harm = [{ type, amount, thrown: { dice: '', faces: [], total: amount } }] as never;
  return hurt(battle, fighterIn(battle, id), harm, { by: 'a', name: 'x' }, rolls());
}

const oozes = (battle: Battle): Fighter[] => battle.fighters.filter(({ side }) => side === 'foes');
const splitsIn = (beats: readonly Beat[]): number => beats.filter(({ is }) => is === 'splits').length;

describe('an ooze that splits', () => {
  it('is two of a smaller size with half its hit points each, once lightning or a blade is dealt to it', () => {
    for (const edition of EDITIONS) {
      for (const ooze of OOZES) {
        for (const kind of ['lightning', 'slashing'] as const) {
          const battle = alone(edition, ooze);
          const { hp, initiative } = fighterIn(battle, 'foe');
          const beats = struck(battle, 8, kind);
          expect(splitsIn(beats), `${edition} ${ooze} ${kind}`).toBe(1);
          const each = Math.floor(hp / 2);
          expect(oozes(battle).map((one) => [one.hp, one.maxHp, one.creature.size, one.span, one.initiative])).toEqual([
            [each, each, 'medium', 1, initiative],
            [each, each, 'medium', 1, initiative],
          ]);
        }
      }
    }
  });

  it('stands both in what was its space, and near that where it takes up all of it', () => {
    const battle = alone('5.1', 'ochre-jelly');
    const before = footprintOf(battle.ground.grid, fighterIn(battle, 'foe'));
    struck(battle, 5, 'slashing');
    const [one, other] = oozes(battle);
    expect(before).toEqual(expect.arrayContaining([one.at, other.at]));
    expect(one.at).not.toBe(other.at);

    struck(battle, 5, 'slashing', other.id);
    const ats = oozes(battle).map(({ at }) => at);
    expect(new Set(ats).size).toBe(3);
    expect(oozes(battle).map(({ creature }) => creature.size)).toEqual(['medium', 'small', 'small']);
  });

  it('is split by nothing else, but by the newer rules by becoming bloodied', () => {
    for (const [edition, count] of [
      ['5.1', 1],
      ['5.2.1', 2],
    ] as const) {
      const battle = alone(edition, 'black-pudding');
      const foe = fighterIn(battle, 'foe');
      struck(battle, 10, 'fire');
      expect(oozes(battle), edition).toHaveLength(1);
      foe.hp = Math.floor(foe.maxHp / 2) + 1;
      struck(battle, 10, 'fire');
      expect(oozes(battle), edition).toHaveLength(count);
    }
  });

  it('is bloodied only once, and not again by what it is dealt after', () => {
    const battle = alone('5.2.1', 'black-pudding');
    const foe = fighterIn(battle, 'foe');
    foe.hp = Math.floor(foe.maxHp / 2);
    struck(battle, 10, 'fire');
    expect(oozes(battle)).toHaveLength(1);
  });

  it('stays whole when it is small, has less than ten hit points left, or cannot react', () => {
    const count = (change: (foe: Fighter) => void): number => {
      const battle = alone('5.1', 'ochre-jelly');
      change(fighterIn(battle, 'foe'));
      struck(battle, 5, 'slashing');
      return oozes(battle).length;
    };
    expect(count(() => {})).toBe(2);
    expect(count((foe) => (foe.hp = 10))).toBe(2);
    expect(count((foe) => (foe.hp = 9))).toBe(1);
    expect(count((foe) => (foe.creature = { ...foe.creature, size: 'small' }))).toBe(1);
    expect(count((foe) => (foe.reacted = true))).toBe(1);
    expect(count((foe) => foe.effects.push({ name: 'x', from: 'a', condition: 'stunned' }))).toBe(1);
  });

  it('leaves behind what lay on it, and may split again each of itself', () => {
    const battle = alone('5.1', 'ochre-jelly');
    const foe = fighterIn(battle, 'foe');
    foe.effects.push({ name: 'x', from: 'a', condition: 'restrained' });
    struck(battle, 5, 'slashing');
    expect(foe.effects).toEqual([]);
    struck(battle, 5, 'slashing');
    expect(oozes(battle)).toHaveLength(3);
  });

  it('tells of the one that comes to stand beside it as of one called up, as small and as hurt as it is', () => {
    const battle = alone('5.1', 'ochre-jelly');
    const beats = struck(battle, 5, 'slashing');
    const [one, other] = oozes(battle);
    expect(beats).toContainEqual({ is: 'splits', who: 'foe', as: other.id, name: 'Split', size: 'medium', hp: one.hp });
    expect(beats).toContainEqual(
      expect.objectContaining({
        is: 'summon',
        who: 'foe',
        as: other.id,
        called: { id: 'ochre-jelly' },
        at: other.at,
        less: { size: 'medium', hp: other.hp },
      })
    );
  });

  it('stays whole with no room for two of it', () => {
    const battle = alone('5.1', 'ochre-jelly');
    const foe = fighterIn(battle, 'foe');
    foe.creature = { ...foe.creature, size: 'medium' };
    foe.span = 1;
    const ground = openGround(20, 20);
    battle.ground = { ...ground, cells: new Uint16Array(ground.cells).fill(GROUND.solid) };
    battle.ground.cells[foe.at] = ground.cells[foe.at];
    struck(battle, 5, 'slashing');
    expect(oozes(battle)).toHaveLength(1);
  });
});
