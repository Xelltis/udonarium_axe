import { TestBed } from '@angular/core/testing';
import { AwayDigestStateService } from '@axe/application/away/away-digest-state.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { Network } from '@axe/core/network/network';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { AwayDigestEventHandlerService } from '@axe/features/away-digest/away-digest-event-handler.service';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const HOUR = 60 * 60 * 1000;

describe('AwayDigestEventHandlerService', () => {
  let tab: ChatTab;
  let peerIds: string[];
  let isShown: boolean;
  const digest = () => TestBed.inject(AwayDigestStateService).digest();
  const marks = () => JSON.parse(localStorage.getItem(STORAGE_KEYS.awayMarks) ?? '{}') as Record<string, object>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1000 * HOUR);
    localStorage.removeItem(STORAGE_KEYS.awayMarks);
    peerIds = ['other'];
    isShown = true;
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    beMyself('me');
    PeerCursor.createMyCursor();
    vi.spyOn(Network, 'peerContext', 'get').mockReturnValue({
      isRoom: true,
      roomId: 'abc',
      roomName: '霧の館',
      userId: 'me',
    } as IPeerContext);
    vi.spyOn(Network, 'isOpen', 'get').mockReturnValue(true);
    vi.spyOn(Network.instance, 'peerIds', 'get').mockImplementation(() => peerIds);
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => (isShown ? 'visible' : 'hidden'));
    tab = new ChatTab();
    tab.name = 'メイン';
    tab.initialize();
  });
  afterEach(() => {
    localStorage.removeItem(STORAGE_KEYS.awayMarks);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const say = (from: string, more: object = {}) =>
    tab.addMessage({ from, name: from, text: 'やあ', timestamp: Date.now(), tag: '', to: '', ...more })!;
  const show = (shown: boolean) => {
    isShown = shown;
    document.dispatchEvent(new Event('visibilitychange'));
  };

  it('takes down where the table stands the first time, and tells of nothing', () => {
    say('someone');
    TestBed.inject(AwayDigestEventHandlerService);
    vi.advanceTimersByTime(5000);
    expect(digest()).toBeNull();
    expect(Object.keys(marks())).toEqual(['abc 霧の館']);
  });

  it('waits until what was said meanwhile is in, and tells of it once somebody comes back after a while', () => {
    localStorage.setItem(
      STORAGE_KEYS.awayMarks,
      JSON.stringify({ 'abc 霧の館': { at: Date.now() - 3 * HOUR, round: 0, turn: '' } })
    );
    peerIds = [];
    TestBed.inject(AwayDigestEventHandlerService);
    vi.advanceTimersByTime(10_000);
    expect(digest()).toBeNull();
    peerIds = ['other'];
    vi.setSystemTime(Date.now() - HOUR);
    const first = say('someone');
    vi.setSystemTime(Date.now() + 1000);
    say('someone', { to: 'me' });
    say('me');
    vi.setSystemTime(Date.now() + HOUR);
    vi.advanceTimersByTime(5000);
    expect(digest()).toMatchObject({ lines: 2, whispers: 1, rolls: 0, turn: null, firstLine: first.identifier });
  });

  it('tells of it as well where the page was only left behind another, and not after a short while', () => {
    TestBed.inject(AwayDigestEventHandlerService);
    vi.advanceTimersByTime(5000);
    show(false);
    vi.advanceTimersByTime(10 * 60_000);
    say('someone');
    show(true);
    expect(digest()).toBeNull();
    show(false);
    vi.advanceTimersByTime(HOUR);
    say('someone');
    show(true);
    expect(digest()).toMatchObject({ lines: 1 });
  });

  it('puts what it told away as the reader goes into another room', () => {
    TestBed.inject(AwayDigestEventHandlerService);
    vi.advanceTimersByTime(5000);
    show(false);
    vi.advanceTimersByTime(HOUR);
    say('someone');
    show(true);
    expect(digest()).not.toBeNull();
    vi.spyOn(Network, 'peerContext', 'get').mockReturnValue({ isRoom: true, roomId: 'xyz', roomName: '別' } as never);
    TestBed.inject(ObjectChangeService)['_networkOpen$'].emit({ peerId: 'me' } as never);
    expect(digest()).toBeNull();
  });
});
