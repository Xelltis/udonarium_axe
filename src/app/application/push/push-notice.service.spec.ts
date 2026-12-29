import { TestBed } from '@angular/core/testing';
import { PushNoticeService } from '@axe/application/push/push-notice.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { AwayNoticePreferenceService } from '@axe/application/ui/away-notice-preference.service';
import { OfflineAppService } from '@axe/application/ui/offline-app.service';
import { Network } from '@axe/core/network/network';
import type { IPeerContext } from '@axe/core/network/peer-context';
import type { PushRequest } from '@axe/core/network/server/server-protocol';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const KEYS = [STORAGE_KEYS.pushRooms, STORAGE_KEYS.pushManner, STORAGE_KEYS.awayNotice];

describe('PushNoticeService', () => {
  let asked: Omit<PushRequest, 'type'>[];
  let left: Map<string, string>;
  let key: string | null;
  let permission: NotificationPermission;
  let subscription: { endpoint: string; unsubscribe: ReturnType<typeof vi.fn> } | null;
  let listeners: Map<string, (event: unknown) => void>;

  beforeEach(() => {
    KEYS.forEach((one) => localStorage.removeItem(one));
    asked = [];
    left = new Map();
    key = 'AQID';
    permission = 'granted';
    subscription = null;
    listeners = new Map();
    const pushManager = {
      getSubscription: async () => subscription,
      subscribe: async ({ applicationServerKey }: { applicationServerKey: Uint8Array }) =>
        (subscription = {
          endpoint: 'https://push.example/1',
          options: { applicationServerKey: applicationServerKey.buffer },
          toJSON: () => ({ endpoint: 'https://push.example/1', keys: { p256dh: 'p', auth: 'a' } }),
          unsubscribe: vi.fn(async () => {
            subscription = null;
            return true;
          }),
        } as never),
    };
    vi.stubGlobal('PushManager', class {});
    vi.stubGlobal('Notification', { permission: 'default', requestPermission: async () => permission });
    vi.stubGlobal('caches', {
      open: async () => ({
        match: async (at: URL) => (left.has(`${at}`) ? new Response(left.get(`${at}`)) : undefined),
        put: async (at: URL, answer: Response) => left.set(`${at}`, await answer.text()),
        delete: async (at: URL) => left.delete(`${at}`),
      }),
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: async () => ({ pushManager }),
        addEventListener: (type: string, hear: (event: unknown) => void) => listeners.set(type, hear),
        removeEventListener: () => {},
      },
    });
    vi.spyOn(Network, 'pushKey', 'get').mockImplementation(() => key);
    vi.spyOn(Network, 'roomKey', 'get').mockReturnValue('room-key');
    vi.spyOn(Network, 'peerContext', 'get').mockReturnValue({
      isRoom: true,
      roomId: 'abc',
      roomName: '霧の館',
      password: '',
    } as IPeerContext);
    vi.spyOn(Network, 'askPush').mockImplementation((request) => asked.push(request));
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
  });
  afterEach(() => {
    KEYS.forEach((one) => localStorage.removeItem(one));
    Reflect.deleteProperty(navigator, 'serviceWorker');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const settled = async (count: number) => {
    TestBed.tick();
    await vi.waitFor(() => expect(asked).toHaveLength(count));
  };
  const wordsOf = (room: string) =>
    JSON.parse(left.get([...left.keys()].find((at) => at.endsWith(`push/${room}.json`)) ?? '') ?? 'null');

  it('has the room tell this browser once it is turned on, and anew as what to be told of changes', async () => {
    const push = TestBed.inject(PushNoticeService);
    expect(push.state()).toBe('off');
    await push.turnOn();
    expect(push.state()).toBe('on');
    await settled(1);
    expect(asked[0]).toMatchObject({
      endpoint: 'https://push.example/1',
      keys: { p256dh: 'p', auth: 'a' },
      wishes: { kinds: ['turn', 'whisper', 'called', 'asked'], quietFrom: 23, quietTo: 7, words: false },
    });
    expect(wordsOf('room-key').link).toContain('k=room-key');

    TestBed.inject(AwayNoticePreferenceService).setKind('asked', false);
    push.setManner({ quietFrom: 0, quietTo: 0 });
    await settled(2);
    expect(asked[1].wishes).toMatchObject({ kinds: ['turn', 'whisper', 'called'], quietFrom: 0, quietTo: 0 });
  });

  it('is told no more once it is turned off, and the browser lets its address go with the last room', async () => {
    const push = TestBed.inject(PushNoticeService);
    await push.turnOn();
    await settled(1);
    const { unsubscribe } = subscription!;
    await push.turnOff();
    expect(asked.at(-1)).toEqual({ endpoint: 'https://push.example/1', keys: null });
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(push.state()).toBe('off');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.pushRooms)!)).toEqual([]);
  });

  it('asks for nothing again in a room the reader stopped by a notice', async () => {
    localStorage.setItem(STORAGE_KEYS.pushRooms, '["room-key"]');
    vi.stubGlobal('Notification', { permission: 'granted', requestPermission: async () => permission });
    left.set(`${new URL('push/room-key.json', document.baseURI)}`, '{"isStopped":true}');
    const push = TestBed.inject(PushNoticeService);
    TestBed.tick();
    await vi.waitFor(() => expect(push.state()).toBe('off'));
    expect(asked).toEqual([]);
    await push.turnOn();
    await settled(1);
  });

  it('is not offered where the server tells nobody, and says so where the browser cannot or may not', async () => {
    const push = TestBed.inject(PushNoticeService);
    permission = 'denied';
    await push.turnOn();
    expect([push.state(), asked]).toEqual(['denied', []]);
    key = null;
    TestBed.inject(ObjectChangeService).networkVersion.update((version: number) => version + 1);
    expect(push.state()).toBe('absent');
  });

  it('tells the worker whether this page is in the room it asks about', () => {
    TestBed.inject(PushNoticeService);
    const answered: unknown[] = [];
    const ask = (data: unknown) =>
      listeners.get('message')!({ data, ports: [{ postMessage: (answer: unknown) => answered.push(answer) }] });
    ask({ type: 'axe:isIn', room: 'room-key' });
    ask({ type: 'axe:isIn', room: 'another' });
    ask({ type: 'something else' });
    expect(answered).toEqual([true, false]);
  });

  it('is told no more of any room once all are turned off, in a room or out of one', async () => {
    localStorage.setItem(STORAGE_KEYS.pushRooms, '["another-room"]');
    const push = TestBed.inject(PushNoticeService);
    await push.turnOn();
    await settled(1);
    const { unsubscribe } = subscription!;
    key = null;
    TestBed.inject(ObjectChangeService).networkVersion.update((version: number) => version + 1);
    await push.turnOffAll();
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.pushRooms)!)).toEqual([]);
    expect(subscription).toBeNull();
  });

  it('waits for the worker a page just opened has none of yet, and then tells once what holds by then', async () => {
    const { getRegistration } = navigator.serviceWorker;
    const registration = await getRegistration.call(navigator.serviceWorker);
    let arrive!: (worker: unknown) => void;
    Object.assign(navigator.serviceWorker, {
      getRegistration: async () => undefined,
      ready: new Promise((resolve) => (arrive = resolve)),
    });
    const push = TestBed.inject(PushNoticeService);
    await push.turnOn();
    TestBed.tick();
    push.setManner({ quietFrom: 1 });
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(asked).toEqual([]);

    arrive(registration);
    await settled(1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(asked.map(({ wishes }) => wishes?.quietFrom)).toEqual([1]);
  });

  it('is not offered on a site that has its files held nowhere, where no worker hears of anything', async () => {
    const push = TestBed.inject(PushNoticeService);
    expect(push.state()).toBe('off');
    await TestBed.inject(OfflineAppService).follow(false);
    expect(push.state()).toBe('absent');
  });
});
