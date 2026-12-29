import { TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { AwaySeatsService } from '@axe/application/vote/away-seats.service';
import { Network } from '@axe/core/network/network';
import { PeerContext } from '@axe/core/network/peer-context';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('AwaySeatsService', () => {
  let keptDays: number | null;

  beforeEach(async () => {
    keptDays = 30;
    const mine = await PeerContext.createRoom('me', 'Ab3', '長い旅', '');
    vi.spyOn(Network, 'keptDays', 'get').mockImplementation(() => keptDays);
    vi.spyOn(Network, 'peerId', 'get').mockReturnValue(mine.peerId);
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor().userId = 'me';
    for (const [name, owner, isNpc] of [
      ['三島', 'mina', false],
      ['三島の犬', 'mina', false],
      ['自分のコマ', 'me', false],
      ['持ち主なし', '', false],
      ['敵', 'mina', true],
    ] as const) {
      Object.assign(GameCharacter.create(name, 1, ''), { owner, isNpc });
    }
  });
  afterEach(() => vi.restoreAllMocks());

  it('knows whoever plays and is not here by their characters, under the peer id they come back by', async () => {
    const away = TestBed.inject(AwaySeatsService);
    TestBed.tick();
    const { peerId } = await PeerContext.createRoom('mina', 'Ab3', '長い旅', '');
    await vi.waitFor(() => expect(away.seats()).toEqual([{ peerId, name: '三島・三島の犬' }]));
    expect([away.nameOf(peerId), away.nameOf('nobody')]).toEqual(['三島・三島の犬', '']);
  });

  it('waits for nobody in a room that is not kept', async () => {
    keptDays = null;
    const away = TestBed.inject(AwaySeatsService);
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(away.seats()).toEqual([]);
    keptDays = 30;
    TestBed.inject(ObjectChangeService).networkVersion.update((version) => version + 1);
    TestBed.tick();
    await vi.waitFor(() => expect(away.seats()).toHaveLength(1));
  });

  it('counts somebody as gone as soon as their line is, though their cursor stands for a while yet', async () => {
    const { peerId } = await PeerContext.createRoom('mina', 'Ab3', '長い旅', '');
    const cursor = new PeerCursor();
    Object.assign(cursor, { userId: 'mina', peerId });
    cursor.initialize();
    const linked = vi.spyOn(Network, 'peerIds', 'get').mockReturnValue([peerId]);
    const away = TestBed.inject(AwaySeatsService);
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(away.seats()).toEqual([]);

    linked.mockReturnValue([]);
    TestBed.inject(ObjectChangeService).networkVersion.update((version) => version + 1);
    TestBed.tick();
    await vi.waitFor(() => expect(away.seats()).toEqual([{ peerId, name: '三島・三島の犬' }]));
    cursor.destroy();
  });
});
