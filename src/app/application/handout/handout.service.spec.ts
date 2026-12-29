import { TestBed } from '@angular/core/testing';
import { HandoutService } from '@axe/application/handout/handout.service';
import { Network } from '@axe/core/network/network';
import { localDispatch } from '@axe/core/network/network-messaging';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { GameCharacter } from '@axe/domain/character/game-character';
import { NOTHING_KEPT } from '@axe/domain/handout/handout-kept';
import { HandoutRole } from '@axe/domain/handout/handout-role';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { MemoryDatabases } from '@axe/testing/memory-database';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

interface Sent {
  readonly eventName: string;
  readonly data: { readonly role?: string; readonly kept?: { readonly back: string } };
  readonly to: string | undefined;
}

describe('HandoutService', () => {
  let service: HandoutService;
  let seats: PeerCursor[];
  let sent: Sent[];

  beforeEach(async () => {
    vi.stubGlobal('indexedDB', new MemoryDatabases());
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    beMyself('me');
    PeerCursor.createMyCursor();
    be(PeerRole.GameMaster);
    seats = [
      seatOf('mina', PeerRole.Player),
      seatOf('noa', PeerRole.Player),
      seatOf('sora', PeerRole.Guest),
      seatOf('gm2', PeerRole.GameMaster),
    ];
    vi.spyOn(PeerCursor, 'linkedCursors').mockImplementation(() => [PeerCursor.myCursor, ...seats]);
    vi.spyOn(PeerCursor, 'findByPeerId').mockImplementation(
      (peerId) => seats.find((one) => one.peerId === peerId) ?? null
    );
    vi.spyOn(PeerCursor, 'findByUserId').mockImplementation(
      (userId) => seats.find((one) => one.userId === userId) ?? null
    );
    sent = [];
    vi.spyOn(Network.instance, 'send').mockImplementation((context, to) => {
      const { eventName, data } = context as Pick<Sent, 'eventName' | 'data'>;
      if (eventName.startsWith('HANDOUT_')) sent.push({ eventName, data, to });
    });
    service = TestBed.inject(HandoutService);
    await service.whenRead;
  });

  afterEach(() => {
    for (const role of HandoutRole.all()) role.destroy();
    for (const thing of ObjectStore.instance.getObjects(GameCharacter)) thing.destroy();
    for (const card of ObjectStore.instance.getObjects(Card)) card.destroy();
    for (const cursor of ObjectStore.instance.getObjects<PeerCursor>(PeerCursor)) cursor.destroy();
    PeerCursor.myCursor = null!;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function be(role: PeerRole): void {
    PeerCursor.myCursor.role = role;
  }

  function seatOf(name: string, role: PeerRole): PeerCursor {
    return {
      identifier: `cursor-${name}`,
      peerId: `${name}-peer`,
      userId: name,
      name,
      role,
      isGameMaster: role === PeerRole.GameMaster,
      isPlayer: role === PeerRole.Player,
      handoutProtocol: '1',
    } as unknown as PeerCursor;
  }

  function roleWithBack(back = '兄だった'): HandoutRole {
    const role = service.create('探偵')!;
    service.keep(role, { back });
    sent = [];
    return role;
  }

  /** A role as it stands on a player's screen: synced from the game master, its back not among it. */
  function roleOnThisScreen(extra: Partial<HandoutRole> = {}): HandoutRole {
    const role = new HandoutRole();
    Object.assign(role, { name: '探偵', seat: PeerCursor.myUserId, dealtAt: 5, hasBack: true, ...extra });
    role.initialize();
    return role;
  }

  it('sends the back of a role to its player and to nobody else as it is handed over', () => {
    const role = roleWithBack();
    service.assign(role, 'mina');
    expect(sent).toEqual([]);

    service.deal(role);

    expect(sent.map(({ eventName, to }) => [eventName, to])).toEqual([['HANDOUT_BACK', 'mina-peer']]);
    expect(sent[0].data.kept?.back).toBe('兄だった');
    expect(role.isDealt).toBe(true);
  });

  it('tells the other game masters what it writes, and the player as well once it was handed over', () => {
    const role = roleWithBack();
    service.assign(role, 'mina');
    service.deal(role);
    sent = [];

    service.keep(role, { back: '弟だった' });

    expect(sent.map(({ eventName, to }) => [eventName, to])).toEqual([
      ['HANDOUT_KEPT', 'gm2-peer'],
      ['HANDOUT_BACK', 'mina-peer'],
    ]);
  });

  it('gives the pieces and cards of a role to its player with it', () => {
    const piece = GameCharacter.create('探偵', 1, '');
    const card = Card.create('鍵', 'front', 'back');
    const role = roleWithBack();
    service.keep(role, {
      things: [
        { identifier: 'gone', name: '探偵' },
        { identifier: card.identifier, name: '鍵' },
      ],
    });
    service.assign(role, 'mina');
    service.deal(role);

    expect(piece.owner).toBe('mina');
    expect(card.location.name).toContain('mina');
  });

  it('draws lots among those who play and have no role, once each', () => {
    for (const name of ['探偵', '執事', '医師']) service.create(name);
    service.assign(HandoutRole.all()[0], 'mina');

    expect(service.drawLots()).toBe(1);
    expect(HandoutRole.all().map(({ seat }) => seat)).toContain('noa');
    expect(HandoutRole.all().filter(({ seat }) => !seat)).toHaveLength(1);
    expect(service.drawLots()).toBe(0);
  });

  it('gives a role left open to the first who takes it, and none to a guest or to one who has theirs', () => {
    const [first, second] = [service.create('探偵')!, service.create('執事')!];
    service.leaveOpen(true);
    localDispatch('HANDOUT_CHOSEN', { role: first.identifier }, 'sora-peer');
    expect(first.seat).toBe('');

    localDispatch('HANDOUT_CHOSEN', { role: first.identifier }, 'mina-peer');
    localDispatch('HANDOUT_CHOSEN', { role: first.identifier }, 'noa-peer');
    localDispatch('HANDOUT_CHOSEN', { role: second.identifier }, 'mina-peer');

    expect([first.seat, second.seat]).toEqual(['mina', '']);
  });

  it('answers whoever asks with what they may know, and nobody with the back of another', () => {
    const mine = roleWithBack('兄だった');
    const other = roleWithBack('鍵をなくした');
    service.assign(mine, 'mina');
    service.deal(mine);
    service.assign(other, 'noa');
    sent = [];

    localDispatch('HANDOUT_ASKED', {}, 'mina-peer');
    localDispatch('HANDOUT_ASKED', {}, 'noa-peer');
    localDispatch('HANDOUT_ASKED', {}, 'sora-peer');
    expect(sent.map(({ eventName, to, data }) => [eventName, to, data.role])).toEqual([
      ['HANDOUT_BACK', 'mina-peer', mine.identifier],
    ]);

    sent = [];
    localDispatch('HANDOUT_ASKED', {}, 'gm2-peer');
    expect(sent.map(({ eventName }) => eventName)).toEqual(['HANDOUT_KEPT', 'HANDOUT_KEPT']);
  });

  it('takes the back of its own role from a game master alone', () => {
    be(PeerRole.Player);
    const role = roleOnThisScreen();
    const other = roleOnThisScreen({ seat: 'noa' });

    localDispatch('HANDOUT_BACK', { role: role.identifier, kept: { back: '嘘' } }, 'noa-peer');
    localDispatch('HANDOUT_BACK', { role: other.identifier, kept: { back: '鍵をなくした' } }, 'gm2-peer');
    expect([service.keptOf(role), service.keptOf(other)]).toEqual([null, null]);

    localDispatch('HANDOUT_BACK', { role: role.identifier, kept: { back: '兄だった' } }, 'gm2-peer');
    expect(service.keptOf(role)?.back).toBe('兄だった');
    TestBed.tick();
    expect(other.kept).toBeNull();
  });

  it('holds on to a back that comes before the word of whose the role is', () => {
    be(PeerRole.Player);
    const role = roleOnThisScreen({ seat: '', dealtAt: 0 });
    localDispatch('HANDOUT_BACK', { role: role.identifier, kept: { back: '兄だった' } }, 'gm2-peer');
    expect(service.keptOf(role)).toBeNull();

    Object.assign(role, { seat: PeerCursor.myUserId, dealtAt: 9 });
    TestBed.tick();
    expect(service.keptOf(role)?.back).toBe('兄だった');
  });

  it('asks the game masters for the back of a role it was handed and does not hold, once', () => {
    be(PeerRole.Player);
    roleOnThisScreen();
    TestBed.tick();
    TestBed.tick();

    expect(sent.map(({ eventName, to }) => [eventName, to])).toEqual([['HANDOUT_ASKED', 'gm2-peer']]);
  });

  it('has its roles still after the page was loaded again', async () => {
    const role = roleWithBack();
    await new Promise((resolve) => setTimeout(resolve));
    role.kept = null;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    const again = TestBed.inject(HandoutService);
    await again.whenRead;

    expect(again.keptOf(role)?.back).toBe('兄だった');
  });

  it('tells a back to everybody and takes it back', () => {
    const role = roleWithBack();
    service.tell(role, true);
    expect([role.isTold, role.told]).toEqual([true, '兄だった']);
    service.tell(role, false);
    expect([role.isTold, role.told]).toEqual([false, '']);
  });

  it('lets nobody but a game master write, give or hand over', () => {
    const role = roleWithBack();
    be(PeerRole.Player);
    service.write(role, { name: '犯人' });
    service.keep(role, NOTHING_KEPT);
    service.assign(role, 'mina');
    service.deal(role);

    expect([role.name, role.seat, role.isDealt, role.kept?.back]).toEqual(['探偵', '', false, '兄だった']);
    expect(service.create('犯人')).toBeNull();
    expect(service.keptOf(role)).toBeNull();
  });
});
