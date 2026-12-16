import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PiecePicturesService } from '@axe/application/tabletop/piece-pictures.service';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('PiecePicturesService', () => {
  let pictures: PiecePicturesService;
  let revoked: string[];

  beforeEach(() => {
    revoked = [];
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => revoked.push(url));
    pictures = TestBed.inject(PiecePicturesService);
  });

  afterEach(() => vi.restoreAllMocks());

  it('holds the latest picture of a piece, and lets go of the one before it', () => {
    pictures.show('note', { url: 'blob:first', widthPx: 100, heightPx: 50 });
    pictures.show('note', { url: 'blob:second', widthPx: 100, heightPx: 60 });

    expect(pictures.pictureOf('note')).toEqual({ url: 'blob:second', widthPx: 100, heightPx: 60 });
    expect(revoked).toEqual(['blob:first']);
  });

  it('lets go of a piece’s picture once the piece is gone', () => {
    pictures.show('note', { url: 'blob:first', widthPx: 100, heightPx: 50 });

    pictures.forget('note');

    expect(pictures.pictureOf('note')).toBeNull();
    expect(revoked).toEqual(['blob:first']);
  });

  it('wakes only what reads the piece whose picture is taken, from before it has one', () => {
    let runs = 0;
    const note = computed(() => {
      runs++;
      return pictures.pictureOf('note')?.url ?? null;
    });
    expect(note()).toBeNull();

    pictures.show('mask', { url: 'blob:mask', widthPx: 10, heightPx: 10 });
    expect(note()).toBeNull();
    expect(runs).toBe(1);

    pictures.show('note', { url: 'blob:note', widthPx: 10, heightPx: 10 });
    expect(note()).toBe('blob:note');
    pictures.forget('note');
    expect(note()).toBeNull();
    expect(runs).toBe(3);
  });

  describe('the pictures of looks', () => {
    let made: number;

    beforeEach(() => {
      made = 0;
      vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:look-${++made}`);
    });

    it('draws a look once for every piece that looks so, and lets go of it once none does', async () => {
      const draw = vi.fn(async () => new Blob(['png']));

      const [first, second] = await Promise.all([
        pictures.pictureOfLook('<svg>pedestal</svg>', draw),
        pictures.pictureOfLook('<svg>pedestal</svg>', draw),
      ]);
      pictures.show('hero', { url: first!, widthPx: 50, heightPx: 50 });
      pictures.show('foe', { url: second!, widthPx: 50, heightPx: 50 });

      expect(draw).toHaveBeenCalledTimes(1);
      expect(second).toBe(first);
      pictures.forget('hero');
      expect(revoked).toEqual([]);
      expect(pictures.pictureOf('foe')?.url).toBe(first);
      pictures.forget('foe');
      expect(revoked).toEqual([first]);
    });

    it('draws a look afresh once nothing holds its picture', async () => {
      const draw = vi.fn(async () => new Blob(['png']));
      const first = await pictures.pictureOfLook('<svg>pedestal</svg>', draw);
      pictures.letGo(first!);

      const again = await pictures.pictureOfLook('<svg>pedestal</svg>', draw);

      expect(draw).toHaveBeenCalledTimes(2);
      expect(again).not.toBe(first);
    });

    it('draws different looks apart', async () => {
      const draw = vi.fn(async () => new Blob(['png']));

      const small = await pictures.pictureOfLook('<svg>small</svg>', draw);
      const large = await pictures.pictureOfLook('<svg>large</svg>', draw);

      expect(draw).toHaveBeenCalledTimes(2);
      expect(large).not.toBe(small);
    });

    it('keeps a piece’s picture when the piece is shown the same look again', async () => {
      const draw = async () => new Blob(['png']);
      const url = await pictures.pictureOfLook('<svg>pedestal</svg>', draw);
      pictures.show('hero', { url: url!, widthPx: 50, heightPx: 50 });

      const again = await pictures.pictureOfLook('<svg>pedestal</svg>', draw);
      pictures.show('hero', { url: again!, widthPx: 50, heightPx: 50 });

      expect(revoked).toEqual([]);
      pictures.forget('hero');
      expect(revoked).toEqual([url]);
    });

    it('holds nothing for a look that could not be drawn, and tries it again when asked again', async () => {
      const draw = vi.fn(async (): Promise<Blob | null> => null);

      expect(await pictures.pictureOfLook('<svg>broken</svg>', draw)).toBeNull();
      expect(await pictures.pictureOfLook('<svg>broken</svg>', draw)).toBeNull();
      expect(draw).toHaveBeenCalledTimes(2);
    });
  });

  it('counts a picture as being taken until it is, or until taking it fails', async () => {
    let finish!: (picture: Blob) => void;
    const taken = pictures.whileTaking(new Promise<Blob>((resolve) => (finish = resolve)));
    const failed = pictures.whileTaking(Promise.reject(new Error('no picture')));
    expect(pictures.taking()).toBe(2);

    await failed.catch(() => undefined);
    expect(pictures.taking()).toBe(1);
    finish(new Blob());
    await taken;
    expect(pictures.taking()).toBe(0);
  });
});
