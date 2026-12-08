import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { Network } from '@axe/core/network/network';
import { localDispatch } from '@axe/core/network/network-messaging';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { SERVER_FEATURE_VERSIONS } from '@axe/core/network/server/protocol-versions';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { RoomPlayerLimitsSettingsComponent } from '@axe/features/room-settings/room-player-limits-settings/room-player-limits-settings.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** The limits the part offers, by the room setting each is kept under. */
const LIMITS = ['plOwnPiecesOnly', 'boardByMaster', 'plMakesNothing'] as const;

describe('RoomPlayerLimitsSettingsComponent', () => {
  let fixture: ComponentFixture<RoomPlayerLimitsSettingsComponent>;

  function open(role: PeerRole): HTMLElement {
    TestBed.configureTestingModule({ imports: [RoomPlayerLimitsSettingsComponent], providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = role;
    if (!ObjectStore.instance.get<Config>('Config')) new Config('Config').initialize();
    fixture = TestBed.createComponent(RoomPlayerLimitsSettingsComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const config = () => ObjectStore.instance.get<Config>('Config')!;
  const box = (root: HTMLElement, key: string) =>
    root.querySelector<HTMLInputElement>(`[data-testid="room-settings-play-limit-${key}-on"]`)!;

  function press(root: HTMLElement, key: string): void {
    box(root, key).click();
    TestBed.inject(ObjectChangeService).notifyChanged('Config');
    fixture.detectChanges();
  }

  afterEach(() => {
    vi.restoreAllMocks();
    const held = ObjectStore.instance.get<Config>('Config');
    if (held) for (const key of LIMITS) held[key] = false;
    PeerCursor.myCursor = null!;
  });

  it('lets the game master turn each limit on and off again, off at first', () => {
    const root = open(PeerRole.GameMaster);

    for (const key of LIMITS) {
      expect([key, box(root, key).checked, box(root, key).disabled]).toEqual([key, false, false]);
      press(root, key);
      expect([key, config()[key], box(root, key).checked]).toEqual([key, true, true]);
      press(root, key);
      expect([key, config()[key]]).toEqual([key, false]);
    }
  });

  it('shows anyone but the game master the limits as they stand, and changes nothing', () => {
    for (const role of [PeerRole.Player, PeerRole.Guest]) {
      const root = open(role);
      config().boardByMaster = true;
      TestBed.inject(ObjectChangeService).notifyChanged('Config');
      fixture.detectChanges();

      expect(LIMITS.map((key) => [box(root, key).checked, box(root, key).disabled])).toEqual([
        [false, true],
        [true, true],
        [false, true],
      ]);
      box(root, 'plOwnPiecesOnly').click();
      expect(config().plOwnPiecesOnly).toBe(false);
      TestBed.resetTestingModule();
    }
  });

  it('is not offered, and says why, on a room server too old to keep the limits', () => {
    vi.spyOn(Network, 'transport', 'get').mockReturnValue('server');
    vi.spyOn(Network, 'serverProtocolVersion', 'get').mockReturnValue(SERVER_FEATURE_VERSIONS.playLimits - 1);
    const root = open(PeerRole.GameMaster);
    localDispatch('OPEN_NETWORK', { peerId: 'my-seat' });
    fixture.detectChanges();

    expect(LIMITS.map((key) => box(root, key).disabled)).toEqual([true, true, true]);
    expect(root.querySelector('[data-testid="room-settings-play-limits-server-behind"]')).not.toBeNull();
    box(root, 'boardByMaster').click();
    expect(config().boardByMaster).toBe(false);
  });

  it('names the others linked now on a version that keeps to none of the room’s limits', () => {
    setPeerContextProvider({
      peerContext: { userId: 'me' } as IPeerContext,
      peerContexts: [],
      peerIds: ['peer-older'],
      peerId: 'peer-me',
    });
    const root = open(PeerRole.GameMaster);
    const older = new PeerCursor('cursor-older');
    older.initialize();
    older.peerId = 'peer-older';
    older.name = 'ふるい席';
    TestBed.inject(ObjectChangeService).notifyChanged(older.identifier);
    fixture.detectChanges();

    expect(root.querySelector('[data-testid="room-settings-play-limits-older-seats"]')?.textContent).toContain(
      'ふるい席'
    );
    older.destroy();
  });
});
