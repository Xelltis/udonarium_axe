import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { bestAim, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { dropFought } from '@axe/domain/rules5e/conditions';
import { tendingOf } from '@axe/domain/rules5e/festering';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { STAKE } from '@axe/domain/rules5e/staking';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { doPlain, perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { HIT, ONE, under } from '@axe/testing/rules5e-met';

const SPEAR: AttackAction = {
  kind: 'attack',
  name: 'Spear',
  text: '',
  to: 'melee',
  weapon: true,
  bonus: 7,
  reach: 5,
  hit: { damage: [{ dice: '1d6+3', type: 'piercing' }] },
};

/** A monster in its resting place, with a hero beside it, whose turn it is, and another of its side. */
function beside(edition: RulesEdition, monster: string, over: Partial<Creature> = {}) {
  const battle = battleOf(
    [
      ['foe', rulesShelf(edition).monster(monster), 5, 5],
      ['hero', dummy({ scores: [14, 10, 10, 10, 10, 10], ...over }), 6, 5],
      ['foe2', dummy(), 4, 5],
    ],
    { edition }
  );
  const [foe, hero, friend] = ['foe', 'hero', 'foe2'].map((id) => fighterIn(battle, id));
  foe.rests = foe.at;
  battle.turn = 'hero';
  return { battle, foe, hero, friend };
}

const stakesOf = (battle: Battle, hero: Fighter) => {
  hero.spent = freshTurn();
  return usesOf(battle, hero, 'action').filter(({ action }) => action.name === STAKE);
};

function helpless(foe: Fighter): void {
  foe.effects.push({ name: 'x', from: 'hero', condition: 'stunned' });
}

describe('a stake through the heart', () => {
  it('may be driven through that of a vampire that is incapacitated in its resting place alone', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, foe, hero } = beside(edition, 'vampire');
      expect(stakesOf(battle, hero), edition).toEqual([]);
      helpless(foe);
      expect(stakesOf(battle, hero), edition).toHaveLength(1);
      hero.creature = { ...hero.creature, type: 'beast', actions: [] };
      expect(stakesOf(battle, hero), edition).toEqual([]);
      hero.creature = { ...hero.creature, type: 'humanoid' };
      expect(stakesOf(battle, hero), edition).toHaveLength(1);
      foe.rests = 0;
      expect(stakesOf(battle, hero), edition).toEqual([]);
    }
  });

  it('may be driven through that of a spawn by the newer rules wherever it is incapacitated', () => {
    const [older, newer] = (['5.1', '5.2.1'] as const).map((edition) => {
      const { battle, foe, hero } = beside(edition, 'vampire-spawn');
      foe.rests = 0;
      helpless(foe);
      return stakesOf(battle, hero).length;
    });
    expect([older, newer]).toEqual([0, 1]);
  });

  it('is struck with a stake of wood, unpractised, or with a weapon of one’s own that pierces where that will do', () => {
    const blow = (edition: RulesEdition, monster: string) => {
      const { battle, foe, hero } = beside(edition, monster, { actions: [SPEAR] });
      helpless(foe);
      const [{ action }] = stakesOf(battle, hero);
      return action.kind === 'attack' ? [action.bonus, action.hit?.damage?.[0].dice] : [];
    };
    expect(blow('5.2.1', 'vampire-spawn')).toEqual([7, '1d6+3']);
    expect(blow('5.2.1', 'vampire')).toEqual([2, '1d4+2']);
    expect(blow('5.1', 'vampire-spawn')).toEqual([2, '1d4+2']);
  });

  it('destroys a spawn, whatever hit points it has left, and does nothing as it misses', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, foe, hero } = beside(edition, 'vampire-spawn');
      helpless(foe);
      perform(battle, hero, stakesOf(battle, hero)[0], { targets: ['foe'] }, rolls(ONE, ONE));
      expect(foe.dead, edition).toBeUndefined();
      const beats = perform(battle, hero, stakesOf(battle, hero)[0], { targets: ['foe'] }, rolls(HIT, HIT));
      expect(foe.dead, edition).toBe(true);
      expect(beats).toContainEqual({ is: 'dead', who: 'foe' });
    }
  });

  it('has a vampire lie paralysed till somebody beside it pulls it out with an action', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, foe, hero, friend } = beside(edition, 'vampire');
      helpless(foe);
      perform(battle, hero, stakesOf(battle, hero)[0], { targets: ['foe'] }, rolls(HIT, HIT));
      foe.effects = foe.effects.filter(({ name }) => name !== 'x');
      expect([under(foe), foe.dead], edition).toEqual([['paralyzed'], undefined]);
      expect(stakesOf(battle, hero)).toEqual([]);

      battle.turn = 'foe2';
      expect(tendingOf(battle, friend, foe)?.chance).toBe(1);
      const pulled = doPlain(battle, friend, 'tend', 'action', rolls(), 'foe');
      expect(under(foe), edition).toEqual([]);
      expect(pulled).toContainEqual(
        expect.objectContaining({ is: 'condition', who: 'foe', condition: 'paralyzed', on: false })
      );
      expect(pulled.some(({ is }) => is === 'festers')).toBe(false);
    }
  });

  it('keeps a vampire paralysed after the fight as well, however long it is left in', () => {
    const { battle, foe, hero } = beside('5.2.1', 'vampire');
    helpless(foe);
    perform(battle, hero, stakesOf(battle, hero)[0], { targets: ['foe'] }, rolls(HIT, HIT));
    foe.effects = foe.effects.filter(({ name }) => name !== 'x');
    dropFought(foe);
    wearBetweenFights(battle, 3000, rolls());
    expect([under(foe), foe.hp > 0]).toEqual([['paralyzed'], true]);
  });

  it('is pulled out by one of its side who plays itself', () => {
    const { battle, foe, hero, friend } = beside('5.2.1', 'vampire');
    helpless(foe);
    perform(battle, hero, stakesOf(battle, hero)[0], { targets: ['foe'] }, rolls(HIT, HIT));
    foe.effects = foe.effects.filter(({ name }) => name !== 'x');
    beginTurn(battle, friend, rolls());
    takeStep(battle, friend, rolls());
    expect(under(foe)).toEqual([]);
  });

  it('is what a hero who plays himself does of all he may', () => {
    for (const [edition, monster] of [
      ['5.1', 'vampire-spawn'],
      ['5.2.1', 'vampire-spawn'],
      ['5.1', 'vampire'],
    ] as const) {
      const { battle, foe, hero } = beside(edition, monster);
      helpless(foe);
      const [stake] = stakesOf(battle, hero);
      const club = usesOf(battle, hero, 'action').find(({ action }) => action.name === 'Club')!;
      const [best, other] = [stake, club].map((use) => bestAim(battle, hero, use, temperOf(hero)).worth);
      expect(best, `${edition} ${monster}`).toBeGreaterThan(other);
    }
  });
});
