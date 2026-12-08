import { PeerRole } from '@axe/domain/peer/peer-role';
import {
  type LimitSubject,
  type Making,
  mayBringInRoom,
  mayClaimPiece,
  mayEditBoard,
  mayHandle,
  mayHandlePiece,
  mayMake,
  mayReact,
  maySpeakAs,
  mayTakeUpPiece,
  NO_PLAY_LIMITS,
  type PieceHolding,
  type PieceStanding,
  pieceStanding,
  type PlayLimits,
  type PlayReader,
  readPlayLimits,
  withoutPlayerLimits,
} from '@axe/domain/peer/play-limits';

const ROLES = [PeerRole.GameMaster, PeerRole.Player, PeerRole.Guest] as const;
type Role = (typeof ROLES)[number];

/** One piece of each standing to a reader going by `me`. */
const PIECES: Readonly<Record<PieceStanding, PieceHolding>> = {
  own: { identifier: 'piece-own', owner: 'me', isNpc: false },
  everyone: { identifier: 'piece-everyone', owner: '', isNpc: false },
  master: { identifier: 'piece-master', owner: '', isNpc: true },
  another: { identifier: 'piece-another', owner: 'someone', isNpc: false },
};
const STANDINGS = Object.keys(PIECES) as PieceStanding[];
const MAKINGS: readonly Making[] = ['own-character', 'range', 'thing'];
const LIMITS = Object.keys(NO_PLAY_LIMITS) as (keyof PlayLimits)[];

/** Answers as a row of letters, `T` for yes and `F` for no, to read a table at a glance. */
function row(answers: readonly boolean[]): string {
  return answers.map((answer) => (answer ? 'T' : 'F')).join('');
}

/** Every way the four limits can be set, from none to all four. */
function everyLimitSet(): PlayLimits[] {
  return Array.from({ length: 1 << LIMITS.length }, (_, bits) => {
    const limits: Record<keyof PlayLimits, boolean> = { ...NO_PLAY_LIMITS };
    LIMITS.forEach((limit, index) => (limits[limit] = (bits & (1 << index)) !== 0));
    return limits;
  });
}

/** What each role is answered, with a limit holding (`held`) and without. */
interface Expected {
  readonly held: Readonly<Record<Role, string>>;
  readonly free: Readonly<Record<Role, string>>;
}

/** Each question by the standings of a piece, in the order of {@link STANDINGS}. */
const HANDLE: Expected = {
  held: { gm: 'TTTT', pl: 'TTFF', guest: 'FFFF' },
  free: { gm: 'TTTT', pl: 'TTTT', guest: 'FFFF' },
};
const SPEAK: Expected = {
  held: { gm: 'TTTT', pl: 'TTFF', guest: 'TTTT' },
  free: { gm: 'TTTT', pl: 'TTTT', guest: 'TTTT' },
};
const CLAIM_FOR_SELF: Expected = {
  held: { gm: 'TTTT', pl: 'TTFF', guest: 'FFFF' },
  free: { gm: 'TTTT', pl: 'TTTT', guest: 'FFFF' },
};
const CLAIM_FOR_ANOTHER: Expected = {
  held: { gm: 'TTTT', pl: 'TFFF', guest: 'FFFF' },
  free: { gm: 'TTTT', pl: 'TTTT', guest: 'FFFF' },
};
const TAKE_UP: Expected = {
  held: { gm: 'TTTT', pl: 'TTFF', guest: 'TTTT' },
  free: { gm: 'TTTT', pl: 'TTTT', guest: 'TTTT' },
};
/** The board, one answer. */
const BOARD: Expected = {
  held: { gm: 'T', pl: 'F', guest: 'F' },
  free: { gm: 'T', pl: 'T', guest: 'F' },
};
/** What a reader sets out to make, in the order of {@link MAKINGS}. */
const MAKE: Expected = {
  held: { gm: 'TTT', pl: 'TTF', guest: 'FFF' },
  free: { gm: 'TTT', pl: 'TTT', guest: 'FFF' },
};
/** A room brought in from a file, one answer; `held` here is any limit on the players. */
const ROOM: Expected = {
  held: { gm: 'T', pl: 'F', guest: 'F' },
  free: { gm: 'T', pl: 'T', guest: 'F' },
};
/** Stamps on lines, one answer; `held` here is the room letting guests react. */
const REACT: Expected = {
  held: { gm: 'T', pl: 'T', guest: 'T' },
  free: { gm: 'T', pl: 'T', guest: 'F' },
};
/** Anything held to no limit, one answer. */
const OTHER: Readonly<Record<Role, string>> = { gm: 'T', pl: 'T', guest: 'F' };

