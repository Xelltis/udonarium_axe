import { TestBed } from '@angular/core/testing';
import { HandheldDeskService } from '@axe/application/handheld/handheld-desk.service';
import { handheldHello$ } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { GameCharacter } from '@axe/domain/character/game-character';
import { parseHandheldLink } from '@axe/domain/handheld/handheld-link';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('HandheldDeskService', () => {
  let desk: HandheldDeskService;

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEYS.handheldCodes);
    vi.spyOn(Network, 'peerContext', 'get').mockReturnValue({
      isRoom: true,
      roomId: 'abc',
      roomName: '金曜の卓',
      password: '',
    } as IPeerContext);
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor().userId = 'me';
    desk = TestBed.inject(HandheldDeskService);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(STORAGE_KEYS.handheldCodes);
  });

  const codeOf = (link: string) => parseHandheldLink(new URL(link).hash)!.code;
  const hello = (code: string, pass: string, from: string, userId = 'me') =>
    handheldHello$.emit({ code, pass, userId, from });

  it('lets one phone in by a code, and holds it for the second screen of the reader', () => {
    const code = codeOf(desk.linkForScreen());
    expect(desk.isInHand()).toBe(false);
    hello(code, 'mine', 'phone');
    expect(desk.isInHand()).toBe(true);
    expect(desk.keepsQuiet()).toBe(true);
    TestBed.tick();
    expect(PeerCursor.myCursor.handheld).toBe('phone');
    expect(PeerCursor.holderOf('phone')).toBe(PeerCursor.myCursor);
    expect(PeerCursor.holderOf('nobody')).toBeNull();

    hello(code, 'another', 'thief');
    desk.showHere(true);
    expect(desk.keepsQuiet()).toBe(false);
    expect(desk.isShownDespite()).toBe(true);
  });

  it('takes a phone back that lost touch, and says so of one it turns away', () => {
    const said: unknown[] = [];
    vi.spyOn(Network.instance, 'send').mockImplementation((message, sendTo) => {
      const { eventName, data } = message as { eventName: string; data: unknown };
      if (eventName === 'HANDHELD_ANSWER') said.push([sendTo, data]);
    });
    const code = codeOf(desk.linkForScreen());
    hello(code, 'mine', 'phone');
    hello(code, 'another', 'thief');
    hello(code, 'mine', 'phone come back');
    expect(said).toEqual([
      ['phone', { isLetIn: true, reason: '' }],
      ['thief', { isLetIn: false, reason: 'used' }],
      ['phone come back', { isLetIn: true, reason: '' }],
    ]);
  });

  it('gives the pieces of a seat to whoever comes in by it, and to nobody after', () => {
    const piece = GameCharacter.create('三島', 1, '');
    const code = codeOf(desk.linkForSeat('あかり', [piece.identifier]));
    hello(code, 'hers', 'phone', 'akari');
    expect(piece.owner).toBe('akari');
    expect(desk.dealt()).toMatchObject([{ name: 'あかり', isTaken: true, isHere: true }]);
    expect(desk.isInHand()).toBe(false);
    hello(code, 'another', 'thief', 'thief');
    expect(piece.owner).toBe('akari');
    hello(code, 'hers', 'phone again', 'akari on another day');
    expect(piece.owner).toBe('akari on another day');
  });

  it('still knows its phones once the page was loaded again', () => {
    const code = codeOf(desk.linkForScreen());
    hello(code, 'mine', 'phone');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    const later = TestBed.inject(HandheldDeskService);
    expect(later.isInHand()).toBe(false);
    hello(code, 'mine', 'phone');
    expect(later.isInHand()).toBe(true);
    later.putDown();
    expect(later.isInHand()).toBe(false);
    hello(code, 'mine', 'phone');
    expect(later.isInHand()).toBe(false);
  });
});
