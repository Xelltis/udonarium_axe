import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn, hasCondition } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import type { Aim } from '@axe/domain/rules5e/blows';
import { findsOut, isDimTo, lookModeOf, passivePerceptionOf } from '@axe/domain/rules5e/conditions';
import { bring } from '@axe/domain/rules5e/harm';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { enterStanding } from '@axe/domain/rules5e/standing-spells';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { othersInTheWay, stepsOf } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { met, ONE, TWENTY, useOf } from '@axe/testing/rules5e-met';
import { describe, expect, it } from 'vitest';

const COLS = 20;
const cell = (col: number, row: number) => row * COLS + col;
const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];

/** The level each spell of a test is cast at. */
const SPELLS = {
  'black-tentacles': 4,
  'conjure-minor-elementals': 4,
  entangle: 1,
  'faerie-fire': 1,
  'freedom-of-movement': 4,
  grease: 1,
  'ice-storm': 4,
  'insect-plague': 5,
  'sleet-storm': 3,
  'spirit-guardians': 3,
  web: 2,
};

/** One who casts spells at (2, 10), and one it is against at (10, 10). */
function against(edition: RulesEdition, foe: Creature = dummy({ hp: 300 })) {
  const { 'conjure-minor-elementals': about, ...known } = SPELLS;
  const spells = edition === '5.1' ? known : { ...known, 'conjure-minor-elementals': about };
  const battle = battleOf(
    [
      ['me', casterOf(spells, { hp: 300 }), 2, 10],
      ['foe', foe, 10, 10],
    ],
    { edition }
  );
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
}

/** Has somebody cast a spell, with the dice given. */
function cast(
  battle: Battle,
  who: Fighter,
  id: keyof typeof SPELLS,
  aim: Aim,
  ...faces: (readonly [number, number])[]
): Beat[] {
  [who.spent, battle.turn] = [freshTurn(), who.id];
  const uses = [...usesOf(battle, who, 'action'), ...usesOf(battle, who, 'bonus')];
  const use = uses.find(({ cast: one }) => one?.spell.id === id && one.level === SPELLS[id]);
  if (!use) throw new Error(`no ${id}`);
  return perform(battle, who, use, aim, rolls(...faces));
}

/** The feet a step from (10, 10) to (11, 10) costs somebody now. */
const NOTHING = { slow: new Set<number>(), holes: new Set<number>(), bodies: [] };

function stepOf(battle: Battle, who: Fighter): number {
  return stepsOf(battle, who, othersInTheWay(battle, who)).cost(cell(10, 10), cell(11, 10));
}

describe('the ground a spell leaves', () => {
  it('is difficult terrain where the spell says so, the ground alone or all of its area', () => {
    for (const edition of EDITIONS) {
      const costs = (creature: Creature) =>
        (['entangle', 'grease', 'black-tentacles', 'ice-storm', 'sleet-storm', 'web', 'insect-plague'] as const).map(
          (id) => {
            const { battle, me, foe } = against(edition, creature);
            cast(battle, me, id, { at: cell(10, 10) }, ONE);
            foe.effects = [];
            return stepOf(battle, foe);
          }
        );
      expect(costs(dummy({ hp: 300 }))).toEqual([10, 10, 10, 10, 10, 10, 10]);
      expect(costs(dummy({ hp: 300, speed: { walk: 0, fly: 60 } }))).toEqual([5, 5, 5, 5, 5, 10, 10]);
    }
  });

  it('halves the speed of those among the spirits, on hard ground too', () => {
    const { battle, me, foe } = against('5.1');
    foe.at = cell(4, 10);
    cast(battle, me, 'spirit-guardians', {});
    const step = () => stepsOf(battle, foe, NOTHING).cost(cell(4, 10), cell(4, 11));
    expect(step()).toBe(10);
    battle.ground.cells[cell(4, 11)] |= GROUND.rough;
    expect(step()).toBe(20);
    foe.effects = [{ name: 'freedom-of-movement', from: 'foe', boon: { unbound: 'all' } }];
    expect(step()).toBe(5);
  });

  it('is hard going for nobody whom no ground slows, nor is another creature’s space', () => {
    const { battle, me, foe } = against('5.1');
    foe.effects = [{ name: 'freedom-of-movement', from: 'foe', boon: { unbound: 'all' } }];
    for (const id of ['web', 'insect-plague'] as const) {
      cast(battle, me, id, { at: cell(10, 10) }, ONE);
      expect(stepOf(battle, foe)).toBe(5);
    }
    me.at = cell(11, 10);
    expect(stepOf(battle, foe)).toBe(5);
    foe.effects = [];
    expect(stepOf(battle, foe)).toBe(10);
  });

  it('stays hail until the end of its caster’s next turn', () => {
    for (const edition of EDITIONS) {
      const { battle, me, foe } = against(edition);
      cast(battle, me, 'ice-storm', { at: cell(10, 10) });
      const costs = [stepOf(battle, foe)];
      for (const who of ['me', 'foe', 'me']) {
        endTurn(battle, fighterIn(battle, who), rolls());
        costs.push(stepOf(battle, foe));
      }
      expect(costs).toEqual([10, 10, 10, 5]);
      expect(dealtTo(cast(battle, me, 'ice-storm', { at: cell(10, 10) }), 'foe')).toHaveProperty('cold');
    }
  });

  it('is about one with spirits of the elements in the newer book, for the foes of that one alone', () => {
    const { battle, me, foe } = against('5.2.1');
    foe.at = cell(4, 10);
    cast(battle, me, 'conjure-minor-elementals', {});
    const step = (who: Fighter) => stepsOf(battle, who, NOTHING).cost(cell(4, 10), cell(4, 11));
    expect([step(foe), step(me)]).toEqual([10, 5]);
    foe.side = me.side;
    expect(step(foe)).toBe(5);
  });
});

