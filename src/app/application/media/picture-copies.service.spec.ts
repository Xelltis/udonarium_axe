import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  MOST_PICTURE_COPIES,
  PICTURE_COPY_IN_USE_MS,
  PICTURE_COPY_RETRY_MS,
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

    for (let at = 0; at <= MOST_PICTURE_COPIES + 1; at++) {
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

  it('takes back a copy let go of that is asked for again, as one still on screen is, without revoking it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(0);
    const revoked = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const copies = TestBed.inject(PictureCopiesService);
    const copy = (key: string) => copies.copyOf(key, () => Promise.resolve(`blob:${key}`));
    for (let at = 0; at < MOST_PICTURE_COPIES; at++) {
      copy(`picture-${at}`);
      await made();
    }

    vi.setSystemTime(PICTURE_COPY_IN_USE_MS + 1);
    copy('newcomer');
    await made();
    const shown = copy('picture-0');
    vi.setSystemTime(2 * (PICTURE_COPY_IN_USE_MS + 1));
    copy('another');
    await made();

    expect(shown).toBe('blob:picture-0');
    expect(revoked).not.toHaveBeenCalledWith('blob:picture-0');
    expect(copy('picture-0')).toBe('blob:picture-0');
  });

  it('leaves a copy that could not be made as nothing for a while, then has it asked for and tried again', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(0);
    const copies = TestBed.inject(PictureCopiesService);
    const make = vi.fn<() => Promise<string | null>>(() => Promise.resolve(null));
    make.mockImplementationOnce(() => Promise.reject(new Error('not loaded'))).mockResolvedValueOnce(null);
    const asked = computed(() => copies.copyOf('slow', make));

    expect(asked()).toBe('');
    await made();
    vi.advanceTimersByTime(PICTURE_COPY_RETRY_MS - 1);
    expect(asked()).toBe('');
    expect(make).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    expect(asked()).toBe('');
    expect(make).toHaveBeenCalledTimes(2);
    await made();

    make.mockResolvedValue('blob:slow');
    vi.advanceTimersByTime(PICTURE_COPY_RETRY_MS);
    asked();
    await made();
    expect(asked()).toBe('blob:slow');
    expect(make).toHaveBeenCalledTimes(3);
  });
});
