import { isHalfClear } from '@axe/infrastructure/table-3d/half-clear';

describe('whether a picture is half clear', () => {
  afterEach(() => vi.restoreAllMocks());

  /** Has a picture read as pixels of these opacities, from 0 to 1, each a share of it. */
  function readAs(shares: readonly { readonly opacity: number; readonly share: number }[]): void {
    const context = {
      imageSmoothingEnabled: true,
      drawImage: vi.fn(),
      getImageData: (_x: number, _y: number, width: number, height: number) => {
        const data = new Uint8ClampedArray(width * height * 4);
        let at = 0;
        for (const { opacity, share } of shares) {
          for (let left = Math.round(share * width * height); left > 0 && at < width * height; left--) {
            data[at++ * 4 + 3] = Math.round(opacity * 255);
          }
        }
        return { data };
      },
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
  }

  it('is so for a pane and for a frame round a tinted sheet, and not for a solid one', () => {
    readAs([{ opacity: 0.5, share: 1 }]);
    expect(isHalfClear({})).toBe(true);
    readAs([
      { opacity: 1, share: 0.6 },
      { opacity: 0.3, share: 0.4 },
    ]);
    expect(isHalfClear({})).toBe(true);
    readAs([{ opacity: 1, share: 1 }]);
    expect(isHalfClear({})).toBe(false);
  });

  it('is not so for a picture cut out, which is soft along its edges alone', () => {
    readAs([
      { opacity: 1, share: 0.57 },
      { opacity: 0.5, share: 0.03 },
      { opacity: 0, share: 0.4 },
    ]);
    expect(isHalfClear({})).toBe(false);
  });

  it('is not so for one whose pixels may not be read, nor for one that did not come', () => {
    readAs([{ opacity: 0.5, share: 1 }]);
    expect(isHalfClear(undefined)).toBe(false);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: () => {
        throw new DOMException('tainted', 'SecurityError');
      },
    } as never);
    expect(isHalfClear({})).toBe(false);
  });
});
