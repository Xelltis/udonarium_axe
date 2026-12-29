import { readFileSync } from 'node:fs';

const SITE = 'https://axe.example/app/';

interface Asked {
  request: Request & { mode: string };
  clientId: string;
  resultingClientId: string;
}

/** A site the worker fetches from, which may be written over, taken away or slow. */
class Site {
  files = new Map<string, string>();
  isGone = false;
  isSlow = false;
  asked: string[] = [];

  /** Puts a build up in the place of the one before, whose own files go. */
  deploy(build: string, words = build): void {
    this.files = new Map([
      ['', `<script src="main-${build}.js" type="module"></script>`],
      [`main-${build}.js`, `main ${words}`],
      ['chunk-SAMEHASH.js', 'the same in every build'],
      ['assets/images/floor.webp', `floor ${words}`],
      ['assets/config.json', `config ${words}`],
      ['assets/i18n/ja.json', `ja ${words}`],
      ['assets/login-callback.html', 'login'],
      ['api/rooms', 'rooms'],
    ]);
  }

  fetch = async (input: Request | string): Promise<Response> => {
    const path = (typeof input === 'string' ? input : input.url).slice(SITE.length).replace(/\?.*$/, '');
    this.asked.push(path);
    if (this.isGone) throw new TypeError('Failed to fetch');
    if (this.isSlow) await new Promise((resolve) => setTimeout(resolve, 60_000));
    const words = this.files.get(path);
    return words === undefined ? new Response('gone', { status: 404 }) : new Response(words);
  };
}

/** The caches of a browser, as far as the worker uses them. */
class Caches {
  private readonly held = new Map<string, Map<string, { body: string; status: number }>>();
  readonly keys = async () => [...this.held.keys()];
  readonly delete = async (name: string) => this.held.delete(name);
  readonly match = async (
    asked: Request | string,
    { cacheName, ...options }: { cacheName?: string; ignoreSearch?: boolean } = {}
  ) => {
    for (const name of this.held.keys()) {
      if (cacheName !== undefined && name !== cacheName) continue;
      const found = await (await this.open(name)).match(asked, options);
      if (found) return found;
    }
    return undefined;
  };
  open = async (name: string) => {
    const files = this.held.get(name) ?? new Map<string, { body: string; status: number }>();
    this.held.set(name, files);
    const urlOf = (asked: Request | string) => (typeof asked === 'string' ? asked : asked.url);
    return {
      match: async (asked: Request | string, { ignoreSearch = false } = {}) => {
        const wanted = ignoreSearch ? urlOf(asked).replace(/\?.*$/, '') : urlOf(asked);
        const found = files.get(wanted);
        return found && new Response(found.body, { status: found.status });
      },
      put: async (asked: Request | string, answer: Response) => {
        files.set(urlOf(asked), { body: await answer.text(), status: answer.status });
      },
    };
  };
}

