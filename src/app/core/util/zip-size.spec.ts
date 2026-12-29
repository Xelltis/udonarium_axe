import { createZipBlob } from '@axe/core/storage/zip-archive';
import { unpackedSizeOf } from '@axe/core/util/zip-size';

describe('how large a zip is once it is unpacked', () => {
  it('is told without unpacking it, whatever it is packed to', async () => {
    const zip = await createZipBlob([new File(['0'.repeat(500_000)], 'a.txt'), new File(['12345'], 'b/c.txt')]);
    expect(zip.size).toBeLessThan(10_000);
    expect(await unpackedSizeOf(zip)).toBe(500_005);
  });

  it('is unknown of what is no zip', async () => {
    expect(await unpackedSizeOf(new Blob(['no zip at all, but long enough to hold an end']))).toBeNull();
    expect(await unpackedSizeOf(new Blob([]))).toBeNull();
  });
});
