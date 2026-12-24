import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ProtocolMarksService } from '@axe/application/sync/protocol-marks.service';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ProtocolMarksService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.inject(ProtocolMarksService);
  });

  it('marks the zone, ground and turn protocols on this seat’s cursor the moment it is here', () => {
    TestBed.tick();
    PeerCursor.createMyCursor();

    TestBed.tick();

    const mine = PeerCursor.myCursor!;
    expect([mine.zoneProtocol, mine.groundProtocol, mine.turnProtocol]).toEqual(['2', '1', '1']);
  });

  it('leaves the cursors of the other seats as their versions said', () => {
    const other = new PeerCursor('other-cursor');
    other.initialize();
    other.peerId = 'peer-b';
    PeerCursor.createMyCursor();

    TestBed.tick();

    expect([other.zoneProtocol, other.groundProtocol, other.turnProtocol]).toEqual(['', '', '']);
  });

  describe('seatsWithout', () => {
    function seat(identifier: string, peerId: string, said: boolean): PeerCursor {
      const cursor = new PeerCursor(identifier);
      cursor.initialize();
      cursor.peerId = peerId;
      if (said) cursor.floorPictureProtocol = '1';
      return cursor;
    }

    beforeEach(() => {
      setPeerContextProvider({
        peerContext: { userId: 'me' } as IPeerContext,
        peerContexts: [],
        peerIds: ['peer-older', 'peer-newer'],
        peerId: 'peer-me',
      });
      PeerCursor.createMyCursor();
    });

    it('counts the others linked now whose cursor does not say the mark, and follows one saying it', () => {
      const marks = TestBed.inject(ProtocolMarksService);
      const older = seat('cursor-older', 'peer-older', false);
      seat('cursor-newer', 'peer-newer', true);
      seat('cursor-gone', 'peer-gone', false);
      const count = TestBed.runInInjectionContext(() =>
        computed(() => marks.seatsWithout('floorPictureProtocol').length)
      );

      expect(count()).toBe(1);

      older.floorPictureProtocol = '1';
      TestBed.inject(ObjectChangeService).notifyChanged(older.identifier);

      expect(count()).toBe(0);
    });

    it('counts a seat saying an older version of a protocol than this one runs', () => {
      seat('cursor-older', 'peer-older', false).zoneProtocol = '1';
      seat('cursor-newer', 'peer-newer', false).zoneProtocol = '2';

      const without = TestBed.inject(ProtocolMarksService).seatsWithout('zoneProtocol');

      expect(without.map((cursor) => cursor.identifier)).toEqual(['cursor-older']);
    });

    it('never counts this seat, whatever its cursor says', () => {
      PeerCursor.myCursor!.floorPictureProtocol = '';

      expect(TestBed.inject(ProtocolMarksService).seatsWithout('floorPictureProtocol')).toEqual([]);
    });
  });
});
