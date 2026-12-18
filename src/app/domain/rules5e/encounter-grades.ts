/**
 * How hard a fight is meant to be. Kept apart from the reckoning of fights, as the records of an adventure,
 * read by every room from the start, know a grade only by its name.
 */
export const ENCOUNTER_GRADES = ['low', 'moderate', 'high'] as const;
export type EncounterGrade = (typeof ENCOUNTER_GRADES)[number];
