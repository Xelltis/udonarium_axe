import { type AdventureZoneId, LAST_FLOOR, zoneOfFloor } from '@axe/domain/adventure/adventure-zone';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { readRunBands, readRunFight } from '@axe/domain/adventure/run-records';
import { autoLevelGain } from '@axe/domain/media/audio-analysis';

/** A piece of the music an adventure plays, which every seat plays of itself from the run as it stands. */
export interface RunTune {
  /** Where it is served from. */
  readonly url: string;
  /** How loud it was made, in LUFS, from which it is brought to the loudness of the room's other music. */
  readonly lufs: number;
  /**
   * Whether it is held where it was left off while a fight or the room's own music sounds over it, and
   * goes on from there after, as a floor's does; one that is not starts again from its top each time.
   */
  readonly holds: boolean;
}

const tuneOf = (name: string, lufs: number, holds: boolean): RunTune => ({
  url: `./assets/sounds/dungeon/${name}.m4a`,
  lufs,
  holds,
});

/** The music of each floor, the first floor's first. */
export const FLOOR_TUNES: readonly RunTune[] = (
  [
    -11.9, -12.3, -12.4, -11.8, -12.0, -12.4, -13.8, -11.7, -12.5, -12.2, -12.8, -12.9, -12.1, -12.7, -12.3, -12.3,
  ] as const
).map((lufs, at) => tuneOf(`floor-${String(at + 1).padStart(2, '0')}`, lufs, true));

/** The music of a fight in each place. */
export const BATTLE_TUNES: Readonly<Record<AdventureZoneId, RunTune>> = {
  cathedral: tuneOf('battle-cathedral', -12.0, false),
  catacombs: tuneOf('battle-catacombs', -12.3, false),
  caverns: tuneOf('battle-caverns', -12.3, false),
  keep: tuneOf('battle-keep', -11.9, false),
};

/** The music of a fight in each place that the band keeping its floor is in. */
export const BOSS_TUNES: Readonly<Record<AdventureZoneId, RunTune>> = {
  cathedral: tuneOf('boss-cathedral', -11.9, false),
  catacombs: tuneOf('boss-catacombs', -13.3, false),
  caverns: tuneOf('boss-caverns', -12.5, false),
  keep: tuneOf('boss-keep', -11.8, false),
};

/** The music of the fight against the band keeping the deepest floor. */
export const LAST_BOSS_TUNE: RunTune = tuneOf('final-boss', -11.7, false);

/**
 * The music an adventure plays as it stands: that of its floor while the party goes about it, that of
 * its place through a fight, and that of the bands keeping the floors through a fight the one keeping
 * this floor is in, which on the deepest floor is a music of its own. None once the whole party has
 * fallen; one that was won is gone about still, to the music of its floor.
 */
export function runTuneOf(run: Pick<DungeonRun, 'floor' | 'fight' | 'bands' | 'isLost'>): RunTune | null {
  if (run.isLost) return null;
  const floor = Math.min(LAST_FLOOR, Math.max(1, Math.floor(Number(run.floor) || 1)));
  if ((run.fight ?? '') === '') return FLOOR_TUNES[floor - 1];
  const zone = zoneOfFloor(floor).id;
  const fighting = readRunFight(run.fight)?.bands ?? [];
  const isBossIn = readRunBands(run.bands).some(({ id, boss }) => boss && fighting.includes(id));
  if (!isBossIn) return BATTLE_TUNES[zone];
  return floor >= LAST_FLOOR ? LAST_BOSS_TUNE : BOSS_TUNES[zone];
}

/**
 * The factor a piece of an adventure's music is played at: that which brings it to the loudness of the
 * room's other music while the room levels its sounds, and as it was made while it does not.
 */
export function runTuneLevel({ lufs }: RunTune, levels: boolean): number {
  return levels ? autoLevelGain({ lufs, peak: null }, 'music') : 1;
}
