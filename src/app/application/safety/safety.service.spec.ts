import { TestBed } from '@angular/core/testing';
import { PersonalVolumeService } from '@axe/application/media/personal-volume.service';
import { SafetyService, SIGNAL_REST_MS } from '@axe/application/safety/safety.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { Network } from '@axe/core/network/network';
import { localDispatch } from '@axe/core/network/network-messaging';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { SafetyLine } from '@axe/domain/safety/safety-line';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SafetyService', () => {
  let service: SafetyService;
  let hush: ReturnType<typeof vi.spyOn>;
  let roles: Record<string, PeerRole>;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    beMyself('me');
    PeerCursor.createMyCursor();
    be(PeerRole.Player);
    PeerCursor.myCursor.userId = 'user-of-mine';
    PeerCursor.myCursor.name = 'アキラ';
    roles = { 'gm-peer': PeerRole.GameMaster, 'player-peer': PeerRole.Player, 'guest-peer': PeerRole.Guest };
    vi.spyOn(PeerCursor, 'linkedCursors').mockImplementation(() => Object.keys(roles).map(cursorOf));
    vi.spyOn(PeerCursor, 'findByPeerId').mockImplementation((peerId) => (roles[peerId] ? cursorOf(peerId) : null));
    hush = vi.spyOn(TestBed.inject(PersonalVolumeService), 'hush').mockImplementation(() => {});
    service = TestBed.inject(SafetyService);
    Config.instance.safetySignal = true;
  });

  afterEach(() => {
    Config.instance.safetySignal = false;
    for (const line of ObjectStore.instance.getObjects(SafetyLine)) line.destroy();
    for (const cursor of ObjectStore.instance.getObjects<PeerCursor>(PeerCursor)) cursor.destroy();
    PeerCursor.myCursor = null!;
    vi.restoreAllMocks();
  });

  function be(role: PeerRole): void {
    PeerCursor.myCursor.role = role;
  }

  function cursorOf(peerId: string): PeerCursor {
    const role = roles[peerId];
    return {
      peerId,
      role,
      isGameMaster: role === PeerRole.GameMaster,
      isPlayer: role === PeerRole.Player,
    } as unknown as PeerCursor;
  }

  function heard(eventName: string, data: object, from: string): void {
    localDispatch(eventName, data, from);
  }

  it('shows a signal somebody gave without handing on who it was', () => {
    heard('SAFETY_SIGNAL', { signal: 'soften' }, 'player-peer');

    expect(service.card()).toBe('soften');
    expect(hush).not.toHaveBeenCalled();
  });

  it('sends nothing of who gives a signal, and only one within half a minute', () => {
    const sent = vi.spyOn(Network.instance, 'send').mockImplementation(() => undefined);

    expect(service.give('stop', 1000)).toBe(true);
    expect(service.give('stop', 1000 + SIGNAL_REST_MS - 1)).toBe(false);
    expect(service.give('rest', 1000 + SIGNAL_REST_MS)).toBe(true);
    const given = sent.mock.calls.map(([context]) => context as { eventName: string; data: unknown });
    expect(given.filter(({ eventName }) => eventName === 'SAFETY_SIGNAL').map(({ data }) => data)).toEqual([
      { signal: 'stop' },
      { signal: 'rest' },
    ]);
  });

  it('silences the room at a word to stop, on past the card being put away, until the game master has it go on', () => {
    heard('SAFETY_SIGNAL', { signal: 'stop' }, 'player-peer');
    service.putAway();
    expect(service.card()).toBeNull();
    expect(service.isStopped()).toBe(true);

    heard('SAFETY_RESUME', {}, 'player-peer');
    heard('SAFETY_RESUME', {}, 'guest-peer');
    expect(service.isStopped()).toBe(true);

    heard('SAFETY_RESUME', {}, 'gm-peer');
    expect(service.isStopped()).toBe(false);
    expect(hush.mock.calls).toEqual([[true], [false]]);
  });

  it('lets a player have the table go on where the room has no game master', () => {
    expect(service.mayResume()).toBe(false);
    delete roles['gm-peer'];
    heard('SAFETY_SIGNAL', { signal: 'stop' }, 'player-peer');
    heard('SAFETY_RESUME', {}, 'player-peer');

    expect(service.isStopped()).toBe(false);
  });

  it('keeps one card up, which only a word to stop takes the place of', () => {
    heard('SAFETY_SIGNAL', { signal: 'rest' }, 'player-peer');
    heard('SAFETY_SIGNAL', { signal: 'soften' }, 'player-peer');
    expect(service.card()).toBe('rest');

    heard('SAFETY_SIGNAL', { signal: 'stop' }, 'player-peer');
    expect(service.card()).toBe('stop');
  });

  it('shows nothing where the room does not use the signal, nor for a word that is none of the three', () => {
    heard('SAFETY_SIGNAL', { signal: 'explode' }, 'player-peer');
    Config.instance.safetySignal = false;
    heard('SAFETY_SIGNAL', { signal: 'stop' }, 'player-peer');

    expect(service.card()).toBeNull();
    expect(service.give('stop')).toBe(false);
  });

  it('gives a guest no button and leaves setting it up to the game master', () => {
    be(PeerRole.Guest);
    expect(service.give('stop')).toBe(false);
    be(PeerRole.Player);
    service.setOn(false);
    expect(Config.instance.safetySignal).toBe(true);
    be(PeerRole.GameMaster);
    service.setOn(false);
    expect(Config.instance.safetySignal).toBe(false);
  });

  it('writes a line without a word of who wrote it, and once', () => {
    expect(service.addLine('  虫の大群 ', 'avoid')).toBe(true);
    service.addLine('虫の大群', 'avoid');
    service.addLine('虫の大群', 'veil');

    const lines = ObjectStore.instance.getObjects(SafetyLine);
    expect(lines.map((line) => [line.words, line.treated])).toEqual([
      ['虫の大群', 'avoid'],
      ['虫の大群', 'veil'],
    ]);
    const told = JSON.stringify(lines.map((line) => line.toContext()));
    expect([told.includes('user-of-mine'), told.includes('アキラ')]).toEqual([false, false]);
    expect(service.addLine('   ', 'avoid')).toBe(false);
  });

  it('lets a player take back what they wrote just now and nothing else, and the game master any', () => {
    service.addLine('虫', 'avoid');
    const other = new SafetyLine();
    other.words = '血';
    other.initialize();
    const mine = service.lines().find((line) => line.words === '虫')!;

    expect([service.mayTakeOff(mine), service.mayTakeOff(other)]).toEqual([true, false]);
    service.takeOff(other);
    expect(ObjectStore.instance.getObjects(SafetyLine)).toHaveLength(2);
    be(PeerRole.GameMaster);
    service.takeOff(other);
    expect(ObjectStore.instance.getObjects(SafetyLine).map((line) => line.words)).toEqual(['虫']);
  });

  it('says the traffic tells nobody who gave a signal only on a room server', () => {
    const transport = vi.spyOn(Network, 'transport', 'get').mockReturnValue('skyway');
    expect(service.isUntraced()).toBe(false);
    transport.mockReturnValue('server');
    TestBed.inject(ObjectChangeService).networkVersion.update((version: number) => version + 1);
    expect(service.isUntraced()).toBe(true);
  });
});