describe('the spirits of the elements about a caster of the newer book', () => {
  it('add to every attack that hits within 15 feet, a spell’s and a shot’s as well, and to none further off', () => {
    const { battle, me, foe } = against('5.2.1');
    cast(battle, me, 'conjure-minor-elementals', {});
    const more = (col: number, hits: string) => {
      foe.at = cell(col, 10);
      foe.effects = [];
      [me.spent, battle.turn] = [freshTurn(), 'me'];
      const use = usesOf(battle, me, 'action').find(({ action }) => action.name === hits)!;
      const harm = dealtTo(perform(battle, me, use, { targets: ['foe'] }, rolls(TWENTY)), 'foe');
      return ['acid', 'cold', 'fire', 'lightning'].some((kind) => harm[kind] !== undefined);
    };
    expect(more(3, 'Club')).toBe(true);
    me.creature = {
      ...me.creature,
      actions: [
        ...(me.creature.actions ?? []),
        { kind: 'attack', name: 'Bow', text: '', to: 'ranged', bonus: 5, range: [80, 320], weapon: true, hit: {} },
      ],
    };
    expect([more(5, 'Bow'), more(6, 'Bow')]).toEqual([true, false]);
  });
});

describe('black tentacles', () => {
  it('of the older book ask as one comes in or starts there, and squeeze one they hold with no save', () => {
    const { battle, me, foe } = against('5.1');
    expect(dealtTo(cast(battle, me, 'black-tentacles', { at: cell(10, 10) }), 'foe')).toEqual({});
    const first = beginTurn(battle, foe, rolls());
    expect([dealtTo(first, 'foe'), hasCondition(foe, 'restrained')]).toEqual([{ bludgeoning: 12 }, true]);
    const next = beginTurn(battle, foe, rolls());
    expect([dealtTo(next, 'foe'), next.some((beat) => beat.is === 'save')]).toEqual([{ bludgeoning: 12 }, false]);
    battle.standing.forEach((one) => (one.caught = undefined));
    const again = enterStanding(battle, foe, { at: cell(18, 10) }, rolls());
    expect(again.some((beat) => beat.is === 'save')).toBe(true);
  });

  it('of the newer book ask of all in the square as they come, and of those who end a turn there', () => {
    const { battle, me, foe } = against('5.2.1');
    expect(dealtTo(cast(battle, me, 'black-tentacles', { at: cell(10, 10) }, ONE), 'foe')).not.toEqual({});
    expect(hasCondition(foe, 'restrained')).toBe(true);
    battle.turn = 'foe';
    expect(beginTurn(battle, foe, rolls()).some((beat) => beat.is === 'save')).toBe(false);
    expect(endTurn(battle, foe, rolls()).some((beat) => beat.is === 'save')).toBe(true);
  });
});

