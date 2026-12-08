import { editedName, withoutExtension } from '@axe/core/util/file-name';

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
