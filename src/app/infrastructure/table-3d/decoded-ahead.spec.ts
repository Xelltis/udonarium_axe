import { decodedAhead } from '@axe/infrastructure/table-3d/decoded-ahead';

describe('decodedAhead()', () => {
  const pixels = { width: 8, height: 8, close: () => {} };

  beforeEach(() => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(() => Promise.resolve(pixels))
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** The head of a WebP of a kind, `moves` in the flags of an extended one. */
  function webp(kind: 'VP8 ' | 'VP8X', moves = false): Blob {
    const letters = [...`RIFF----WEBP${kind}----`].map((letter) => letter.charCodeAt(0));
    return new Blob([new Uint8Array([...letters, moves ? 0x02 : 0, ...new Array(40).fill(0)])], { type: 'image/webp' });
  }

  function readFrom(file: Blob): Promise<unknown> {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ blob: () => Promise.resolve(file) }))
    );
    return decodedAhead('picture');
  }

  it('reads a still picture apart from the page', async () => {
    expect(await readFrom(webp('VP8 '))).toBe(pixels);
    expect(await readFrom(webp('VP8X'))).toBe(pixels);
  });

  it('leaves one that moves to be drawn frame by frame, whatever kind of file it is', async () => {
    expect(await readFrom(webp('VP8X', true))).toBeNull();
    expect(await readFrom(new Blob(['GIF89a'], { type: 'image/gif' }))).toBeNull();
    expect(createImageBitmap).not.toHaveBeenCalled();
  });
});
