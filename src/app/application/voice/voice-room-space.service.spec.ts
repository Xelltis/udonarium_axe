import { TestBed } from '@angular/core/testing';
import { VoiceRoomSpaceService } from '@axe/application/voice/voice-room-space.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

describe('VoiceRoomSpaceService', () => {
  let service: VoiceRoomSpaceService;

  function beSeated(role: PeerRole): void {
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = role;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(VoiceRoomSpaceService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('reads none where the room has no settings yet', () => {
    expect(ObjectStore.instance.get('Config')).toBeNull();

    expect(service.space()).toBe('none');
    expect(ObjectStore.instance.get('Config')).toBeNull();
  });

  it('follows the space as the room’s settings change, here or by another seat', async () => {
    Config.instance.voiceRoomSpace = 'cave';
    await settle();
    expect(service.space()).toBe('cave');

    Config.instance.voiceRoomSpace = 'none';
    await settle();
    expect(service.space()).toBe('none');
  });

  it('writes the space the game master chooses on the room’s settings', async () => {
    beSeated(PeerRole.GameMaster);

    service.choose('chapel');
    await settle();

    expect(Config.instance.voiceRoomSpace).toBe('chapel');
    expect(service.space()).toBe('chapel');
  });

  it('lets no one but the game master choose', () => {
    for (const role of [PeerRole.Player, PeerRole.Guest]) {
      beSeated(role);

      expect(service.mayChoose()).toBe(false);
      service.choose('hall');

      expect(Config.instance.voiceRoomSpace).toBe('none');
    }
  });
});
