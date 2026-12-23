import { TestBed } from '@angular/core/testing';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { ROLL_TEMPOS } from '@axe/application/adventure/adventure-rolls.service';
import { AdventureStageService, TEMPOS } from '@axe/application/adventure/adventure-stage.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { AimTakenEvent, PieceWordEvent } from '@axe/core/event/domain-events';
import type { RollsShownEvent } from '@axe/core/event/rolls-shown';
import { Network } from '@axe/core/network/network';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { changeRunOptions, type RunPace } from '@axe/domain/adventure/run-records';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { createDefaultEffectPresets } from '@axe/domain/effect/builtin-effect-presets';
import { effectBlowsOf } from '@axe/domain/effect/effect-blows';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { Beat } from '@axe/domain/rules5e/battle';
import type { DiceThrown } from '@axe/domain/rules5e/rules-dice';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

/** The dice of a blow of a longsword. */
const THROWN: DiceThrown = { sides: 8, faces: [6], plus: 3 };

describe('AdventureStageService', () => {
  let stage: AdventureStageService;
  let store: ObjectStore;
  let casts: { preset: string; at: string[]; by: string | undefined }[];
  let said: string[];
  let aims: AimTakenEvent[];
  let words: string[];
  let rolls: RollsShownEvent[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    createDefaultEffectPresets();
    stage = TestBed.inject(AdventureStageService);
    casts = [];
    said = [];
    aims = [];
    words = [];
    rolls = [];
    const t = TestBed.inject(TRANSLATE_FN);
    vi.spyOn(Network.instance, 'send').mockImplementation((sent) => {
      const { eventName, data } = sent as { eventName: string; data: unknown };
      if (eventName === 'AIM_TAKEN') aims.push(data as AimTakenEvent);
      if (eventName === 'ROLLS_SHOWN') rolls.push(data as RollsShownEvent);
      const { word, identifier } = data as PieceWordEvent;
      if (eventName === 'PIECE_WORD') words.push(`${decodeI18nMessage(word, t)} over ${identifier}`);
    });
    const cast = TestBed.inject(EffectCastService);
    const names = (pieces: readonly GameCharacter[]) => pieces.map(({ name }) => name);
    vi.spyOn(cast, 'fire').mockImplementation((preset, targets, by) => {
      casts.push({ preset: preset.identifier, at: names(targets), by: by?.name });
      return null;
    });
    vi.spyOn(cast, 'fireAt').mockImplementation((preset, { x, y }, by) => {
      casts.push({ preset: preset.identifier, at: [`${x},${y}`], by: by?.name });
      return null!;
    });
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)));
      return null;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    GameObject.watcher = null;
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function laid(pace: RunPace, ...rows: string[]): Promise<{ floor: LittleFloor; board: AdventureBoard }> {
    const floor = littleFloor(rows);
    floor.run.options = changeRunOptions('', { pace });
    const boards = TestBed.inject(AdventureBoardService);
    await boards.prepare(floor.run);
    vi.useFakeTimers();
    return { floor, board: boards.read(floor.run)! };
  }

  const idOf = (floor: LittleFloor, letter: string) => floor.piece(letter).sceneKey;
  const hpOf = (floor: LittleFloor, letter: string) => Number(rulesFieldOf(floor.piece(letter), 'hp')!.currentValue);
  const fighterOf = (board: AdventureBoard, id: string) => board.cast.find(({ mark }) => mark === id)!.fighter;

  /** A blow of the first of the party at the foe, leaving it so many hit points. */
  function blowOf(floor: LittleFloor, board: AdventureBoard, hp: number, crit = false): Beat[] {
    const who = idOf(floor, 'a');
    const target = idOf(floor, 'G');
    const struck = fighterOf(board, target);
    const amount = struck.hp - hp;
    struck.hp = hp;
    if (hp <= 0) struck.dead = true;
    const roll = { faces: [15], mode: 'plain' as const, bonus: 5, total: 20 };
    const types = ['slashing' as const];
    return [
      { is: 'attack', who, target, name: 'Longsword', roll, ac: 15, hit: true, crit, far: false, types },
      { is: 'hurt', who: target, by: who, name: 'Longsword', amount, parts: [], hp, tempHp: 0, thrown: [THROWN] },
      ...(hp <= 0 ? [{ is: 'dead' as const, who: target }] : []),
    ];
  }

  it('writes the harm of a blow only as it lands, after its die has fallen and its effect was set off', async () => {
    const { floor, board } = await laid('plain', 'aG....');
    const { rest } = TEMPOS.plain!;
    const { test, read, sum } = ROLL_TEMPOS.plain!;
    const whole = hpOf(floor, 'G');
    let isDone = false;
    void stage.show(board, blowOf(floor, board, 3)).then(() => (isDone = true));

    await vi.advanceTimersByTimeAsync(test + read - 10);
    expect(casts).toEqual([]);
    await vi.advanceTimersByTimeAsync(20);
    expect(casts).toEqual([{ preset: 'EffectPreset_slash_1', at: ['G'], by: 'a' }]);
    expect(hpOf(floor, 'G')).toBe(whole);

    const lands = effectBlowsOf(store.get<EffectPreset>('EffectPreset_slash_1')!)[0].atMs;
    await vi.advanceTimersByTimeAsync(Math.max(lands, sum));
    expect(hpOf(floor, 'G')).toBe(3);
    expect(isDone).toBe(false);
    expect(said).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(rest);
    expect(isDone).toBe(true);
  });

  it('shows who takes aim at whom until the blow lands, and what comes of it where no number tells', async () => {
    const { floor, board } = await laid('plain', 'aG....');
    const [blow] = blowOf(floor, board, 5);
    void stage.show(board, [{ ...blow, hit: false } as Beat]);
    await vi.advanceTimersByTimeAsync(0);
    const ids = [floor.piece('a').identifier, floor.piece('G').identifier];
    expect(aims).toEqual([{ by: ids[0], at: [ids[1]], ms: expect.any(Number) }]);
    expect(aims[0].ms).toBeGreaterThan(TEMPOS.plain!.aim);
    expect(words).toEqual([]);
    await vi.advanceTimersByTimeAsync(aims[0].ms);
    expect(words).toEqual([`外れ over ${ids[1]}`]);
  });

  it('has the dice of a blow fall first, and those of what it did as it lands, going on from them', async () => {
    const { floor, board } = await laid('plain', 'aG....');
    const [hero, foe] = [floor.piece('a').identifier, floor.piece('G').identifier];
    void stage.show(board, blowOf(floor, board, 3));
    await vi.advanceTimersByTimeAsync(0);
    expect(rolls).toHaveLength(1);
    expect(rolls[0]).toMatchObject({ goesOn: false, ms: ROLL_TEMPOS.plain!.test });
    expect(rolls[0].rolls).toEqual([
      expect.objectContaining({ who: hero, at: foe, isFoe: false, total: 20, against: 15, isArmour: true, end: 'hit' }),
    ]);
    const { test, read, sum } = ROLL_TEMPOS.plain!;
    await vi.advanceTimersByTimeAsync(test + read);
    expect(rolls).toHaveLength(2);
    expect(rolls[1]).toMatchObject({ goesOn: true, ms: sum, rolls: [{ dice: [{ sides: 8, face: 6 }], total: 9 }] });
  });

  it('has what a blow carries rolled against in its turn, once there has been time to see what the blow did', async () => {
    const { floor, board } = await laid('plain', 'aG....');
    const target = idOf(floor, 'G');
    const roll = { faces: [4], mode: 'plain' as const, bonus: 1, total: 5 };
    const beats: Beat[] = [
      ...blowOf(floor, board, 3),
      { is: 'save', who: target, name: 'Longsword', ability: 'con', dc: 12, roll, made: false },
      { is: 'condition', who: target, name: 'Longsword', condition: 'poisoned', on: true },
    ];
    void stage.show(board, beats);
    const { test, read, sum } = ROLL_TEMPOS.plain!;
    await vi.advanceTimersByTimeAsync(test + read + sum + 200);
    expect([hpOf(floor, 'G'), rolls.length]).toEqual([3, 2]);
    await vi.advanceTimersByTimeAsync(TEMPOS.plain!.rest);
    expect(rolls).toHaveLength(3);
    expect(words).toEqual([]);
    await vi.advanceTimersByTimeAsync(test + read);
    expect(words).toEqual([`毒に侵されている over ${floor.piece('G').identifier}`]);
  });

  it('has the dice of what is done with no fight on fall one lot after another, and the word of it wait', async () => {
    const { floor, board } = await laid('plain', 'a.....');
    const who = idOf(floor, 'a');
    const roll = { faces: [18], mode: 'plain' as const, bonus: 4, total: 22 };
    const thrown = [{ sides: 4, faces: [2, 3], plus: 2 }];
    const { test } = ROLL_TEMPOS.plain!;
    stage.showAtOnce(board, [
      { is: 'disarm', who, name: 'snare-darts', dc: 12, roll, made: true },
      { is: 'use', who, name: 'potion-of-healing', as: 'bonus', targets: [who] },
      { is: 'heal', who, by: who, name: 'potion-of-healing', amount: 7, hp: 12, thrown },
    ]);
    expect(rolls.map(({ rolls: [{ total }] }) => total)).toEqual([22]);
    await vi.advanceTimersByTimeAsync(test - 10);
    expect(words).toEqual([]);
    await vi.advanceTimersByTimeAsync(20);
    expect(words).toEqual([`罠を外した over ${floor.piece('a').identifier}`]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(rolls.map(({ rolls: [{ total }] }) => total)).toEqual([22, 7]);
  });

  it('gives up the dice still to come of one thing for those of the next', async () => {
    const { floor, board } = await laid('plain', 'a.....');
    const who = idOf(floor, 'a');
    const heal = (total: number): Beat[] => [
      { is: 'use', who, name: 'potion-of-healing', as: 'bonus', targets: [who] },
      {
        is: 'heal',
        who,
        by: who,
        name: 'potion-of-healing',
        amount: total,
        hp: 12,
        thrown: [{ sides: 4, faces: [total], plus: 0 }],
      },
    ];
    stage.showAtOnce(board, [...heal(1), ...heal(2)]);
    stage.showAtOnce(board, heal(3));
    await vi.advanceTimersByTimeAsync(9000);
    expect(rolls.map(({ rolls: [{ total }] }) => total)).toEqual([1, 3]);
  });

  it('leaves no clock running behind it', async () => {
    const { floor, board } = await laid('plain', 'a.....');
    const who = idOf(floor, 'a');
    const roll = { faces: [18], mode: 'plain' as const, bonus: 4, total: 22 };
    stage.showAtOnce(board, [{ is: 'disarm', who, name: 'snare-darts', dc: 12, roll, made: true }]);
    expect(vi.getTimerCount()).toBeGreaterThan(1);
    TestBed.resetTestingModule();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('shows neither an aim nor a word where nothing is to take time', async () => {
    const { floor, board } = await laid('instant', 'aG....');
    await stage.show(board, [{ ...blowOf(floor, board, 5)[0], hit: false } as Beat]);
    await vi.advanceTimersByTimeAsync(100);
    expect([aims, words, rolls]).toEqual([[], [], []]);
  });

  it('gives away neither who strikes out of the dark nor anything of one hit there', async () => {
    const { floor, board } = await laid('plain', 'a.#.G..');
    const [blow] = blowOf(floor, board, 5);
    const [hero, foe] = [idOf(floor, 'a'), idOf(floor, 'G')];
    void stage.show(board, [{ ...blow, who: foe, target: hero, hit: false } as Beat]);
    await vi.advanceTimersByTimeAsync(2000);
    void stage.show(board, [{ ...blow, hit: false } as Beat]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(aims).toEqual([]);
    expect(words).toEqual([`外れ over ${floor.piece('a').identifier}`]);
  });

  it('has a foe go down and off the table as its fall ends, and not before', async () => {
    const { floor, board } = await laid('quick', 'aG....');
    void stage.show(board, blowOf(floor, board, 0, true));
    await vi.advanceTimersByTimeAsync(1000);
    expect(casts.map(({ preset }) => preset)).toEqual(['EffectPreset_slash_1', 'EffectPreset_defeat_bisect']);
    expect(floor.piece('G').location.name).toBe('table');

    stage.fall(board, board.cast[1]);
    expect(casts).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(2500);
    expect(floor.piece('G').location.name).toBe('graveyard');
    expect(hpOf(floor, 'G')).toBe(0);
  });

  it('has one frozen to a statue stand there blue with ice, and go off the table as it thaws', async () => {
    const { floor, board } = await laid('instant', 'aG....');
    const [piece, hero] = ['G', 'a'].map((letter) => floor.piece(letter));
    piece.pictureEffects = 'motion:sway';
    const foe = fighterOf(board, idOf(floor, 'G'));
    Object.assign(foe, { hp: 0, dead: true, statue: 600 });
    stage.showAtOnce(board, [
      { is: 'dead', who: foe.id },
      { is: 'freezes', who: foe.id },
    ]);
    stage.fall(board, board.cast[1]);
    expect([piece.location.name, piece.pictureEffects]).toEqual(['table', 'color:tint/blue motion:sway']);
    expect(said.at(-1)).toContain('氷の像');
    delete foe.statue;
    stage.showAtOnce(board, [{ is: 'thaws', who: foe.id }]);
    expect([piece.location.name, piece.pictureEffects]).toEqual(['graveyard', 'motion:sway']);
    stage.showAtOnce(board, [
      { is: 'freezes', who: idOf(floor, 'a') },
      { is: 'thaws', who: idOf(floor, 'a') },
    ]);
    expect([hero.location.name, hero.pictureEffects]).toEqual(['table', '']);
  });

  it('leaves alone a fallen foe that was taken away while it went down', async () => {
    const { floor, board } = await laid('quick', 'aG....');
    const piece = floor.piece('G');
    void stage.show(board, blowOf(floor, board, 0));
    await vi.advanceTimersByTimeAsync(1000);
    piece.destroy();
    const moved = vi.spyOn(piece, 'setLocation');
    await vi.advanceTimersByTimeAsync(9000);
    expect(moved).not.toHaveBeenCalled();
  });

  it('keeps one of the party who dies where they fell', async () => {
    const { floor, board } = await laid('instant', 'aG....');
    const hero = fighterOf(board, idOf(floor, 'a'));
    Object.assign(hero, { hp: 0, dead: true });
    await stage.show(board, [{ is: 'dead', who: idOf(floor, 'a') }]);
    expect(floor.piece('a')).toMatchObject({ downed: '1' });
    expect(floor.piece('a').location.name).toBe('table');
  });

  it('shows nothing but how it came out where no time is to be taken, or nobody is looking', async () => {
    for (const isHidden of [false, true]) {
      const { floor, board } = await laid(isHidden ? 'plain' : 'instant', 'aG....');
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(isHidden);
      await stage.show(board, blowOf(floor, board, 0));
      expect(casts).toEqual([]);
      expect(floor.piece('G').location.name).toBe('graveyard');
      expect(said.length).toBeGreaterThan(0);
      vi.useRealTimers();
    }
  });

  it('walks a piece a cell at a time in sight, and at once out of it', async () => {
    const walkOf = (board: AdventureBoard, floor: LittleFloor, way: number[]) => {
      fighterOf(board, idOf(floor, 'G')).at = way.at(-1)!;
      return stage.show(board, [{ is: 'walk', who: idOf(floor, 'G'), way, feet: 10, how: 'walk' }]);
    };
    const seen = await laid('plain', 'a..G...');
    void walkOf(seen.board, seen.floor, [3, 4, 5]);
    await vi.advanceTimersByTimeAsync(0);
    expect(seen.floor.standing(seen.floor.piece('G'))).toEqual([4, 0]);
    await vi.advanceTimersByTimeAsync(TEMPOS.plain!.step);
    expect(seen.floor.standing(seen.floor.piece('G'))).toEqual([5, 0]);
    vi.useRealTimers();

    const unseen = await laid('plain', 'a.#.G..');
    const { piece } = unseen.board.cast[1];
    const placed: number[] = [];
    vi.spyOn(TestBed.inject(AdventureBoardService), 'stand').mockImplementation((_, one, cell) => {
      if (one === piece) placed.push(cell);
    });
    void walkOf(unseen.board, unseen.floor, [4, 5, 6]);
    await vi.advanceTimersByTimeAsync(0);
    expect(placed).toEqual([6]);
  });

  it('has a piece float up and down along the way it flies, and stay as high up as it comes to be', async () => {
    const { floor, board } = await laid('plain', 'a..G...');
    const who = idOf(floor, 'G');
    const { piece } = board.cast[1];
    const [way, ups] = [
      [3, 3, 4, 5],
      [0, 5, 10, 5],
    ];
    Object.assign(fighterOf(board, who), { at: 5, up: 5 });
    const shown = stage.show(board, [
      { is: 'walk', who, way, ups, feet: 15, how: 'fly' },
      { is: 'rise', who, up: 5 },
    ]);
    const seen: [number[], number][] = [];
    for (let step = 1; step < way.length; step++) {
      await vi.advanceTimersByTimeAsync(step === 1 ? 0 : TEMPOS.plain!.step);
      seen.push([floor.standing(piece), piece.altitude]);
    }
    expect(seen).toEqual([
      [[3, 0], 1],
      [[4, 0], 2],
      [[5, 0], 1],
    ]);
    await vi.runAllTimersAsync();
    await shown;
    expect(piece.altitude).toBe(1);
  });

  it('says and shows nothing of what foes do among themselves out of sight, and waits for none of it', async () => {
    const { floor, board } = await laid('plain', 'a.#.GH.');
    const guards: Beat = { is: 'use', who: idOf(floor, 'G'), name: 'Dodge', as: 'action', targets: [] };
    const scared: Beat = {
      is: 'condition',
      who: idOf(floor, 'H'),
      name: 'Fear',
      condition: 'frightened',
      on: true,
    };
    let isDone = false;
    void stage.show(board, [guards, scared]).then(() => (isDone = true));
    await vi.advanceTimersByTimeAsync(0);
    expect([casts, said, isDone]).toEqual([[], [], true]);
  });

  it('keeps the name of one who strikes out of the dark, and tells it of one who slips away in sight', async () => {
    const dark = await laid('instant', 'a.#.G..');
    const blow = blowOf(dark.floor, dark.board, 3)[0];
    const [hero, foe] = [idOf(dark.floor, 'a'), idOf(dark.floor, 'G')];
    await stage.show(dark.board, [{ ...blow, who: foe, target: hero } as Beat]);
    expect(said).toHaveLength(1);
    expect(said[0]).toContain('？？？');
    expect(said[0]).not.toContain('G');

    const { floor, board } = await laid('instant', 'a.G....');
    fighterOf(board, idOf(floor, 'G')).hidden = 18;
    await stage.show(board, [{ is: 'hide', who: idOf(floor, 'G'), total: 18 }]);
    expect(said[1]).toContain('G');
  });

  it('names the foe who brings the last of the party down', async () => {
    const { floor, board } = await laid('instant', 'a.G....');
    Object.assign(fighterOf(board, idOf(floor, 'a')), { hp: 0, dead: true });
    board.cast[0].fighter.effects.push({ name: 'fallen', from: '', condition: 'unconscious' } as never);
    const blow = { ...blowOf(floor, board, 5)[0], who: idOf(floor, 'G'), target: idOf(floor, 'a') } as Beat;
    await stage.show(board, [blow]);
    expect(said[0]).toContain('G');
  });

  it('shows a foe on its way only where it comes in sight, asking first what light there is along it', async () => {
    const { floor, board } = await laid('plain', 'a...', '##.#', '##.G');
    const boards = TestBed.inject(AdventureBoardService);
    const shaded = vi.spyOn(boards, 'shade');
    const placed: number[] = [];
    vi.spyOn(boards, 'stand').mockImplementation((_, __, cell) => void placed.push(cell));
    const way = [11, 10, 6, 2, 1];
    fighterOf(board, idOf(floor, 'G')).at = 1;
    void stage.show(board, [{ is: 'walk', who: idOf(floor, 'G'), way, feet: 20, how: 'walk' }]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(shaded.mock.calls[0]).toEqual([board, way]);
    expect(placed).not.toContain(10);
    expect(placed.slice(-2)).toEqual([2, 1]);
  });

  it('has an effect go off on those in sight alone', async () => {
    const { floor, board } = await laid('plain', 'a.G.#.H');
    const targets = [idOf(floor, 'G'), idOf(floor, 'H')];
    void stage.show(board, [
      { is: 'use', who: idOf(floor, 'a'), name: 'Magic Missile', as: 'action', targets, types: ['force'] },
    ]);
    await vi.advanceTimersByTimeAsync(TEMPOS.plain!.aim + 10);
    expect(casts.map(({ at }) => at)).toEqual([['G']]);
  });

  it('takes a foe that dies out of sight away at once, without a show', async () => {
    const { floor, board } = await laid('plain', 'a.#.G..');
    stage.fall(board, board.cast[1]);
    expect(casts).toEqual([]);
    expect(floor.piece('G').location.name).toBe('graveyard');
  });

  it('opens the door somebody opens', async () => {
    const { floor, board } = await laid('instant', 'a.+G...');
    await stage.show(board, [{ is: 'open', who: idOf(floor, 'G'), cell: 2 }]);
    expect(floor.doors[0].isDoorOpen).toBe(true);
  });

  it('sets a burst off on the cell it was aimed at', async () => {
    const { floor, board } = await laid('plain', 'a...G..');
    void stage.show(board, [
      {
        is: 'use',
        who: idOf(floor, 'a'),
        name: 'Fireball',
        as: 'action',
        targets: [idOf(floor, 'G')],
        area: { shape: 'sphere', size: 20 },
        aim: 4,
        types: ['fire'],
      },
    ]);
    await vi.advanceTimersByTimeAsync(TEMPOS.plain!.aim + 10);
    expect(casts).toEqual([{ preset: 'EffectPreset_burst_2', at: ['225,25'], by: 'a' }]);
  });

  it('sets a burst off at every one of the places a spell is put at', async () => {
    const { floor, board } = await laid('plain', 'a...G..');
    void stage.show(board, [
      {
        is: 'use',
        who: idOf(floor, 'a'),
        name: 'Meteor Swarm',
        as: 'action',
        targets: [idOf(floor, 'G')],
        area: { shape: 'sphere', size: 40 },
        aim: 1,
        points: [1, 4, 6],
        types: ['fire', 'bludgeoning'],
      },
    ]);
    await vi.advanceTimersByTimeAsync(TEMPOS.plain!.aim + 10);
    expect(casts.map(({ at }) => at)).toEqual([['75,25'], ['225,25'], ['325,25']]);
    expect(new Set(casts.map(({ preset }) => preset))).toEqual(new Set(['EffectPreset_burst_2']));
  });

  it('has a blow at a thing land on whom it holds or whose it is, and one at a wall on the ground that stands on', async () => {
    const { floor, board } = await laid('plain', 'abG...');
    const { grid } = board;
    const cells = [grid.cols * 0 + 4, 5];
    board.battle.standing.push({
      spell: 'wall-of-ice',
      from: idOf(floor, 'G'),
      level: 6,
      dc: 15,
      bonus: 7,
      plus: 4,
      turns: 10,
      wall: { key: 1, cells, form: 'straight', high: 10, sections: [{ cells, hp: 0 }] },
    });
    const at = (target: string): Beat => ({
      ...(blowOf(floor, board, 5)[0] as Extract<Beat, { is: 'attack' }>),
      target,
    });
    const seen = async (target: string) => {
      casts.length = 0;
      aims.length = 0;
      const shown = stage.show(board, [at(target)]);
      await vi.runAllTimersAsync();
      await shown;
      return [casts.map((one) => one.at), aims.map((one) => one.at)];
    };
    const [b, g] = ['b', 'G'].map((letter) => floor.piece(letter));
    expect(await seen(`tie:${b.sceneKey}|${g.sceneKey}|Web`)).toEqual([[[b.name]], [[b.identifier]]]);
    expect(await seen(`had:${g.sceneKey}|Tendril|1`)).toEqual([[[g.name]], [[g.identifier]]]);
    expect(await seen('wall:wall-of-ice:1:0')).toEqual([[['275,25']], []]);
  });

  it('sets a trap off over the ground it strikes or at whoever it is, and writes the harm as it lands', async () => {
    const { floor, board } = await laid('plain', 'a...G..');
    const [who, before] = [idOf(floor, 'a'), hpOf(floor, 'a')];
    const sprung = (name: string): Beat[] => [
      { is: 'sprung', who, name, at: 1, cells: [1, 2, 3] },
      { is: 'hurt', who, name, amount: 2, parts: [], hp: before - 2, tempHp: 0 },
    ];
    fighterOf(board, who).hp = before - 2;
    void stage.show(board, sprung('snare-roof'));
    await vi.advanceTimersByTimeAsync(0);
    expect([casts, hpOf(floor, 'a')]).toEqual([
      [{ preset: 'EffectPreset_rubble_2', at: ['125,25'], by: undefined }],
      before,
    ]);
    await vi.advanceTimersByTimeAsync(TEMPOS.plain!.lands);
    expect(hpOf(floor, 'a')).toBe(before - 2);
    stage.showAtOnce(board, sprung('snare-spikes'));
    expect(casts[1]).toEqual({ preset: 'EffectPreset_slash_iai', at: ['a'], by: undefined });
    stage.showAtOnce(board, sprung('snare-keg'));
    expect(casts[2]).toEqual({ preset: 'EffectPreset_nova_3', at: ['75,25'], by: undefined });
  });

  it('keeps what it writes out of what a hand can take back', async () => {
    const { floor, board } = await laid('instant', 'aG....');
    const beats = blowOf(floor, board, 0);
    let depth = 0;
    const loud: string[] = [];
    const note = (object: GameObject) => void (depth < 1 && loud.push(object.aliasName));
    GameObject.watcher = {
      beforeWrite: note,
      beforeAttribute: note,
      touched: note,
      added: note,
      beforeDelete: note,
      unwatched: (work) => {
        depth++;
        try {
          return work();
        } finally {
          depth--;
        }
      },
    };
    await stage.show(board, beats);
    expect(loud).toEqual([]);
    expect(floor.piece('G').location.name).toBe('graveyard');
  });
});
