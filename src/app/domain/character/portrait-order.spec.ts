import { arrangePictures, movedBeside, placesAfter, renumberPortraitCalls } from '@axe/domain/character/portrait-order';
import { DataElement } from '@axe/domain/data/data-element';

describe('movedBeside()', () => {
  const list = ['a', 'b', 'c', 'd', 'e'];

  it('puts what is moved on the side of the one it was dropped on, in the order it stood in', () => {
    expect(movedBeside(list, ['a'], 'd', 'after')).toEqual(['b', 'c', 'd', 'a', 'e']);
    expect(movedBeside(list, ['e'], 'b', 'before')).toEqual(['a', 'e', 'b', 'c', 'd']);
    expect(movedBeside(list, ['d', 'a'], 'c', 'before')).toEqual(['b', 'a', 'd', 'c', 'e']);
  });

  it('is nothing where the list is left as it was, or it was dropped on itself or on what is not there', () => {
    expect(movedBeside(list, ['b'], 'a', 'after')).toBeNull();
    expect(movedBeside(list, ['b'], 'c', 'before')).toBeNull();
    expect(movedBeside(list, ['b'], 'b', 'after')).toBeNull();
    expect(movedBeside(list, ['b'], 'x', 'after')).toBeNull();
  });
});

describe('arrangePictures()', () => {
  /** A list of pictures named as the letters say. */
  function listOf(letters: string): DataElement {
    const images = DataElement.create('image', '', {}, `images-${letters}-${Math.random()}`);
    images.initialize();
    for (const letter of letters)
      images.appendChild(DataElement.create('imageIdentifier', letter, { type: 'image' }, ''));
    return images;
  }

  const read = (images: DataElement) => images.children.map((picture) => (picture as DataElement).value).join('');
  const ordered = (images: DataElement, letters: string) =>
    [...letters].map((letter) => images.children.find((one) => (one as DataElement).value === letter) as DataElement);

  it.each(['edcba', 'bcdea', 'eabcd', 'acbed', 'cdabe'])('puts the pictures in the order %s', (letters) => {
    const images = listOf('abcde');

    arrangePictures(images, ordered(images, letters));

    expect(read(images)).toBe(letters);
  });

  it('moves the one picture that has moved, up the list as well as down it', () => {
    for (const letters of ['bcdefgha', 'habcdefg']) {
      const images = listOf('abcdefgh');
      const moved = vi.spyOn(images, 'insertBefore');
      const appended = vi.spyOn(images, 'appendChild');

      arrangePictures(images, ordered(images, letters));

      expect(read(images)).toBe(letters);
      expect(moved.mock.calls.length + appended.mock.calls.length).toBe(1);
    }
  });

  it('leaves a picture the order says nothing of after the others', () => {
    const images = listOf('abcd');

    arrangePictures(images, ordered(images, 'dca'));

    expect(read(images)).toBe('dcab');
  });
});

describe('renumberPortraitCalls()', () => {
  /** The first of four pictures moved to the end: what was first is fourth, and the others one earlier. */
  const movedTo = placesAfter(['a', 'b', 'c', 'd'], ['b', 'c', 'd', 'a']);

  it('has a line go on naming the portrait it named by its number, counted from 1', () => {
    expect(renumberPortraitCalls('「行くぞ」 @1\n「待て」　＠3\n「笑う」 @笑顔', movedTo)).toEqual({
      text: '「行くぞ」 @4\n「待て」　＠2\n「笑う」 @笑顔',
      changed: 2,
    });
  });

  it('does the same for a line that sets what the piece shows, counted from 0, and not for one that sets a target’s', () => {
    expect(renumberPortraitCalls(':ICON=0 変身\n:HP-3 :ICON=2 @2\nt:ICON=1', movedTo)).toEqual({
      text: ':ICON=3 変身\n:HP-3 :ICON=1 @1\nt:ICON=1',
      changed: 3,
    });
  });

  it('leaves a number that names no picture, and a line with none, as they are', () => {
    const text = 'メール mail@3\n「…」 @9\n// 立ち絵 1\n2d6+3';
    expect(renumberPortraitCalls(text, movedTo)).toEqual({ text, changed: 0 });
  });
});
