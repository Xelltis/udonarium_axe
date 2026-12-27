import { deflateSync } from 'node:zlib';

/** A colour of a picture, with how opaque it is after it where the picture has any clearness, each out of 255. */
type Pixel = readonly [number, number, number] | readonly [number, number, number, number];

/** A PNG picture of one colour, of the size given. */
export function solidPng(width: number, height: number, rgb: [number, number, number]): Buffer {
  return drawnPng(width, height, () => rgb);
}

/** A PNG picture of the size given, each of its pixels asked for; all of them opaque, or none told so. */
export function drawnPng(width: number, height: number, pixelAt: (x: number, y: number) => Pixel): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes: Buffer) => {
    let c = 0xffffffff;
    for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = pixelAt(0, 0).length === 4 ? 6 : 2;
  const rowAt = (y: number) => [0, ...Array.from({ length: width }, (_, x) => pixelAt(x, y)).flat()];
  const pixels = deflateSync(Buffer.concat(Array.from({ length: height }, (_, y) => Buffer.from(rowAt(y)))));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', pixels),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
