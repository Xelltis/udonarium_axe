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
  readRunStanding,
  readShaped,
  RUN_ROOMS,
  writeRunClaim,
} from '@axe/domain/adventure/run-records';
import { wallStandsOn } from '@axe/domain/rules5e/battle';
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

  it('has an older seat catch sicknesses, and none of its party go mad by the tables', () => {
    expect(readRunOptions('{"rooms":12}')).toMatchObject({ ailments: true, madness: false });
    expect(readRunOptions('{"ailments":false,"madness":true}')).toMatchObject({ ailments: false, madness: true });
  });

  it('has a druid of the older rules take the shapes of beasts it has seen alone, unless a room wants it otherwise', () => {
    expect(readRunOptions('{"rooms":12}').beastsMet).toBe(true);
    expect(readRunOptions('{"beastsMet":false}').beastsMet).toBe(false);
  });

  it('has no feats beyond the twentieth level unless a room wants them', () => {
    expect(readRunOptions('{"rooms":12}').featsBeyond).toBe(false);
    expect(readRunOptions('{"featsBeyond":true}').featsBeyond).toBe(true);
    expect(readRunOptions('{"featsBeyond":"yes"}').featsBeyond).toBe(false);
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

  it('has the party buy magic in a town where nothing is said of that, or something it does not know', () => {
    expect(readRunOptions('{"rooms":12}').market).toBe('town');
    expect(readRunOptions('{"market":"moon"}').market).toBe('town');
    expect(readRunOptions(changeRunOptions('', { market: 'none' })).market).toBe('none');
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
    expect([readRunStanding(''), readRunStanding('{'), readRunStanding('[null,{}]')]).toEqual([[], [], []]);
    expect(readRunStanding('[{"spell":"web","from":"a"}]')).toEqual([{ spell: 'web', from: 'a' }]);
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

  it('reads the weapons lying on the board, leaving out one that does not say whose it is, what it is or where', () => {
    const fight = { bands: ['a'], order: ['x'], standing: [], who: 'x', round: 1 };
    const lying = { who: 'x', name: 'Greatsword', at: 12 };
    const dropped = [lying, { ...lying, at: 0 }, null, { ...lying, who: 3 }, { ...lying, name: null }];
    const bad = [-1, 1.5, '4'].map((at) => ({ ...lying, at }));
    expect(readRunFight(JSON.stringify({ ...fight, dropped: [...dropped, ...bad] }))?.dropped).toEqual([
      lying,
      { ...lying, at: 0 },
    ]);
    expect(readRunFight(JSON.stringify({ ...fight, dropped: [null] }))).not.toHaveProperty('dropped');
  });

  it('reads the walls the spells left as they were written, and the spells of an older seat with none as before', () => {
    const wall = {
      key: 4,
      cells: [4, 5, 6, 7],
      form: 'panels',
      high: 10,
      side: [24, 25],
      sections: [
        { cells: [4, 5], hp: 0 },
        { cells: [6, 7], hp: 30 },
      ],
    };
    const left = {
      spell: 'wall-of-ice',
      from: 'x',
      level: 6,
      dc: 15,
      bonus: 7,
      plus: 4,
      turns: 100,
      held: true,
      cells: [],
      way: 'panels',
      wall,
    };
    const fight = { bands: [], order: ['x'], who: 'x', round: 1, nth: 0, busy: false, ambush: false, sprung: false };
    const kept = readRunFight(JSON.stringify({ ...fight, standing: [left] }))!;
    expect(kept.standing).toEqual([left]);
    expect(wallStandsOn(kept.standing[0].wall!)).toEqual([6, 7]);
    const older = { spell: 'moonbeam', from: 'x', level: 2, dc: 13, bonus: 5, plus: 3, turns: 10, cells: [3] };
    expect(readRunFight(JSON.stringify({ ...fight, standing: [older] }))!.standing).toEqual([older]);
    const unwritten = { ...wall, sections: [{ cells: [4, 5] }, { cells: [6, 7], hp: '' }, { cells: [], hp: 3 }] };
    const read = readRunFight(JSON.stringify({ ...fight, standing: [{ ...left, wall: unwritten }] }))!.standing[0];
    expect(read.wall).toEqual({ key: 4, cells: [4, 5, 6, 7], form: 'panels', high: 10, side: [24, 25] });
    expect(wallStandsOn(read.wall!)).toEqual([4, 5, 6, 7]);
    const built = readRunFight(
      JSON.stringify({ ...fight, standing: [{ ...left, wall: { ...wall, built: [1, 'x'] } }] })
    )!;
    expect(built.standing[0].wall?.built).toEqual([1]);
    const lying = { ...wall, sections: undefined, flat: true, spares: ['friend', 7] };
    const laid = readRunFight(JSON.stringify({ ...fight, standing: [{ ...left, wall: lying }] }))!.standing[0];
    expect([laid.wall?.flat, laid.wall?.spares, laid.wall?.slopes]).toEqual([true, ['friend'], undefined]);
    const sloped = [{ each: 1, from: 3 }, { each: 2, from: 0 }, { each: 3, from: 3 }, { each: 1 }, 1].map((slopes) => {
      const [one] = readRunFight(
        JSON.stringify({ ...fight, standing: [{ ...left, wall: { ...lying, slopes } }] })
      )!.standing;
      return one.wall?.slopes;
    });
    const hung = [15, 0, -5, '10'].map((up) => {
      const [one] = readRunFight(
        JSON.stringify({ ...fight, standing: [{ ...left, wall: { ...lying, up } }] })
      )!.standing;
      return one.wall?.up;
    });
    expect(hung).toEqual([15, undefined, undefined, undefined]);
    expect(sloped).toEqual([{ each: 1, from: 3 }, { each: 2, from: 0 }, undefined, undefined, undefined]);
    expect('flat' in read.wall! || 'spares' in read.wall!).toBe(false);
    const forms = ['straight', 'path', 'ring', 'dome', 'globe', 'cube'].map((form) => {
      const [one] = readRunFight(
        JSON.stringify({ ...fight, standing: [{ ...left, wall: { ...wall, form } }] })
      )!.standing;
      return one?.wall?.form;
    });
    expect(forms).toEqual(['straight', 'path', 'ring', 'dome', 'globe', undefined]);
    const empty = readRunFight(
      JSON.stringify({ ...fight, standing: [{ ...left, wall: { cells: [], form: 'path' } }] })
    );
    expect(empty!.standing[0].wall).toBeUndefined();
    expect(
      readRunFight(JSON.stringify({ ...fight, standing: [{ ...left, wall: { cells: [1], form: 'cube' } }] }))!
        .standing[0].wall
    ).toBeUndefined();
  });

  it('numbers each wall read that has no number of its own, or one a wall before it has', () => {
    const fight = { bands: [], order: ['x'], who: 'x', round: 1, nth: 0, busy: false, ambush: false, sprung: false };
    const leftWith = (key: unknown) => ({
      spell: 'wall-of-force',
      from: 'x',
      level: 5,
      dc: 15,
      bonus: 7,
      plus: 4,
      turns: 100,
      cells: [],
      wall: { ...(key === undefined ? {} : { key }), cells: [1, 2], form: 'panels', high: 10 },
    });
    const moonbeam = { spell: 'moonbeam', from: 'x', level: 2, dc: 13, bonus: 5, plus: 3, turns: 10, cells: [3] };
    const standing = [leftWith(3), leftWith(undefined), moonbeam, leftWith(3), leftWith(0), leftWith('2'), leftWith(1)];
    const read = readRunFight(JSON.stringify({ ...fight, standing }))!.standing;
    expect(read.map(({ wall }) => wall?.key)).toEqual([3, 4, undefined, 5, 6, 7, 1]);
  });

  it('reads who has a second turn in the first round, and whether one is due or being taken', () => {
    const read = (over: object) => {
      const { again, second } = readRunFight(
        JSON.stringify({ bands: ['a'], order: ['x'], who: 'x', round: 1, ...over })
      )!;
      return [again, second];
    };
    expect(read({ again: ['a', 3], second: 'due' })).toEqual([['a'], 'due']);
    expect(read({ again: [], second: 'on' })).toEqual([[], 'on']);
    expect(read({ again: 'a', second: 'off' })).toEqual([undefined, undefined]);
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

  it('reads one an older seat kept as a familiar that takes no turns as the familiar it is', () => {
    const bound = (name: string): object => ({ idle: true, effects: [{ name, from: 'x', binds: true }] });
    const read = readFightersKept(JSON.stringify({ a: bound('find-familiar'), b: bound('faithful-hound') }));
    expect(read['a']).toEqual({ familiar: true, effects: [{ name: 'find-familiar', from: 'x', binds: true }] });
    expect(read['b']).toEqual(bound('faithful-hound'));
  });

  it('reads the most hit points an older seat had taken of one as what a rest gives back', () => {
    const sapped = [{ name: 'Life Drain', from: 'x', amount: 4, till: 'magic' }];
    const read = readFightersKept(JSON.stringify({ a: { maxHpLost: 7 }, b: { maxHpLost: 7, sapped }, c: { sapped } }));
    expect(read).toEqual({
      a: { sapped: [{ name: '', from: '', amount: 7, till: 'rest' }] },
      b: { sapped },
      c: { sapped },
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
    const masks = { a: { ...shaped.a, masked: { hidden: true } }, b: { ...shaped.a, masked: { hidden: 'no' } } };
    expect(readShaped(JSON.stringify(masks))).toEqual({
      a: masks.a,
      b: { ...shaped.a, masked: { hidden: false } },
    });
    expect(readShaped('')).toEqual({});
    expect(readShaped('[1]')).toEqual({});
  });
});
