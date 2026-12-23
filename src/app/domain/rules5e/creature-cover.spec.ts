import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { castsOf, castSpell } from '@axe/domain/rules5e/blows';
import { outlookOf } from '@axe/domain/rules5e/choose';
import { coverAt, coverFrom } from '@axe/domain/rules5e/cover';
import type { AttackAction, Creature } from '@axe/domain/rules5e/rules-data';
import { perform } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;

const BOW: AttackAction = {
  kind: 'attack',
  name: 'Bow',
  text: '',
  to: 'ranged',
  bonus: 4,
  range: [80, 320],
  hit: { damage: [{ dice: '1d8+2', type: 'piercing' }] },
};

/** An archer, somebody else, and the one shot at, at the cells told. */
function lineUp(
  at: readonly [archer: [number, number], other: [number, number], target: [number, number]],
  { other = {}, target = {}, archer = {} }: Partial<Record<'other' | 'target' | 'archer', Partial<Creature>>> = {},
  between = 'friend'
): { battle: Battle; me: Fighter; other: Fighter; foe: Fighter } {
  const battle = battleOf([
    ['me', dummy({ actions: [BOW], ...archer }), ...at[0]],
    [between, dummy({ hp: 200, ...other }), ...at[1]],
    ['foe', dummy({ hp: 200, ...target }), ...at[2]],
  ]);
  return { battle, me: fighterIn(battle, 'me'), other: fighterIn(battle, between), foe: fighterIn(battle, 'foe') };
}

describe('cover from other creatures', () => {
  it('is half cover, whichever side whoever stands between is of', () => {
    for (const who of ['friend', 'foe2']) {
      const { battle, me, foe } = lineUp(
        [
          [2, 5],
          [6, 5],
          [10, 5],
        ],
        {},
        who
      );
      expect(coverFrom(battle, me, foe)).toBe(2);
      expect(coverFrom(battle, foe, me)).toBe(2);
      const beats = perform(battle, me, { as: 'action', action: BOW }, { targets: ['foe'] }, rolls());
      expect(beats.find((beat) => beat.is === 'attack')).toMatchObject({ ac: 14 });
    }
  });

  it('is reckoned with in what a shot is told to come to', () => {
    const { battle, me, other, foe } = lineUp([
      [2, 5],
      [6, 5],
      [10, 5],
    ]);
    const behind = outlookOf(battle, me, BOW, foe);
    other.at += 3 * COLS;
    const clear = outlookOf(battle, me, BOW, foe);
    expect([behind.cover, clear.cover]).toEqual([2, 0]);
    expect(clear.chance - behind.chance).toBeCloseTo(0.1);
  });

  it('takes one that stands beside the line for none, nor the dead and those out of the world', () => {
    const { battle, me, other, foe } = lineUp([
      [2, 5],
      [6, 6],
      [10, 5],
    ]);
    expect(coverFrom(battle, me, foe)).toBe(0);
    other.at -= COLS;
    expect(coverFrom(battle, me, foe)).toBe(2);
    other.gone = true;
    expect(coverFrom(battle, me, foe)).toBe(0);
    other.gone = undefined;
    other.within = 'worm';
    expect(coverFrom(battle, me, foe)).toBe(0);
    other.within = undefined;
    other.dead = true;
    expect(coverFrom(battle, me, foe)).toBe(0);
  });

  it('is there across the board too, as long as half of the lines run through somebody', () => {
    const { battle, me, other, foe } = lineUp([
      [2, 2],
      [5, 5],
      [8, 8],
    ]);
    expect(coverFrom(battle, me, foe)).toBe(2);
    other.at += 2;
    expect(coverFrom(battle, me, foe)).toBe(0);
  });

  it('asks for one large enough to hide half of the one behind it, and standing', () => {
    const cells = [
      [2, 5],
      [6, 5],
      [10, 5],
    ] as [[number, number], [number, number], [number, number]];
    const coverOf = (
      over: Parameters<typeof lineUp>[1],
      change: (found: ReturnType<typeof lineUp>) => void = () => {}
    ) => {
      const found = lineUp(cells, over);
      change(found);
      return coverFrom(found.battle, found.me, found.foe);
    };
    expect(coverOf({ other: { size: 'tiny' } })).toBe(0);
    expect(coverOf({ other: { size: 'small' } })).toBe(2);
    expect(coverOf({ target: { size: 'large' } })).toBe(2);
    const lying = ({ other }: ReturnType<typeof lineUp>) =>
      other.effects.push({ name: 'prone', from: 'x', condition: 'prone' });
    expect(coverOf({}, lying)).toBe(0);
    const both = (found: ReturnType<typeof lineUp>) => {
      lying(found);
      found.other.at = 5 * COLS + 9;
      found.foe.effects.push({ name: 'prone', from: 'x', condition: 'prone' });
    };
    expect(coverOf({}, both)).toBe(2);
  });

  it('is not there for what goes over the heads of others, or under one that flies', () => {
    const { battle, me, other, foe } = lineUp([
      [2, 5],
      [6, 5],
      [10, 5],
    ]);
    foe.up = 40;
    expect(coverFrom(battle, me, foe)).toBe(0);
    other.up = 20;
    expect(coverFrom(battle, me, foe)).toBe(2);
    foe.up = undefined;
    expect(coverFrom(battle, me, foe)).toBe(0);
  });

  it('is there for a blow struck past somebody with a long reach', () => {
    const { battle, me, foe } = lineUp([
      [5, 5],
      [6, 5],
      [7, 5],
    ]);
    expect(coverFrom(battle, me, foe)).toBe(2);
    foe.at -= 1;
    expect(coverFrom(battle, me, foe)).toBe(0);
  });

  it('gives no more than the bars it stands before do, and adds nothing to them', () => {
    const { battle, me, foe } = lineUp([
      [2, 5],
      [6, 5],
      [10, 5],
    ]);
    const ground = openGround(COLS, COLS);
    for (let row = 0; row < COLS; row++) ground.cells[row * COLS + 8] |= GROUND.barred;
    battle.ground = ground;
    expect(coverFrom(battle, me, foe)).toBe(5);
  });

  it('counts for a dexterity save from where an area goes out from', () => {
    const battle = battleOf([
      ['me', casterOf({ fireball: 3 }), 2, 5],
      ['foe', dummy({ hp: 200 }), 10, 5],
      ['foe2', dummy({ hp: 200 }), 12, 5],
    ]);
    const me = fighterIn(battle, 'me');
    const [use] = castsOf(battle, me, 'action');
    const beats = castSpell(battle, me, use, { at: 5 * COLS + 8 }, rolls());
    const bonuses = beats.flatMap((beat) => (beat.is === 'save' ? [[beat.who, beat.roll.bonus]] : []));
    expect(bonuses).toEqual([
      ['foe', 0],
      ['foe2', 2],
    ]);
  });

  it('hides a thing as it does a creature', () => {
    const { battle, me } = lineUp([
      [2, 5],
      [6, 5],
      [10, 5],
    ]);
    expect(coverAt(battle, me, { at: 5 * COLS + 12, span: 1 })).toBe(2);
    expect(coverAt(battle, me, { at: 8 * COLS + 12, span: 1 })).toBe(0);
  });
});
