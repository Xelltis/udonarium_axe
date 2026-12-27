import '@angular/compiler';

import { EnvironmentProviders, NO_ERRORS_SCHEMA, Provider } from '@angular/core';
import { ɵresolveComponentResources as resolveComponentResources } from '@angular/core';
import { ɵgetCleanupHook as getCleanupHook, TestBed, TestModuleMetadata } from '@angular/core/testing';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { loadConfig$ } from '@axe/core/event/domain-events';
import { Logger, LogLevel } from '@axe/core/logging/logger';
import { Network } from '@axe/core/network/network';
import { setNetworkIsolated } from '@axe/core/network/network-isolation';
import { initializeNetworkMessaging } from '@axe/core/network/network-messaging';
import { resetPeerContextProvider } from '@axe/core/network/peer-context-source';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ObjectSynchronizer } from '@axe/core/sync/object-synchronizer';
import { lazyLoadsSettled } from '@axe/core/util/lazy-loads';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { DataSummarySetting } from '@axe/domain/data/data-summary-setting';
import { AudioProfile } from '@axe/domain/media/audio-profile';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { forgetWithheldTable } from '@axe/domain/peer/withheld-table';
import { resetChatBubbleBaseTone } from '@axe/domain/ui/chat-bubble-base';
import { ComponentResources } from '@axe/testing/component-resources';
import { forgetKeptFixtures } from '@axe/testing/kept-fixtures';
import { lowerTimerFlags } from '@axe/testing/timer-flags';
import { callOffWaitingTimers, keepWaitingTimers, putBackTimers } from '@axe/testing/waiting-timers';
import { readFileSync } from 'fs';
import { resolve } from 'path';

Logger.setLevel(LogLevel.NONE);

// As in the app, a page hears back what it sends. The wiring is done once for a page and never undone, so a spec that
// wired it did so for every file the worker ran after, and what those saw went by the order the files were run in.
initializeNetworkMessaging();

const componentResources = new ComponentResources(resolve(process.cwd(), 'src/app'));

const resourceResolver = async (url: string): Promise<{ text(): Promise<string> }> => {
  const content = componentResources.read(url);
  return { text: () => Promise.resolve(content) };
};

// happy-dom has no WebRTC API; @skyway-sdk/core touches RTC* at import time.
if (typeof globalThis.RTCPeerConnection === 'undefined') {
  const emptyTrack = {
    stop() {},
    getConstraints() {
      return {};
    },
  };
  (globalThis as unknown as Record<string, unknown>)['RTCPeerConnection'] = class RTCPeerConnection {
    addTransceiver() {
      return { sender: { track: emptyTrack }, receiver: { track: emptyTrack } };
    }
    close() {}
    createDataChannel() {
      return {};
    }
  };
  (globalThis as unknown as Record<string, unknown>)['RTCSessionDescription'] = class RTCSessionDescription {};
  (globalThis as unknown as Record<string, unknown>)['RTCIceCandidate'] = class RTCIceCandidate {};
}
if (!navigator.mediaDevices) {
  Object.defineProperty(navigator, 'mediaDevices', {
    value: {
      addEventListener() {},
      removeEventListener() {},
      enumerateDevices() {
        return Promise.resolve([]);
      },
      getUserMedia() {
        return Promise.resolve({
          getTracks() {
            return [];
          },
        });
      },
      getDisplayMedia() {
        return Promise.resolve({
          getTracks() {
            return [];
          },
        });
      },
    },
    configurable: true,
  });
}

