import { TestBed } from '@angular/core/testing';
import {
  MOST_PICTURE_COPIES,
  PICTURE_COPY_IN_USE_MS,
  PictureCopiesService,
} from '@axe/application/media/picture-copies.service';

describe('PictureCopiesService', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Lets a copy just asked for be made and kept. */
  async function made(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
  }

  it('keeps no more copies than its limit, revoking the one asked for least lately once none is in use', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(0);
    const revoked = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const copies = TestBed.inject(PictureCopiesService);
    const copy = (key: string) => copies.copyOf(key, () => Promise.resolve(`blob:${key}`));

    for (let at = 0; at <= MOST_PICTURE_COPIES; at++) {
      copy(`picture-${at}`);
      await made();
      vi.setSystemTime(Date.now() + PICTURE_COPY_IN_USE_MS + 1);
    }

    expect(MOST_PICTURE_COPIES).toBe(64);
    expect(revoked.mock.calls).toEqual([['blob:picture-0']]);
    expect(copy('picture-1')).toBe('blob:picture-1');
    expect(copy('picture-0')).toBe('');
    await made();
    expect(copy('picture-0')).toBe('blob:picture-0');
  });

  it('lets go of no copy asked for within the time one is taken to be on screen, however many are kept', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(0);
    const revoked = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const copies = TestBed.inject(PictureCopiesService);

    for (let at = 0; at <= MOST_PICTURE_COPIES + 4; at++) {
      copies.copyOf(`shown-${at}`, () => Promise.resolve(`blob:shown-${at}`));
      await made();
    }

    expect(revoked).not.toHaveBeenCalled();
    expect(copies.copyOf('shown-0', () => Promise.resolve(null))).toBe('blob:shown-0');
  });

  it('keeps a copy that could not be made as nothing, and does not ask for it again', async () => {
    const copies = TestBed.inject(PictureCopiesService);
    const make = vi.fn(() => Promise.resolve(null));

    copies.copyOf('broken', make);
    await made();

    expect(copies.copyOf('broken', make)).toBe('');
    expect(make).toHaveBeenCalledTimes(1);
  });
});
