import { computed, DestroyRef, DOCUMENT, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { LoggerService } from '@axe/application/logging/logger.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { AwayNoticePreferenceService } from '@axe/application/ui/away-notice-preference.service';
import { OfflineAppService } from '@axe/application/ui/offline-app.service';
import { Network } from '@axe/core/network/network';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { buildInviteLink } from '@axe/domain/peer/invite-link';
import { parsePushManner, pushKindsOf, type PushManner } from '@axe/domain/push/push-wishes';

/** Where the worker that shows the notices finds their words and the way into each room (see `src/sw.js`). */
export const PUSH_CACHE = 'axe-push';
/** The notices the worker has words for: what was chosen, a turn past its end, and what stops them. */
const WORDS = ['turn', 'whisper', 'called', 'asked', 'late', 'more', 'stop'] as const;

/**
 * How it stands with being told of this room while the page is closed: the room server does not offer it (`absent`), the
 * browser cannot (`unsupported`), the reader refused the browser its leave (`denied`), or it is off or on.
 */
export type PushState = 'absent' | 'unsupported' | 'denied' | 'off' | 'on';

/**
 * Has the room server tell this browser of what concerns the reader while the page is closed, for the rooms they chose.
 * What to be told of is chosen with the notices shown while the page is open. The server is given an address made by the
 * browser and nothing else of it, and what it sends names the room, the kind and who, not the words, unless they are
 * asked for.
 */
@Injectable({ providedIn: 'root' })
export class PushNoticeService {
  private readonly document = inject(DOCUMENT);
  private readonly window = this.document.defaultView;
  private readonly preference = inject(AwayNoticePreferenceService);
  private readonly language = inject(LanguageService);
  private readonly logger = inject(LoggerService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly offlineApp = inject(OfflineAppService);
  private readonly t = inject(TRANSLATE_FN);

  private readonly rooms = signal<readonly string[]>(readRooms());
  private readonly held = signal<PushManner>(parsePushManner(readLocal(STORAGE_KEYS.pushManner)));
  private readonly permission = signal(this.window?.Notification?.permission ?? 'default');
  readonly manner = this.held.asReadonly();
  /** How many times the server was to be told, by which one overtaken by another is known. */
  private asked = 0;

  private readonly offer = computed(() => {
    this.objectChange.networkVersion();
    const key = Network.pushKey;
    const room = Network.roomKey;
    return key && room && !this.offlineApp.isBarred() ? { key, room } : null;
  });
  readonly state = computed<PushState>(() => {
    const offer = this.offer();
    if (!offer) return 'absent';
    if (!this.isAble) return 'unsupported';
    if (this.permission() === 'denied') return 'denied';
    return this.permission() === 'granted' && this.rooms().includes(offer.room) ? 'on' : 'off';
  });

  constructor() {
    // The server is told anew each time the seat is let in, as the address may have changed since, and as choices change.
    effect(() => {
      const isOn = this.state() === 'on';
      this.objectChange.networkVersion();
      this.preference.setting();
      this.held();
      this.language.currentLang();
      if (isOn) untracked(() => void this.tell().catch((reason) => this.report(reason)));
    });
    const { serviceWorker } = this.window?.navigator ?? {};
    const answer = ({ data, ports }: MessageEvent) => {
      if ((data as { type?: unknown } | null)?.type !== 'axe:isIn') return;
      ports[0]?.postMessage((data as { room?: unknown }).room === Network.roomKey);
    };
    serviceWorker?.addEventListener('message', answer);
    inject(DestroyRef).onDestroy(() => serviceWorker?.removeEventListener('message', answer));
  }

  /** Has this room tell the reader, once the browser gives its leave. */
  async turnOn(): Promise<void> {
    const offer = this.offer();
    if (!offer || !this.isAble) return;
    this.permission.set(await this.window!.Notification.requestPermission());
    if (this.permission() !== 'granted') return;
    await this.wasStopped(offer.room);
    this.keepRooms([...this.rooms().filter((room) => room !== offer.room), offer.room]);
  }

  /** Has this room tell the reader no more, and the browser let go of its address once no room is left. */
  async turnOff(): Promise<void> {
    const offer = this.offer();
    if (offer) await this.keepOnly(this.rooms().filter((room) => room !== offer.room));
  }

  /**
   * Has no room tell this browser any more, as whoever was told logs out of it. The rooms not open now are not asked:
   * the browser lets go of its address, and a server that finds an address gone drops it.
   */
  async turnOffAll(): Promise<void> {
    if (this.rooms().length > 0) await this.keepOnly([]);
  }

  private async keepOnly(rooms: readonly string[]): Promise<void> {
    this.keepRooms(rooms);
    try {
      const subscription = await (await this.worker())?.pushManager.getSubscription();
      if (!subscription) return;
      if (this.offer()) Network.askPush({ endpoint: subscription.endpoint, keys: null });
      if (rooms.length < 1) await subscription.unsubscribe();
    } catch (reason) {
      this.report(reason);
    }
  }

  setManner(change: Partial<PushManner>): void {
    this.held.update((held) => ({ ...held, ...change }));
    writeLocal(STORAGE_KEYS.pushManner, JSON.stringify(this.held()));
  }

  private get isAble(): boolean {
    return !!this.window && 'PushManager' in this.window && 'Notification' in this.window && !!this.workers;
  }

  private get workers(): ServiceWorkerContainer | undefined {
    return this.window?.navigator.serviceWorker;
  }

  private worker(): Promise<ServiceWorkerRegistration | undefined> {
    return this.workers?.getRegistration(this.document.baseURI) ?? Promise.resolve(undefined);
  }

  /**
   * Gives the server the address of this browser and what to tell. The worker that hears of it is put in place a while
   * after the page opens, and is waited for; of what was asked meanwhile, only the last is told.
   */
  private async tell(): Promise<void> {
    const asked = ++this.asked;
    const worker = (await this.worker()) ?? (await this.workers?.ready);
    const offer = this.offer();
    if (!offer || !worker || asked !== this.asked || this.state() !== 'on') return;
    if (await this.wasStopped(offer.room)) return this.keepRooms(this.rooms().filter((room) => room !== offer.room));
    await this.leaveWords(offer.room);
    const { endpoint, keys } = (await this.subscribed(worker, offer.key)).toJSON();
    if (!endpoint || !keys?.['p256dh'] || !keys['auth']) return;
    const { quietFrom, quietTo, showsWords } = this.manner();
    Network.askPush({
      endpoint,
      keys: { p256dh: keys['p256dh'], auth: keys['auth'] },
      wishes: {
        kinds: pushKindsOf(this.preference.setting().kinds),
        quietFrom,
        quietTo,
        zone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
        words: showsWords,
      },
    });
  }

  /** The address this browser is told things at, made for this server: one made for another is let go of. */
  private async subscribed({ pushManager }: ServiceWorkerRegistration, key: string): Promise<PushSubscription> {
    const applicationServerKey = bytesOf(key);
    const held = await pushManager.getSubscription();
    if (held && isSame(held.options.applicationServerKey, applicationServerKey)) return held;
    await held?.unsubscribe();
    return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  }

  /** Leaves the worker the words of its notices in the reader's language, and the way into the room. */
  private async leaveWords(room: string): Promise<void> {
    const { roomId, roomName, password } = Network.peerContext;
    const page = this.document.baseURI.replace(/[?#].*$/, '');
    const link = buildInviteLink(page, { roomId, roomName, roomKey: room, password, role: null, overlay: false });
    const words = Object.fromEntries(WORDS.map((one) => [one, this.t(`feature.push.told.${one}`)]));
    const cache = await caches.open(PUSH_CACHE);
    const put = (name: string, value: unknown) =>
      cache.put(new URL(`push/${name}`, this.document.baseURI), new Response(JSON.stringify(value)));
    await Promise.all([put('words.json', words), put(`${encodeURIComponent(room)}.json`, { link })]);
  }

  /** Whether the reader stopped the room by a notice, with no page open to hear of it; heard once. */
  private async wasStopped(room: string): Promise<boolean> {
    const cache = await caches.open(PUSH_CACHE);
    const at = new URL(`push/${encodeURIComponent(room)}.json`, this.document.baseURI);
    const left = (await (await cache.match(at))?.json()) as { isStopped?: unknown } | undefined;
    if (left?.isStopped !== true) return false;
    await cache.delete(at);
    return true;
  }

  private keepRooms(rooms: readonly string[]): void {
    this.rooms.set(rooms);
    writeLocal(STORAGE_KEYS.pushRooms, JSON.stringify(rooms));
  }

  private report(reason: unknown): void {
    this.logger.warn('ページを閉じているあいだの知らせを用意できませんでした', reason);
  }
}

function readRooms(): string[] {
  try {
    const rooms: unknown = JSON.parse(readLocal(STORAGE_KEYS.pushRooms) ?? '[]');
    return Array.isArray(rooms) ? rooms.filter((room): room is string => typeof room === 'string') : [];
  } catch {
    return [];
  }
}

function bytesOf(key: string): Uint8Array<ArrayBuffer> {
  const text = atob(key.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(text, (letter) => letter.charCodeAt(0));
}

function isSame(held: ArrayBuffer | null, key: Uint8Array): boolean {
  const bytes = new Uint8Array(held ?? new ArrayBuffer(0));
  return bytes.length === key.length && bytes.every((byte, at) => byte === key[at]);
}
