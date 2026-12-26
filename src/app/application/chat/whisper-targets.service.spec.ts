import { TestBed } from '@angular/core/testing';
import { WHISPER_GROUPS_OFFERED, WhisperTargetsService } from '@axe/application/chat/whisper-targets.service';
import { Network } from '@axe/core/network/network';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('WhisperTargetsService', () => {
  let targets: WhisperTargetsService;
  const made: { destroy(): void }[] = [];

  function seat(userId: string, role: PeerRole = PeerRole.Player): PeerCursor {
    const cursor = new PeerCursor(`seat-${userId}`);
    cursor.initialize();
    cursor.userId = userId;
    cursor.peerId = `peer-${userId}`;
    cursor.role = role;
    made.push(cursor);
    return cursor;
  }

  function line(fields: Partial<Pick<ChatMessage, 'from' | 'originFrom' | 'to'>>): ChatMessage {
    const message = new ChatMessage();
    message.initialize();
    Object.assign(message, fields);
    made.push(message);
    return message;
  }

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEYS.recentWhisperGroups);
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    beMyself('me');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
    targets = TestBed.inject(WhisperTargetsService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of made.splice(0)) object.destroy();
    localStorage.removeItem(STORAGE_KEYS.recentWhisperGroups);
  });

  describe('the seats offered', () => {
    it('are, on a room server, this seat and those logged in, and no seat whose id anybody may take', () => {
      vi.spyOn(Network, 'authorityPeerId', 'get').mockReturnValue('@authority');
      const guest = seat('guest-tab', PeerRole.Guest);
      const player = seat('acct_player');

      expect(targets.offered('')).toEqual(expect.arrayContaining([PeerCursor.myCursor, player]));
      expect(targets.offered('')).not.toContain(guest);
    });

    it('still hold on a room server those already chosen, so that they can be taken off again', () => {
      vi.spyOn(Network, 'authorityPeerId', 'get').mockReturnValue('@authority');
      const guest = seat('old-account', PeerRole.Guest);
      const player = seat('acct_player');

      expect(targets.offered(`${player.identifier} ${guest.identifier}`)).toContain(guest);
    });

    it('are among peers every seat', () => {
      vi.spyOn(Network, 'authorityPeerId', 'get').mockReturnValue(null);
      const guest = seat('guest-tab', PeerRole.Guest);

      expect(targets.offered('')).toContain(guest);
    });
  });

  describe('the groups whispered to last', () => {
    it('are offered latest first while all their members are here, and no more than fit', () => {
      const seats = ['a', 'b', 'c', 'd'].map((userId) => seat(userId));
      const [a, b, c, d] = seats.map((one) => one.identifier);
      for (const group of [`${a} ${b}`, `${b} ${c}`, `${c} ${d}`, `${a} ${d}`]) targets.noteWhispered(group);

      expect(targets.recentGroups(seats)).toEqual([`${a} ${d}`, `${c} ${d}`, `${b} ${c}`]);
      expect(targets.recentGroups(seats)).toHaveLength(WHISPER_GROUPS_OFFERED);
      expect(targets.recentGroups(seats.slice(0, 2))).toEqual([`${a} ${b}`]);
    });
  });

  describe('what a whisper keeps from the game master', () => {
    it('is told of a whisper to no game master, and of nothing said to everyone', () => {
      const akira = seat('akira');
      const master = seat('master', PeerRole.GameMaster);

      expect(targets.keptFromGameMaster('')).toBe(false);
      expect(targets.keptFromGameMaster(akira.identifier)).toBe(true);
      expect(targets.keptFromGameMaster(`${akira.identifier} ${master.identifier}`)).toBe(false);
      expect(targets.gameMasters([akira, master])).toEqual([master]);
    });

    it('is not told the game master of what they whisper themselves', () => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      expect(targets.keptFromGameMaster(seat('akira').identifier)).toBe(false);
    });
  });

  describe('whom an answer goes to', () => {
    it('is everyone in the whisper answered but this seat', () => {
      const [akira, mina] = [seat('akira'), seat('mina')];

      expect(targets.answering(line({ from: 'akira', to: 'me mina' }))).toBe(`${akira.identifier} ${mina.identifier}`);
      expect(targets.answering(line({ from: 'me', to: 'mina' }))).toBe(mina.identifier);
      expect(targets.answering(line({ from: 'System-BCDice', originFrom: 'akira', to: 'me akira' }))).toBe(
        akira.identifier
      );
    });

    it('is left as it stands for a line to everyone, and for a whisper nobody else of is here', () => {
      expect(targets.answering(line({ from: 'akira', to: '' }))).toBeNull();
      expect(targets.answering(line({ from: 'gone', to: 'me' }))).toBeNull();
    });
  });

  describe('a choice as the room changes', () => {
    it('follows each seat onto the cursor it came back on', () => {
      const akira = seat('akira');
      const mina = seat('mina');
      const chosen = `${akira.identifier} ${mina.identifier}`;
      akira.destroy();
      const back = new PeerCursor('seat-akira-again');
      back.initialize();
      back.userId = 'akira';
      made.push(back);

      expect(targets.followed(chosen)).toBe(`seat-akira-again ${mina.identifier}`);
      expect(targets.followed('')).toBe('');
    });

    it('lets go of the seat that left alone', () => {
      const [akira, mina] = [seat('akira'), seat('mina')];
      const chosen = `${akira.identifier} ${mina.identifier}`;

      expect(targets.without(chosen, 'peer-akira')).toBe(mina.identifier);
      expect(targets.without(chosen, 'peer-somebody')).toBe(chosen);
      expect(targets.without(mina.identifier, 'peer-mina')).toBe('');
    });
  });
});
