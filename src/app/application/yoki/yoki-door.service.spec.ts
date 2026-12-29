import { TestBed } from '@angular/core/testing';
import { YokiAskService } from '@axe/application/yoki/yoki-ask.service';
import { YokiDoorService } from '@axe/application/yoki/yoki-door.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const YOKI = 'https://yoki.example';
const session = { id: 'S012', name: '霧の館' };

describe('YokiDoorService', () => {
  const opener = { closed: false, postMessage: vi.fn() };
  const view = document.defaultView!;
  /** Has a page stand as the one that opened this, which the stand-in for a browser would not let be set. */
  const openedBy = (value: unknown) =>
    Object.defineProperty(view, 'opener', { configurable: true, writable: true, value });

  beforeEach(() => {
    vi.useFakeTimers();
    opener.closed = false;
    opener.postMessage.mockReset();
    openedBy(opener);
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    Reflect.deleteProperty(view, 'opener');
    location.hash = '';
  });

  function open(said: Record<string, string> = { v: '1', o: YOKI, n: 'word' }): YokiDoorService {
    location.hash = `#from-yoki?${new URLSearchParams(said)}`;
    return TestBed.inject(YokiDoorService);
  }

  function post(data: unknown, from: Partial<Pick<MessageEvent, 'origin' | 'source'>> = {}): void {
    const event = new Event('message');
    view.dispatchEvent(
      Object.assign(event, { data, origin: YOKI, source: opener as unknown as MessageEventSource, ...from })
    );
  }

  const handed = (more = {}) => ({ type: 'yoki:session', v: 1, nonce: 'word', session, ...more });

  it('says it is ready once, to the page that opened it and no other, already listening', () => {
    opener.postMessage.mockImplementation(() => post(handed()));
    const door = open();
    expect(opener.postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'axe:ready', v: 1, nonce: 'word' }, YOKI);
    expect(door.state()).toMatchObject({ at: 'handed', session: { id: 'S012' }, origin: YOKI });
  });

  it('lets by whatever comes from elsewhere, or does not know the word', () => {
    const door = open();
    post(handed(), { origin: 'https://else.example' });
    post(handed(), { source: window as unknown as MessageEventSource });
    post(handed({ nonce: 'another' }));
    post(handed({ type: 'something' }));
    post(null);
    expect(door.state()).toEqual({ at: 'waiting' });
    expect(view.opener).toBe(opener);
  });

  it('cuts the way back and clears the address once the session is here, and takes no second one', () => {
    const door = open();
    post(handed());
    expect(view.opener).toBeNull();
    expect(location.hash).toBe('');
    post(handed({ session: { id: 'S013', name: 'another' } }));
    expect(door.state()).toMatchObject({ session: { id: 'S012' } });
  });

  it('tells why none came', () => {
    const problemAfter = (act: () => void): unknown => {
      act();
      const state = TestBed.inject(YokiDoorService).state();
      return state.at === 'failed' ? state.problem : state.at;
    };
    expect(problemAfter(() => (open(), vi.advanceTimersByTime(59_000)))).toBe('waiting');
    expect(problemAfter(() => vi.advanceTimersByTime(2000))).toBe('silent');
  });

  it.each([
    ['closed', () => (openedBy(null), open())],
    ['closed', () => (open(), (opener.closed = true), vi.advanceTimersByTime(1000))],
    ['unusable', () => open({ v: '1', o: 'http://yoki.example', n: 'word' })],
    ['newer', () => open({ v: '2', o: YOKI, n: 'word' })],
    ['newer', () => (open(), post(handed({ v: 2 })))],
    ['unread', () => (open(), post(handed({ session: null })))],
  ] as const)('says that it is %s', (problem, act) => {
    act();
    expect(TestBed.inject(YokiDoorService).state()).toEqual({ at: 'failed', problem });
  });

  it('stands on the screen only on a page opened so', () => {
    expect(TestBed.inject(YokiAskService).standing()).toBe(false);
  });
});
