import { TestBed } from '@angular/core/testing';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { FOE_DICE, PARTY_DICE, ROLL_HOLD_MS, RollShowService } from '@axe/application/adventure/roll-show.service';
import { DiceRenderService } from '@axe/application/dice/dice-render.service';
import { type DiceApart, DiceThrowService } from '@axe/application/dice/dice-throw.service';
import { MyDiceService } from '@axe/application/dice/my-dice.service';
import { MotionService } from '@axe/application/ui/motion.service';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import { rollsShown$ } from '@axe/core/event/domain-events';
import type { RollsShownEvent, ShownRoll } from '@axe/core/event/rolls-shown';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PLAIN_DICE_LOOK } from '@axe/domain/dice/dice-3d/dice-look';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('RollShowService', () => {
  let service: RollShowService;
  let store: ObjectStore;
  let floor: LittleFloor;
  let thrown: DiceApart[];
  let gone: string[];
  let played: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers();
    thrown = [];
    gone = [];
    const throws = {
      ready: () => undefined,
      throwApart: (dice: DiceApart) => `throw ${thrown.push(dice)}`,
      letGo: (keys: readonly string[]) => void gone.push(...keys),
    };
    TestBed.configureTestingModule({
      providers: [
        ...ADVENTURE_PROVIDERS,
        { provide: DiceThrowService, useValue: throws },
        { provide: DiceRenderService, useValue: { ready: () => undefined } },
      ],
    });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    floor = littleFloor(['aG']);
    TestBed.inject(MotionService).setting.set('on');
    played = vi.spyOn(SoundEffect, 'playLocal').mockImplementation(() => undefined);
    service = TestBed.inject(RollShowService);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  const rollOf = (over: Partial<ShownRoll> = {}): ShownRoll => ({
    who: floor.piece('a').identifier,
    at: floor.piece('G').identifier,
    isFoe: false,
    dice: [{ sides: 20, face: 14 }],
    plus: 5,
    total: 19,
    of: '',
    ...over,
  });
  const show = (over: Partial<RollsShownEvent> = {}): void =>
    rollsShown$.emit({ what: 'Longsword', rolls: [rollOf()], goesOn: false, ms: 800, ...over });

  it('shows dice as they fall, tells of them once they rest, and puts them away once they have been read', () => {
    show();
    expect(service.show()).toMatchObject({ what: 'Longsword', from: null, rolls: [{ key: 'throw 1' }] });
    expect(service.settled()).toBe(false);
    expect(thrown[0]).toMatchObject({ faces: [{ sides: 20, face: 14 }], color: PARTY_DICE, ms: 800, outcome: '' });
    expect(played).toHaveBeenCalledWith(PresetSound.diceRoll1);

    vi.advanceTimersByTime(800);
    expect(service.settled()).toBe(true);
    vi.advanceTimersByTime(ROLL_HOLD_MS - 10);
    expect([service.show() === null, gone]).toEqual([false, []]);
    vi.advanceTimersByTime(20);
    expect([service.show(), service.settled(), gone]).toEqual([null, false, ['throw 1']]);
  });

  it('tells who rolls and at whom, with nothing of one nobody is to know', () => {
    floor.piece('a').name = '戦士';
    show({ rolls: [rollOf()] });
    const [roll] = service.show()!.rolls;
    expect(roll.who).toMatchObject({ name: '戦士', initial: '戦', isFoe: false });
    expect(roll.at).toMatchObject({ name: 'G', isFoe: true });

    show({ rolls: [rollOf({ who: '', isFoe: true, at: '' })] });
    const [unknown] = service.show()!.rolls;
    expect(unknown.who).toEqual({ image: '', initial: '?', name: '', isFoe: true });
    expect(unknown.at).toBeNull();
    expect(thrown[1].color).toBe(FOE_DICE);
  });

  it('puts others in the place of those on show, keeping what they go on from in mind', () => {
    show({ rolls: [rollOf({ end: 'crit' })] });
    expect(thrown[0].outcome).toBe('critical');
    vi.advanceTimersByTime(900);
    show({ goesOn: true, ms: 650, rolls: [rollOf({ dice: [{ sides: 8, face: 6 }], total: 9 })] });
    expect([gone, service.settled()]).toEqual([['throw 1'], false]);
    expect(service.show()!.from?.told.total).toBe(19);

    show({ goesOn: true, ms: 650, rolls: [rollOf({ total: 4 })] });
    expect(service.show()!.from?.told.total).toBe(19);
    show();
    expect(service.show()!.from).toBeNull();
    show({ rolls: [rollOf(), rollOf()] });
    show({ goesOn: true });
    expect(service.show()!.from).toBeNull();
  });

  it('throws the dice of this seat as it likes them for those it plays, and for nobody else', () => {
    const look = { ...PLAIN_DICE_LOOK, material: 'marble' as const, body: '#5f3dc4' };
    TestBed.inject(MyDiceService).set(look);
    const plays = vi.spyOn(TestBed.inject(AdventureRunService), 'mayPlay').mockReturnValue(true);
    show();
    show({ rolls: [rollOf({ who: floor.piece('G').identifier, isFoe: true })] });
    plays.mockReturnValue(false);
    show();
    expect(thrown.map(({ look: { material }, color }) => [material, color])).toEqual([
      ['marble', '#5f3dc4'],
      [PLAIN_DICE_LOOK.material, FOE_DICE],
      [PLAIN_DICE_LOOK.material, PARTY_DICE],
    ]);
    TestBed.inject(MyDiceService).set(PLAIN_DICE_LOOK);
  });

  it('lays them down without a sound where nothing is to move, and makes none on a stream', () => {
    TestBed.inject(MotionService).setting.set('off');
    show();
    expect(thrown[0].ms).toBe(0);
    vi.advanceTimersByTime(0);
    expect(service.settled()).toBe(true);
    TestBed.inject(MotionService).setting.set('on');
    vi.spyOn(TestBed.inject(OverlayModeService), 'active').mockReturnValue(true);
    show();
    expect(thrown[1].ms).toBe(800);
    expect(played).not.toHaveBeenCalled();
  });

  it('leaves neither dice nor a clock behind it', () => {
    show();
    TestBed.resetTestingModule();
    expect(gone).toEqual(['throw 1']);
    expect(vi.getTimerCount()).toBe(0);
  });
});
