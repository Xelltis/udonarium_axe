import { ailingOf, type AilingWanted, isFoulZone, isHauntedZone } from '@axe/domain/adventure/run-ailments';
import type { RunThing } from '@axe/domain/adventure/run-things';
import { seededDraw } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const met = (mark: string, id: string, type: 'beast' | 'humanoid' | 'undead' = 'beast', tags?: string[]) => ({
  mark,
  creature: { id, type, ...(tags ? { tags } : {}) },
});
const spring = (id: string, kind: RunThing['kind'] = 'holyFountain'): RunThing =>
  ({ id, kind, x: 1, y: 1, w: 1, h: 1, done: false }) as RunThing;
const RATS = [met('r1', 'giant-rat'), met('r2', 'wererat', 'humanoid', ['gnome']), met('z', 'zombie', 'undead')];

function dealt(over: Partial<AilingWanted> = {}) {
  return ailingOf({
    zone: 'catacombs',
    edition: '5.1',
    bands: [RATS, [met('r3', 'rat')]],
    things: [spring('s1'), spring('shrine', 'shrine')],
    draw: () => 0,
    ...over,
  });
}

describe('the sicknesses of a floor', () => {
  it('are of whole bands of vermin in a place as foul as a sewer, and nowhere else', () => {
    expect(dealt().carriers).toEqual(['r1', 'r2', 'r3']);
    expect(dealt({ zone: 'cathedral' }).carriers).toEqual(['r1', 'r2', 'r3']);
    expect(dealt({ zone: 'keep' }).carriers).toEqual([]);
    expect(dealt({ draw: () => 0.4 }).carriers).toEqual([]);
    expect([isFoulZone('catacombs'), isFoulZone('caverns')]).toEqual([true, false]);
  });

  it('are of an otyugh by the newer book alone, whose bite has a sickness of its own by the older', () => {
    const bands = [[met('o', 'otyugh')]];
    expect(dealt({ bands }).carriers).toEqual([]);
    expect(dealt({ bands, edition: '5.2.1' }).carriers).toEqual(['o']);
  });

  it('are the fever of one of the humanoids at the most, and never of a gnome', () => {
    const folk = [[met('g', 'spy', 'humanoid', ['gnome']), met('b', 'bandit', 'humanoid')], [met('w', 'wolf')]];
    expect(dealt({ bands: folk }).feverish).toBe('b');
    expect(dealt({ bands: folk, draw: () => 0.125 }).feverish).toBeUndefined();
    expect(dealt().feverish).toBeUndefined();
  });

  it('are in the water of springs in the dark, a quarter of them, and in no shrine', () => {
    const things = Array.from({ length: 400 }, (_, at) => spring(`s${at}`));
    const draw = seededDraw(7);
    const { length } = dealt({ zone: 'caverns', bands: [], things, draw }).foul;
    expect(length).toBeGreaterThan(70);
    expect(length).toBeLessThan(130);
    expect(dealt().foul).toEqual(['s1']);
    expect(dealt({ zone: 'cathedral' }).foul).toEqual([]);
    expect([isHauntedZone('keep'), isHauntedZone('catacombs')]).toEqual([true, false]);
  });
});
