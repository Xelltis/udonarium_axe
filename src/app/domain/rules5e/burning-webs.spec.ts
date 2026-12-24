import type { Battle, Beat, StandingSpell } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import {
  burnAround,
  burnOff,
  cellsAlight,
  exposeBeside,
  exposeToFire,
  ignite,
  igniteTies,
} from '@axe/domain/rules5e/burning-webs';
import { hurt } from '@axe/domain/rules5e/harm';
import { OIL_ALIGHT, OIL_POURED } from '@axe/domain/rules5e/laid-gear';
import { outlastFight } from '@axe/domain/rules5e/lasting-areas';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { kegAt } from '@axe/domain/rules5e/snares';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { thingIn, tieIdOf } from '@axe/domain/rules5e/struck-things';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { does, type Met, met, ONE, under } from '@axe/testing/rules5e-met';

const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];

/** Webs over a square of four spaces a side from the fifth, a foe caught in them, and one with fire off to the side. */
function webs(
  edition: RulesEdition,
  spells: Record<string, number> = { fireball: 3 }
): Battle & { web: StandingSpell } {
  const battle = battleOf(
    [
      ['a', casterOf({ web: 2 }), 0, 0],
      ['b', casterOf(spells, { hp: 300 }), 16, 5],
      ['foe', dummy({ hp: 300 }), 5, 5],
      ['foe2', dummy({ hp: 300 }), 8, 5],
    ],
    { edition }
  );
  const caster = fighterIn(battle, 'a');
  caster.holding = 'web';
  const cells = [5, 6, 7, 8].flatMap((row) => [5, 6, 7, 8].map((col) => cell(col, row)));
  const web: StandingSpell = {
    spell: 'web',
    from: 'a',
    cells,
    centre: cell(6, 6),
    level: 2,
    dc: 13,
    bonus: 5,
    plus: 3,
    turns: 600,
    held: true,
  };
  battle.standing.push(web);
  for (const id of ['foe', 'foe2'])
    fighterIn(battle, id).effects.push({
      name: 'web',
      from: 'a',
      condition: 'restrained',
      until: 'leaves',
      escape: 13,
    });
  return Object.assign(battle, { web });
}

/** Has one cast a spell of its at a cell or at somebody. */
function cast(battle: Battle, who: string, spell: string, aim: { at?: number; targets?: string[] }): Beat[] {
  const caster = fighterIn(battle, who);
  caster.spent = freshTurn();
  battle.turn = who;
  const use = usesOf(battle, caster, 'action').find((one) => one.cast?.spell.id === spell);
  if (!use) throw new Error(`no ${spell}`);
  return perform(battle, caster, use, aim, rolls());
}

const sorted = (cells: Iterable<number>): number[] => [...cells].sort((a, b) => a - b);

