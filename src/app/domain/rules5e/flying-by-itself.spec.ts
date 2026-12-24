import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween, openGround } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import type { AttackAction, Creature } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const FLIER = { walk: 30, fly: 60 } as const;
const DART: AttackAction = {
  kind: 'attack',
  name: 'Dart',
  text: '',
  to: 'ranged',
  bonus: 5,
  range: [60, 120],
  hit: { damage: [{ dice: '2d6', type: 'piercing' }] },
};

/** One that flies and plays itself, so many feet up, with a foe so many cells off and so many feet up. */
function met({
  up = 0,
  off = 5,
  foeUp = 0,
  me = {},
  foe = {},
  high,
}: {
  up?: number;
  off?: number;
  foeUp?: number;
  me?: Partial<Creature>;
  foe?: Partial<Creature>;
  high?: number;
} = {}) {
  const ground = { ...openGround(COLS, 11), ...(high ? { ceiling: { high, cells: { get: () => true } } } : {}) };
  const battle = battleOf(
    [
      ['foe-a', dummy({ hp: 100, speed: FLIER, ...me }), 5, 5],
      ['b', dummy({ hp: 100, ...foe }), 5 + off, 5],
    ],
    { ground }
  );
  const [one, other] = [fighterIn(battle, 'foe-a'), fighterIn(battle, 'b')];
  one.up = up || undefined;
  other.up = foeUp || undefined;
  return { battle, one, other };
}

/** Has one take its whole turn by itself, and answers all that came of it. */
function turnOf({ battle, one }: { battle: Parameters<typeof takeStep>[0]; one: Fighter }): Beat[] {
  const beats = beginTurn(battle, one, rolls());
  for (let step = takeStep(battle, one, rolls()); step; step = takeStep(battle, one, rolls())) beats.push(...step);
  return beats;
}

const strikes = (beats: readonly Beat[]): string[] =>
  beats.flatMap((beat) => (beat.is === 'attack' && beat.who === 'foe-a' ? [beat.name] : []));

describe('one that flies and plays itself', () => {
  it('comes down to a foe on the ground to strike it from near', () => {
    const at = met({ up: 30 });
    expect(strikes(turnOf(at))).toEqual(['Club']);
    expect(at.one.up).toBeUndefined();
  });

  it('goes up to a foe that is up in the air', () => {
    const at = met({ foeUp: 25, foe: { speed: FLIER } });
    expect(strikes(turnOf(at))).toEqual(['Club']);
    expect(at.one.up).toBe(25);
  });

  it('goes for a foe up in the air sooner than for one on the ground it hardly hits', () => {
    const at = met({ foeUp: 20, foe: { speed: FLIER, ac: 5, hp: 4 } });
    const { battle, one } = at;
    battle.fighters.push({ ...fighterIn(battle, 'b'), id: 'c', at: one.at + 2, up: undefined });
    const other = fighterIn(battle, 'c');
    other.creature = dummy({ ac: 22, hp: 100 });
    Object.assign(other, { hp: 100, maxHp: 100 });
    const beats = turnOf(at);
    expect(beats.flatMap((beat) => (beat.is === 'attack' && beat.who === 'foe-a' ? [beat.target] : []))).toEqual(['b']);
  });

  it('goes as far up toward one too high for its feet as they take it', () => {
    const at = met({ foeUp: 80, foe: { speed: FLIER } });
    expect(strikes(turnOf(at))).toEqual([]);
    expect(at.one.up).toBeGreaterThanOrEqual(60);
  });

  it('strikes from afar from where nobody on the ground gets at it, no higher than it needs to', () => {
    const at = met({ me: { actions: [DART] } });
    expect(strikes(turnOf(at))).toEqual(['Dart']);
    expect(at.one.up).toBe(10);
  });

  it('keeps out of a longer reach, or on the ground where the ceiling is too low for that', () => {
    const [club] = dummy().actions!;
    const pike = { ...club, name: 'Pike', reach: 10 } as AttackAction;
    const under = (high?: number): number | undefined => {
      const at = met({ me: { actions: [DART] }, foe: { actions: [pike] }, high });
      turnOf(at);
      return at.one.up;
    };
    expect([under(), under(20)]).toEqual([15, 15]);
    expect(under(15)).toBeUndefined();
  });

  it('keeps its distance from a foe that comes up after it', () => {
    const at = met({ me: { actions: [DART] }, foe: { speed: FLIER } });
    const { battle, one, other } = at;
    expect(strikes(turnOf(at))).toEqual(['Dart']);
    expect(feetBetween(battle.ground.grid, one, other)).toBeGreaterThan(30);
  });

  it('stays as high as it is beside a foe that hangs there and does nothing', () => {
    const at = met({ up: 20, off: 1, foeUp: 20 });
    at.other.effects.push({ name: 'levitate', from: '', holdsUp: true }, { name: 'x', from: '', condition: 'stunned' });
    expect(strikes(turnOf(at))).toEqual(['Club']);
    expect(at.one.up).toBe(20);
  });

  it('rises out of reach at the end of its turn where it draws no blow by that', () => {
    const at = met({ off: 1, me: { traits: [{ name: 'Flyby', text: '', does: 'flyby' }] as Creature['traits'] } });
    expect(strikes(turnOf(at))).toEqual(['Club']);
    expect(at.one.up).toBe(10);
  });

  it('stays down beside a foe that would strike at it as it rose', () => {
    const at = met({ off: 1 });
    expect(strikes(turnOf(at))).toEqual(['Club']);
    expect(at.one.up).toBeUndefined();
  });

  it('stays on the ground as it always has where it goes on foot alone', () => {
    const at = met({ me: { actions: [DART], speed: { walk: 30 } } });
    expect(strikes(turnOf(at))).toEqual(['Dart']);
    expect(at.one.up).toBeUndefined();
  });
});
