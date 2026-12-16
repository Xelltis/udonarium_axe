import { TestBed } from '@angular/core/testing';
import { BoardSceneService } from '@axe/application/tabletop/board-scene.service';
import { BoardSceneLoader } from '@axe/application/tabletop/board-scene-loader';
import { sceneAsked$ } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { SceneAskEventHandlerService } from '@axe/features/scene/scene-ask-event-handler.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SceneAskEventHandlerService', () => {
  const asked = { asking: 'asking-1', scene: 'scene-1', keepBgm: true, from: 'player' };
  let answers: unknown[];
  let applyAsked: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    PeerCursor.createMyCursor();
    applyAsked = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: BoardSceneLoader, useValue: { load: async () => ({ applyAsked }) as unknown as BoardSceneService } },
      ],
    });
    answers = [];
    vi.spyOn(Network.instance, 'send').mockImplementation((sent, sendTo) => {
      const context = sent as { eventName: string; data: unknown };
      if (context.eventName === 'SCENE_ASK_ANSWERED') answers.push([context.data, sendTo]);
    });
    TestBed.inject(SceneAskEventHandlerService);
  });

  afterEach(() => vi.restoreAllMocks());

  it('puts the scene on at a master’s seat, saying that it heard and then that it is on', async () => {
    PeerCursor.myCursor.role = PeerRole.GameMaster;

    sceneAsked$.emit(asked);

    expect(answers).toEqual([[{ asking: 'asking-1', done: false }, 'player']]);
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    expect(applyAsked).toHaveBeenCalledWith(asked);
    expect(answers[1]).toEqual([{ asking: 'asking-1', done: true }, 'player']);
  });

  it('says nothing at a player’s seat', async () => {
    PeerCursor.myCursor.role = PeerRole.Player;

    sceneAsked$.emit(asked);
    await Promise.resolve();

    expect([answers, applyAsked.mock.calls]).toEqual([[], []]);
  });
});
