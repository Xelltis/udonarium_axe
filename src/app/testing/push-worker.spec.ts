import { readFileSync } from 'node:fs';

const SITE = 'https://axe.example/app/';

interface Shown {
  title: string;
  body: string;
  data: { room?: string; stop?: string };
  actions: { action: string; title: string }[];
}

/** An open page, which may be in the room it is asked about. */
class OpenPage {
  isBroughtForward = false;
  constructor(private readonly room: string | null) {}
  postMessage({ room }: { room: string }, [port]: MessagePort[]): void {
    if (this.room !== null) port.postMessage(this.room === room);
  }
  focus = () => (this.isBroughtForward = true);
}

describe('the worker that shows what a room server tells while the page is closed', () => {
  let hears: Map<string, (event: unknown) => void>;
  let left: Map<string, string>;
  let pages: OpenPage[];
  let shown: Shown[];
  let opened: string[];
  let posted: string[];

  beforeEach(() => {
    hears = new Map();
    left = new Map([
      [
        `${SITE}push/words.json`,
        JSON.stringify({ turn: 'あなたの番です（{by}）', more: 'ほかに{count}件', stop: '止める' }),
      ],
      [`${SITE}push/key-1.json`, JSON.stringify({ link: `${SITE}#join?k=key-1` })],
      [`${SITE}push/key-2.json`, JSON.stringify({ link: 'https://elsewhere.example/' })],
    ]);
    [pages, shown, opened, posted] = [[], [], [], []];
    const self = {
      registration: {
        scope: SITE,
        showNotification: async (title: string, options: Omit<Shown, 'title'>) => shown.push({ title, ...options }),
      },
      skipWaiting: () => Promise.resolve(),
      clients: {
        claim: () => Promise.resolve(),
        matchAll: async () => pages,
        openWindow: async (address: string) => opened.push(address),
      },
      addEventListener: (type: string, hear: (event: unknown) => void) => hears.set(type, hear),
    };
    const caches = {
      match: async (at: string) => (left.has(at) ? new Response(left.get(at)) : undefined),
      open: async () => ({ put: async (at: string, answer: Response) => left.set(at, await answer.text()) }),
    };
    const fetched = async (address: string, { method }: { method: string }) => {
      posted.push(`${method} ${address}`);
      return new Response();
    };
    new Function('self', 'caches', 'fetch', readFileSync('src/sw.js', 'utf-8'))(self, caches, fetched);
  });

  async function dispatch(type: string, event: object): Promise<void> {
    const waited: Promise<unknown>[] = [];
    hears.get(type)!({ ...event, waitUntil: (work: Promise<unknown>) => waited.push(work) });
    await Promise.all(waited);
  }
  const push = (said: unknown) =>
    dispatch('push', { data: { json: () => (typeof said === 'string' ? JSON.parse(said) : said) } });
  const press = (data: object, action = '') =>
    dispatch('notificationclick', { action, notification: { close: () => {}, data } });

  it('says in the reader’s words what it is, in which room, and what was said only where that came with it', async () => {
    await push({ kind: 'turn', room: 'key-1', roomName: '霧の館', by: '三島', stop: 'https://rooms.example/s/1' });
    await push({ kind: 'turn', room: 'key-1', roomName: '霧の館', by: '三島', words: 'どうする？', more: 3 });
    expect(shown.map(({ title, body }) => [title, body])).toEqual([
      ['霧の館', 'あなたの番です（三島）'],
      ['霧の館', 'あなたの番です（三島）\nどうする？\nほかに3件'],
    ]);
    expect(shown.map(({ actions }) => actions)).toEqual([[{ action: 'stop', title: '止める' }], []]);
  });

  it('still shows something for a push it cannot read, as a browser wants for each', async () => {
    await push('torn');
    await push({ kind: 'unheard-of', room: 'key-1', roomName: '霧の館' });
    expect(shown.map(({ title, body }) => [title, body])).toEqual([
      ['Udonarium Axe', ''],
      ['霧の館', ''],
    ]);
  });

  it('brings the page forward that is in the room, or opens the way into it', async () => {
    const [elsewhere, there] = [new OpenPage('key-9'), new OpenPage('key-1')];
    pages = [elsewhere, there];
    await press({ room: 'key-1' });
    expect([elsewhere.isBroughtForward, there.isBroughtForward, opened]).toEqual([false, true, []]);
    pages = [new OpenPage(null)];
    await press({ room: 'key-1' });
    expect(opened).toEqual([`${SITE}#join?k=key-1`]);
  });

  it('opens nothing of another site, whatever was left for the room', async () => {
    await press({ room: 'key-2' });
    await press({ room: 'never-heard-of' });
    expect(opened).toEqual([SITE, SITE]);
  });

  it('has the server tell of the room no more, and leaves word of it for the page', async () => {
    await press({ room: 'key-1', stop: 'https://rooms.example/s/1' }, 'stop');
    expect(posted).toEqual(['POST https://rooms.example/s/1']);
    expect(JSON.parse(left.get(`${SITE}push/key-1.json`)!)).toEqual({ isStopped: true });
    expect(opened).toEqual([]);
  });
});
