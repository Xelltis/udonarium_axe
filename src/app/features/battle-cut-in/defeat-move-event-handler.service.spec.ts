import { TestBed } from '@angular/core/testing';
import { type ActiveEffectCast, EffectPlaybackService } from '@axe/application/effect/effect-playback.service';
import { emitPiecesDefeated } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DEFAULT_BATTLE_SETTINGS } from '@axe/domain/battle/battle-settings';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { Config } from '@axe/domain/peer/config';
import { BattleCutInStateService } from '@axe/features/battle-cut-in/battle-cut-in-state.service';
import {
  DEFEAT_SHOW_POLL_MS,
  DEFEAT_SHOW_START_MS,
  DEFEAT_SHOW_WAIT_MS,
  DefeatMoveEventHandlerService,
} from '@axe/features/battle-cut-in/defeat-move-event-handler.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('DefeatMoveEventHandlerService', () => {
  let tab: ChatTab;
  let casts: ActiveEffectCast[];

  /** A piece on the table whose HP stands at a value out of 20. */
  function pieceWithHp(name: string, hp: number): GameCharacter {
    const piece = GameCharacter.create(name, 1, '');
    piece.location = { name: 'table', x: 0, y: 0 };
    const item = piece.detailDataElement!.getFirstElementByName('HP')!;
    item.value = 20;
    item.currentValue = hp;
    piece.update();
    return piece;
  }

  function fall(...pieces: GameCharacter[]): void {
    emitPiecesDefeated({
      messageIdentifier: 'line',
      tabIdentifier: tab.identifier,
      pieces: pieces.map((piece) => piece.identifier),
    });
  }

  function told(): string[] {
    return tab.chatMessages.map((message) => message.text);
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    tab = new ChatTab();
    tab.initialize();
    casts = [];
    vi.spyOn(TestBed.inject(EffectPlaybackService), 'activeCasts').mockImplementation(() => casts);
    Config.instance.battleSettings = { ...DEFAULT_BATTLE_SETTINGS, defeatMove: 'graveyard' };
    TestBed.inject(DefeatMoveEventHandlerService);
  });

  afterEach(() => {
    vi.useRealTimers();
    Config.instance.battleSettings = { ...DEFAULT_BATTLE_SETTINGS };
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('moves a piece with no owner that fell to the graveyard once its fall had time to show, and says so', async () => {
    const goblin = pieceWithHp('ゴブリン', 0);

    fall(goblin);
    await vi.advanceTimersByTimeAsync(DEFEAT_SHOW_START_MS - 1);
    expect(goblin.location.name).toBe('table');
    await vi.advanceTimersByTimeAsync(1);

    expect(goblin.location.name).toBe('graveyard');
    expect(told()).toEqual([expect.stringContaining('feature.battleCutIn.defeatMoved.graveyard')]);
    expect(told()[0]).toContain('ゴブリン');
  });

  it('moves it to the shared inventory where the room says so, and nowhere where it says nothing or brings nobody down', async () => {
    const goblin = pieceWithHp('ゴブリン', 0);
    Config.instance.battleSettings = { ...DEFAULT_BATTLE_SETTINGS, defeatMove: 'common' };
    fall(goblin);
    await vi.advanceTimersByTimeAsync(DEFEAT_SHOW_START_MS);
    expect(goblin.location.name).toBe('common');

    const orc = pieceWithHp('オーク', 0);
    Config.instance.battleSettings = { ...DEFAULT_BATTLE_SETTINGS };
    fall(orc);
    const ogre = pieceWithHp('オーガ', 0);
    Config.instance.battleSettings = { ...DEFAULT_BATTLE_SETTINGS, defeat: false, defeatMove: 'graveyard' };
    fall(ogre);
    await vi.advanceTimersByTimeAsync(DEFEAT_SHOW_WAIT_MS);
    expect([orc.location.name, ogre.location.name]).toEqual(['table', 'table']);
  });

  it('leaves a piece with an owner, a part of another, and one standing again before it is moved', async () => {
    const hero = pieceWithHp('勇者', 0);
    hero.owner = 'player-user';
    const dragon = pieceWithHp('ドラゴン', 5);
    const wing = pieceWithHp('翼', 0);
    wing.ridingOn = dragon.identifier;
    wing.rideSeat = 'part';
    const goblin = pieceWithHp('ゴブリン', 0);

    fall(hero, wing, goblin);
    goblin.detailDataElement!.getFirstElementByName('HP')!.currentValue = 3;
    await vi.advanceTimersByTimeAsync(DEFEAT_SHOW_WAIT_MS);

    expect([hero, wing, goblin].map((piece) => piece.location.name)).toEqual(['table', 'table', 'table']);
    expect(told()).toEqual([]);
  });

  it('waits while an effect plays over the piece or the battle stage is on, up to a limit', async () => {
    const goblin = pieceWithHp('ゴブリン', 0);
    casts = [{ cast: { targets: [{ identifier: goblin.identifier }] } } as unknown as ActiveEffectCast];

    fall(goblin);
    await vi.advanceTimersByTimeAsync(DEFEAT_SHOW_START_MS + DEFEAT_SHOW_POLL_MS * 4);
    expect(goblin.location.name).toBe('table');
    casts = [];
    const stage = TestBed.inject(BattleCutInStateService);
    stage.show({ key: 'bout' } as never);
    await vi.advanceTimersByTimeAsync(DEFEAT_SHOW_POLL_MS * 4);
    expect(goblin.location.name).toBe('table');
    stage.clear();
    await vi.advanceTimersByTimeAsync(DEFEAT_SHOW_POLL_MS);
    expect(goblin.location.name).toBe('graveyard');

    const orc = pieceWithHp('オーク', 0);
    stage.show({ key: 'endless' } as never);
    fall(orc);
    await vi.advanceTimersByTimeAsync(DEFEAT_SHOW_START_MS + DEFEAT_SHOW_WAIT_MS);
    expect(orc.location.name).toBe('graveyard');
  });
});
