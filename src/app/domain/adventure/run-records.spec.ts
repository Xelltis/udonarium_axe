import {
  changeRunOptions,
  DEFAULT_RUN_OPTIONS,
  MOST_RUN_TRAPS,
  readFightersKept,
  readMarks,
  readRoomBefore,
  readRunBands,
  readRunClaim,
  readRunEnd,
  readRunFight,
  readRunGrade,
  readRunOptions,
  readShaped,
  RUN_ROOMS,
  writeRunClaim,
} from '@axe/domain/adventure/run-records';
import { describe, expect, it } from 'vitest';

describe('what a dungeon run keeps as text', () => {
  const NOTHING: readonly unknown[] = ['', '{', 'null', '3', '"text"', undefined, null, 7];

  it('takes text that is missing or cannot be read for nothing at all', () => {
    for (const raw of NOTHING) {
      expect(readRunOptions(raw)).toEqual(DEFAULT_RUN_OPTIONS);
      expect(readMarks(raw)).toEqual([]);
      expect(readRunBands(raw)).toEqual([]);
      expect(readRunFight(raw)).toBeNull();
      expect(readFightersKept(raw)).toEqual({});
      expect(readRoomBefore(raw)).toBeNull();
      expect(readRunClaim(raw)).toBeNull();
      expect(readRunGrade(raw)).toBe('moderate');
    }
  });

  it('reads back what was chosen, keeps the numbers within bounds, and takes the rest as it comes', () => {
    const chosen = { ...DEFAULT_RUN_OPTIONS, masterExplores: false, rooms: 12, treasure: 'much', pace: 'instant' };
    expect(readRunOptions(JSON.stringify(chosen))).toEqual(chosen);
    expect(readRunOptions('{"rooms":99,"traps":99}')).toMatchObject({ rooms: RUN_ROOMS.most, traps: MOST_RUN_TRAPS });
    expect(readRunOptions('{"rooms":1,"traps":-4}')).toMatchObject({ rooms: RUN_ROOMS.least, traps: 0 });
    expect(readRunOptions('{"rooms":"","traps":null,"pace":"later","surprise":""}')).toEqual(DEFAULT_RUN_OPTIONS);
    expect(readRunGrade('high')).toBe('high');
  });

  it('changes some of what was chosen and keeps the rest, with what a later version wrote beside it', () => {
    const raw = JSON.stringify({ ...DEFAULT_RUN_OPTIONS, rooms: 12, weather: 'rain' });
    const changed = changeRunOptions(raw, { pace: 'instant' });
    expect(readRunOptions(changed)).toEqual({ ...DEFAULT_RUN_OPTIONS, rooms: 12, pace: 'instant' });
    expect(JSON.parse(changed)).toMatchObject({ weather: 'rain' });
    expect(readRunOptions(changeRunOptions('', { surprise: false }))).toEqual({
      ...DEFAULT_RUN_OPTIONS,
      surprise: false,
    });
  });

  it('draws the foes each as its own picture where nothing is said of them, or something it does not know', () => {
    expect(readRunOptions(JSON.stringify({ ...DEFAULT_RUN_OPTIONS, foeLook: undefined })).foeLook).toBe('pictures');
    expect(readRunOptions('{"foeLook":"statues"}').foeLook).toBe('pictures');
    expect(readRunOptions('{"foeLook":3}').foeLook).toBe('pictures');
  });

  it('keeps the foes drawn as coins through being written, read back and changed in something else', () => {
    const written = changeRunOptions('', { foeLook: 'coins' });
    expect(readRunOptions(written).foeLook).toBe('coins');
    expect(readRunOptions(JSON.parse(JSON.stringify(written))).foeLook).toBe('coins');
    expect(readRunOptions(changeRunOptions(written, { pace: 'quick' })).foeLook).toBe('coins');
    expect(readRunOptions(changeRunOptions(written, { foeLook: 'pictures' })).foeLook).toBe('pictures');
  });

  it('reads the bands, leaving out one with no name or nobody in it', () => {
    const band = { id: 'a', room: 3, mood: 'patrol', boss: true, pieces: ['x', 'y'], roused: true };
    const stung = { ...band, id: 'd', roused: false, stung: true };
    const others = [{ id: 'b', pieces: [] }, { pieces: ['z'] }, { id: 'c', pieces: ['z', ''], stung: '' }, 4];
    expect(readRunBands(JSON.stringify([band, ...others, stung]))).toEqual([
      band,
      { id: 'c', room: 0, mood: 'guard', boss: false, pieces: ['z'], roused: false },
      stung,
    ]);
  });

  it('reads a fight with somebody in it, and no other', () => {
    const fight = { bands: ['a'], order: ['x', 'y'], standing: [{ spell: 'bless' }], who: 'y', round: 4 };
    const going = { ...fight, nth: 9, busy: true, ambush: true, sprung: false };
    expect(readRunFight(JSON.stringify(going))).toEqual(going);
    expect(readRunFight(JSON.stringify({ ...going, ambush: false, sprung: true }))).toMatchObject({ sprung: true });
    expect(readRunFight(JSON.stringify(fight))).toEqual({
      ...fight,
      nth: 0,
      busy: false,
      ambush: false,
      sprung: false,
    });
    expect(readRunFight('{"bands":["a"],"order":[]}')).toBeNull();
    expect(readRunFight('{"order":["x"],"standing":[null,{}]}')).toEqual({
      bands: [],
      order: ['x'],
      standing: [],
      round: 0,
      who: '',
      nth: 0,
      busy: false,
      ambush: false,
      sprung: false,
    });
  });

  it('reads what is kept of the fighters by their pieces, and what the room was set to', () => {
    expect(readFightersKept('{"x":{"used":{"rage":1}},"y":3,"z":[]}')).toEqual({ x: { used: { rage: 1 } } });
    const before = { sortTag: 'DEX', sortOrder: 'ASC', dataTag: 'HP' };
    expect(readRoomBefore(JSON.stringify(before))).toEqual({
      ...before,
      sortTag2nd: '',
      sortOrder2nd: '',
      sortMore: '',
      turnOrderMode: '',
      gameClock: '',
    });
  });

  it('reads how an adventure ended, and anything it does not know as going on', () => {
    expect(['won', 'lost', '', 'left', 1, undefined].map(readRunEnd)).toEqual(['won', 'lost', null, null, null, null]);
  });

  it('reads the claim of a seat as it was written', () => {
    const claim = { seat: 'peer:with:colons', count: 12 };
    expect(readRunClaim(writeRunClaim(claim))).toEqual(claim);
    expect(readRunClaim('12:')).toBeNull();
  });

  it('reads what those in another shape were drawn as, leaving out one that says too little of it', () => {
    const shaped = { a: { picture: 'p', model: 'm', size: 2 }, b: { picture: 'p', size: 1 } };
    const broken = { c: { model: 'm', size: 1 }, d: { picture: 'p', model: '', size: 0 }, e: 'p' };
    expect(readShaped(JSON.stringify({ ...shaped, ...broken }))).toEqual({
      a: shaped.a,
      b: { picture: 'p', model: '', size: 1 },
    });
    expect(readShaped('')).toEqual({});
    expect(readShaped('[1]')).toEqual({});
  });
});
