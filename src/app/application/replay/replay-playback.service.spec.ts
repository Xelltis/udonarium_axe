import { TestBed } from '@angular/core/testing';
import { ReplayLibraryService } from '@axe/application/replay/replay-library.service';
import {
  REPLAY_AUTO_PLAY_BASE_MS,
  REPLAY_AUTO_PLAY_MAX_MS,
  REPLAY_SLIDE_MAX_MS,
  REPLAY_TRAIL_LINGER_MS,
  ReplayPlaybackService,
} from '@axe/application/replay/replay-playback.service';
import { ReplayStagingService } from '@axe/application/replay/replay-staging.service';
import { BEFORE_BOARD_MODE } from '@axe/application/replay/replay-state.service';
import { Network } from '@axe/core/network/network';
import { isNetworkIsolated, setNetworkIsolated } from '@axe/core/network/network-isolation';
import { networkMessage$ } from '@axe/core/network/network-messaging';
import { AudioFile } from '@axe/core/storage/audio-file';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { LoopPlayer } from '@axe/core/storage/loop-player';
import { objectChanged$ } from '@axe/core/sync/object-event-extension';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ObjectSynchronizer } from '@axe/core/sync/object-synchronizer';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { DataElement } from '@axe/domain/data/data-element';
import { BackgroundSound } from '@axe/domain/media/background-sound';
import { CutIn } from '@axe/domain/media/cut-in';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { createReplayEntry, retextReplayEvent } from '@axe/domain/replay/replay-edit';
import {
  GM_ONLY_VISIBILITY,
  PUBLIC_VISIBILITY,
  type ReplayEvent,
  ReplayEventKind,
} from '@axe/domain/replay/replay-event';
import { encodeReplayKeyframe, type ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';
import { REPLAY_FROM_SEEN_BY } from '@axe/domain/replay/replay-read-back';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

function moveEvent(seq: number, x: number, previousX: number): ReplayEvent {
  return {
    seq,
    at: seq * 1000,
    t: seq * 1000,
    kind: ReplayEventKind.ObjectMove,
    actorId: 'alice',
    targetId: 'c1',
    detail: { from: { name: 'table', x: previousX, y: 0, z: 0 }, to: { name: 'table', x, y: 0, z: 0 } },
    patch: {
      identifier: 'c1',
      aliasName: 'character',
      before: { 'attributes.location': { name: 'table', x: previousX, y: 0 } },
      after: { 'attributes.location': { name: 'table', x, y: 0 } },
    },
    visibility: PUBLIC_VISIBILITY,
  };
}

describe('ReplayPlaybackService', () => {
  const keyframeObjects: ReplayObjectSnapshot[] = [
    {
      identifier: 'c1',
      aliasName: 'character',
      syncData: { value: '', attributes: { location: { name: 'table', x: 0, y: 0 }, posZ: 0 } },
    },
    {
      identifier: 'c2',
      aliasName: 'character',
      syncData: { value: '', attributes: { location: { name: 'table', x: 500, y: 0 }, posZ: 0 } },
    },
  ];
  const soundEvent: ReplayEvent = {
    seq: 2,
    at: 2000,
    t: 2000,
    kind: ReplayEventKind.MediaSoundEffect,
    actorId: 'alice',
    detail: { identifier: 'se-dice' },
    signal: { name: 'SOUND_EFFECT', data: 'se-dice' },
    visibility: PUBLIC_VISIBILITY,
  };
  const events = [moveEvent(1, 10, 0), soundEvent, moveEvent(3, 30, 20)];

  let service: ReplayPlaybackService;
  let objectStore: ObjectStore;
  let library: {
    load: ReturnType<typeof vi.fn>;
    keyframeBefore: ReturnType<typeof vi.fn>;
  };
  let heard: string[];
  let offHeard: () => void;

  function soundsHeard(): string[] {
    return heard;
  }

  function characterX(): number | undefined {
    const character = objectStore.get<GameCharacter>('c1');
    return character?.location.x;
  }

  beforeEach(() => {
    heard = [];
    offHeard = networkMessage$.subscribe((message) => {
      if (message.eventName === 'SOUND_EFFECT') heard.push(String(message.data));
    });
    library = {
      load: vi.fn().mockResolvedValue({ manifest: null, events }),
      keyframeBefore: vi
        .fn()
        .mockResolvedValue({ seq: 0, blob: new Blob([encodeReplayKeyframe(keyframeObjects) as BlobPart]) }),
    };

    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: ReplayLibraryService, useValue: library }],
    });
    objectStore = TestBed.inject(ObjectStore);
    vi.spyOn(TestBed.inject(ObjectSynchronizer), 'requestFullSync').mockReturnValue(0);
    service = TestBed.inject(ReplayPlaybackService);
  });

  afterEach(async () => {
    offHeard();
    await service.close();
    setNetworkIsolated(false);
    for (const object of objectStore.getObjects()) objectStore.remove(object);
    objectStore.clearDeleteHistory();
    vi.restoreAllMocks();
  });

  it('opens a recording at its first event', async () => {
    expect(await service.open(1)).toBe(true);
    expect(service.isOpen()).toBe(true);
    expect(service.cursor()).toBe(0);
    expect(service.currentEvent()?.seq).toBe(1);
  });

  it('names pieces the recording did not know, keeping the names it had', async () => {
    const known = { identifier: 'c1', aliasName: 'character', name: 'ゴブリン', sinceSeq: 0 };
    library.load.mockResolvedValue({ manifest: { targets: [known], actors: [] }, events });
    await service.open(1);

    service.addTargets([
      { identifier: 'brought-in', aliasName: 'character', name: '勇者', sinceSeq: 0 },
      { ...known, name: '別の名前' },
    ]);

    expect(service.manifest()!.targets).toEqual([
      known,
      { identifier: 'brought-in', aliasName: 'character', name: '勇者', sinceSeq: 0 },
    ]);
  });

  it('steps over what this reader may not see, the board taking it in on the way', async () => {
    const hidden = { ...moveEvent(2, 20, 10), visibility: GM_ONLY_VISIBILITY };
    library.load.mockResolvedValue({ manifest: null, events: [moveEvent(1, 10, 0), hidden, moveEvent(3, 30, 20)] });
    await service.open(1);

    await service.next();
    expect(service.cursor()).toBe(2);
    await service.previous();
    expect(service.cursor()).toBe(0);
  });

  describe('a recording being opened', () => {
    /** A load that goes as far as it is told, reporting how far, and stops once it is stopped. */
    function heldLoad(): {
      reach(fraction: number): void;
      finish(): void;
      signal(): AbortSignal | undefined;
    } {
      let progress: ((fraction: number) => void) | undefined;
      let signal: AbortSignal | undefined;
      let finish = () => {};
      library.load.mockImplementationOnce(
        (_id: number, options: { signal?: AbortSignal; progress?: (fraction: number) => void } = {}) =>
          new Promise((resolve, reject) => {
            progress = options.progress;
            signal = options.signal;
            signal?.addEventListener('abort', () => reject(signal!.reason));
            finish = () => resolve({ manifest: null, events });
          })
      );
      return {
        reach: (fraction) => progress?.(fraction),
        finish: () => finish(),
        signal: () => signal,
      };
    }

    async function settled(): Promise<void> {
      for (let turn = 0; turn < 10; turn++) await Promise.resolve();
    }

    it('tells which is being read and how far, and nothing once it is open', async () => {
      const load = heldLoad();
      const opened = service.open(4);
      await settled();

      load.reach(0.5);
      expect(service.openingId()).toBe(4);
      expect(service.openingProgress()).toBe(0.5);

      load.finish();
      expect(await opened).toBe(true);
      expect(service.openingId()).toBeNull();
      expect(service.openingProgress()).toBe(0);
      expect(service.recordingId()).toBe(4);
    });

    it('stops reading one when another is opened, and opens only the other', async () => {
      const first = heldLoad();
      const opening = service.open(4);
      await settled();

      const other = service.open(5);

      expect(first.signal()?.aborted).toBe(true);
      expect(service.openingId()).toBe(5);
      expect(await opening).toBe(false);
      expect(await other).toBe(true);
      expect(service.recordingId()).toBe(5);
    });

    it('stops reading one when the recording is closed, and opens nothing', async () => {
      const load = heldLoad();
      const opening = service.open(4);
      await settled();

      await service.close();

      expect(load.signal()?.aborted).toBe(true);
      expect(await opening).toBe(false);
      expect(service.openingId()).toBeNull();
      expect(service.isOpen()).toBe(false);
    });

    it('says it opened nothing when the recording is closed while who is on its board is still read', async () => {
      let keyframeArrives!: (keyframe: unknown) => void;
      library.keyframeBefore.mockReturnValueOnce(new Promise((resolve) => (keyframeArrives = resolve)));
      const opening = service.open(4);
      await settled();

      await service.close();
      keyframeArrives({ seq: 0, blob: new Blob([encodeReplayKeyframe(keyframeObjects) as BlobPart]) });

      expect(await opening).toBe(false);
      expect(service.isOpen()).toBe(false);
      expect(service.cast()).toEqual([]);
    });

    it('waits for the reading under way when the same one is opened again', async () => {
      const load = heldLoad();
      const opening = service.open(4);
      await settled();

      const again = service.open(4);
      load.finish();

      expect(load.signal()?.aborted).toBe(false);
      expect(await again).toBe(true);
      expect(await opening).toBe(true);
      expect(library.load).toHaveBeenCalledTimes(1);
    });
  });

  it('refuses to open an empty recording', async () => {
    library.load.mockResolvedValue({ manifest: null, events: [] });
    expect(await service.open(1)).toBe(false);
    expect(service.isOpen()).toBe(false);
  });

  it('steps forward and back', async () => {
    await service.open(1);
    await service.next();
    expect(service.cursor()).toBe(1);
    await service.previous();
    expect(service.cursor()).toBe(0);
  });

  it('goes no further than either end', async () => {
    await service.open(1);
    await service.previous();
    expect(service.cursor()).toBe(0);
    await service.toEnd();
    await service.next();
    expect(service.cursor()).toBe(events.length - 1);
    expect(service.isAtEnd()).toBe(true);
  });

  it('steps onto the next line shown, past one not shown, as a step on the board', async () => {
    const hidden = { ...moveEvent(2, 20, 10), visibility: GM_ONLY_VISIBILITY };
    library.load.mockResolvedValue({ manifest: null, events: [moveEvent(1, 10, 0), hidden, moveEvent(3, 30, 20)] });
    await service.open(1);
    await service.enterBoardMode();
    const step = vi.spyOn(service as unknown as { stepBoardForward(event: ReplayEvent): void }, 'stepBoardForward');

    await service.next();

    expect(service.cursor()).toBe(2);
    expect(step.mock.calls.map(([event]) => event.seq)).toEqual([3]);
    await service.exitBoardMode();
  });

  it('jumps to the end without a step when only lines not shown are left', async () => {
    const hidden = { ...moveEvent(2, 20, 10), visibility: GM_ONLY_VISIBILITY };
    library.load.mockResolvedValue({ manifest: null, events: [moveEvent(1, 10, 0), hidden] });
    await service.open(1);
    await service.enterBoardMode();
    const step = vi.spyOn(service as unknown as { stepBoardForward(event: ReplayEvent): void }, 'stepBoardForward');

    await service.next();

    expect(service.cursor()).toBe(1);
    expect(step).not.toHaveBeenCalled();
    await service.exitBoardMode();
  });

  it('cuts itself off from the table when board playback begins', async () => {
    await service.open(1);
    expect(isNetworkIsolated()).toBe(false);

    await service.enterBoardMode();
    expect(isNetworkIsolated()).toBe(true);

    await service.exitBoardMode();
    expect(isNetworkIsolated()).toBe(false);
  });

  it('hands this seat its own cursor back on going back to the table, deleting it for nobody', async () => {
    vi.spyOn(Network, 'peerId', 'get').mockReturnValue('peer-me');
    const mine = PeerCursor.createMyCursor();
    const sent = vi.spyOn(Network.instance, 'send').mockImplementation(() => {});
    try {
      await service.open(1);
      await service.enterBoardMode();
      expect(objectStore.get(mine.identifier)).toBeFalsy();

      await service.exitBoardMode();
      await Promise.resolve();

      expect(objectStore.get(mine.identifier)).toBe(mine);
      expect(PeerCursor.myCursor).toBe(mine);
      expect(objectStore.isDeleted(mine.identifier)).toBe(false);
      expect(sent).not.toHaveBeenCalledWith(expect.objectContaining({ eventName: 'DELETE_GAME_OBJECT' }), undefined);
    } finally {
      PeerCursor.myCursor = null!;
    }
  });

  it('drops a board still being worked out when the table is taken back, leaving the live table as it was', async () => {
    const live = new GameCharacter('live-1');
    live.initialize();
    await service.open(1);
    let keyframeArrives!: (keyframe: unknown) => void;
    library.keyframeBefore.mockReturnValue(new Promise((resolve) => (keyframeArrives = resolve)));

    const entering = service.enterBoardMode();
    await Promise.resolve();
    await service.exitBoardMode();
    keyframeArrives({ seq: 0, blob: new Blob([encodeReplayKeyframe(keyframeObjects) as BlobPart]) });
    await entering;

    expect(isNetworkIsolated()).toBe(false);
    expect(objectStore.get('live-1')).toBe(live);
    expect(objectStore.get('c2')).toBeFalsy();
  });

  it('puts the live table back at the versions it had, so what a peer changed meanwhile wins', async () => {
    const shared = new GameCharacter('c1');
    shared.initialize();
    const own = new GameCharacter('live-1');
    own.initialize();
    const versionOf = (identifier: string) => {
      const object = objectStore.get(identifier)!;
      return [object.majorVersion, object.minorVersion];
    };
    const before = { shared: versionOf('c1'), own: versionOf('live-1') };
    await service.open(1);

    await service.enterBoardMode();
    await service.toEnd();
    await service.exitBoardMode();

    expect(versionOf('c1')).toEqual(before.shared);
    expect(versionOf('live-1')).toEqual(before.own);
  });

  it('says it did not go into the board when the table was taken back while the board was worked out', async () => {
    await service.open(1);
    let keyframeArrives!: (keyframe: unknown) => void;
    library.keyframeBefore.mockReturnValue(new Promise((resolve) => (keyframeArrives = resolve)));

    const entering = service.enterBoardMode();
    await Promise.resolve();
    await service.exitBoardMode();
    keyframeArrives({ seq: 0, blob: new Blob([encodeReplayKeyframe(keyframeObjects) as BlobPart]) });

    expect(await entering).toBe(false);
  });

  it('steps nowhere and plays nothing on its own while a scene is acted out on the board', async () => {
    await service.open(1);
    await service.enterBoardMode();
    const staging = TestBed.inject(ReplayStagingService);
    staging.begin(1, 'alice');
    try {
      await service.next();
      service.toggleAutoPlay();

      expect(service.cursor()).toBe(0);
      expect(service.autoPlay()).toBe(false);
    } finally {
      staging.discard();
    }
  });

  it('works the board out afresh once a scene acted out on it is done with', async () => {
    await service.open(1);
    await service.enterBoardMode();
    objectStore.get<GameCharacter>('c1')!.location.x = 777;

    await service.showBoardAfresh();

    expect(characterX()).toBe(10);
  });

  it('puts back on the table the cursors of those still here, but not of those gone meanwhile', async () => {
    const here = new PeerCursor('here-cursor');
    here.initialize();
    here.peerId = 'peer-here';
    const gone = new PeerCursor('gone-cursor');
    gone.initialize();
    gone.peerId = 'peer-gone';
    vi.spyOn(Network, 'peerIds', 'get').mockReturnValue(['peer-here']);
    const pictures = vi.spyOn(ImageStorage.instance, 'synchronize').mockImplementation(() => {});
    const sounds = vi.spyOn(AudioStorage.instance, 'synchronize').mockImplementation(() => {});
    await service.open(1);

    await service.enterBoardMode();
    await service.exitBoardMode();

    expect(objectStore.get('here-cursor')).toBeTruthy();
    expect(objectStore.get('gone-cursor')).toBeFalsy();
    expect(pictures).toHaveBeenCalled();
    expect(sounds).toHaveBeenCalled();
  });

  it('builds the board up from a keyframe', async () => {
    await service.open(1);
    await service.enterBoardMode();
    expect(characterX()).toBe(10);

    await service.toEnd();
    expect(characterX()).toBe(30);
  });

  it('rebuilds from a keyframe when rewinding', async () => {
    await service.open(1);
    await service.enterBoardMode();
    await service.toEnd();
    expect(characterX()).toBe(30);

    await service.toStart();
    expect(characterX()).toBe(10);
    expect(soundsHeard()).toEqual([]);
  });

  it('leaves untouched pieces alone when stepping back and forth', async () => {
    // Rebuilding the whole room per step back sends the screen off to redraw all of it.
    await service.open(1);
    await service.enterBoardMode();
    const still = objectStore.get<GameCharacter>('c2');
    const version = still?.version;

    await service.toEnd();
    await service.toStart();

    expect(characterX()).toBe(10);
    expect(objectStore.get<GameCharacter>('c2')?.version).toBe(version);
  });

  describe('background sounds', () => {
    const rainStarted: ReplayEvent = {
      seq: 2,
      at: 2000,
      t: 2000,
      kind: ReplayEventKind.MediaBackgroundSound,
      actorId: 'alice',
      targetId: 'rain',
      detail: { isPlaying: true, volume: 1 },
      patch: {
        identifier: 'bgs_rain',
        aliasName: 'background-sound',
        before: {},
        after: { audioIdentifier: 'rain', isPlaying: true, volume: 1, startedAt: 2000 },
      },
      visibility: PUBLIC_VISIBILITY,
    };

    let sounding: Map<LoopPlayer, string>;

    function addAudio(identifier: string): void {
      const audio = AudioFile.createEmpty(identifier);
      const context = (audio as unknown as { context: Record<string, unknown> }).context;
      context['blob'] = new Blob(['x']);
      context['url'] = `blob:${identifier}`;
      AudioStorage.instance.add(audio);
    }

    function heardLoops(): string[] {
      return [...sounding.values()].sort();
    }

    beforeEach(() => {
      sounding = new Map();
      vi.spyOn(LoopPlayer.prototype, 'start').mockImplementation(function (this: LoopPlayer, audio: AudioFile) {
        sounding.set(this, audio.identifier);
      });
      vi.spyOn(LoopPlayer.prototype, 'stop').mockImplementation(function (this: LoopPlayer) {
        sounding.delete(this);
      });
      vi.spyOn(LoopPlayer.prototype, 'dispose').mockImplementation(function (this: LoopPlayer) {
        sounding.delete(this);
      });
      vi.spyOn(LoopPlayer.prototype, 'isActive', 'get').mockImplementation(function (this: LoopPlayer) {
        return sounding.has(this);
      });
      addAudio('rain');
      addAudio('fire');
      library.load.mockResolvedValue({ manifest: null, events: [moveEvent(1, 10, 0), rainStarted] });
    });

    afterEach(() => {
      AudioStorage.instance.audios.forEach((audio) => AudioStorage.instance.delete(audio.identifier));
    });

    it('plays the ones of the recording on the table, and the room’s own again once it is left', async () => {
      BackgroundSound.start('fire');
      expect(heardLoops()).toEqual(['fire']);

      await service.open(1);
      await service.enterBoardMode();
      expect(heardLoops()).toEqual([]);

      await service.next();
      expect(heardLoops()).toEqual(['rain']);

      await service.exitBoardMode();
      expect(heardLoops()).toEqual(['fire']);
    });
  });

  it('sounds the effect again on a single step forward', async () => {
    await service.open(1);
    await service.enterBoardMode();
    expect(soundsHeard()).toEqual([]);

    await service.next();
    expect(soundsHeard()).toEqual(['se-dice']);
  });

  it('brings a piece out with its parts on a single step forward, and takes them away with it', async () => {
    const arrival: ReplayEvent = {
      seq: 2,
      at: 2000,
      t: 2000,
      kind: ReplayEventKind.ObjectCreate,
      actorId: 'alice',
      targetId: 'c3',
      detail: {},
      patch: {
        identifier: 'c3',
        aliasName: 'character',
        before: {},
        after: { 'attributes.location': { name: 'table', x: 100, y: 0 } },
      },
      parts: [{ identifier: 'c3-hp', aliasName: 'data', before: {}, after: { parentIdentifier: 'c3', value: 8 } }],
      visibility: PUBLIC_VISIBILITY,
    };
    const removal: ReplayEvent = {
      ...arrival,
      seq: 3,
      kind: ReplayEventKind.ObjectRemove,
      patch: undefined,
      parts: undefined,
      removedParts: ['c3-hp'],
    };
    library.load.mockResolvedValue({ manifest: null, events: [moveEvent(1, 10, 0), arrival, removal] });
    await service.open(1);
    await service.enterBoardMode();

    await service.next();
    expect(objectStore.get('c3')).toBeInstanceOf(GameCharacter);
    expect(objectStore.get<DataElement>('c3-hp')?.value).toBe(8);

    await service.next();
    expect(objectStore.get('c3')).toBeNull();
    expect(objectStore.get('c3-hp')).toBeNull();
  });

  it('stays silent when skipping ahead', async () => {
    await service.open(1);
    await service.enterBoardMode();
    await service.toEnd();
    expect(soundsHeard()).toEqual([]);
  });

  it('stays silent when reading rather than replaying', async () => {
    await service.open(1);
    await service.next();
    expect(soundsHeard()).toEqual([]);
  });

  it('advances the board a step rather than rebuilding it', async () => {
    vi.useFakeTimers();
    try {
      await service.open(1);
      await service.enterBoardMode();
      expect(characterX()).toBe(10);

      await service.next();
      await vi.advanceTimersByTimeAsync(REPLAY_SLIDE_MAX_MS);
      await service.next();
      await vi.advanceTimersByTimeAsync(REPLAY_SLIDE_MAX_MS);

      expect(characterX()).toBe(30);
    } finally {
      vi.useRealTimers();
    }
  });

  it('slides the piece along its route on a step forward', async () => {
    vi.useFakeTimers();
    try {
      await service.open(1);
      await service.enterBoardMode();
      await service.next();
      await service.next();

      expect(service.routeTrail()?.identifier).toBe('c1');
      expect(characterX()).toBeLessThan(30);

      await vi.advanceTimersByTimeAsync(REPLAY_SLIDE_MAX_MS);
      expect(characterX()).toBe(30);
    } finally {
      vi.useRealTimers();
    }
  });

  it('neither slides a piece nor draws its route where this reader could not see it set out', async () => {
    vi.useFakeTimers();
    try {
      const stepped = moveEvent(2, 20, 10);
      const unseen = {
        ...stepped,
        detail: { ...stepped.detail, [REPLAY_FROM_SEEN_BY]: { kind: 'direct', to: ['x'] } },
      };
      library.load.mockResolvedValue({ manifest: null, events: [moveEvent(1, 10, 0), unseen] });
      await service.open(1);
      await service.enterBoardMode();
      await service.next();

      expect(service.cursor()).toBe(1);
      expect(service.routeTrail()).toBeNull();
      expect(characterX()).toBe(20);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sets a sliding piece down where it was going when the next step comes before it gets there', async () => {
    vi.useFakeTimers();
    try {
      library.load.mockResolvedValue({
        manifest: null,
        events: [moveEvent(1, 10, 0), moveEvent(2, 20, 10), { ...soundEvent, seq: 3 }],
      });
      await service.open(1);
      await service.enterBoardMode();
      await service.next();
      await service.next();

      expect(characterX()).toBe(20);
      await service.toStart();
      await service.toEnd();
      expect(characterX()).toBe(20);
    } finally {
      vi.useRealTimers();
    }
  });

  it('works the board out where a step lands, when the step comes while the board is being worked out', async () => {
    vi.useFakeTimers();
    try {
      library.load.mockResolvedValue({
        manifest: null,
        events: [moveEvent(1, 10, 0), moveEvent(2, 20, 10), { ...soundEvent, seq: 3 }],
      });
      await service.open(1);
      await service.enterBoardMode();
      let release!: () => void;
      const keyframe = { seq: 0, blob: new Blob([encodeReplayKeyframe(keyframeObjects) as BlobPart]) };
      library.keyframeBefore.mockImplementationOnce(
        () => new Promise((resolve) => (release = () => resolve(keyframe)))
      );

      const afresh = service.showBoardAfresh();
      await service.next();
      release();
      await afresh;
      await vi.advanceTimersByTimeAsync(REPLAY_SLIDE_MAX_MS);

      expect(service.cursor()).toBe(1);
      expect(characterX()).toBe(20);
    } finally {
      vi.useRealTimers();
    }
  });

  it('clears the route once the slide is over', async () => {
    vi.useFakeTimers();
    try {
      await service.open(1);
      await service.enterBoardMode();
      await service.next();
      await service.next();

      await vi.advanceTimersByTimeAsync(REPLAY_SLIDE_MAX_MS + REPLAY_TRAIL_LINGER_MS);
      expect(service.routeTrail()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('neither slides nor draws a route when skipping', async () => {
    await service.open(1);
    await service.enterBoardMode();
    await service.toEnd();

    expect(service.routeTrail()).toBeNull();
    expect(characterX()).toBe(30);
  });

  it('takes what is due of the table’s automatic save before cutting the table off for the board', async () => {
    const isolatedWhenSaved: boolean[] = [];
    const enteringWhenSaved: boolean[] = [];
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: ReplayLibraryService, useValue: library },
        {
          provide: BEFORE_BOARD_MODE,
          useValue: async () => {
            isolatedWhenSaved.push(isNetworkIsolated());
            enteringWhenSaved.push(service.isEnteringBoardMode());
          },
        },
      ],
    });
    objectStore = TestBed.inject(ObjectStore);
    vi.spyOn(TestBed.inject(ObjectSynchronizer), 'requestFullSync').mockReturnValue(0);
    service = TestBed.inject(ReplayPlaybackService);

    await service.open(1);
    expect(await service.enterBoardMode()).toBe(true);

    expect(isolatedWhenSaved).toEqual([false]);
    expect(enteringWhenSaved).toEqual([true]);
    expect(service.isEnteringBoardMode()).toBe(false);
  });

  it('shows no board when another recording was opened while the save was taken, whose board nobody asked for', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: ReplayLibraryService, useValue: library },
        { provide: BEFORE_BOARD_MODE, useValue: async () => void (await service.open(2)) },
      ],
    });
    objectStore = TestBed.inject(ObjectStore);
    vi.spyOn(TestBed.inject(ObjectSynchronizer), 'requestFullSync').mockReturnValue(0);
    service = TestBed.inject(ReplayPlaybackService);

    await service.open(1);
    expect(await service.enterBoardMode()).toBe(false);

    expect(service.isBoardMode()).toBe(false);
    expect(isNetworkIsolated()).toBe(false);
  });

  it('tells of what putting the table back changed while still cut off, as no change made to the table', async () => {
    const character = new GameCharacter('live-1');
    character.location.x = 555;
    objectStore.add(character, false);
    await service.open(1);
    await service.enterBoardMode();
    const isolatedWhenTold: boolean[] = [];
    const off = objectChanged$.subscribe(() => isolatedWhenTold.push(isNetworkIsolated()));

    try {
      await service.exitBoardMode();
    } finally {
      off();
    }

    expect(isolatedWhenTold.length).toBeGreaterThan(0);
    expect(isolatedWhenTold.every((isolated) => isolated)).toBe(true);
    expect(isNetworkIsolated()).toBe(false);
  });

  it('puts the table back on leaving board playback', async () => {
    const character = new GameCharacter('live-1');
    character.location.x = 555;
    objectStore.add(character, false);

    await service.open(1);
    await service.enterBoardMode();
    expect(objectStore.get('live-1')).toBeNull();

    await service.exitBoardMode();
    expect(objectStore.get<GameCharacter>('live-1')?.location.x).toBe(555);
    expect(objectStore.get('c1')).toBeNull();
  });

  it('keeps the same piece as the same object across playback', async () => {
    const character = new GameCharacter('c1');
    character.location.x = 999;
    objectStore.add(character, false);

    await service.open(1);
    await service.enterBoardMode();

    expect(objectStore.get('c1')).toBe(character);
    expect(character.location.x).toBe(10);

    await service.exitBoardMode();
    expect(objectStore.get('c1')).toBe(character);
    expect(character.location.x).toBe(999);
  });

  it('does not strand the room-wide objects during playback', async () => {
    {
      const tabs = ChatTabList.instance;
      expect(objectStore.get('ChatTabList')).toBe(tabs);
    }
    objectStore.add(new GameCharacter('c1'), false);

    await service.open(1);
    await service.enterBoardMode();
    {
      const tabs = ChatTabList.instance;
      expect(objectStore.get('ChatTabList')).toBe(tabs);
    }

    await service.exitBoardMode();
    {
      const tabs = ChatTabList.instance;
      expect(objectStore.get('ChatTabList')).toBe(tabs);
    }
  });

  it('does not resurrect what the live table deleted', async () => {
    const character = new GameCharacter('gone-1');
    objectStore.add(character, false);
    objectStore.delete(character, false);
    expect(objectStore.isDeleted('gone-1')).toBe(true);

    await service.open(1);
    await service.enterBoardMode();
    await service.exitBoardMode();

    expect(objectStore.isDeleted('gone-1')).toBe(true);
  });

  it('folds the staging away on leaving playback', async () => {
    const staging = TestBed.inject(ReplayStagingService);
    await service.open(1);
    await service.enterBoardMode();
    staging.begin(0, 'alice');
    expect(staging.isStaging()).toBe(true);

    await service.exitBoardMode();
    expect(staging.isStaging()).toBe(false);
  });

  it('asks the table to resync on leaving playback', async () => {
    const requestFullSync = vi.spyOn(TestBed.inject(ObjectSynchronizer), 'requestFullSync').mockReturnValue(0);
    await service.open(1);
    await service.enterBoardMode();
    await service.exitBoardMode();
    expect(requestFullSync).toHaveBeenCalledTimes(1);
  });

  it('folds playback away when closing', async () => {
    await service.open(1);
    await service.enterBoardMode();
    await service.close();

    expect(service.isBoardMode()).toBe(false);
    expect(isNetworkIsolated()).toBe(false);
    expect(service.isOpen()).toBe(false);
  });

  it('shows an inserted line in the chat of the table as well', async () => {
    const entry = createReplayEntry(
      {
        kind: ReplayEventKind.ChatMessage,
        actorId: 'alice',
        speaker: '盗賊',
        text: '差し込んだ台詞',
        tabIdentifier: '',
      },
      2,
      2000
    );
    library.load.mockResolvedValue({ manifest: null, events: [events[0], entry] });

    await service.open(1);
    await service.enterBoardMode();
    await service.next();

    const message = objectStore.get<ChatMessage>(entry.targetId!);
    expect(message).not.toBeNull();
    expect(message?.text).toBe('差し込んだ台詞');
    expect(message?.name).toBe('盗賊');
    expect(message?.from).toBe('alice');
  });

  it('shows a rewritten line with its new text', async () => {
    const entry = createReplayEntry(
      { kind: ReplayEventKind.ChatMessage, actorId: 'alice', speaker: '盗賊', text: '元の台詞', tabIdentifier: '' },
      2,
      2000
    );
    const [edited] = retextReplayEvent([entry], entry.seq, 'あらためた台詞');
    library.load.mockResolvedValue({ manifest: null, events: [events[0], edited] });

    await service.open(1);
    await service.enterBoardMode();
    await service.next();

    expect(objectStore.get<ChatMessage>(entry.targetId!)?.text).toBe('あらためた台詞');
  });

  it('waits for a cut-in to finish before playing on', async () => {
    const cutIn = new CutIn('cut-1');
    cutIn.outTime = 12;
    objectStore.add(cutIn, false);

    const cutInEvent: ReplayEvent = {
      seq: 2,
      at: 2000,
      t: 2000,
      kind: ReplayEventKind.MediaCutIn,
      actorId: 'alice',
      targetId: 'cut-1',
      detail: { isStart: true, soundOnly: false },
      visibility: PUBLIC_VISIBILITY,
    };
    library.load.mockResolvedValue({ manifest: null, events: [events[0], cutInEvent, events[2]] });

    vi.useFakeTimers();
    try {
      await service.open(1);
      await service.enterBoardMode();
      await service.next();
      service.toggleAutoPlay();

      await vi.advanceTimersByTimeAsync(REPLAY_AUTO_PLAY_MAX_MS + 500);
      expect(service.cursor()).toBe(1);

      await vi.advanceTimersByTimeAsync(12_000);
      expect(service.cursor()).toBe(2);
    } finally {
      service.stopAutoPlay();
      vi.useRealTimers();
    }
  });

  it('does not wait for a cut-in when only reading', async () => {
    const cutIn = new CutIn('cut-1');
    cutIn.outTime = 12;
    objectStore.add(cutIn, false);

    const cutInEvent: ReplayEvent = {
      seq: 2,
      at: 2000,
      t: 2000,
      kind: ReplayEventKind.MediaCutIn,
      actorId: 'alice',
      targetId: 'cut-1',
      detail: { isStart: true, soundOnly: false },
      visibility: PUBLIC_VISIBILITY,
    };
    library.load.mockResolvedValue({ manifest: null, events: [events[0], cutInEvent, events[2]] });

    vi.useFakeTimers();
    try {
      await service.open(1);
      await service.next();
      service.toggleAutoPlay();

      await vi.advanceTimersByTimeAsync(REPLAY_AUTO_PLAY_MAX_MS + 500);
      expect(service.cursor()).toBe(2);
    } finally {
      service.stopAutoPlay();
      vi.useRealTimers();
    }
  });

  it('keeps each step going as long as what plays along with the recording holds it, where it stands', async () => {
    const asked: number[] = [];
    service.holdAutoPlay((index) => {
      asked.push(index);
      return index === 0 ? 20_000 : 0;
    });

    vi.useFakeTimers();
    try {
      await service.open(1);
      service.toggleAutoPlay();

      await vi.advanceTimersByTimeAsync(REPLAY_AUTO_PLAY_MAX_MS + 500);
      expect(service.cursor()).toBe(0);

      await vi.advanceTimersByTimeAsync(20_000);
      expect(service.cursor()).toBeGreaterThan(0);
      expect(asked.slice(0, 2)).toEqual([0, 1]);

      service.holdAutoPlay(null);
    } finally {
      service.stopAutoPlay();
      vi.useRealTimers();
    }
  });

  it('says where a step forward lands, passing over what this reader is not shown', async () => {
    const hidden = { ...moveEvent(2, 20, 10), visibility: GM_ONLY_VISIBILITY };
    library.load.mockResolvedValue({ manifest: null, events: [moveEvent(1, 10, 0), hidden, moveEvent(3, 30, 20)] });

    await service.open(1);

    expect(service.nextStopAfter(0)).toBe(2);
    expect(service.nextStopAfter(2)).toBe(2);
  });

  it('paces the narration by the length of each line', async () => {
    const playhead: ReplayEvent = {
      seq: 2,
      at: 2000,
      t: 2000,
      kind: ReplayEventKind.VnPlayhead,
      actorId: 'alice',
      targetId: 'm-long',
      detail: { tabIdentifier: 'tab1' },
      visibility: PUBLIC_VISIBILITY,
    };
    library.load.mockResolvedValue({ manifest: null, events: [events[0], playhead, events[2]] });

    vi.useFakeTimers();
    try {
      await service.open(1);
      await service.enterBoardMode();

      const message = new ChatMessage('m-long');
      message.text = 'あ'.repeat(200);
      objectStore.add(message, false);

      await service.next();
      service.toggleAutoPlay();

      await vi.advanceTimersByTimeAsync(REPLAY_AUTO_PLAY_BASE_MS + 100);
      expect(service.cursor()).toBe(1);

      await vi.advanceTimersByTimeAsync(REPLAY_AUTO_PLAY_MAX_MS);
      expect(service.cursor()).toBe(2);
    } finally {
      service.stopAutoPlay();
      vi.useRealTimers();
    }
  });

  it('leaves the board alone when only reading', async () => {
    const character = new GameCharacter('live-1');
    character.location.x = 555;
    objectStore.add(character, false);

    await service.open(1);
    await service.next();
    await service.toEnd();

    expect(objectStore.get<GameCharacter>('live-1')?.location.x).toBe(555);
    expect(isNetworkIsolated()).toBe(false);
  });
});
