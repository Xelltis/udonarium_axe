import { TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { handheldAnswer$ } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { clearIdentity } from '@axe/core/storage/identity-storage';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { HandheldJoinService } from '@axe/features/handheld/handheld-join.service';
import { HeldChangesService } from '@axe/features/handheld/held-changes.service';
import { RoomJoinService } from '@axe/features/lobby/room-join.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const SEAT = 'seat-peer';

describe('HandheldJoinService', () => {
  let asked: string[];
  let peerIds: string[];
  let settled: number;
  const findRoom = vi.fn(async () => null);

  beforeEach(() => {
    vi.useFakeTimers();
    asked = [];
    peerIds = [SEAT];
    settled = 0;
    findRoom.mockClear();
    location.hash = '#hand?r=abc&n=room&f=user&c=code';
    vi.spyOn(Network, 'isOpen', 'get').mockReturnValue(true);
    vi.spyOn(Network, 'peerContext', 'get').mockReturnValue({
      isRoom: true,
      roomId: 'abc',
      userId: 'phone',
    } as IPeerContext);
    vi.spyOn(Network.instance, 'peerIds', 'get').mockImplementation(() => peerIds);
    vi.spyOn(Network.instance, 'openStandby').mockImplementation(() => {});
    vi.spyOn(Network.instance, 'send').mockImplementation((message, sendTo) => {
      if ((message as { eventName: string }).eventName === 'HANDHELD_HELLO') asked.push(`${sendTo}`);
    });
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: RoomJoinService, useValue: { findRoom, join: vi.fn() } }],
    });
    vi.spyOn(TestBed.inject(HeldChangesService), 'settle').mockImplementation(() => settled++);
    PeerCursor.createMyCursor(false).userId = 'user';
    const seat = new PeerCursor('seat-cursor');
    Object.assign(seat, { userId: 'user', peerId: SEAT, name: 'あかり' });
    seat.initialize();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    location.hash = '';
    clearIdentity();
    localStorage.removeItem(STORAGE_KEYS.handheldPass);
  });

  const answer = (isLetIn: boolean, reason = '', from = SEAT) => handheldAnswer$.emit({ isLetIn, reason, from });

  it('asks the seat whose code it read until it answers, then goes under its name', () => {
    const join = TestBed.inject(HandheldJoinService);
    expect([asked, join.state().at]).toEqual([[SEAT], 'asking']);
    vi.advanceTimersByTime(2600);
    expect(asked).toHaveLength(2);
    answer(true, '', 'somebody-else');
    expect(join.isIn()).toBe(false);
    answer(true);
    expect([join.isIn(), join.isInTouch(), PeerCursor.myCursor.name]).toEqual([true, true, 'あかり']);
    vi.advanceTimersByTime(10_000);
    expect([asked.length, settled]).toEqual([2, 1]);
  });

  it('is out of touch at once where the phone has no line, and asks again once it has', () => {
    const join = TestBed.inject(HandheldJoinService);
    answer(true);
    vi.advanceTimersByTime(3000);
    window.dispatchEvent(new Event('offline'));
    expect([join.isIn(), join.isInTouch()]).toEqual([true, false]);
    vi.advanceTimersByTime(30_000);
    answer(true);
    expect([asked.length, join.isInTouch(), settled]).toEqual([1, false, 1]);
    window.dispatchEvent(new Event('online'));
    expect(asked).toHaveLength(2);
    answer(true);
    vi.advanceTimersByTime(3000);
    expect([join.isInTouch(), settled]).toEqual([true, 2]);
  });

  it('is out of touch while the seat is gone, though the phone is in the room', () => {
    const join = TestBed.inject(HandheldJoinService);
    answer(true);
    peerIds = [];
    TestBed.inject(ObjectChangeService)['_peerDisconnect$'].emit({ peerId: SEAT } as never);
    expect([join.isIn(), join.isInTouch()]).toEqual([true, false]);
    vi.advanceTimersByTime(3000);
    expect(settled).toBe(0);
  });

  it('comes into the room anew where nobody of it is reached for a while, and leaves a line alone that mends', () => {
    const openStandby = vi.spyOn(Network.instance, 'openStandby');
    TestBed.inject(HandheldJoinService);
    answer(true);
    const lose = () => {
      peerIds = [];
      TestBed.inject(ObjectChangeService)['_peerDisconnect$'].emit({ peerId: SEAT } as never);
    };
    lose();
    vi.advanceTimersByTime(500);
    peerIds = [SEAT];
    answer(true);
    vi.advanceTimersByTime(5000);
    expect(openStandby).not.toHaveBeenCalled();
    lose();
    vi.advanceTimersByTime(1100);
    expect(openStandby).toHaveBeenCalledExactlyOnceWith('phone');
  });

  it('says why it is turned away, and tries no more', () => {
    const join = TestBed.inject(HandheldJoinService);
    answer(false, 'used');
    expect(join.state()).toEqual({ at: 'away', why: 'used' });
    vi.advanceTimersByTime(60_000);
    window.dispatchEvent(new Event('online'));
    expect([asked.length, findRoom.mock.calls.length]).toEqual([1, 0]);
  });

  it('comes into a room of a room server by its code, and says what the server says of a code it does not take', async () => {
    vi.spyOn(Network, 'peerContext', 'get').mockReturnValue({ isRoom: false, userId: 'phone' } as IPeerContext);
    location.hash = '#hand?r=abc&n=room&k=key-1&f=user&c=code';
    const setHandheld = vi.spyOn(Network, 'setHandheld').mockImplementation(() => {});
    const room = { roomKey: 'key-1' };
    const rooms = { findRoom, findServerRoom: vi.fn(async () => room), joinServerRoom: vi.fn(async () => true) };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: RoomJoinService, useValue: rooms }],
    });
    const join = TestBed.inject(HandheldJoinService);
    await vi.waitFor(() => expect(rooms.joinServerRoom).toHaveBeenCalledWith(room, ''));
    expect(rooms.findServerRoom).toHaveBeenCalledWith('key-1', 'abc', 'room');
    expect(setHandheld).toHaveBeenCalledWith({ code: 'code', pass: expect.any(String) }, 'user');
    const fail = (errorType: string) =>
      TestBed.inject(ObjectChangeService)['_networkError$'].emit({ peerId: '', errorType } as never);
    fail('room-full');
    expect(join.state().at).toBe('joining');
    fail('handheld-used');
    expect(join.state()).toEqual({ at: 'away', why: 'used' });
  });
});
