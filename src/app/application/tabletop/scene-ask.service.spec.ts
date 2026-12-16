import { TestBed } from '@angular/core/testing';
import { SceneAskService } from '@axe/application/tabletop/scene-ask.service';
import { sceneAskAnswered$ } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SceneAskService', () => {
  let sent: { eventName: string; data: { asking: string }; sendTo?: string }[];
  let asks: SceneAskService;
  let scene: BoardScene;

  const seats = (...cursors: { peerId: string; isGameMaster: boolean }[]) =>
    vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue(cursors as PeerCursor[]);
  const answer = (done: boolean, asking = sent[0].data.asking) => sceneAskAnswered$.emit({ asking, done });
  /** Asks, and says how the asking stands from then on: undefined while it waits. */
  const ask = () => {
    const asked: { answer?: boolean } = {};
    void asks.ask(scene, true).then((done) => (asked.answer = done));
    return asked;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    asks = TestBed.inject(SceneAskService);
    scene = new BoardScene();
    scene.initialize();
    sent = [];
    vi.spyOn(Network.instance, 'send').mockImplementation((data, sendTo) => {
      const context = data as (typeof sent)[number];
      if (context.eventName === 'SCENE_ASKED') sent.push({ ...context, sendTo });
    });
  });

  afterEach(() => {
    scene.destroy();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('asks the one master’s seat, and answers once that one says the scene is on', async () => {
    seats({ peerId: 'player', isGameMaster: false }, { peerId: 'master', isGameMaster: true });
    const asked = ask();

    expect(sent).toMatchObject([
      { eventName: 'SCENE_ASKED', data: { scene: scene.identifier, keepBgm: true }, sendTo: 'master' },
    ]);
    answer(false);
    await vi.advanceTimersByTimeAsync(3000);
    answer(true, 'another');
    await vi.advanceTimersByTimeAsync(0);
    expect(asked.answer).toBeUndefined();

    answer(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(asked.answer).toBe(true);
  });

  it('says that nobody puts it on where no master is in the room', async () => {
    seats({ peerId: 'player', isGameMaster: false });
    const asked = ask();

    await vi.advanceTimersByTimeAsync(0);

    expect(asked.answer).toBe(false);
    expect(sent).toEqual([]);
  });

  it('says that nobody puts it on where the master’s seat says nothing, as an older version does', async () => {
    seats({ peerId: 'master', isGameMaster: true });
    const asked = ask();

    await vi.advanceTimersByTimeAsync(1499);
    expect(asked.answer).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(asked.answer).toBe(false);
  });

  it('waits no longer than it takes for a master’s seat that heard and never says it is done', async () => {
    seats({ peerId: 'master', isGameMaster: true });
    const asked = ask();
    answer(false);

    await vi.advanceTimersByTimeAsync(8000);

    expect(asked.answer).toBe(true);
  });
});
