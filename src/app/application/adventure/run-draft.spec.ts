import {
  chosenBy,
  DEFAULT_RUN_DRAFT,
  heroCountOf,
  heroKeyOf,
  MOST_HEROES,
  type PartyDraft,
  readRunDraft,
  readyOf,
  type RunDraft,
  wishOf,
  withHeroes,
  withOwn,
  withPick,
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
      picks: { '5.1/fighter/2': { 'fighting-style': 'dueling' } },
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

  it('keeps what those of a calling chose by it, each edition its own, and lets go of what is no choice of anybody', () => {
    const [first, second] = [1, 2].map((number) => ({ role: 'druid' as const, number }));
    const magician = withPick(DEFAULT_RUN_DRAFT, second, 'primal-order', 'magician');
    expect(chosenBy(magician, second)).toEqual({ 'primal-order': 'magician' });
    expect([chosenBy(magician, first), chosenBy({ ...magician, edition: '5.1' }, second)]).toEqual([{}, {}]);
    expect(readRunDraft(JSON.stringify(magician)).picks).toEqual(magician.picks);
    const both = withPick(magician, second, 'people', 'orc');
    expect(chosenBy(withPick(both, second, 'primal-order', undefined), second)).toEqual({ people: 'orc' });
    expect(withPick(magician, second, 'primal-order', undefined).picks).toEqual({});

    const order = { 'primal-order': 'magician' };
    const picks = {
      '5.2.1/druid/1': 'magician',
      '5.2.1/druid/7': order,
      '5.2.1/jester/1': order,
      '6/druid/1': order,
      '5.1/fighter/1': { a: 3 },
    };
    expect(readRunDraft(JSON.stringify({ picks })).picks).toEqual({});
  });

  it('begins with each as it was shown to be, those of one calling each another, by the seed of the map', () => {
    const draft = withPick(
      { ...DEFAULT_RUN_DRAFT, party: { ...NOBODY, druid: 2, bard: 1 } },
      { role: 'druid', number: 2 },
      'primal-order',
      'magician'
    );
    expect(readyOf(draft)).toEqual([
      { role: 'bard', number: 1 },
      { role: 'druid', number: 1 },
      { role: 'druid', number: 2 },
    ]);
    const { heroes } = wishOf(draft, 7);
    expect(heroes.map(({ role, level, picks }) => [role, level, picks])).toEqual([
      ['bard', 1, undefined],
      ['druid', 1, undefined],
      ['druid', 1, { 'primal-order': 'magician' }],
    ]);
    expect(heroes.map(({ seed }) => seed)).toEqual(readyOf(draft).map((place) => heroKeyOf(draft, place, 7).seed));
    expect(new Set(heroes.map(({ seed }) => seed)).size).toBe(3);
    expect(wishOf(draft, 8).heroes[0].seed).not.toBe(heroes[0].seed);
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
        { role: 'fighter', level: 3, seed: expect.any(String) as string },
        { role: 'fighter', level: 3, seed: expect.any(String) as string },
        { role: 'wizard', level: 3, seed: expect.any(String) as string },
      ],
    });
  });
});
