import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { shove } from '@axe/domain/rules5e/harm';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { cellsOfStanding } from '@axe/domain/rules5e/standing-spells';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { reachFor } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 40;
const at = (col: number, row: number): number => row * COLS + col;
const WALL_COL = 15;

/** A blow struck from afar, for eight points of piercing. */
const shot = (over: Partial<AttackAction> = {}): AttackAction => ({
  kind: 'attack',
  name: 'Shortbow',
  text: '',
  to: 'ranged',
  bonus: 4,
  range: [80, 320],
  weapon: true,
  hit: { damage: [{ dice: '8', type: 'piercing' }] },
  ...over,
});

/** A wall of wind ten cells long down the column between two who shoot at each other. */
function walled(edition: RulesEdition, shooter: Partial<Creature> = {}, behind: Creature = dummy({ hp: 90 })): Battle {
  const battle = battleOf(
    [
      ['a', casterOf({ 'wind-wall': 3 }, { hp: 90 }), 5, 3],
      ['b', behind, 10, 10],
      ['foe', dummy({ hp: 90, actions: [shot()], ...shooter }), 20, 10],
    ],
    { edition, ground: openGround(COLS, 20) }
  );
  const caster = fighterIn(battle, 'a');
  const use = usesOf(battle, caster, 'action').find(({ cast }) => cast?.spell.id === 'wind-wall')!;
  perform(battle, caster, use, { wall: { points: [at(WALL_COL, 5), at(WALL_COL, 14)] } }, rolls());
  return battle;
}

/** Has the foe do the first thing it does with an action to another, on a turn of its own. */
function shoots(battle: Battle, target = 'b'): Beat[] {
  const foe = fighterIn(battle, 'foe');
  battle.turn = 'foe';
  foe.spent = freshTurn();
  return perform(battle, foe, usesOf(battle, foe, 'action')[0], { targets: [target] }, rolls([19, 20], [19, 20]));
}

const hitsIn = (beats: readonly Beat[]): boolean[] => beats.flatMap((one) => (one.is === 'attack' ? [one.hit] : []));

describe.each(EDITIONS)('a wall of wind by %s', (edition) => {
  it('turns aside whatever ordinary is loosed at one behind it, which misses however it is rolled', () => {
    const beats = shoots(walled(edition));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'attack', hit: false, isBlown: true }));
    expect(hitsIn(shoots(walled(edition, { actions: [shot({ name: 'Tail Spike', weapon: undefined })] })))).toEqual([
      false,
    ]);
  });

  it('turns nothing aside from one on the same side of it, in it, or where the shot goes over it', () => {
    for (const [col, up] of [
      [17, undefined],
      [WALL_COL, undefined],
      [10, 60],
    ] as const) {
      const battle = walled(edition);
      Object.assign(fighterIn(battle, 'b'), { at: at(col, 10), up });
      if (up) fighterIn(battle, 'foe').up = up;
      expect(hitsIn(shoots(battle)), `${col}`).toEqual([true]);
    }
  });

  it('turns no boulder a giant hurls aside, and no spell, but the stone of a smaller one', () => {
    const rock = shot({ name: 'Rock', hit: { damage: [{ dice: '8', type: 'bludgeoning' }] } });
    const ray = shot({ name: 'Ray', weapon: undefined, hit: { damage: [{ dice: '8', type: 'fire' }] } });
    const spell = shot({ name: 'Shard', weapon: undefined, spell: true });
    expect(hitsIn(shoots(walled(edition, { size: 'huge', actions: [rock] })))).toEqual([true]);
    expect(hitsIn(shoots(walled(edition, { size: 'medium', actions: [rock] })))).toEqual([false]);
    expect(hitsIn(shoots(walled(edition, { size: 'huge', actions: [shot()] })))).toEqual([false]);
    expect(hitsIn(shoots(walled(edition, { actions: [ray] })))).toEqual([true]);
    expect(hitsIn(shoots(walled(edition, { actions: [spell] })))).toEqual([true]);
  });

  it('lets no small flier and nobody in the form of a gas through, who go over it or stay out', () => {
    const feetOver = (over: Partial<Creature>, gas = false): number => {
      const battle = walled(edition, over);
      const foe = fighterIn(battle, 'foe');
      foe.at = at(17, 10);
      if (gas) foe.effects.push({ name: 'gaseous-form', from: '', boon: { bodiless: true, drifts: 60, flows: true } });
      return reachFor(battle, foe, 60).feet[at(13, 10)];
    };
    expect(feetOver({ size: 'medium', speed: { walk: 30, fly: 60 } })).toBe(20);
    expect(feetOver({ size: 'small', speed: { walk: 30 } })).toBe(20);
    expect(feetOver({ size: 'small', speed: { walk: 0, fly: 60 } })).toBe(40);
    expect(feetOver({ size: 'medium' }, true)).toBeGreaterThan(20);
  });

  it('stops a small flier pushed against it, and no larger one', () => {
    const pushed = (size: Creature['size'], speed: Creature['speed'] = { walk: 0, fly: 60 }): number => {
      const battle = walled(edition, { size, speed });
      const foe = fighterIn(battle, 'foe');
      foe.at = at(17, 10);
      shove(battle, { ...fighterIn(battle, 'b'), at: at(19, 10) }, foe, 20, { name: 'x' }, rolls());
      return foe.at % COLS;
    };
    expect([pushed('small'), pushed('medium'), pushed('small', { walk: 30 })]).toEqual([16, 13, 13]);
  });
});

