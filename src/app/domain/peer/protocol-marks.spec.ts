import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { markProtocols, playsZones, runsProtocol } from '@axe/domain/peer/protocol-marks';

describe('markProtocols', () => {
  it('says every protocol this version runs on the cursor, the zones and the ground at their second version', () => {
    const cursor = new PeerCursor('peer-cursor-a');
    cursor.initialize();

    markProtocols(cursor);

    expect([cursor.zoneProtocol, cursor.groundProtocol, cursor.turnProtocol, cursor.handProtocol]).toEqual([
      '2',
      '2',
      '1',
      '1',
    ]);
    expect(cursor.floorPictureProtocol).toBe('1');
    expect(cursor.playLimitsProtocol).toBe('1');
    expect(cursor.doorLockProtocol).toBe('1');
    expect(cursor.adventureProtocol).toBe('2');
    expect(cursor.partTurnProtocol).toBe('1');
    expect(cursor.safetyProtocol).toBe('1');
    expect(cursor.handoutProtocol).toBe('1');
  });

  it('writes nothing to a mark already said', () => {
    const cursor = new PeerCursor('peer-cursor-a');
    cursor.initialize();
    markProtocols(cursor);
    const before = cursor.toContext().majorVersion;

    markProtocols(cursor);

    expect(cursor.toContext().majorVersion).toBe(before);
  });
});

describe('the versions a seat may play zones by', () => {
  it('takes every one of them for playing zones, and only its own for keeping them the way this one does', () => {
    const cursor = new PeerCursor('peer-cursor-a');
    cursor.initialize();
    const read = (mark: string) => {
      cursor.zoneProtocol = mark;
      return [playsZones(cursor), runsProtocol(cursor, 'zoneProtocol')];
    };

    expect(read('')).toEqual([false, false]);
    expect(read('1')).toEqual([true, false]);
    expect(read('2')).toEqual([true, true]);
  });
});