// happy-dom has no WebAudio API. The document gesture listeners registered by
// AudioOutput.resumeOnGesture() can survive into another spec, so the moment something like
// user-interaction-unlock.spec dispatches an event, the listener tries to construct an AudioContext
// and dies with "is not a constructor". A minimal stub goes on globalThis and window.
if (typeof globalThis.AudioContext === 'undefined') {
  class FakeAudioParam {
    value = 1;
    setValueAtTime() {
      return this;
    }
    setTargetAtTime() {
      return this;
    }
    linearRampToValueAtTime() {
      return this;
    }
    cancelScheduledValues() {
      return this;
    }
  }
  class FakeGainNode {
    readonly gain = new FakeAudioParam();
    connect() {
      return this;
    }
    disconnect() {
      return this;
    }
  }
  class FakeMediaElementSource {
    connect() {
      return this;
    }
    disconnect() {
      return this;
    }
  }
  class FakeBufferSource {
    buffer: unknown = null;
    loop = false;
    onended: (() => void) | null = null;
    connect() {
      return this;
    }
    disconnect() {
      return this;
    }
    start() {}
    stop() {}
  }
  class FakeAudioContext {
    currentTime = 0;
    destination: object = {};
    resume() {
      return Promise.resolve();
    }
    suspend() {
      return Promise.resolve();
    }
    close() {
      return Promise.resolve();
    }
    createGain() {
      return new FakeGainNode();
    }
    createMediaElementSource() {
      return new FakeMediaElementSource();
    }
    createBufferSource() {
      return new FakeBufferSource();
    }
    decodeAudioData(_data: ArrayBuffer, resolve: (buffer: object) => void) {
      resolve({ duration: 1, length: 44100, numberOfChannels: 2 });
    }
  }
  (globalThis as unknown as Record<string, unknown>)['AudioContext'] = FakeAudioContext;
  (globalThis as unknown as Record<string, unknown>)['webkitAudioContext'] = FakeAudioContext;
  if (typeof window !== 'undefined') {
    (window as unknown as Record<string, unknown>)['AudioContext'] = FakeAudioContext;
    (window as unknown as Record<string, unknown>)['webkitAudioContext'] = FakeAudioContext;
  }
}

// happy-dom's FileReader loses readAs* once zone.js patches it; rebuild on Blob API.
class FileReaderPolyfill {
  result: string | ArrayBuffer | null = null;
  onload: ((event: Partial<ProgressEvent>) => void) | null = null;
  onerror: ((event: Partial<ProgressEvent>) => void) | null = null;
  onabort: ((event: Partial<ProgressEvent>) => void) | null = null;

  readAsArrayBuffer(blob: Blob): void {
    blob
      .arrayBuffer()
      .then((buffer) => {
        this.result = buffer;
        this.onload?.(this.progressEvent());
      })
      .catch(() => this.onerror?.(this.progressEvent()));
  }

  readAsText(blob: Blob): void {
    blob
      .text()
      .then((text) => {
        this.result = text;
        this.onload?.(this.progressEvent());
      })
      .catch(() => this.onerror?.(this.progressEvent()));
  }

  readAsDataURL(blob: Blob): void {
    blob
      .arrayBuffer()
      .then((buffer) => {
        const bytes = Array.from(new Uint8Array(buffer));
        const base64 = btoa(bytes.map((b) => String.fromCharCode(b)).join(''));
        this.result = `data:${(blob as Blob & { type: string }).type};base64,${base64}`;
        this.onload?.(this.progressEvent());
      })
      .catch(() => this.onerror?.(this.progressEvent()));
  }

  private progressEvent(): Partial<ProgressEvent> {
    return { target: this } as unknown as Partial<ProgressEvent>;
  }
}
(globalThis as unknown as Record<string, unknown>)['FileReader'] = FileReaderPolyfill;

// happy-dom resolves relative URLs against http://localhost:3000, so an unmocked fetch
// (config.json / SkyWay backend / NTP) opens a real socket that rejects late as
// ECONNREFUSED and bleeds into unrelated specs. Disable network by default; specs that
// need fetch override this via vi.spyOn(globalThis, 'fetch') / vi.stubGlobal('fetch', ...).
(globalThis as unknown as Record<string, unknown>)['fetch'] = () =>
  Promise.reject(new Error('fetch is disabled in unit tests'));

// happy-dom refuses to fetch a script, and @angular/youtube-player sends for the iframe API the
// moment a player is rendered; the refusal surfaces as an unhandled DOMException in the run log.
// An API already in place is never sent for, and the player asks nothing of it without a videoId.
if (typeof (globalThis as unknown as Record<string, unknown>)['YT'] === 'undefined') {
  (globalThis as unknown as Record<string, unknown>)['YT'] = {
    Player: class Player {
      destroy() {}
      addEventListener() {}
      removeEventListener() {}
    },
    PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 },
  };
}