describe('the webs a spell left', () => {
  it.each(BOOKS)('burn where fire comes over them, each space for a round, and are gone after that (%s)', (edition) => {
    const battle = webs(edition);
    const beats = cast(battle, 'b', 'fireball', { at: cell(11, 5) });
    const lit = sorted(cellsAlight(battle.web));
    expect(lit).toContain(cell(8, 5));
    expect(lit).not.toContain(cell(5, 5));
    const told = beats.flatMap((beat) => (beat.is === 'alight' ? [{ ...beat, cells: sorted(beat.cells) }] : []));
    expect(told).toEqual([{ is: 'alight', who: 'a', spell: 'web', cells: lit }]);
    battle.round++;
    battle.turn = 'a';
    settleStanding(battle, rolls());
    expect(battle.web.cells).toHaveLength(16);
    battle.turn = 'b';
    settleStanding(battle, rolls());
    expect(battle.web.cells).toHaveLength(16 - lit.length);
    expect(battle.web.alight).toBeUndefined();
    expect(under(fighterIn(battle, 'foe'))).toEqual(['restrained']);
    expect(under(fighterIn(battle, 'foe2'))).toEqual([]);
  });

  it.each(BOOKS)('deal 2d4 fire to whoever begins its turn where they burn, and to nobody else (%s)', (edition) => {
    const battle = webs(edition);
    exposeToFire(battle, [cell(5, 5)]);
    const [foe, foe2] = ['foe', 'foe2'].map((id) => fighterIn(battle, id));
    expect(dealtTo(beginTurn(battle, foe, rolls([3, 4], [4, 4])), 'foe')).toEqual({ fire: 7 });
    expect(dealtTo(beginTurn(battle, foe2, rolls()), 'foe2')).toEqual({});
  });

  it('burn one that lies there with no hit points left', () => {
    const battle = webs('5.2.1');
    exposeToFire(battle, [cell(5, 5)]);
    const foe = fighterIn(battle, 'foe');
    foe.hp = 0;
    beginTurn(battle, foe, rolls([15, 20]));
    expect(foe.failed).toBe(1);
  });

  it('do not burn from one space to the next by their own fire', () => {
    const battle = webs('5.2.1');
    exposeToFire(battle, [cell(5, 5)]);
    const foe = fighterIn(battle, 'foe');
    foe.span = 2;
    beginTurn(battle, foe, rolls());
    expect(sorted(cellsAlight(battle.web))).toEqual([cell(5, 5)]);
  });

  it('burn where somebody in them is dealt fire, as by a bolt of it, and by no other harm', () => {
    const battle = webs('5.2.1', { 'fire-bolt': 0 });
    cast(battle, 'b', 'fire-bolt', { targets: ['foe2'] });
    expect(sorted(cellsAlight(battle.web))).toEqual([cell(8, 5)]);
    const foe = fighterIn(battle, 'foe');
    hurt(battle, foe, [{ type: 'cold', amount: 5 }], { name: 'x', by: 'b' }, rolls());
    hurt(battle, foe, [{ type: 'fire', amount: 0 }], { name: 'x', by: 'b' }, rolls());
    expect(cellsAlight(battle.web).size).toBe(1);
  });

  it('burn as a keg of powder goes up beside them', () => {
    const battle = webs('5.2.1');
    battle.snares = [kegAt('keg', cell(10, 5), 0)];
    cast(battle, 'b', 'fireball', { at: cell(14, 5) });
    expect(cellsAlight(battle.web)).toContain(cell(8, 5));
  });

  it('are over, and concentrated on no more, once all of them are burnt', () => {
    const battle = webs('5.2.1');
    exposeToFire(battle, battle.web.cells!);
    battle.round += 2;
    settleStanding(battle, rolls());
    expect(battle.standing).toEqual([]);
    expect(fighterIn(battle, 'a').holding).toBeUndefined();
    expect(under(fighterIn(battle, 'foe'))).toEqual([]);
  });

  it('are burnt where they were on fire as the fight ends', () => {
    const battle = webs('5.2.1');
    exposeToFire(battle, [cell(5, 5)]);
    outlastFight(battle, 1);
    expect(battle.web.cells).not.toContain(cell(5, 5));
    expect(battle.web.cells).toHaveLength(15);
  });
});

/** One held by the webs of a spider, with fire at hand for a friend a way off. */
function bound(spells: Record<string, number>, edition: RulesEdition = '5.2.1'): Met & { id: string } {
  const at = met(edition, 'giant-spider', {}, { friend: casterOf(spells, { hp: 500 }) });
  does(at, 'Web', edition === '5.1' ? [15, 20] : ONE);
  at.friend.at = cell(1, 15);
  return { ...at, id: tieIdOf('a', at.a.effects[0]) };
}