describe('the limits a room puts on its players and guests', () => {
  describe('whose a piece is to a reader', () => {
    it('is their own, everyone’s, the game master’s or another seat’s', () => {
      expect(STANDINGS.map((standing) => pieceStanding(PIECES[standing], 'me'))).toEqual(STANDINGS);
    });

    it('is their own whatever its mark where they hold it, and another’s wherever somebody else does', () => {
      expect(pieceStanding({ owner: 'me', isNpc: true }, 'me')).toBe('own');
      expect(pieceStanding({ owner: 'someone', isNpc: true }, 'me')).toBe('another');
    });

    it('is nobody’s own to a reader going by no id', () => {
      expect(pieceStanding({ owner: '', isNpc: false }, '')).toBe('everyone');
      expect(pieceStanding({ owner: 'someone', isNpc: false }, '')).toBe('another');
    });
  });

  describe('as the room keeps them', () => {
    it('are none where there is no config', () => {
      expect(readPlayLimits(null)).toEqual(NO_PLAY_LIMITS);
      expect(readPlayLimits(undefined)).toEqual(NO_PLAY_LIMITS);
      expect(Object.values(NO_PLAY_LIMITS)).toEqual([false, false, false, false]);
    });

    it('are the four the config says, and nothing else it holds', () => {
      const config = { ...NO_PLAY_LIMITS, plOwnPiecesOnly: true, guestReactions: true, defaultDiceBot: 'DiceBot' };

      expect(readPlayLimits(config)).toEqual({ ...NO_PLAY_LIMITS, plOwnPiecesOnly: true, guestReactions: true });
    });

    it('hold no player back where what keeps the room does not keep them, and leave a guest’s reactions be', () => {
      const every: PlayLimits = {
        plOwnPiecesOnly: true,
        boardByMaster: true,
        plMakesNothing: true,
        guestReactions: true,
      };

      expect(withoutPlayerLimits(every)).toEqual({ ...NO_PLAY_LIMITS, guestReactions: true });
      expect(withoutPlayerLimits(NO_PLAY_LIMITS)).toEqual(NO_PLAY_LIMITS);
    });
  });

  describe('answer every role, in a room and out of one, under every set of limits', () => {
    for (const limits of everyLimitSet()) {
      const said = LIMITS.filter((limit) => limits[limit]).join('+') || 'none';
      for (const inRoom of [true, false]) {
        it(`as the tables say with ${said} ${inRoom ? 'in a room' : 'out of a room'}`, () => {
          const of = (expected: Expected, held: boolean) => (held && inRoom ? expected.held : expected.free);
          const handle = of(HANDLE, limits.plOwnPiecesOnly);
          const speak = of(SPEAK, limits.plOwnPiecesOnly);
          const claimSelf = of(CLAIM_FOR_SELF, limits.plOwnPiecesOnly);
          const claimAnother = of(CLAIM_FOR_ANOTHER, limits.plOwnPiecesOnly);
          const takeUp = of(TAKE_UP, limits.plOwnPiecesOnly);
          const board = of(BOARD, limits.boardByMaster);
          const make = of(MAKE, limits.plMakesNothing);
          const react = limits.guestReactions ? REACT.held : REACT.free;
          const room = of(ROOM, limits.plOwnPiecesOnly || limits.boardByMaster || limits.plMakesNothing);

          for (const role of ROLES) {
            const reader: PlayReader = { role, userId: 'me', inRoom };
            const pieces = STANDINGS.map((standing) => PIECES[standing]);
            const subjects: LimitSubject[] = [{ kind: 'board' }, { kind: 'other' }];

            expect({
              role,
              handle: row(pieces.map((piece) => mayHandlePiece(limits, reader, piece))),
              handleAsSubject: row(pieces.map((piece) => mayHandle(limits, reader, { kind: 'piece', piece }))),
              speak: row(pieces.map((piece) => maySpeakAs(limits, reader, piece))),
              claimSelf: row(pieces.map((piece) => mayClaimPiece(limits, reader, piece))),
              claimAnother: row(pieces.map((piece) => mayClaimPiece(limits, reader, piece, 'someone-else'))),
              takeUp: row(pieces.map((piece) => mayTakeUpPiece(limits, reader, piece))),
              board: row([mayEditBoard(limits, reader)]),
              subjects: row(subjects.map((subject) => mayHandle(limits, reader, subject))),
              make: row(MAKINGS.map((making) => mayMake(limits, reader, making))),
              react: row([mayReact(limits, reader)]),
              room: row([mayBringInRoom(limits, reader)]),
            }).toEqual({
              role,
              handle: handle[role],
              handleAsSubject: handle[role],
              speak: speak[role],
              claimSelf: claimSelf[role],
              claimAnother: claimAnother[role],
              takeUp: takeUp[role],
              board: board[role],
              subjects: board[role] + OTHER[role],
              make: make[role],
              react: react[role],
              room: room[role],
            });
          }
        });
      }
    }
  });

  it('lets a player kept to their own pieces take none for themselves while they go by no id', () => {
    const limits = { ...NO_PLAY_LIMITS, plOwnPiecesOnly: true };
    const reader: PlayReader = { role: PeerRole.Player, userId: '', inRoom: true };

    expect(mayHandlePiece(limits, reader, PIECES.everyone)).toBe(true);
    expect(mayClaimPiece(limits, reader, PIECES.everyone)).toBe(false);
    expect(mayClaimPiece(limits, reader, PIECES.everyone, '')).toBe(false);
  });

  it('lets a player kept to their own pieces give up their own, and hand it to anybody', () => {
    const limits = { ...NO_PLAY_LIMITS, plOwnPiecesOnly: true };
    const reader: PlayReader = { role: PeerRole.Player, userId: 'me', inRoom: true };

    expect(['', 'someone', 'the-master'].map((to) => mayClaimPiece(limits, reader, PIECES.own, to))).toEqual([
      true,
      true,
      true,
    ]);
  });
});
