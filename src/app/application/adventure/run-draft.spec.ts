import {
  DEFAULT_RUN_DRAFT,
  heroCountOf,
  MOST_HEROES,
  type PartyDraft,
  readRunDraft,
  type RunDraft,
  wishOf,
  withHeroes,
  withOwn,
} from '@axe/application/adventure/run-draft';
import { DEFAULT_RUN_OPTIONS } from '@axe/domain/adventure/run-records';
import { ADVENTURER_ROLES } from '@axe/domain/rules5e/adventurers';
import { describe, expect, it } from 'vitest';

const NOBODY = Object.fromEntries(ADVENTURER_ROLES.map((role) => [role, 0])) as PartyDraft;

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
      party: { ...NOBODY, fighter: 2, rogue: 1 },
      options: { ...DEFAULT_RUN_OPTIONS, rooms: 12 },
    };
    expect(readRunDraft(JSON.stringify(chosen))).toEqual(chosen);
  });

  it('takes each that makes no sense as it comes, and leaves the rest as it was chosen', () => {
    const kept = { zone: 'nowhere', floor: 99, grade: 'easy', level: 0, edition: '4', party: { fighter: 3 } };
    expect(readRunDraft(JSON.stringify(kept))).toEqual({
      ...DEFAULT_RUN_DRAFT,
      party: { ...NOBODY, fighter: 3 },
    });
    expect(readRunDraft('{"floor":2.5,"level":"3","party":{"fighter":0}}')).toEqual(DEFAULT_RUN_DRAFT);
    expect(readRunDraft('{"party":{"fighter":6,"cleric":6}}').party).toEqual(DEFAULT_RUN_DRAFT.party);
  });

  const withParty = (party: Partial<PartyDraft>, own: readonly string[] = []): RunDraft => ({
    ...DEFAULT_RUN_DRAFT,
    party: { ...NOBODY, ...party },
    own,
  });

  it('never goes down with nobody, nor with more than there is room for', () => {
    const alone = withParty({ fighter: 1 });
    expect(withHeroes(alone, 'fighter', -1)).toBe(alone);
    expect(withHeroes(alone, 'rogue', -1)).toBe(alone);
    expect(withHeroes(alone, 'rogue', 1)).toEqual(withParty({ fighter: 1, rogue: 1 }));

    const full = withParty({ fighter: MOST_HEROES });
    expect(withHeroes(full, 'wizard', 1)).toBe(full);
    expect(heroCountOf(withHeroes(full, 'fighter', -1))).toBe(MOST_HEROES - 1);
  });

  it('brings a character of somebody’s own along, counted with the rest, and leaves them behind again', () => {
    const one = withOwn(withParty({ fighter: 1 }), '勇者', true);
    expect([one.own, heroCountOf(one)]).toEqual([['勇者'], 2]);
    expect(withOwn(one, '勇者', true).own).toEqual(['勇者']);
    expect(withHeroes(one, 'fighter', -1)).toEqual(withParty({}, ['勇者']));

    const left = withParty({}, ['勇者']);
    expect(withOwn(left, '勇者', false)).toBe(left);
    expect(withOwn(withParty({}, ['勇者', '従者']), '勇者', false).own).toEqual(['従者']);
  });

  it('has a ready adventurer stay behind for one where there is no room for more', () => {
    const full = withParty({ fighter: 1, cleric: 3, wizard: 1 }, ['勇者']);
    expect(withOwn(full, '従者', true)).toEqual(withParty({ fighter: 1, cleric: 2, wizard: 1 }, ['勇者', '従者']));
    const own = withParty({}, ['一', '二', '三', '四', '五', '六']);
    expect(withOwn(own, '七', true)).toBe(own);
  });

  it('names again those of somebody’s own who are still here, and goes without the ready ones where that is so', () => {
    const isHere = (one: string) => one !== '去った人';
    const kept = JSON.stringify(withParty({}, ['勇者', '去った人', '勇者']));
    expect(readRunDraft(kept, isHere)).toEqual(withParty({}, ['勇者']));
    expect(readRunDraft(kept)).toEqual(DEFAULT_RUN_DRAFT);
    const many = JSON.stringify({ ...withParty({ fighter: 4 }), own: [3, null, '一', '二', '三'] });
    expect(readRunDraft(many, isHere)).toEqual({ ...DEFAULT_RUN_DRAFT, own: ['一', '二', '三'] });
  });

  it('makes one to go down for each that was asked for, all of the one level', () => {
    const wish = wishOf({ ...DEFAULT_RUN_DRAFT, level: 3, party: { ...NOBODY, fighter: 2, wizard: 1 } }, 77);
    expect(wish).toEqual({
      zone: DEFAULT_RUN_DRAFT.zone,
      floor: DEFAULT_RUN_DRAFT.floor,
      grade: DEFAULT_RUN_DRAFT.grade,
      edition: DEFAULT_RUN_DRAFT.edition,
      options: DEFAULT_RUN_DRAFT.options,
      seed: 77,
      own: [],
      heroes: [
        { role: 'fighter', level: 3 },
        { role: 'fighter', level: 3 },
        { role: 'wizard', level: 3 },
      ],
    });
  });
});