describe('fire that comes about a creature', () => {
  const about = (ignites?: boolean) => ({
    area: { shape: 'emanation' as const, size: 10 },
    fail: { damage: [{ dice: '3d6', type: 'fire' as const }] },
    ...(ignites ? { ignites } : {}),
  });

  it('burns the webs of a spell, and those that hold somebody where it sets things alight alone', () => {
    const battle = webs('5.2.1');
    const foe2 = fighterIn(battle, 'foe2');
    expect(burnAround(battle, foe2, { ...about(), fail: { damage: [{ dice: '3d6', type: 'cold' }] } })).toEqual([]);
    expect(burnAround(battle, foe2, about()).map(({ is }) => is)).toEqual(['alight']);
    expect(cellsAlight(battle.web)).toContain(cell(8, 6));
    const { battle: other, friend, a, id } = bound({ 'fire-bolt': 0 });
    friend.at = a.at + 1;
    expect(burnAround(other, friend, about())).toEqual([]);
    expect(burnAround(other, friend, about(true))).toEqual([{ is: 'alight', who: id, cells: [] }]);
    expect(burnAround(other, friend, about(true))).toEqual([]);
  });

  it('comes to nothing of one inside another', () => {
    const battle = webs('5.2.1');
    const [foe, foe2] = ['foe', 'foe2'].map((id) => fighterIn(battle, id));
    foe2.within = 'foe';
    expect(burnAround(battle, foe2, about(true))).toEqual([]);
    expect(exposeBeside(battle, foe2, [{ type: 'fire', amount: 5 }], 'x')).toEqual([]);
    expect(exposeBeside(battle, foe, [{ type: 'fire', amount: 5 }], 'x')).toHaveLength(1);
    const held = bound({ 'fire-bolt': 0 });
    held.a.within = 'foe';
    expect(igniteTies(held.battle, [held.a.at])).toEqual([]);
    held.a.within = undefined;
    expect(igniteTies(held.battle, [held.a.at])).toHaveLength(1);
  });

  it('sets nothing alight that does not burn, and frees nobody of what is not on fire', () => {
    const { battle, a, id } = bound({ 'fire-bolt': 0 });
    expect(burnOff(a)).toEqual([]);
    const [on] = a.effects;
    on.thing = { ac: 10, hp: 5 };
    expect(ignite(battle, id)).toEqual([]);
    on.thing = { ac: 10, hp: 5, flammable: true };
    ignite(battle, id);
    burnOff(a);
    expect(under(a)).toEqual([]);
  });
});

describe('the webs a creature holds somebody with', () => {
  it.each(BOOKS)('are set alight by what sets alight things nobody wears, and burn turn by turn (%s)', (edition) => {
    const { battle, a, id } = bound({ fireball: 3 }, edition);
    a.hp = 500;
    const beats = cast(battle, 'friend', 'fireball', { at: a.at });
    expect(beats).toContainEqual({ is: 'alight', who: id, cells: [] });
    expect(thingIn(battle, id)?.hp).toBe(5);
    expect(beginTurn(battle, a, rolls([1, 4]))).toContainEqual(
      expect.objectContaining({ is: 'struck', who: id, name: 'burning', amount: 2, hp: 3 })
    );
    beginTurn(battle, a, rolls([2, 4]));
    expect(under(a)).toEqual([]);
  });

  it('burn on round one that lies there with no hit points left', () => {
    const { battle, a, id } = bound({ fireball: 3 });
    cast(battle, 'friend', 'fireball', { at: a.at });
    a.hp = 0;
    const burnt = beginTurn(battle, a, rolls([15, 20], [1, 4]));
    expect(burnt).toContainEqual(expect.objectContaining({ is: 'struck', who: id, name: 'burning' }));
  });

  it('are not set alight by fire that says nothing of things', () => {
    const { battle, a, id } = bound({ 'sacred-flame': 0, 'flame-strike': 5 });
    cast(battle, 'friend', 'flame-strike', { at: a.at });
    expect(thingIn(battle, id)?.takes).not.toHaveProperty('alight');
    expect(under(a)).toEqual(['restrained']);
  });

  it('are set alight by a blow that does so and leaves some of them', () => {
    const { battle, id, a } = bound({ 'fire-bolt': 0 });
    cast(battle, 'friend', 'fire-bolt', { targets: [id] });
    expect(under(a)).toEqual([]);
    const again = bound({ 'fire-bolt': 0 });
    const caster = again.friend;
    const use = usesOf(again.battle, caster, 'action').find((one) => one.cast?.spell.id === 'fire-bolt')!;
    const beats = perform(again.battle, caster, use, { targets: [again.id] }, rolls([15, 20], [1, 10]));
    expect(beats.at(-1)).toEqual({ is: 'alight', who: again.id, cells: [] });
    expect(under(again.a)).toEqual(['restrained']);
  });
});

describe('oil poured out', () => {
  it('burns as fire comes to where it lies, and as none comes there does not', () => {
    for (const edition of BOOKS) {
      const battle = webs(edition);
      battle.standing = [
        { spell: OIL_POURED, from: 'a', cells: [cell(12, 12)], level: 0, dc: 0, bonus: 0, plus: 0, turns: 10 },
      ];
      exposeToFire(battle, [cell(12, 13)]);
      expect(battle.standing.map(({ spell }) => spell)).toEqual([OIL_POURED]);
      exposeToFire(battle, [cell(12, 12)]);
      expect(battle.standing.map(({ spell }) => spell)).toEqual([OIL_ALIGHT]);
    }
  });
});
