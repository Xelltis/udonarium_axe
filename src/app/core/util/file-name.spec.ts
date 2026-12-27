import { editedName, fileNameOf, withoutExtension } from '@axe/core/util/file-name';

describe('a file name without its extension', () => {
  it('takes off the last extension and nothing before it', () => {
    expect(withoutExtension('cat.png')).toBe('cat');
    expect(withoutExtension('cat.final.webp')).toBe('cat.final');
  });

  it('leaves a name without an extension, and a dot that belongs to a folder, as they are', () => {
    expect(withoutExtension('README')).toBe('README');
    expect(withoutExtension('v1.2/cat')).toBe('v1.2/cat');
    expect(withoutExtension('v1.2\\cat')).toBe('v1.2\\cat');
  });
});

describe('the name a picture written out again is stored under', () => {
  it('keeps its own name with the extension of the type it came out as', () => {
    expect(editedName('portrait.jpg')).toBe('portrait.png');
    expect(editedName('portrait.jpg', 'image/webp')).toBe('portrait.webp');
    expect(editedName('.png')).toBe('image.png');
  });

  it('never takes the hash of the picture it came from', () => {
    const hash = 'a'.repeat(64);
    expect(editedName(`${hash}.webp`)).toBe(`${hash}-edited.png`);
  });
});

describe('fileNameOf', () => {
  it('tells a picture the app comes with, and one linked from elsewhere, by the last part of its address', () => {
    expect(fileNameOf('./assets/images/dice/4_dice/4_dice[1].png')).toBe('4_dice[1].png');
    expect(fileNameOf('https://example.com/a/%E7%AB%9C.webp?size=2#top')).toBe('竜.webp');
    expect(fileNameOf('https://example.com/')).toBe('example.com');
  });

  it('tells a file given no name by the address it is drawn from, and one held in the browser by nothing', () => {
    expect(fileNameOf('', './assets/images/piece_knight.webp')).toBe('piece_knight.webp');
    expect(fileNameOf('騎士.png', './assets/images/piece_knight.webp')).toBe('騎士.png');
    expect(fileNameOf('', 'blob:http://localhost/3f2a')).toBe('');
    expect(fileNameOf('', 'data:image/png;base64,AAAA')).toBe('');
  });

  it('leaves the name of a file as it was given, strokes and all', () => {
    expect(fileNameOf('昼/夜.png')).toBe('昼/夜.png');
    expect(fileNameOf('')).toBe('');
    expect(fileNameOf('./%E0%A4%A.png')).toBe('%E0%A4%A.png');
  });
});