type GlobalTestProviders = (Provider | EnvironmentProviders)[];

// The providers every TestBed module is given cost a file a while to load, and more than half the
// specs never build a module, so the spec about to run is read for the word first. A path that is
// not a spec source, as under the bundling `ng test` runner, gets them regardless.
function specUsesTestBed(): boolean {
  const testPath = expect.getState().testPath;
  if (!testPath?.endsWith('.spec.ts')) return true;
  try {
    return readFileSync(testPath, 'utf-8').includes('TestBed');
  } catch {
    return true;
  }
}

/** The providers every TestBed module is given, loaded for a spec that builds one (`test-bed-providers.ts`). */
async function loadGlobalTestProviders(): Promise<GlobalTestProviders> {
  const { testBedProviders } = await import('@axe/testing/test-bed-providers');
  return testBedProviders();
}

// The wrapper can outlive the file that made it, so it looks the providers up on every call
// rather than keeping the ones it was made with.
const GLOBAL_TEST_PROVIDERS_KEY = '__axeGlobalTestProviders__';

function globalTestProviders(): GlobalTestProviders {
  const providers = (globalThis as unknown as Record<string, GlobalTestProviders | null>)[GLOBAL_TEST_PROVIDERS_KEY];
  if (!providers) {
    throw new Error(
      `${expect.getState().testPath} builds a TestBed module without naming TestBed, so test-setup never loaded the providers every module is given.`
    );
  }
  return providers;
}

// Re-apply per beforeEach; the Angular test runner may reset the wrapper. Sentinel guards re-wrap.
const WRAPPER_SENTINEL = '__globalProviderWrapped__';

function applyConfigureTestingModuleWrapper(): void {
  if ((TestBed.configureTestingModule as unknown as Record<string, unknown>)[WRAPPER_SENTINEL]) return;
  const orig = TestBed.configureTestingModule.bind(TestBed) as (config: TestModuleMetadata) => typeof TestBed;
  const wrapped = (config: TestModuleMetadata) =>
    orig({
      ...config,
      providers: [...(config.providers ?? []), ...globalTestProviders()],
      schemas: [...(config.schemas ?? []), NO_ERRORS_SCHEMA],
    });
  (wrapped as unknown as Record<string, unknown>)[WRAPPER_SENTINEL] = true;
  TestBed.configureTestingModule = wrapped as typeof TestBed.configureTestingModule;
}

// vi.waitFor gives up after a second unless it is told otherwise. A step that takes a moment on its
// own can take longer than that while every spec runs at once on a busy machine, and the wait then
// fails with what it saw first. A wait that names no time is given ten seconds, well inside a
// test's own thirty; one that names its time keeps it.
const WAIT_FOR_MS = 10_000;

// vi.waitFor looks again every 50ms unless it is told otherwise, while what a spec waits on is mostly
// a promise or a timer of the page a moment away, so a wait spent most of its time asleep. A wait
// that names no interval looks every millisecond, and under a fake clock each look moves the clock on
// by that millisecond; one that names its interval keeps it. A wait ends the moment what it waits for
// holds, so a spec that also means to see what follows a moment later waits for that as well.
const WAIT_FOR_INTERVAL_MS = 1;

function applyWaitForDefault(): void {
  if ((vi.waitFor as unknown as Record<string, unknown>)[WRAPPER_SENTINEL]) return;
  const waitFor = vi.waitFor;
  const wrapped = ((callback, options) =>
    waitFor(
      callback,
      typeof options === 'number'
        ? { timeout: options, interval: WAIT_FOR_INTERVAL_MS }
        : { timeout: WAIT_FOR_MS, interval: WAIT_FOR_INTERVAL_MS, ...options }
    )) as typeof vi.waitFor;
  (wrapped as unknown as Record<string, unknown>)[WRAPPER_SENTINEL] = true;
  vi.waitFor = wrapped;
}
applyWaitForDefault();