describe('webs', () => {
  it('bind nobody at home in them, and slow one of a spider’s kind no more than bare ground', () => {
    for (const edition of EDITIONS) {
      const bound = (creature: Creature) => {
        const { battle, me, foe } = against(edition, creature);
        cast(battle, me, 'web', { at: cell(10, 10) });
        const cost = stepOf(battle, foe);
        beginTurn(battle, foe, rolls(ONE));
        return [cost, hasCondition(foe, 'restrained')];
      };
      expect(bound(dummy())).toEqual([10, true]);
      expect(bound({ ...rulesShelf(edition).monster('giant-spider'), hp: 100 })).toEqual([5, false]);
      expect(bound(withGear(dummy({ id: 'own' }), ['cloak-of-arachnida'], edition))).toEqual([10, false]);
    }
  });

  it('bind one no longer than it is in them, and only where they are spun by a creature that is not of their kind', () => {
    const { battle, me, foe } = against('5.1');
    cast(battle, me, 'web', { at: cell(10, 10) });
    beginTurn(battle, foe, rolls(ONE));
    expect(hasCondition(foe, 'restrained')).toBe(true);
    foe.at = cell(18, 10);
    endTurn(battle, foe, rolls());
    for (const edition of EDITIONS) {
      const at = met(edition, 'giant-spider', {});
      const use = useOf(at, 'Web')!;
      const caught = (who: Creature) => {
        at.a.creature = who;
        at.a.effects = [];
        at.foe.spent = freshTurn();
        at.foe.used = {};
        perform(at.battle, at.foe, use, { targets: [at.a.id] }, rolls(...(edition === '5.1' ? [TWENTY] : [ONE])));
        return hasCondition(at.a, 'restrained');
      };
      expect([caught(dummy()), caught(rulesShelf(edition).monster('spider'))]).toEqual([true, false]);
      bring(at.battle, at.a, { is: 'restrained' }, { name: 'net', by: at.foe.id });
      expect(hasCondition(at.a, 'restrained')).toBe(true);
    }
  });

  it('tell a spider in contact with them where whoever hides in the same web is', () => {
    for (const edition of EDITIONS) {
      const { battle, me, foe } = against(edition, rulesShelf(edition).monster('giant-spider'));
      cast(battle, me, 'web', { at: cell(10, 10) });
      const finds = (col: number) => {
        me.hidden = 30;
        me.at = cell(col, 10);
        return findsOut(battle, foe, me);
      };
      expect([finds(9), finds(4)]).toEqual([true, false]);
      const spider = foe.creature;
      foe.creature = dummy();
      expect(finds(9)).toBe(false);
      foe.creature = spider;
      battle.standing = [];
      cast(battle, me, 'black-tentacles', { at: cell(10, 10) });
      expect(finds(9)).toBe(false);
    }
  });
});

describe('ice underfoot', () => {
  it('is as good as any ground to a dragon of the ice, and rocks are not', () => {
    for (const edition of EDITIONS) {
      const { battle, me, foe } = against(
        edition,
        dummy({ traits: [{ name: 'Ice Walk', text: '', does: 'iceWalk' }] })
      );
      const walks = rulesShelf(edition).monster('adult-white-dragon').traits;
      expect(walks?.some(({ does }) => does === 'iceWalk')).toBe(true);
      cast(battle, me, 'ice-storm', { at: cell(10, 10) }, TWENTY);
      expect(stepOf(battle, foe)).toBe(5);
      battle.standing = [];
      cast(battle, me, 'grease', { at: cell(10, 10) }, TWENTY);
      expect(stepOf(battle, foe)).toBe(10);
    }
  });
});

describe('a place hard to make out', () => {
  it('is one in dim light, but to eyes for the dark, and one in the dark to those', () => {
    const { battle, foe } = against('5.1');
    const spot = { at: cell(13, 10), span: 1 };
    const dimTo = (senses: Creature['senses']) => {
      foe.creature = dummy({ senses });
      return isDimTo(battle, foe, spot);
    };
    const kinds: Creature['senses'][] = [
      {},
      { darkvision: 60 },
      { darkvision: 10 },
      { truesight: 60 },
      { darkSight: 60 },
    ];
    expect(kinds.map(dimTo)).toEqual([false, false, false, false, false]);
    battle.ground.cells[spot.at] |= GROUND.dim;
    expect(kinds.map(dimTo)).toEqual([true, false, true, false, false]);
    battle.ground.cells[spot.at] ^= GROUND.dim | GROUND.dark;
    expect(kinds.map(dimTo)).toEqual([true, true, true, false, false]);
    expect([dimTo({ blindsight: 30 }), dimTo({ tremorsense: 30 })]).toEqual([false, true]);
  });

  it('is one among webs or locusts, whatever the light, but to one that feels for what is there', () => {
    for (const id of ['web', 'insect-plague'] as const) {
      const { battle, me, foe } = against('5.2.1');
      cast(battle, me, id, { at: cell(15, 10) }, TWENTY);
      const spot = { at: cell(15, 10), span: 1 };
      expect(isDimTo(battle, foe, spot)).toBe(true);
      foe.creature = dummy({ senses: { truesight: 60 } });
      expect(isDimTo(battle, foe, spot)).toBe(true);
      foe.creature = dummy({ senses: { blindsight: 60 } });
      expect(isDimTo(battle, foe, spot)).toBe(false);
    }
  });

  it('takes five off what one notices there without looking, and gives away less of whoever hides there', () => {
    const { battle, me, foe } = against('5.1');
    const plain = foe.creature.passivePerception;
    me.hidden = plain - 3;
    expect(findsOut(battle, foe, me)).toBe(true);
    battle.ground.cells[me.at] |= GROUND.dim;
    expect([passivePerceptionOf(battle, foe, 'sight', me), passivePerceptionOf(battle, foe, 'hearing', me)]).toEqual([
      plain - 5,
      plain,
    ]);
    expect([lookModeOf(battle, foe, 0, me), lookModeOf(battle, foe, 1, me)]).toEqual(['disadvantage', 'plain']);
    expect(findsOut(battle, foe, me)).toBe(false);
  });
});
