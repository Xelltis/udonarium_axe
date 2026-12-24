import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { chanceToSave, saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { castsOf, castSpell } from '@axe/domain/rules5e/blows';
import { bestPlan, temperOf } from '@axe/domain/rules5e/choose';
import { coverFrom } from '@axe/domain/rules5e/cover';
import { againstOf, grant } from '@axe/domain/rules5e/harm';
import { perform } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;

/** A caster at the left, and a foe eight cells off with bars, which give three-quarters cover, a cell before it. */
function barred(spell: string, slot = 3): { battle: Battle; me: Fighter; foe: Fighter } {
  const ground = openGround(COLS, COLS);
  for (let row = 0; row < COLS; row++) ground.cells[at(9, row)] |= GROUND.barred;
  const battle = battleOf(
    [
      ['me', casterOf({ [spell]: slot }), 2, 5],
      ['foe', dummy({ hp: 200, saves: [0, 1, 0, 0, 0, 0] }), 10, 5],
    ],
    { ground }
  );
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
}

/** What a foe added to the save a spell asked of it, put at a cell or cast on it. */
function saved({ battle, me }: ReturnType<typeof barred>, aim: { at?: number; targets?: string[] }): number {
  const [use] = castsOf(battle, me, 'action');
  const beats: Beat[] = castSpell(battle, me, use, aim, rolls());
  const save = beats.find((beat) => beat.is === 'save');
  if (save?.is !== 'save') throw new Error('no save');
  return save.roll.bonus;
}

describe('cover on dexterity saves', () => {
  it('counts from where an area goes out from, and not from who puts it there', () => {
    expect(saved(barred('fireball'), { at: at(8, 5) })).toBe(6);
    expect(saved(barred('fireball'), { at: at(12, 5) })).toBe(1);
  });

  it('counts from the caster for what is cast on one alone, but not where the spell gives no benefit from it', () => {
    expect(saved(barred('sacred-flame', 0), { targets: ['foe'] })).toBe(1);
    const { battle, me, foe } = barred('sacred-flame', 0);
    const odds = (origin?: Fighter) =>
      saveOddsOf(battle, foe, 'dex', againstOf({}, { name: 'x', origin }, me.id)).bonus;
    expect([odds(), odds(me)]).toEqual([1, 6]);
  });

  it('is reckoned with by one who chooses where to put an area', () => {
    const { battle, me } = barred('fireball');
    const plan = bestPlan(battle, me, 'action', 0, temperOf(me));
    expect(plan?.aim.at).toBeDefined();
    expect((plan?.aim.at ?? 0) % COLS).toBeGreaterThan(8);
  });

  it('does nothing for the saves of other abilities', () => {
    const { battle, me, foe } = barred('fireball');
    const against = againstOf({}, { name: 'x', origin: me }, me.id);
    expect(saveOddsOf(battle, foe, 'con', against).bonus).toBe(0);
    expect(chanceToSave(battle, foe, 'dex', 13, against)).toBeCloseTo(0.7);
  });

  it('goes by the most of what stands between and what is given, for blows as for saves', () => {
    const { battle, me, foe } = barred('fireball');
    grant(battle, foe, { cover: 2 }, { name: 'aura', by: foe.id }, rolls());
    expect([coverFrom(battle, me, foe), coverFrom(battle, undefined, foe)]).toEqual([5, 2]);
    const near = battleOf([
      ['me', dummy(), 5, 5],
      ['foe', dummy({ hp: 200 }), 6, 5],
    ]);
    const target = fighterIn(near, 'foe');
    const hit = (): number | undefined => {
      const [action] = target.creature.actions ?? [];
      const beats = perform(near, fighterIn(near, 'me'), { as: 'action', action }, { targets: ['foe'] }, rolls());
      const blow = beats.find((beat) => beat.is === 'attack');
      return blow?.is === 'attack' ? blow.ac : undefined;
    };
    expect(hit()).toBe(12);
    grant(near, target, { cover: 2 }, { name: 'aura', by: target.id }, rolls());
    fighterIn(near, 'me').spent.action = undefined;
    expect(hit()).toBe(14);
  });

  it('is told of sacred flame alone in either book, as giving no benefit', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const bare = rulesShelf(edition).spells.filter((one) => 'uncovered' in one && one.uncovered);
      expect(bare.map(({ id }) => id)).toEqual(['sacred-flame']);
    }
  });
});
