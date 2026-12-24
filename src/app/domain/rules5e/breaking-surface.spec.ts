import { letFall } from '@axe/domain/rules5e/aloft';
import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { BREAKS_SURFACE } from '@axe/domain/rules5e/breaking-surface';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const FIVES = [
  [5, 6],
  [5, 6],
  [5, 6],
] as const;

/** One thirty feet up over a lake, or over the ground. */
function above(water: number, me: Partial<Creature> = {}, edition: RulesEdition = '5.2.1'): Battle {
  const battle = battleOf([['me', dummy({ hp: 60, ...me }), 5, 5]], { edition });
  const at = fighterIn(battle, 'me').at;
  battle.ground = { ...battle.ground, waters: water > 0 ? new Map([[at, water]]) : undefined };
  fighterIn(battle, 'me').up = 30;
  return battle;
}

const harmIn = (beats: readonly Beat[]): number => dealtTo(beats, 'me')['bludgeoning'] ?? 0;
const triedIn = (beats: readonly Beat[]) => beats.filter((beat) => 'name' in beat && beat.name === BREAKS_SURFACE);

describe('falling into water', () => {
  it('harms half as much where the reaction it takes has one go in head or feet first, 5.2.1', () => {
    const battle = above(10);
    const beats = letFall(battle, rolls(...FIVES, [15, 20]));
    expect(triedIn(beats).map(({ is }) => is)).toEqual(['use', 'save']);
    expect(harmIn(beats)).toBe(7);
    expect(fighterIn(battle, 'me').reacted).toBe(true);
  });

  it('harms as much as ever where the check fails, the reaction being gone', () => {
    const battle = above(10);
    const beats = letFall(battle, rolls(...FIVES, [14, 20]));
    expect(harmIn(beats)).toBe(15);
    expect(fighterIn(battle, 'me').reacted).toBe(true);
  });

  it('is tried with whichever of athletics and acrobatics one is the better at', () => {
    const triedBy = (me: Partial<Creature>): unknown =>
      triedIn(letFall(above(10, me), rolls(...FIVES, [10, 20]))).find(({ is }) => is === 'save');
    expect(triedBy({ skills: { athletics: 6 } })).toMatchObject({ ability: 'str', made: true });
    expect(triedBy({ skills: { acrobatics: 6 } })).toMatchObject({ ability: 'dex', made: true });
  });

  it('spares nobody over the ground, with no reaction, or by the older rules', () => {
    const dice = () => rolls(...FIVES, [20, 20]);
    expect(harmIn(letFall(above(0), dice()))).toBe(15);
    const spent = above(10);
    fighterIn(spent, 'me').reacted = true;
    expect(harmIn(letFall(spent, dice()))).toBe(15);
    expect(harmIn(letFall(above(10, {}, '5.1'), dice()))).toBe(15);
  });

  it('is asked of somebody played, who may let the reaction be', () => {
    const doing = (battle: Battle, draw: Parameters<typeof letFall>[1]): Beat[] => letFall(battle, draw);
    const lets = askedThrough(() => above(10), doing, rolls(...FIVES));
    expect(lets.asked.map(({ about, options }) => [about.is, about.total, options.map(({ id }) => id)])).toEqual([
      ['damage', 15, [BREAKS_SURFACE]],
    ]);
    expect([harmIn(lets.done), fighterIn(lets.battle, 'me').reacted]).toEqual([15, undefined]);
    const tries = askedThrough(() => above(10), doing, rolls(...FIVES, [20, 20]), [BREAKS_SURFACE]);
    expect(harmIn(tries.done)).toBe(7);
  });
});
