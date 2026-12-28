import { fetchFile, FetchFileError } from '@axe/core/util/fetch-file';

function answer(parts: readonly string[], init: ResponseInit = {}): Response {
  const body = new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(new TextEncoder().encode(part));
      controller.close();
    },
  });
  return new Response(body, init);
}

describe('fetchFile', () => {
  const asked = vi.fn<typeof fetch>();

  beforeEach(() => {
    asked.mockReset();
    vi.stubGlobal('fetch', asked);
  });
  afterEach(() => vi.unstubAllGlobals());

  const problemOf = (promise: Promise<unknown>): Promise<unknown> =>
    promise.then(
      () => 'fetched',
      (reason) => (reason instanceof FetchFileError ? reason.problem : reason)
    );

  it('brings the file whole, telling how much has come, and tells the site nothing of the reader', async () => {
    asked.mockResolvedValue(answer(['PK', 'data']));
    const came: number[] = [];
    const file = await fetchFile('https://a.example/x.zip', { maxBytes: 100, onProgress: (n) => came.push(n) });

    expect(await file.text()).toBe('PKdata');
    expect(came).toEqual([2, 6]);
    expect(asked.mock.calls[0][1]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
  });

  it('tells a file taken away from one refused and from one it may not read', async () => {
    asked.mockResolvedValueOnce(answer([], { status: 404 }));
    asked.mockResolvedValueOnce(answer([], { status: 500 }));
    asked.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const fetching = () => problemOf(fetchFile('https://a.example/x.zip', { maxBytes: 100 }));

    expect([await fetching(), await fetching(), await fetching()]).toEqual(['gone', 'refused', 'blocked']);
  });

  it('gives up on one too large, whether the site says so or it only turns out to be', async () => {
    asked.mockResolvedValueOnce(answer(['x'], { headers: { 'content-length': '101' } }));
    asked.mockResolvedValueOnce(answer(['x'.repeat(60), 'x'.repeat(60)]));
    const fetching = () => problemOf(fetchFile('https://a.example/x.zip', { maxBytes: 100 }));

    expect([await fetching(), await fetching()]).toEqual(['tooLarge', 'tooLarge']);
  });

  it('is called off without being taken for a site that keeps the file back', async () => {
    const stop = new AbortController();
    asked.mockImplementation(async () => {
      stop.abort();
      throw new DOMException('aborted', 'AbortError');
    });

    expect(await problemOf(fetchFile('https://a.example/x.zip', { maxBytes: 1, signal: stop.signal }))).toMatchObject({
      name: 'AbortError',
    });
  });
});
