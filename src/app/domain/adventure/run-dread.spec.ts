import type { AdventureZoneId } from '@axe/domain/adventure/adventure-zone';
import { type DreadAsked, dreadIn, isForAll } from '@axe/domain/adventure/run-dread';
import type { RunThingKind } from '@axe/domain/adventure/run-things';
import { PLACE_DREADS } from '@axe/domain/rules5e/dread';

/** What waits in a hundred things of a kind, each once, with how many of them have nothing. */
function waiting(kind: RunThingKind, over: Partial<Omit<DreadAsked, 'thing'>> = {}): Record<string, number> {
  const told: Record<string, number> = {};
  for (let nth = 0; nth < 100; nth++) {
    const asked = { zone: 'cathedral' as AdventureZoneId, floor: 1, seed: 4, edition: '5.2.1' as const, dreads: true };
    const what = dreadIn({ ...asked, ...over, thing: { id: `f${nth}`, kind } }) ?? 'nothing';
    told[what] = (told[what] ?? 0) + 1;
  }
  return told;
}

describe('what terrifies or frays the mind in the things of a floor', () => {
  it.each<[RunThingKind, string]>([
    ['sarcophagus', 'apparition'],
    ['coffin', 'apparition'],
    ['holyFountain', 'strange-water'],
    ['shrine', 'fiendish-idol'],
  ])('is in some of them, by what they are: in a %s, %s', (kind, what) => {
    const told = waiting(kind);
    expect(Object.keys(told).sort()).toEqual([what, 'nothing'].sort());
    expect(told[what]).toBeGreaterThan(10);
    expect(told['nothing']).toBeGreaterThan(50);
    expect(waiting(kind)).toEqual(told);
  });

  it('is a gate at a shrine where demons are at home', () => {
    expect(Object.keys(waiting('shrine', { zone: 'keep' })).sort()).toEqual(['nightmare-gate', 'nothing']);
  });

  it('is nowhere else, nor by the older rules, nor where nobody asked for it', () => {
    expect(waiting('treasureChest')).toEqual({ nothing: 100 });
    expect(waiting('sarcophagus', { edition: '5.1' })).toEqual({ nothing: 100 });
    expect(waiting('sarcophagus', { dreads: false })).toEqual({ nothing: 100 });
  });

  it('comes upon all who see it where it shows itself, and else on whoever put a hand to it', () => {
    expect(PLACE_DREADS.filter(isForAll)).toEqual(['apparition', 'nightmare-gate']);
  });
});