describe('the worker that holds the files of the app', () => {
  let site: Site;
  let caches: Caches;
  let hears: Map<string, (event: unknown) => void>;
  const going: Promise<unknown>[] = [];

  /** Starts the worker anew, as a browser does that had put it to sleep: what it kept in mind is gone, its caches are not. */
  function wake(): void {
    hears = new Map();
    const self = {
      registration: { scope: SITE },
      skipWaiting: () => Promise.resolve(),
      clients: { claim: () => Promise.resolve() },
      addEventListener: (type: string, hear: (event: unknown) => void) => hears.set(type, hear),
    };
    new Function('self', 'caches', 'fetch', readFileSync('src/sw.js', 'utf-8'))(self, caches, site.fetch);
  }

  beforeEach(() => {
    site = new Site();
    caches = new Caches();
    site.deploy('AAAAAAAA', 'one');
    wake();
  });
  afterEach(() => vi.useRealTimers());

  /** What the worker answers a page with, or null where it leaves the request to the browser. */
  async function ask(path: string, client = 'tab', more: Partial<{ mode: string; range: boolean }> = {}) {
    let answered: Promise<Response> | null = null;
    const request = {
      url: SITE + path,
      method: 'GET',
      mode: more.mode ?? 'cors',
      headers: new Headers(more.range ? { range: 'bytes=0-' } : {}),
    };
    hears.get('fetch')!({
      request,
      clientId: client,
      resultingClientId: client,
      respondWith: (answer: Promise<Response>) => (answered = answer),
      waitUntil: (work: Promise<unknown>) => going.push(work),
    } satisfies Omit<Asked, 'request'> & Record<string, unknown>);
    if (!answered) return null;
    const answer: Response = await answered;
    const words = await answer.text();
    await Promise.all(going.splice(0));
    return answer.ok ? words : answer.status;
  }

  const open = (client = 'tab', path = '') => ask(path, client, { mode: 'navigate' });

  async function tellOpened(build: string, files: string[], client = 'tab'): Promise<void> {
    hears.get('message')!({
      data: { type: 'axe:opened', build: `main-${build}.js`, files: files.map((file) => SITE + file) },
      source: { id: client },
      waitUntil: (work: Promise<unknown>) => going.push(work),
    });
    await Promise.all(going.splice(0));
  }

  const START = ['main-AAAAAAAA.js', 'assets/i18n/ja.json?v=1', 'assets/config.json', 'assets/images/floor.webp'];

  it('opens the app without a connection once it was opened with one, though it came in after its files had', async () => {
    await tellOpened('AAAAAAAA', START);
    site.isGone = true;
    wake();

    expect(await open()).toContain('main-AAAAAAAA.js');
    expect(await ask('main-AAAAAAAA.js')).toBe('main one');
    expect(await ask('assets/images/floor.webp')).toBe('floor one');
    expect(await ask('assets/i18n/ja.json?v=2')).toBe('ja one');
    expect(await ask('assets/config.json')).toBe('config one');
  });

  it('holds what is asked for later too, and asks the site for none of it twice', async () => {
    await tellOpened('AAAAAAAA', START);
    site.asked = [];
    expect(await ask('chunk-SAMEHASH.js')).toBe('the same in every build');
    expect(await ask('chunk-SAMEHASH.js')).toBe('the same in every build');
    expect(await ask('main-AAAAAAAA.js')).toBe('main one');
    expect(site.asked).toEqual(['chunk-SAMEHASH.js']);
  });

  it('opens the newest version there is, and brings none of the files of two together', async () => {
    await tellOpened('AAAAAAAA', START, 'old tab');
    site.deploy('BBBBBBBB', 'two');

    expect(await open('new tab')).toContain('main-BBBBBBBB.js');
    expect(await ask('assets/images/floor.webp', 'new tab')).toBe('floor two');
    expect(await ask('assets/images/floor.webp', 'old tab')).toBe('floor one');
    expect(await ask('main-AAAAAAAA.js', 'old tab')).toBe('main one');
  });

  it('asks the site for what its keeper writes over, whatever is held', async () => {
    await tellOpened('AAAAAAAA', START);
    site.files.set('assets/config.json', 'config written over');
    site.files.set('assets/i18n/ja.json', 'ja written over');
    expect(await ask('assets/config.json')).toBe('config written over');
    expect(await ask('assets/i18n/ja.json?v=1')).toBe('ja written over');
    site.isGone = true;
    expect(await ask('assets/config.json')).toBe('config written over');
  });

  it('goes back to the version it knows to open, where the connection was lost before a new one had', async () => {
    await tellOpened('AAAAAAAA', START);
    site.deploy('BBBBBBBB', 'two');
    await open();
    site.isGone = true;
    wake();
    expect(await open()).toContain('main-AAAAAAAA.js');
    expect(await ask('main-AAAAAAAA.js')).toBe('main one');
  });

  it('holds this version and the one before, and lets go of those gone by', async () => {
    for (const [build, words] of [
      ['AAAAAAAA', 'one'],
      ['BBBBBBBB', 'two'],
      ['CCCCCCCC', 'three'],
    ]) {
      site.deploy(build, words);
      await open();
      await tellOpened(build, [`main-${build}.js`]);
    }
    const builds = (await caches.keys()).filter((name) => name.startsWith('axe-app:'));
    expect(builds).toEqual(['axe-app:main-BBBBBBBB.js', 'axe-app:main-CCCCCCCC.js']);
  });

  it('waits no longer than a while on a site that is slow, where the same is held here', async () => {
    await tellOpened('AAAAAAAA', START);
    vi.useFakeTimers();
    site.isSlow = true;
    const opening = open();
    await vi.advanceTimersByTimeAsync(3100);
    expect(await opening).toContain('main-AAAAAAAA.js');
  });

  it('lets go of every file when told to, and holds none for the pages still open, put to sleep or not', async () => {
    await tellOpened('AAAAAAAA', START);
    hears.get('message')!({ data: { type: 'axe:letGo' }, waitUntil: (work: Promise<unknown>) => going.push(work) });
    await Promise.all(going.splice(0));
    expect(await ask('assets/images/floor.webp')).toBe('floor one');
    expect(await caches.keys()).toEqual([]);
    wake();
    expect(await ask('assets/images/floor.webp')).toBe('floor one');
    expect(await ask('assets/config.json')).toBe('config one');
    expect(await caches.keys()).toEqual([]);
  });

  it('keeps out of whatever is not a file of the app', async () => {
    await tellOpened('AAAAAAAA', START);
    expect(await ask('api/rooms')).toBeNull();
    expect(await ask('assets/login-callback.html')).toBeNull();
    expect(await open('tab', 'assets/login-callback.html')).toBeNull();
    expect(await ask('assets/sounds/bell.mp3', 'tab', { range: true })).toBeNull();
    expect(await ask('../elsewhere/main-AAAAAAAA.js'.replace('../', '../'))).toBeNull();
  });

  it('holds nothing of an answer that is not the file', async () => {
    await tellOpened('AAAAAAAA', START);
    expect(await ask('chunk-GONEHASH.js')).toBe(404);
    site.files.set('chunk-GONEHASH.js', 'here after all');
    expect(await ask('chunk-GONEHASH.js')).toBe('here after all');
  });

  it('holds nothing under the name of a version the site has gone past in the meantime', async () => {
    site.deploy('BBBBBBBB', 'two');
    await tellOpened('AAAAAAAA', START);
    site.isGone = true;
    wake();
    await expect(open()).rejects.toThrow('Failed to fetch');
  });
});
