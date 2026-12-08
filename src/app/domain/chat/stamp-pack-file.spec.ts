import { STAMP_PACK_MARKER } from '@axe/core/storage/stamp-pack-archive';
import {
  readStampPackFile,
  STAMP_PACK_FILE_VERSION,
  stampPackFileName,
  writeStampPackFile,
} from '@axe/domain/chat/stamp-pack-file';

describe('the description of a stamp set in a zip', () => {
  const pack = {
    name: 'ねこ',
    stamps: [
      { name: 'にゃー', file: 'a.webp' },
      { name: 'Mr.Cat', file: 'b.png' },
    ],
  };

  it('is marked as a stamp set, with its version, and reads back as the same set', () => {
    const text = writeStampPackFile(pack);

    expect(JSON.parse(text)).toEqual({ kind: STAMP_PACK_MARKER, version: STAMP_PACK_FILE_VERSION, ...pack });
    expect(readStampPackFile(text)).toEqual({ kind: 'pack', pack });
  });

  it('reads as no set where it is not marked as one', () => {
    expect(readStampPackFile('not json')).toEqual({ kind: 'notAPack' });
    expect(readStampPackFile('[]')).toEqual({ kind: 'notAPack' });
    expect(readStampPackFile(JSON.stringify({ ...pack, version: 1 }))).toEqual({ kind: 'notAPack' });
    expect(readStampPackFile(JSON.stringify({ kind: 'udonarium-axe-skin', version: 1, ...pack }))).toEqual({
      kind: 'notAPack',
    });
  });

  it('turns away a set a later version wrote', () => {
    const later = JSON.stringify({ kind: STAMP_PACK_MARKER, version: STAMP_PACK_FILE_VERSION + 1, ...pack });

    expect(readStampPackFile(later)).toEqual({ kind: 'tooNew' });
  });

  it('reads a set marked as one that does not hold one as broken', () => {
    const marked = (fields: Record<string, unknown>) =>
      readStampPackFile(JSON.stringify({ kind: STAMP_PACK_MARKER, version: 1, name: 'ねこ', stamps: [], ...fields }));

    expect(marked({ version: 'one' })).toEqual({ kind: 'broken' });
    expect(marked({ version: 0 })).toEqual({ kind: 'broken' });
    expect(marked({ stamps: 'a.webp' })).toEqual({ kind: 'broken' });
    expect(marked({ stamps: [null] })).toEqual({ kind: 'broken' });
    expect(marked({ stamps: [{ name: 'にゃー' }] })).toEqual({ kind: 'broken' });
    expect(marked({ stamps: [{ name: 'にゃー', file: '  ' }] })).toEqual({ kind: 'broken' });
  });

  it('reads a name that is not text as none', () => {
    const read = readStampPackFile(
      JSON.stringify({ kind: STAMP_PACK_MARKER, version: 1, name: 3, stamps: [{ name: null, file: 'a.webp' }] })
    );

    expect(read).toEqual({ kind: 'pack', pack: { name: '', stamps: [{ name: '', file: 'a.webp' }] } });
  });

  it('names the zip after the set, in a name any file system takes', () => {
    expect(stampPackFileName('ねこ')).toBe('ねこ.axe-stamps.zip');
    expect(stampPackFileName('a/b:c?')).toBe('abc.axe-stamps.zip');
    expect(stampPackFileName('  ')).toBe('stamps.axe-stamps.zip');
  });
});
