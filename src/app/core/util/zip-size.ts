const END_SIGNATURE = 0x06054b50;
const ENTRY_SIGNATURE = 0x02014b50;
const END_LENGTH = 22;
const ENTRY_LENGTH = 46;
/** How far from its end the end of a zip may begin, a remark standing after it. */
const LONGEST_END = END_LENGTH + 0xffff;

/**
 * How large what is in a zip is once it is unpacked, in bytes, as the zip itself says at its end, so that one that would
 * unpack to far more than it looks is known before it is; null for what is no zip.
 */
export async function unpackedSizeOf(zip: Blob): Promise<number | null> {
  const from = Math.max(0, zip.size - LONGEST_END);
  const tail = new DataView(await zip.slice(from).arrayBuffer());
  let end = tail.byteLength - END_LENGTH;
  while (end >= 0 && tail.getUint32(end, true) !== END_SIGNATURE) end--;
  if (end < 0) return null;
  const [length, start] = [tail.getUint32(end + 12, true), tail.getUint32(end + 16, true)];
  const list = new DataView(await zip.slice(start, start + length).arrayBuffer());
  let size = 0;
  for (let at = 0; at + ENTRY_LENGTH <= list.byteLength;) {
    if (list.getUint32(at, true) !== ENTRY_SIGNATURE) return null;
    size += list.getUint32(at + 24, true);
    at += ENTRY_LENGTH + list.getUint16(at + 28, true) + list.getUint16(at + 30, true) + list.getUint16(at + 32, true);
  }
  return size;
}