// A timer a test set and left - a notice due off the screen in six seconds, a send to be tried again
// while the line is full, a batch's next tick - goes off in whichever test the worker has reached by
// then, in another file as often as not, and one that sets itself again goes on through every file
// after. A page of the file's own would take them with it as it closed, so as each file ends, the
// timers it still has waiting are called off. A timer called off never takes down the mark its
// keeper holds of it, so the marks kept by what lives on to the next file are taken down with them.
keepWaitingTimers();
afterAll(async () => {
  callOffWaitingTimers();
  // A part of the app still on its way as a file ends is taken for one that failed to load, and stays
  // so for every file after that wants it, so the page is kept till all of them have arrived. What
  // comes in may set timers of its own as it does.
  await vi.dynamicImportSettled();
  callOffWaitingTimers();
  lowerTimerFlags();
});

// What Vitest lists of every test of the files before is of no use to this one, and would take a while to go over.
forgetKeptFixtures();

// A fake clock left running, or a spy that kept a fake clock's setInterval on after the clock was
// put away, leaves every test after it on a clock that never moves, in other files too. Each test
// starts on the page's own timers.
beforeEach(() => putBackTimers());

// The dice bot starts fetching the dice library as it is first imported and waits for it nowhere, so
// the library may be evaluated in the middle of whichever test the worker has reached. Evaluated
// while a test has the clock faked, its Ruby runtime cannot take the stand-in Date for the class it
// builds Time on and throws; the import stays failed for every file the worker runs after. Each file
// therefore has the library in, on the real clock, before its first test.
beforeAll(async () => {
  await import('@axe/domain/dice/bcdice/bcdice-loader');
});

// Angular registers the hooks that tear a TestBed module down as @angular/core/testing is first
// evaluated. A worker that runs file after file without isolation evaluates it once, so every file
// after the first would keep the module the one before it built. The unit-test builder registers
// them again for each file under `ng test`; outside it, setup does the same.
const ANGULAR_BUILDER_SETUP = Symbol.for('@angular/cli/testbed-setup');
if (!(globalThis as unknown as Record<symbol, unknown>)[ANGULAR_BUILDER_SETUP]) {
  beforeEach(getCleanupHook(false));
  afterEach(getCleanupHook(true));
}

// Vitest runs setup once per test file; swallow the "already initialized" throw on re-entry.
try {
  TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting());
} catch {
  /* already initialized */
}

// ObjectStore is a static singleton and every spec in a file shares it. Specs that count what
// they put in - the effect presets, a vote registered under a fixed identifier - then read the
// leftovers of the test before them, or fail to register at all because the identifier is taken.
// Empty it before every test rather than trusting each one to clean up after itself.
function emptyObjectStore(): void {
  const store = ObjectStore.instance;
  for (const object of store.getObjects()) store.delete(object, false);
  store.clearDeleteHistory();
  // The tab list is held by its own module as well as by the store, and its tabs are its children
  // rather than entries of the store. Emptying the store alone leaves that one holding every tab
  // any spec ever added, and it hands them back the moment the next one reads it.
  ChatTabList.forget();
  // The room's summary setting is held the same way, and a spec that sets out the default table
  // leaves the inventory sorting by a status and then by name for every file after it.
  DataSummarySetting.forget();
  // Readings of sounds made on this device are held by their own module beside the store.
  AudioProfile.clearLocal();
}

// A spec that starts the synchronizer and leaves it running hands the tests after it, in other files
// too, one that takes in the updates still waiting to go out, and so puts back objects the store was
// emptied of. Nothing syncs until a test starts it.
function stopSynchronizing(): void {
  ObjectSynchronizer.instance.destroy();
}

// What the page holds outside any object: whether it is cut off from the room, whether it plays
// alone as somebody, what it has queued to send, whether the table it holds came withheld, and the
// tone the chat's bubbles are measured against. A worker runs file after file in one page, so each
// starts from a page just opened. A send left queued by a test before goes out at the next zero
// timeout, whenever that comes, and is heard back as this page's own.
function forgetPageState(): void {
  setNetworkIsolated(false);
  Network.playAlone(null);
  Network.forgetPendingSends();
  forgetWithheldTable();
  resetChatBubbleBaseTone();
}

