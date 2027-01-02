import { TestBed } from '@angular/core/testing';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import {
  HAND_SETTLE_MS,
  TABLE_HISTORY_LENGTH,
  TableHistoryEngine,
} from '@axe/application/tabletop/history/table-history-engine';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { roomReplaced$ } from '@axe/core/event/domain-events';
import { setNetworkIsolated } from '@axe/core/network/network-isolation';
import { asAskedAction } from '@axe/core/sync/action-keeper';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('TableHistoryService', () => {
  let history: TableHistoryService;
  let hand: TableHistoryEngine;
  let snackbar: SnackbarService;
  let notice: ReturnType<typeof vi.spyOn>;
  const wasMe = PeerCursor.myCursor;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    seat(PeerRole.GameMaster);
    history = TestBed.inject(TableHistoryService);
    snackbar = TestBed.inject(SnackbarService);
    notice = vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockReturnValue(null);
    await history.start();
    hand = TestBed.inject(TableHistoryEngine);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    snackbar.dismiss();
    setNetworkIsolated(false);
    PeerCursor.myCursor = wasMe;
  });

  function seat(role: PeerRole): void {
    PeerCursor.myCursor = { userId: 'me', name: 'Me', role, isGameMaster: role === PeerRole.GameMaster } as PeerCursor;
  }

  function piece(name: string): GameCharacter {
    const character = GameCharacter.create(name, 1, '');
    character.location = { name: 'table', x: 0, y: 0 };
    return character;
  }

  function move(character: GameCharacter, x: number): void {
    character.location.x = x;
    character.update();
  }

  function shown(): string | undefined {
    return snackbar.current()?.message;
  }

  it('takes back what was done to a piece and not which of its colours it was chosen to speak in since', () => {
    const one = piece('Alice');
    history.record(() => move(one, 50));
    history.record(() => (one.chatColorSlot = 2));

    history.undo();

    expect([one.location.x, one.chatColorSlot]).toEqual([0, 2]);
  });

  it('takes back the last action, and makes it again', () => {
    const one = piece('Alice');
    history.record(() => move(one, 50));
    history.record(() => move(one, 100));
    expect(history.nextUndo()).toBe('「Alice」の移動');

    history.undo();
    expect(one.location.x).toBe(50);
    expect(shown()).toBe('「Alice」の移動を元に戻しました');
    history.undo();
    expect(one.location.x).toBe(0);
    history.undo();
    expect([one.location.x, shown()]).toEqual([0, '元に戻せる操作はありません']);

    history.redo();
    history.redo();
    expect([one.location.x, shown()]).toEqual([100, '「Alice」の移動をやり直しました']);
    history.redo();
    expect(shown()).toBe('やり直せる操作はありません');
  });

  it('goes back the other way from the notice', () => {
    const one = piece('Alice');
    history.record(() => move(one, 50));
    history.undo();
    snackbar.runAction();
    expect(one.location.x).toBe(50);
    snackbar.runAction();
    expect(one.location.x).toBe(0);
  });

  it('has nothing to make again once something else is done', () => {
    const one = piece('Alice');
    history.record(() => move(one, 50));
    history.undo();
    history.record(() => (one.rotate = 90));
    expect(history.nextRedo()).toBeNull();
  });

  it('keeps nothing done outside an action', () => {
    move(piece('Alice'), 50);
    expect(history.nextUndo()).toBeNull();
  });

  it('counts what is recorded within an action as part of it', () => {
    const [one, two] = [piece('Alice'), piece('Bob')];
    history.record(() => {
      history.record(() => move(one, 50));
      history.record(() => move(two, 50));
    });
    history.undo();
    expect([one.location.x, two.location.x]).toEqual([0, 0]);
    expect(history.nextUndo()).toBeNull();
  });

  it('keeps apart what an action set off, taking that back first', () => {
    const one = piece('Alice');
    hand.press();
    move(one, 50);
    history.recordApart(() => (one.rotate = 90));
    hand.letGo();
    history.undo();
    expect([one.location.x, one.rotate]).toEqual([50, 0]);
    history.undo();
    expect([one.location.x, one.rotate]).toEqual([0, 0]);
  });

  it('takes a walk back as one, however much the hand does meanwhile', () => {
    const [walker, rider, other] = [piece('Alice'), piece('Horse'), piece('Bob')];
    const walk = history.follow(walker);
    move(walker, 50);
    vi.advanceTimersByTime(HAND_SETTLE_MS * 2);
    hand.press();
    move(other, 30);
    hand.letGo();
    vi.advanceTimersByTime(HAND_SETTLE_MS * 2);
    move(walker, 100);
    walk.include(() => move(rider, 100));
    walk.end();
    walk.end();
    expect(history.nextUndo()).toBe('「Bob」の移動');
    history.undo();
    expect([walker.location.x, rider.location.x, other.location.x]).toEqual([100, 100, 0]);
    history.undo();
    expect([walker.location.x, rider.location.x, history.nextUndo()]).toEqual([0, 0, null]);
  });

  it('takes a walk of several back as one, calling off one that stands still', () => {
    const one = piece('Alice');
    const other = piece('Bob');
    const callOff = vi.fn(() => walk.end());
    const walk = history.follow([one, other], callOff);

    move(one, 50);
    move(other, 50);
    move(one, 100);
    history.undo();

    expect(callOff).toHaveBeenCalledTimes(1);
    expect([one.location.x, other.location.x]).toEqual([0, 0]);
    history.undo();
    expect(callOff).toHaveBeenCalledTimes(1);
  });

  it('waits for a walk still going on, and takes that back rather than what was done before it', () => {
    const [walker, other] = [piece('Alice'), piece('Bob')];
    history.record(() => move(walker, 50));
    const callOff = vi.fn();
    const walk = history.follow(walker, callOff);
    move(walker, 100);
    history.undo();
    history.undo();
    expect([walker.location.x, callOff.mock.calls.length]).toEqual([100, 1]);

    move(walker, 150);
    history.recordApart(() => move(other, 30));
    walk.end();
    expect([walker.location.x, other.location.x]).toEqual([50, 0]);
    history.undo();
    expect(walker.location.x).toBe(0);
  });

  it('puts nothing back in place of a walk called off before it went anywhere', () => {
    const walker = piece('Alice');
    history.record(() => move(walker, 50));
    const walk = history.follow(walker);
    history.undo();
    walk.end();
    expect([walker.location.x, history.nextUndo()]).toEqual([50, '「Alice」の移動']);
  });

  it('takes back what was done after a walk began without waiting for it, and makes that again', () => {
    const [walker, other] = [piece('Alice'), piece('Bob')];
    const callOff = vi.fn();
    const walk = history.follow(walker, callOff);
    move(walker, 50);
    history.record(() => move(other, 50));
    history.undo();
    expect(other.location.x).toBe(0);
    history.redo();
    expect([other.location.x, callOff.mock.calls.length]).toEqual([50, 0]);
    walk.end();
  });

  it('makes again what was taken back while something that has changed nothing goes on, and not what has', () => {
    const one = piece('Alice');
    history.record(() => move(one, 50));
    history.undo();
    const walk = history.follow(one);
    history.redo();
    expect(one.location.x).toBe(50);
    walk.end();

    history.undo();
    const another = history.follow(one);
    move(one, 70);
    history.redo();
    expect([one.location.x, shown()]).toEqual([70, 'やり直せる操作はありません']);
    another.end();
  });

  it('forgets what was asked for along with a walk it waited for', () => {
    const walker = piece('Alice');
    const walk = history.follow(walker);
    move(walker, 50);
    history.undo();
    roomReplaced$.emit();
    walk.end();
    expect(walker.location.x).toBe(50);
  });

  it('keeps no walk begun quietly, nor gives it to what the hand does meanwhile', () => {
    const walker = piece('Alice');
    const walk = history.quietly(() => history.follow(walker));
    hand.press();
    move(walker, 50);
    hand.letGo();
    vi.advanceTimersByTime(HAND_SETTLE_MS * 2);
    walk.end();
    expect(history.nextUndo()).toBeNull();
  });

  it('answers what takes back the action under way, though more was done since', () => {
    const [one, two] = [piece('Alice'), piece('Bob')];
    let takeBack: (() => void) | null = null;
    expect(history.takingBack()).toBeNull();
    history.record(() => {
      move(one, 50);
      takeBack = history.takingBack();
      expect(history.quietly(() => history.takingBack())).toBeNull();
    });
    history.record(() => move(two, 50));
    takeBack!();
    expect([one.location.x, two.location.x]).toEqual([0, 50]);
    takeBack!();
    expect(shown()).toBe('元に戻せる操作はありません');
  });

  it('tells who asked each time the action under way is taken back or made again, and of no other', () => {
    const [one, two] = [piece('Alice'), piece('Bob')];
    const heard: string[] = [];
    history.whenReverted((direction) => heard.push(`idle ${direction}`));
    history.record(() => {
      move(one, 50);
      history.whenReverted((direction) => heard.push(direction));
    });
    history.record(() => move(two, 50));

    history.undo();
    expect(heard).toEqual([]);
    history.undo();
    history.redo();
    expect(heard).toEqual(['undo', 'redo']);

    history.undo();
    history.record(() => move(two, 90));
    history.undo();
    history.redo();
    expect(heard).toEqual(['undo', 'redo', 'undo']);
  });

  it('keeps work asked for earlier as an action of its own', () => {
    const one = piece('Alice');
    asAskedAction(() => move(one, 50));
    expect(history.nextUndo()).toBe('「Alice」の移動');
    TestBed.resetTestingModule();
    expect(asAskedAction(() => 'done')).toBe('done');
  });

  it('takes back a move though what it left was put in order since, and offers that from its notice', () => {
    const [one, two] = [piece('Alice'), piece('Bob')];
    history.record(() => move(one, 50));
    history.undo();
    history.redo();
    history.tidy(() => {
      move(one, 60);
      move(two, 70);
    });
    expect(history.nextUndo()).toBe('「Alice」の移動');
    history.undo();
    expect([one.location.x, two.location.x]).toEqual([0, 70]);
    history.tidy(() => move(one, 10));
    snackbar.runAction();
    expect(one.location.x).toBe(60);
  });

  it('does not put back what was done quietly within an action', () => {
    const one = piece('Alice');
    history.record(() => {
      move(one, 50);
      history.quietly(() => (one.rotate = 90));
    });
    history.undo();
    expect([one.location.x, one.rotate]).toEqual([0, 90]);
  });

  it('keeps what a drag writes a moment after it is let go of, and nothing later', () => {
    const one = piece('Alice');
    hand.press();
    move(one, 50);
    hand.letGo();
    vi.advanceTimersByTime(HAND_SETTLE_MS / 2);
    move(one, 60);
    vi.advanceTimersByTime(HAND_SETTLE_MS);
    move(one, 300);
    history.undo();
    expect([one.location.x, shown()]).toEqual([300, '「Alice」の移動は、あとから変わったので元に戻しませんでした']);
  });

  it('ends a press let go of as the next one starts, each going back on its own', () => {
    const one = piece('Alice');
    for (const x of [50, 100]) {
      hand.press();
      move(one, x);
      hand.letGo();
    }
    history.undo();
    expect(one.location.x).toBe(50);
  });

  it('keeps no press that changed nothing', () => {
    piece('Alice');
    hand.press();
    hand.letGo();
    vi.advanceTimersByTime(HAND_SETTLE_MS);
    expect(history.nextUndo()).toBeNull();
  });

  it('counts the click that ends a press, and what it records, with the press', () => {
    const one = piece('Alice');
    hand.press();
    move(one, 50);
    hand.letGo();
    hand.touch();
    history.record(() => (one.rotate = 90));
    history.undo();
    expect([one.location.x, one.rotate, history.nextUndo()]).toEqual([0, 0, null]);
  });

  it('waits for what a press called for and is still being fetched', async () => {
    const one = piece('Alice');
    let arrive!: () => void;
    const load = trackLazyLoad(new Promise<void>((resolve) => (arrive = resolve)));
    hand.press();
    hand.letGo();
    vi.advanceTimersByTime(HAND_SETTLE_MS * 4);
    move(one, 50);
    arrive();
    await load;
    await vi.advanceTimersByTimeAsync(HAND_SETTLE_MS * 2);
    expect(history.nextUndo()).toBe('「Alice」の移動');
  });

  it('takes what is written in one field bit by bit for one action, until the field is left', () => {
    const one = piece('Alice');
    const field = {};
    const write = (name: string) => {
      hand.touch(field);
      one.name = name;
      vi.advanceTimersByTime(HAND_SETTLE_MS);
    };
    write('Alic');
    write('Ali');
    hand.leave(field);
    write('Al');
    history.undo();
    expect(one.name).toBe('Ali');
    history.undo();
    expect([one.name, history.nextUndo()]).toEqual(['Alice', null]);
  });

  it('keeps nothing of a field written back to what it said', () => {
    const one = piece('Alice');
    const field = {};
    for (const name of ['Alic', 'Alice']) {
      hand.touch(field);
      one.name = name;
      vi.advanceTimersByTime(HAND_SETTLE_MS);
    }
    expect(history.nextUndo()).toBeNull();
  });

  it('offers to bring back what was deleted, under its own identifier', () => {
    const one = piece('Alice');
    history.record(() => one.destroy());
    expect(shown()).toBe('「Alice」を消しました');
    snackbar.runAction();
    expect(shown()).toBe('「Alice」の削除を元に戻しました');
    history.undo();
    expect(shown()).toBe('元に戻せる操作はありません');
  });

  it('brings back what the notice speaks of, though more was done since', () => {
    const [one, two] = [piece('Alice'), piece('Bob')];
    history.record(() => one.destroy());
    const offered = snackbar.current()!.action!;
    history.record(() => move(two, 50));
    offered.run();
    expect(two.location.x).toBe(50);
    expect(history.nextUndo()).toBe('「Bob」の移動');
  });

  it('tells the room of a number put back on a sheet', () => {
    const one = piece('Alice');
    const hp = one.detailDataElement!.getFirstElementByName('HP')!;
    const from = Number(hp.currentValue);
    history.record(() => (hp.currentValue = from - 5));
    history.undo();
    expect(Number(hp.currentValue)).toBe(from);
    expect(notice).toHaveBeenCalledTimes(1);
    const [kind, text, options] = notice.mock.calls[0];
    expect(kind).toBe('undo');
    expect(text).toContain('feature.history.notice.number_undo');
    expect(options).toEqual({ secret: false });
  });

  it('tells the room nothing of a move taken back', () => {
    const one = piece('Alice');
    history.record(() => move(one, 50));
    history.undo();
    expect(notice).not.toHaveBeenCalled();
  });

  it('leaves everything as it is for a guest, and while the board is a recording', () => {
    const one = piece('Alice');
    history.record(() => move(one, 50));
    seat(PeerRole.Guest);
    history.undo();
    expect(one.location.x).toBe(50);
    seat(PeerRole.GameMaster);
    setNetworkIsolated(true);
    history.undo();
    expect(one.location.x).toBe(50);
  });

  it('forgets everything as the room is replaced by one from a file', () => {
    const one = piece('Alice');
    history.record(() => move(one, 50));
    roomReplaced$.emit();
    expect(history.nextUndo()).toBeNull();
  });

  it('keeps no more than so many', () => {
    const one = piece('Alice');
    for (let x = 1; x <= TABLE_HISTORY_LENGTH + 5; x++) history.record(() => move(one, x));
    for (let i = 0; i < TABLE_HISTORY_LENGTH + 5; i++) history.undo();
    expect(one.location.x).toBe(5);
  });

  it('keeps an action that throws half way, and does not go on recording', () => {
    const one = piece('Alice');
    expect(() =>
      history.record(() => {
        move(one, 50);
        throw new Error('no');
      })
    ).toThrow('no');
    move(one, 70);
    history.undo();
    expect(shown()).toContain('あとから変わった');
  });
});