describe('gas and a wall of wind', () => {
  it('keeps a breath of gas off those behind it, and no other breath', () => {
    const asks = (id: string, name: string): string[] => {
      const dragon = rulesShelf('5.1').monster(id);
      const battle = walled('5.1', { ...dragon });
      fighterIn(battle, 'b').at = at(13, 10);
      fighterIn(battle, 'a').at = at(16, 10);
      const foe = Object.assign(fighterIn(battle, 'foe'), { at: at(18, 10) });
      battle.turn = 'foe';
      foe.spent = freshTurn();
      const use = usesOf(battle, foe, 'action').find(({ action }) => action.name === name)!;
      const beats = perform(battle, foe, use, { at: at(12, 10) }, rolls());
      return beats.flatMap((one) => (one.is === 'save' && one.name === name ? [one.who] : []));
    };
    expect(asks('young-green-dragon', 'Poison Breath')).toEqual(['a']);
    expect(asks('young-white-dragon', 'Cold Breath').sort()).toEqual(['a', 'b']);
  });

  it('keeps a cloud of gas off what lies behind it for as long as the wind takes to disperse it', () => {
    const spread = (isWalled: boolean): number[] => {
      const battle = walled('5.1', {}, casterOf({ 'stinking-cloud': 3 }));
      const caster = fighterIn(battle, 'b');
      if (!isWalled) battle.standing = [];
      battle.turn = 'b';
      const use = usesOf(battle, caster, 'action').find((one) => one.cast?.spell.id === 'stinking-cloud')!;
      perform(battle, caster, use, { at: at(12, 10) }, rolls());
      const cloud = battle.standing.find(({ spell }) => spell === 'stinking-cloud')!;
      return [...cellsOfStanding(battle, cloud)].map((cell) => cell % COLS);
    };
    expect(Math.max(...spread(true))).toBe(WALL_COL - 1);
    expect(Math.max(...spread(false))).toBe(WALL_COL + 1);
    expect(Math.min(...spread(true))).toBe(Math.min(...spread(false)));
  });
});

describe('gear thrown over a wall of wind', () => {
  it('is turned aside as any other weapon thrown is, by the older rules, which have it make an attack', () => {
    const battle = walled('5.1');
    battle.goods = { acid: 1 };
    const [thrower, foe] = ['b', 'foe'].map((id) => fighterIn(battle, id));
    thrower.at = at(WALL_COL - 1, 10);
    foe.at = at(WALL_COL + 1, 10);
    battle.turn = 'b';
    thrower.spent = freshTurn();
    const use = usesOf(battle, thrower, 'action').find(({ action }) => action.gear === 'acid')!;
    expect(hitsIn(perform(battle, thrower, use, { targets: ['foe'] }, rolls([19, 20])))).toEqual([false]);
  });
});
