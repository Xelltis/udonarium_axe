import { existsSync, readdirSync } from 'node:fs';

import { ADVENTURE_ZONE_IDS, LAST_FLOOR } from '@axe/domain/adventure/adventure-zone';
import {
  BATTLE_TUNES,
  BOSS_TUNES,
  FLOOR_TUNES,
  LAST_BOSS_TUNE,
  runTuneLevel,
  runTuneOf,
} from '@axe/domain/adventure/run-music';
import { describe, expect, it } from 'vitest';

const nameOf = (url: string | undefined): string => (url ?? '').replace(/^.*\//, '');

const bands = JSON.stringify([
  { id: 'G', room: 1, mood: 'guard', pieces: ['g'] },
  { id: 'B', room: 2, mood: 'guard', boss: true, pieces: ['b'] },
]);
const fighting = (...ids: string[]): string => JSON.stringify({ bands: ids, order: ['a'] });
const runAt = (floor: number, fight = '', isLost = false) => ({ floor, fight, bands, isLost });

describe('the music an adventure plays', () => {
  it('is that of its floor while no fight is on, the same floor to the same music', () => {
    expect(nameOf(runTuneOf(runAt(1))?.url)).toBe('floor-01.m4a');
    expect(nameOf(runTuneOf(runAt(9))?.url)).toBe('floor-09.m4a');
    expect(nameOf(runTuneOf(runAt(16))?.url)).toBe('floor-16.m4a');
    expect(runTuneOf(runAt(5))).toBe(runTuneOf(runAt(5)));
  });

  it('is that of the floor nearest for a floor that is not one, as an older seat or a broken save may give', () => {
    expect(nameOf(runTuneOf(runAt(0))?.url)).toBe('floor-01.m4a');
    expect(nameOf(runTuneOf(runAt(Number.NaN))?.url)).toBe('floor-01.m4a');
    expect(nameOf(runTuneOf(runAt(40))?.url)).toBe('floor-16.m4a');
  });

  it("is that of its place through a fight, and of its place's keepers once the band keeping the floor is in it", () => {
    expect(nameOf(runTuneOf(runAt(4, fighting('G')))?.url)).toBe('battle-cathedral.m4a');
    expect(nameOf(runTuneOf(runAt(5, fighting('G')))?.url)).toBe('battle-catacombs.m4a');
    expect(nameOf(runTuneOf(runAt(12, fighting('G')))?.url)).toBe('battle-caverns.m4a');
    expect(nameOf(runTuneOf(runAt(13, fighting('G')))?.url)).toBe('battle-keep.m4a');
    expect(nameOf(runTuneOf(runAt(1, fighting('G', 'B')))?.url)).toBe('boss-cathedral.m4a');
    expect(nameOf(runTuneOf(runAt(8, fighting('B')))?.url)).toBe('boss-catacombs.m4a');
    expect(nameOf(runTuneOf(runAt(9, fighting('B')))?.url)).toBe('boss-caverns.m4a');
    expect(nameOf(runTuneOf(runAt(15, fighting('B')))?.url)).toBe('boss-keep.m4a');
  });

  it('is one of its own against the band keeping the deepest floor, and that of its place against any other there', () => {
    expect(runTuneOf(runAt(LAST_FLOOR, fighting('B')))).toBe(LAST_BOSS_TUNE);
    expect(runTuneOf(runAt(LAST_FLOOR, fighting('G')))).toBe(BATTLE_TUNES.keep);
  });

  it('is that of a fight for a fight it cannot read, its keepers counted out', () => {
    expect(runTuneOf(runAt(2, '{'))).toBe(BATTLE_TUNES.cathedral);
  });

  it('is none once the whole party has fallen, through a fight or not', () => {
    expect(runTuneOf(runAt(3, fighting('B'), true))).toBeNull();
    expect(runTuneOf(runAt(3, '', true))).toBeNull();
  });

  it("holds a floor's music where it was left off, and plays a fight's from its top each time", () => {
    expect(FLOOR_TUNES.every(({ holds }) => holds)).toBe(true);
    const fights = [...Object.values(BATTLE_TUNES), ...Object.values(BOSS_TUNES), LAST_BOSS_TUNE];
    expect(fights.some(({ holds }) => holds)).toBe(false);
  });

  it('has a music for every floor and place, each served from a file that ships, and ships no file it does not play', () => {
    expect(FLOOR_TUNES).toHaveLength(LAST_FLOOR);
    expect(Object.keys(BATTLE_TUNES).sort()).toEqual([...ADVENTURE_ZONE_IDS].sort());
    expect(Object.keys(BOSS_TUNES).sort()).toEqual([...ADVENTURE_ZONE_IDS].sort());
    const tunes = [...FLOOR_TUNES, ...Object.values(BATTLE_TUNES), ...Object.values(BOSS_TUNES), LAST_BOSS_TUNE];
    for (const { url, lufs } of tunes) {
      expect(existsSync(`src/${url}`), url).toBe(true);
      expect(lufs).toBeLessThan(-9);
      expect(lufs).toBeGreaterThan(-20);
    }
    expect(readdirSync('src/assets/sounds/dungeon').sort()).toEqual(tunes.map(({ url }) => nameOf(url)).sort());
  });

  it("is brought to the loudness of the room's other music while the room levels its sounds, and played as made otherwise", () => {
    expect(runTuneLevel(FLOOR_TUNES[6], true)).toBeCloseTo(Math.pow(10, -2.2 / 20), 6);
    expect(runTuneLevel(LAST_BOSS_TUNE, true)).toBeCloseTo(Math.pow(10, -4.3 / 20), 6);
    expect(runTuneLevel(FLOOR_TUNES[6], false)).toBe(1);
  });
});
