/**
 * What a band is about before anybody disturbs it: asleep, keeping to its room, or walking its round. Kept
 * apart from the placing of the bands, as the records of an adventure, read by every room from the start,
 * know a mood only by its name.
 */
export const BAND_MOODS = ['asleep', 'guard', 'patrol'] as const;
export type BandMood = (typeof BAND_MOODS)[number];
