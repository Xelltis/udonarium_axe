import { contextThatTakesAnything } from '@axe/testing/fake-canvas-context';

/** The sides of a canvas a picture was written out from. */
export interface WrittenSize {
  readonly width: number;
  readonly height: number;
}

/**
 * A blob of a type that says it holds `bytes`, though it holds one, so a picture past a size limit
 * costs a spec nothing to make.
 */
export function sizedBlob(bytes: number, type: string): Blob {
  const blob = new Blob(['w'], { type });
  Object.defineProperty(blob, 'size', { value: bytes });
  return blob;
}

/**
 * Stands in for decoding and writing out pictures, which happy-dom does neither of: every
 * `new Image()` loads at once at the size given, and a canvas writes out a blob of the type asked for
 * whose size `bytesOf` gives from its sides. The sides of every canvas written out are noted in order.
 *
 * Undo it with `vi.unstubAllGlobals()` and `vi.restoreAllMocks()` after each test.
 */
export function standInPictures(
  natural: WrittenSize,
  bytesOf: (width: number, height: number) => number
): { readonly written: WrittenSize[] } {
  const written: WrittenSize[] = [];
  vi.stubGlobal(
    'Image',
    class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = natural.width;
      naturalHeight = natural.height;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(contextThatTakesAnything() as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    callback: BlobCallback,
    type?: string
  ) {
    written.push({ width: this.width, height: this.height });
    callback(sizedBlob(bytesOf(this.width, this.height), type ?? 'image/png'));
  });
  return { written };
}