// The cursor of whoever is reading is a static as well, and it decides what a role is allowed to
// see. A test that leaves a game master behind hands the next one a game master, which is how a
// toolbar meant for a player comes out missing. Nothing is anybody until a test says so.
function forgetMyCursor(): void {
  PeerCursor.myCursor = null!;
}

// What a seat chooses is kept in the browser on purpose, but a spec that asks for a flat screen must
// not leave the next one's otherwise ordinary table lying down, nor one that puts a toolbar away or
// draws the buffs as a count leave the next building its services from that. A worker runs file
// after file in one page, so the page's storage is emptied before every test, whatever key it was
// written under. The storage is the page's own, taken as each file starts, as a spec may hand the
// page a refusing one for a test, and taken once anything the file before stood in for is put back.
vi.unstubAllGlobals();
const pageStorage = { local: globalThis.localStorage, session: globalThis.sessionStorage };

function forgetSeatPreferences(): void {
  pageStorage.local.clear();
  pageStorage.session.clear();
}

/**
 * The page's address as the setup found it. A spec that clicks a link, as saving a file does, has
 * happy-dom set the page's address to the link's, since it cannot load another page; a blob's
 * address left there is no base for the relative addresses later specs in the worker resolve. It
 * can land a moment after the click, in the next spec, so the setting is turned off outright, and
 * the address put back before each test should anything else move it.
 */
const PAGE_URL = location.href;
const happyDOM = (
  window as unknown as {
    happyDOM?: { setURL(url: string): void; settings: { navigation: { disableFallbackToSetURL: boolean } } };
  }
).happyDOM;
if (happyDOM) happyDOM.settings.navigation.disableFallbackToSetURL = true;

/**
 * happy-dom loads no page into a frame, and prints its refusal of `about:blank` as an error for every
 * frame put in the document before it is given what it shows. Such a frame is put there without a page
 * asked for, and shows what it is given afterwards as ever.
 */
function leaveEmptyFramesAlone(): void {
  if (typeof HTMLIFrameElement === 'undefined') return;
  const frame = HTMLIFrameElement.prototype as unknown as Record<symbol, (this: HTMLIFrameElement) => void>;
  const put = Object.getOwnPropertySymbols(frame).find(({ description }) => description === 'connectedToDocument');
  if (!put) return;
  const loadsPage = frame[put];
  const isPut = (Object.getPrototypeOf(frame) as typeof frame)[put];
  frame[put] = function () {
    (this.hasAttribute('src') || this.hasAttribute('srcdoc') ? loadsPage : isPut).call(this);
  };
}
leaveEmptyFramesAlone();

/** Puts the page back at the address the setup found it at, if a spec moved it. */
function returnToPageUrl(): void {
  if (location.href !== PAGE_URL) happyDOM?.setURL(PAGE_URL);
}

beforeAll(async () => {
  (globalThis as unknown as Record<string, GlobalTestProviders | null>)[GLOBAL_TEST_PROVIDERS_KEY] = specUsesTestBed()
    ? await loadGlobalTestProviders()
    : null;
});

// A test can start loading a part of the app lazily, as setting out the first table's tutorial does;
// the part must arrive before the test's page is taken down, or it lands in the next file's.
afterEach(() => lazyLoadsSettled());

beforeEach(async () => {
  // A test that turns logging up, as the logger specs do, must not leave the next one printing.
  Logger.setLevel(LogLevel.NONE);
  stopSynchronizing();
  forgetPageState();
  emptyObjectStore();
  forgetMyCursor();
  forgetSeatPreferences();
  returnToPageUrl();
  resetPeerContextProvider();
  // The configuration a test announced is replayed to whoever subscribes later, in other files too.
  loadConfig$.forget();
  await resolveComponentResources(resourceResolver as Parameters<typeof resolveComponentResources>[0]);
  applyConfigureTestingModuleWrapper();
});
