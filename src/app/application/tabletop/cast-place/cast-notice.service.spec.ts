import { TestBed } from '@angular/core/testing';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { CastNoticeService } from '@axe/application/tabletop/cast-place/cast-notice.service';
import { CastPlaceService } from '@axe/application/tabletop/cast-place/cast-place.service';
import { TransientPlacementService } from '@axe/application/tabletop/transient-placement.service';
import { objectChanged$ } from '@axe/core/sync/object-event-extension';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import type { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { CAST_CELL, type CastPlaceRoom, castPlaceRoom } from '@axe/testing/cast-place-room';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('CastNoticeService', () => {
  let room: CastPlaceRoom;
  let said: string[];

  /** Tells of a change to a thing as one of this seat's, or of another's. */
  const tell = (thing: TabletopObject, isSendFromSelf = true) =>
    objectChanged$.emit({ identifier: thing.identifier, aliasName: thing.aliasName, isSendFromSelf });

  const moveTo = (piece: GameCharacter, col: number, row: number, bench?: WhiteBoard) => {
    piece.location = {
      name: 'table',
      x: col * CAST_CELL,
      y: row * CAST_CELL,
      ...(bench ? { bench: bench.identifier } : {}),
    };
  };
  const heardOf = () => vi.advanceTimersByTime(700);

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    room = castPlaceRoom();
    said = [];
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((kind, text) => {
      said.push(`${kind} ${text}`);
      return null;
    });
  });

  afterEach(() => {
    room.leave();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const entered = (names: string) => `cast @i18n:feature.castPlace.chat.entered:{"names":"${names}"}`;
  const left = (names: string) => `cast @i18n:feature.castPlace.chat.left:{"names":"${names}"}`;

  it('says who came in and who left by what this seat moved, in a line each', () => {
    const bench = room.place('bench', 0, 21, 6);
    const [a, b, c] = [
      room.piece('アキラ', 0, 21, 1, bench),
      room.piece('ミナ', 1, 21, 1, bench),
      room.piece('村長', 4, 4),
    ];
    TestBed.inject(CastNoticeService);

    moveTo(a, 5, 5);
    tell(a);
    vi.advanceTimersByTime(300);
    moveTo(b, 6, 5);
    tell(b);
    moveTo(c, 2, 21, bench);
    tell(c);
    heardOf();

    expect(said).toEqual([entered('アキラ、ミナ'), left('村長')]);
  });

  it('leaves what another seat moved for that one to say', () => {
    const bench = room.place('bench', 0, 21, 6);
    const piece = room.piece('piece', 0, 21, 1, bench);
    TestBed.inject(CastNoticeService);

    moveTo(piece, 5, 5);
    tell(piece, false);
    heardOf();
    tell(piece);
    heardOf();

    expect(said).toEqual([]);
  });

  it('waits until a piece is put down, and says nothing of one back where it was', () => {
    room.place('stage', 2, 2, 4, 4);
    const piece = room.piece('piece', 3, 3);
    const transient = TestBed.inject(TransientPlacementService);
    TestBed.inject(CastNoticeService);

    transient.place(piece.identifier, { surface: 'floor', x: 0, y: 0, z: 0 });
    moveTo(piece, 10, 10);
    tell(piece);
    heardOf();
    expect(said).toEqual([]);

    moveTo(piece, 4, 4);
    transient.release(piece.identifier);
    tell(piece);
    heardOf();
    expect(said).toEqual([]);
  });

  it('names one whose name is hidden by its marks, and counts those that go by one name', () => {
    const bench = room.place('bench', 0, 21, 6);
    const pieces = ['ゴブリン', 'ゴブリン', '黒幕'].map((name, col) => room.piece(name, col, 21, 1, bench));
    pieces[2].hideName = true;
    TestBed.inject(CastNoticeService);

    for (const [index, piece] of pieces.entries()) {
      moveTo(piece, index, 5);
      tell(piece);
    }
    heardOf();

    expect(said).toEqual([entered('ゴブリン×2、？？？')]);
  });

  it('says nothing of one in stealth, one gone where only the master sees it, or a part of another', () => {
    const bench = room.place('bench', 0, 21, 6);
    const [sly, gone, body, part] = ['sly', 'gone', 'body', 'part'].map((name, col) =>
      room.piece(name, col, name === 'gone' ? 4 : 21, 1, name === 'gone' ? undefined : bench)
    );
    sly.stealth = '1';
    part.ridingOn = body.identifier;
    part.rideSeat = 'part';
    TestBed.inject(CastNoticeService);

    moveTo(sly, 3, 3);
    gone.location = { ...gone.location, name: 'concealed', bench: bench.identifier };
    moveTo(body, 5, 5);
    moveTo(part, 5, 5);
    for (const piece of [sly, gone, body, part]) tell(piece);
    heardOf();

    expect(said).toEqual([entered('body')]);
  });

  it('says nothing as the places themselves change, nor of a piece just made', () => {
    const stage = room.place('stage', 2, 2, 4, 4);
    const piece = room.piece('piece', 3, 3);
    TestBed.inject(CastNoticeService);

    stage.location = { ...stage.location, x: 10 * CAST_CELL };
    tell(stage);
    tell(piece);
    heardOf();
    expect(TestBed.inject(CastPlaceService).isInScene(piece)).toBe(false);

    tell(room.piece('made', 11, 3));
    heardOf();
    expect(said).toEqual([]);
  });

  it('says nothing of who a scene put on brought in, and goes on saying what is moved after', () => {
    const bench = room.place('bench', 0, 21, 6);
    const piece = room.piece('piece', 0, 21, 1, bench);
    const notice = TestBed.inject(CastNoticeService);

    moveTo(piece, 5, 5);
    notice.startAfresh();
    tell(piece);
    heardOf();
    expect(said).toEqual([]);

    moveTo(piece, 0, 21, bench);
    tell(piece);
    heardOf();
    expect(said).toEqual([left('piece')]);
  });

  it('says nothing of what putting the places in order brings in, but of what was moved before it', () => {
    const bench = room.place('bench', 0, 21, 6);
    const [moved, brought] = [room.piece('moved', 0, 21, 1, bench), room.piece('brought', 1, 21, 1, bench)];
    const notice = TestBed.inject(CastNoticeService);

    moveTo(moved, 5, 5);
    tell(moved);
    notice.quietly(() => moveTo(brought, 6, 5));
    tell(brought);
    heardOf();

    expect(said).toEqual([entered('moved')]);
  });
});
