import {
  DEFAULT_RUN_DRAFT,
  heroCountOf,
  MOST_HEROES,
  readRunDraft,
  wishOf,
  withHeroes,
} from '@axe/application/adventure/run-draft';
import { DEFAULT_RUN_OPTIONS } from '@axe/domain/adventure/run-records';
import { describe, expect, it } from 'vitest';

describe('what an adventure is about to be begun with', () => {
  it('comes as it is first set where nothing was kept, or what was kept cannot be read', () => {
    for (const raw of [null, undefined, '', '{', '[]', '3', '"text"', 'null']) {
      expect(readRunDraft(raw)).toEqual(DEFAULT_RUN_DRAFT);
    }
  });

  it('is read back as it was chosen', () => {
    const chosen = {
      ...DEFAULT_RUN_DRAFT,
      floor: 3,
      grade: 'high' as const,
      edition: '5.1' as const,
      level: 5,
      party: { fighter: 2, cleric: 0, rogue: 1, wizard: 0 },
      options: { ...DEFAULT_RUN_OPTIONS, rooms: 12 },
    };
    expect(readRunDraft(JSON.stringify(chosen))).toEqual(chosen);
  });

  it('takes each that makes no sense as it comes, and leaves the rest as it was chosen', () => {
    const kept = { zone: 'nowhere', floor: 99, grade: 'easy', level: 0, edition: '4', party: { fighter: 3 } };
    expect(readRunDraft(JSON.stringify(kept))).toEqual({
      ...DEFAULT_RUN_DRAFT,
      party: { fighter: 3, cleric: 0, rogue: 0, wizard: 0 },
    });
    expect(readRunDraft('{"floor":2.5,"level":"3","party":{"fighter":0}}')).toEqual(DEFAULT_RUN_DRAFT);
    expect(readRunDraft('{"party":{"fighter":6,"cleric":6}}').party).toEqual(DEFAULT_RUN_DRAFT.party);
  });

  it('never goes down with nobody, nor with more than there is room for', () => {
    const alone = { fighter: 1, cleric: 0, rogue: 0, wizard: 0 };
    expect(withHeroes(alone, 'fighter', -1)).toBe(alone);
    expect(withHeroes(alone, 'rogue', -1)).toBe(alone);
    expect(withHeroes(alone, 'rogue', 1)).toEqual({ ...alone, rogue: 1 });

    const full = { fighter: MOST_HEROES, cleric: 0, rogue: 0, wizard: 0 };
    expect(withHeroes(full, 'wizard', 1)).toBe(full);
    expect(heroCountOf(withHeroes(full, 'fighter', -1))).toBe(MOST_HEROES - 1);
  });

  it('makes one to go down for each that was asked for, all of the one level', () => {
    const wish = wishOf({ ...DEFAULT_RUN_DRAFT, level: 3, party: { fighter: 2, cleric: 0, rogue: 0, wizard: 1 } }, 77);
    expect(wish).toEqual({
      zone: DEFAULT_RUN_DRAFT.zone,
      floor: DEFAULT_RUN_DRAFT.floor,
      grade: DEFAULT_RUN_DRAFT.grade,
      edition: DEFAULT_RUN_DRAFT.edition,
      options: DEFAULT_RUN_DRAFT.options,
      seed: 77,
      heroes: [
        { role: 'fighter', level: 3 },
        { role: 'fighter', level: 3 },
        { role: 'wizard', level: 3 },
      ],
    });
  });
});
