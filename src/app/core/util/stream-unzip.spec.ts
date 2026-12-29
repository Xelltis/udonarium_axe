import { StreamUnzip } from '@axe/core/util/stream-unzip';
import { strFromU8, strToU8, zipSync } from 'fflate';

describe('StreamUnzip', () => {
  const zip = zipSync(
    { 'first.json': strToU8('{"a":1}'), 'folder/': new Uint8Array(0), 'folder/second.txt': strToU8('さ'.repeat(4000)) },
    { level: 6 }
  );

  function read(bytes: Uint8Array, step: number, maxEntryBytes = 1_000_000) {
    const came: string[] = [];
    const firstAt = { bytes: -1 };
    const unzip = new StreamUnzip(
      (name, entry) => {
        if (came.length < 1) firstAt.bytes = pushed;
        came.push(`${name}:${strFromU8(entry).length}`);
      },
      { maxEntryBytes }
    );
    let pushed = 0;
    for (let at = 0; at < bytes.length; at += step) {
      pushed = Math.min(bytes.length, at + step);
      unzip.push(bytes.slice(at, pushed));
    }
    unzip.end();
    return { came, firstAt: firstAt.bytes };
  }

  it('hands on each entry in turn, however the bytes come in', () => {
    const whole = ['first.json:7', 'folder/second.txt:4000'];
    for (const step of [7, 64, zip.length]) expect(read(zip, step).came).toEqual(whole);
  });

  it('hands on the first before the rest is here', () => {
    expect(read(zip, 8).firstAt).toBeLessThan(zip.length / 2);
  });

  it('says so where the zip was cut short in the middle of an entry', () => {
    const second = strFromU8(zip, true).indexOf('folder/second.txt') + 'folder/second.txt'.length;
    expect(() => read(zip.slice(0, second + 8), 80)).toThrow();
  });

  it('gives up on an entry that comes to more than is taken', () => {
    expect(() => read(zip, 64, 1000)).toThrow(/too large/);
  });
});
