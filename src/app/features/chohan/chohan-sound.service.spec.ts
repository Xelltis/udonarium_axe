import { TestBed } from '@angular/core/testing';
import { ChohanService } from '@axe/application/chohan/chohan.service';
import { VolumeType } from '@axe/core/storage/audio-output';
import { ObjectStore } from '@axe/core/sync/object-store';
import { CHOHAN_TABLE_IDENTIFIER, ChohanTable } from '@axe/domain/chohan/chohan-table';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ChohanSoundService } from '@axe/features/chohan/chohan-sound.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChohanSoundService', () => {
  let sounds: ChohanSoundService;
  let played: [string, VolumeType][];
  let table: ChohanTable;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.peerId = 'me-peer';
    PeerCursor.myCursor.role = PeerRole.Player;
    table = new ChohanTable(CHOHAN_TABLE_IDENTIFIER);
    table.initialize();
    sounds = TestBed.inject(ChohanSoundService);
    played = [];
    vi.spyOn(sounds, 'play').mockImplementation((preset, channel) => void played.push([preset.id, channel]));
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
  });

  it('sounds the cup, the dice and the chips as handling, and the stamp as an effect', () => {
    sounds.cue({ kind: 'slam', key: 'r1' });
    sounds.cue({ kind: 'stamp', key: 'r1', stamp: 'struck' });

    expect(played).toEqual([
      ['minigame-slam', VolumeType.HANDLING],
      ['minigame-stamp-struck', VolumeType.EFFECT],
    ]);
  });

  it('sounds a moment once though the panel and the table both tell it', () => {
    sounds.cue({ kind: 'slam', key: 'r1' });
    sounds.cue({ kind: 'slam', key: 'r1' });
    sounds.cue({ kind: 'slam', key: 'r2' });

    expect(played.map(([id]) => id)).toEqual(['minigame-slam', 'minigame-slam']);
  });

  it('sounds each bet slid on, told apart by the bet', () => {
    sounds.cue({ kind: 'slide', key: 'r1|a' });
    sounds.cue({ kind: 'slide', key: 'r1|b' });

    expect(played.map(([id]) => id)).toEqual(['minigame-slide', 'minigame-slide']);
  });

  it('calls this seat’s bet won or lost as the bets settle', () => {
    const chohan = TestBed.inject(ChohanService);
    table.open('r1', 'dealer-peer', 1);
    chohan.bet('han', 100, { kind: 'points' });
    table.show([1, 4], 2);
    sounds.cue({ kind: 'settle', key: 'r1' });

    table.open('r2', 'dealer-peer', 3);
    chohan.bet('han', 100, { kind: 'points' });
    table.show([2, 4], 4);
    sounds.cue({ kind: 'settle', key: 'r2' });

    expect(played.map(([id]) => id)).toEqual(['minigame-settle', 'minigame-won', 'minigame-settle', 'minigame-lost']);
  });

  it('calls nothing more for a seat that did not bet', () => {
    table.open('r1', 'dealer-peer', 1);
    table.show([1, 4], 2);
    sounds.cue({ kind: 'settle', key: 'r1' });

    expect(played.map(([id]) => id)).toEqual(['minigame-settle']);
  });
});
