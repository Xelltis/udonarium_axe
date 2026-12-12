import { TestBed } from '@angular/core/testing';
import { SicboService } from '@axe/application/sicbo/sicbo.service';
import { VolumeType } from '@axe/core/storage/audio-output';
import { ObjectStore } from '@axe/core/sync/object-store';
import { POINTS_STAKE } from '@axe/domain/minigame/minigame-stake';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { SICBO_TABLE_IDENTIFIER, SicboTable } from '@axe/domain/sicbo/sicbo-table';
import { SicboSoundService } from '@axe/features/sicbo/sicbo-sound.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SicboSoundService', () => {
  let sounds: SicboSoundService;
  let played: [string, VolumeType][];
  let table: SicboTable;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.peerId = 'me-peer';
    PeerCursor.myCursor.role = PeerRole.Player;
    table = new SicboTable(SICBO_TABLE_IDENTIFIER);
    table.initialize();
    sounds = TestBed.inject(SicboSoundService);
    played = [];
    vi.spyOn(sounds, 'play').mockImplementation((preset, channel) => void played.push([preset.id, channel]));
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
    localStorage.clear();
  });

  it('sounds the three dice, the dish and the chips as handling, and the stamp, the light and a triple as effects', () => {
    sounds.cue({ kind: 'toss', key: 'r1' });
    sounds.cue({ kind: 'slam', key: 'r1' });
    sounds.cue({ kind: 'stamp', key: 'r1', stamp: 'light' });
    sounds.cue({ kind: 'glow', key: 'r1' });
    sounds.cue({ kind: 'triple', key: 'r1' });

    expect(played).toEqual([
      ['minigame-toss-3', VolumeType.HANDLING],
      ['minigame-slam', VolumeType.HANDLING],
      ['minigame-stamp-light', VolumeType.EFFECT],
      ['sicbo-glow', VolumeType.EFFECT],
      ['sicbo-triple', VolumeType.EFFECT],
    ]);
  });

  it('sounds a moment once though the panel and the table both tell it', () => {
    sounds.cue({ kind: 'slam', key: 'r1' });
    sounds.cue({ kind: 'slam', key: 'r1' });
    sounds.cue({ kind: 'slam', key: 'r2' });

    expect(played.map(([id]) => id)).toEqual(['minigame-slam', 'minigame-slam']);
  });

  it('calls this seat’s bet won or lost as the bets settle', () => {
    const sicbo = TestBed.inject(SicboService);
    table.open('r1', 'dealer-peer', 1);
    sicbo.bet([{ spot: 'big', amount: 100 }], POINTS_STAKE);
    table.show([4, 5, 6], 2);
    sounds.cue({ kind: 'settle', key: 'r1' });

    table.open('r2', 'dealer-peer', 3);
    sicbo.bet([{ spot: 'big', amount: 100 }], POINTS_STAKE);
    table.show([1, 2, 3], 4);
    sounds.cue({ kind: 'settle', key: 'r2' });

    expect(played.map(([id]) => id)).toEqual(['minigame-settle', 'minigame-won', 'minigame-settle', 'minigame-lost']);
  });
});
