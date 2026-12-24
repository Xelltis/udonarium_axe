import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { bestAim, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { stopHolding } from '@axe/domain/rules5e/conditions';
import { isHaunted } from '@axe/domain/rules5e/festering';
import { doByHand, handUsesOf, outlook } from '@axe/domain/rules5e/hand';
import type { AttackAction, Creature } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { spellsSeen } from '@axe/domain/rules5e/standing-looks';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 40;
const at = (col: number, row: number): number => row * COLS + col;
const FAIL = [1, 20] as const;
const MADE = [20, 20] as const;

const BOW: AttackAction = {
  kind: 'attack',
  name: 'Longbow',
  text: '',
  to: 'ranged',
  bonus: 5,
  range: [150, 600],
  hit: { damage: [{ dice: '1d8+3', type: 'piercing' }] },
};

/** One who puts a phantasm in the mind of a foe some way off. */
function fight(foe: Partial<Creature> = {}): Battle {
  const battle = battleOf(
    [
      ['a', casterOf({ 'phantasmal-force': 2 }, { hp: 60 }), 5, 10],
      ['foe', dummy({ hp: 90, ...foe }), 12, 10],
      ['foe2', dummy({ hp: 90 }), 13, 10],
    ],
    { edition: '5.2.1', ground: openGround(COLS, 20) }
  );
  battle.turn = 'a';
  return battle;
}

const spellOf = (battle: Battle, way = 'image-10') =>
  usesOf(battle, fighterIn(battle, 'a'), 'action').find(
    ({ cast }) => cast?.spell.id === 'phantasmal-force' && cast.way === way
  )!;
const cast = (battle: Battle, draw: Draw = rolls(FAIL)): Beat[] =>
  perform(battle, fighterIn(battle, 'a'), spellOf(battle), { targets: ['foe'] }, draw);
const isAfflicted = ({ effects }: Fighter): boolean => effects.some(({ name }) => name === 'phantasmal-force');

/** Has the turn of the caster come round again. */
function next(battle: Battle): Beat[] {
  const a = fighterIn(battle, 'a');
  endTurn(battle, a, rolls());
  battle.round++;
  return beginTurn(battle, a, rolls());
}

function step(battle: Battle, way: number[]): void {
  const foe = fighterIn(battle, 'foe');
  battle.turn = 'foe';
  foe.spent = freshTurn();
  walk(battle, foe, way, 100, rolls());
}

describe('a phantasm somebody takes for real', () => {
  it('harms the one it was put before on the turn it is cast and on each of its caster’s after, and nobody else', () => {
    const battle = fight();
    const beats = cast(battle);
    expect(beats).toContainEqual(expect.objectContaining({ is: 'save', who: 'foe', ability: 'int', made: false }));
    expect(dealtTo(beats, 'foe')).toEqual({ psychic: 10 });
    const later = next(battle);
    expect([dealtTo(later, 'foe'), dealtTo(later, 'foe2')]).toEqual([{ psychic: 10 }, {}]);
    expect(dealtTo(beginTurn(battle, fighterIn(battle, 'foe'), rolls()), 'foe')).toEqual({});
  });

  it('does nothing to one who makes the save', () => {
    const battle = fight();
    expect(dealtTo(cast(battle, rolls(MADE)), 'foe')).toEqual({});
    expect([isAfflicted(fighterIn(battle, 'foe')), dealtTo(next(battle), 'foe')]).toEqual([false, {}]);
  });

  it('stays where it was put, and harms it no more once it is over 5 feet away, till it comes back', () => {
    const battle = fight();
    const foe = fighterIn(battle, 'foe');
    cast(battle);
    const spots = [12, 14, 15, 11, 10].map((col) => isHaunted(battle, foe, { at: at(col, 10), span: 1 }));
    expect(spots).toEqual([true, true, false, true, false]);
    step(battle, [at(12, 10), at(12, 11), at(12, 12), at(12, 13), at(12, 14)]);
    expect(dealtTo(next(battle), 'foe')).toEqual({});
    step(battle, [at(12, 14), at(12, 13), at(12, 12)]);
    expect(dealtTo(next(battle), 'foe')).toEqual({ psychic: 10 });
  });

  it('stands where its caster picks within the range of the spell, in either size, and by itself where its target is', () => {
    const put = (picks: string[], way?: string) =>
      askedThrough(
        fight,
        (battle, draw) => perform(battle, fighterIn(battle, 'a'), spellOf(battle, way), { targets: ['foe'] }, draw),
        rolls(FAIL),
        picks
      );
    const placeOf = ({ battle }: ReturnType<typeof put>) =>
      fighterIn(battle, 'foe').effects.find(({ festers }) => festers)!.festers!.place;
    const first = put([]);
    expect(first.asked.map(({ who, about }) => [who, about.is, about.at, about.span])).toEqual([
      ['a', 'puts', 'foe', 2],
    ]);
    const cells = first.asked[0].options.map(({ cell }) => cell!);
    expect(cells[0]).toBe(at(12, 10));
    expect([at(17, 10), at(18, 10), at(39, 10)].map((cell) => cells.includes(cell))).toEqual([true, false, false]);
    expect(placeOf(first)).toEqual({ at: at(12, 10), span: 2 });
    const off = put([`${at(9, 10)}`]);
    expect([placeOf(off), dealtTo(off.done, 'foe')]).toEqual([{ at: at(9, 10), span: 2 }, {}]);
    const small = put([`${at(11, 9)}`], 'image-5');
    expect(small.asked[0].about.span).toBe(1);
    expect([placeOf(small), dealtTo(small.done, 'foe')]).toEqual([{ at: at(11, 9), span: 1 }, { psychic: 10 }]);
  });

  it('stands as high up as the one it is for, who is harmed by it up there and not from under it', () => {
    const battle = fight({ speed: { walk: 30, fly: 30 } });
    const foe = fighterIn(battle, 'foe');
    foe.up = 30;
    cast(battle);
    expect(foe.effects.find(({ festers }) => festers)!.festers!.place).toEqual({ at: at(12, 10), span: 2, up: 30 });
    expect([30, 20, 0].map((up) => isHaunted(battle, foe, { at: at(12, 10), span: 1, up }))).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('is seen on the board by the side of its caster and by that of the one it is for, each where it was put', () => {
    const battle = fight();
    cast(battle);
    const seen = spellsSeen(battle);
    expect(seen.map(({ spell, from, cells }) => [spell, from, cells])).toEqual([
      ['phantasmal-force', 'a', [at(12, 10), at(13, 10), at(12, 11), at(13, 11)]],
    ]);
    expect(spellsSeen(battle, 'foes')).toHaveLength(1);
    fighterIn(battle, 'foe').side = 'party';
    expect(spellsSeen(battle, 'foes')).toEqual([]);
  });

  it('ends with the holding of it', () => {
    const battle = fight();
    cast(battle);
    stopHolding(battle, fighterIn(battle, 'a'));
    expect(isAfflicted(fighterIn(battle, 'foe'))).toBe(false);
  });

  it('is seen through by an action studying it, as hard as the save, which ends the whole spell', () => {
    for (const [face, made] of [
      [12, false],
      [13, true],
    ] as const) {
      const battle = fight();
      const foe = fighterIn(battle, 'foe');
      cast(battle);
      beginTurn(battle, foe, rolls());
      expect(outlook(battle, foe, { plain: 'tend' }, foe)).toEqual(
        expect.objectContaining({ check: expect.objectContaining({ skill: 'investigation', dc: 13 }) })
      );
      const beats = doByHand(battle, foe, { key: 'action/plain/tend', targets: ['foe'] }, rolls([face, 20]))!;
      expect(beats).toContainEqual(expect.objectContaining({ is: 'save', who: 'foe', check: true, dc: 13, made }));
      expect([isAfflicted(foe), fighterIn(battle, 'a').holding]).toEqual([
        !made,
        made ? undefined : 'phantasmal-force',
      ]);
      expect(foe.spent.action).toBe(true);
    }
  });

  it('is not for a friend of the one who sees it to put an end to', () => {
    const battle = fight();
    const other = fighterIn(battle, 'foe2');
    cast(battle);
    beginTurn(battle, other, rolls());
    expect(handUsesOf(battle, other).some(({ key }) => key === 'action/plain/tend')).toBe(false);
  });

  it('is cast by those who play themselves, and gone from by whoever would else stay where it is', () => {
    const play = (casts: boolean): Battle => {
      const battle = fight({ actions: [BOW] });
      const [a, foe] = ['a', 'foe'].map((id) => fighterIn(battle, id));
      expect(bestAim(battle, a, spellOf(battle), temperOf(a)).worth).toBeGreaterThan(0);
      foe.at = at(16, 10);
      fighterIn(battle, 'foe2').at = at(16, 4);
      if (casts) cast(battle);
      beginTurn(battle, foe, rolls());
      for (let steps = 0; steps < 6; steps++) takeStep(battle, foe, rolls());
      return battle;
    };
    expect(fighterIn(play(false), 'foe').at).toBe(at(16, 10));
    const battle = play(true);
    const foe = fighterIn(battle, 'foe');
    expect([isAfflicted(foe), isHaunted(battle, foe, foe)]).toEqual([true, false]);
  });

  it('is looked into by those who play themselves only where they cannot walk out of it', () => {
    const goes = ([30, 0] as const).map((walk) => {
      const battle = fight({ actions: [BOW], speed: { walk } });
      cast(battle);
      const foe = fighterIn(battle, 'foe');
      beginTurn(battle, foe, rolls());
      const beats = Array.from({ length: 6 }, () => takeStep(battle, foe, rolls()) ?? []).flat();
      return beats.some((beat) => beat.is === 'save' && beat.check === true);
    });
    expect(goes).toEqual([false, true]);
  });
});
