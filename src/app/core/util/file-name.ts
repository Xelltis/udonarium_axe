/**
 * A file's name without its extension: the last dot and what follows it, where that holds no path
 * separator, so a folder with a dot in its name keeps it. A name without an extension comes back as
 * it is.
 */
export function withoutExtension(fileName: string): string {
  return fileName.replace(/\.[^./\\]+$/, '');
}

/**
 * The name a picture written out again is stored under: its own, with the extension of the type it
 * was written out as. A name that is a picture's hash, as a room's archive names them, is marked, or
 * the picture would be stored under the hash of the one it came from.
 */
export function editedName(name: string, type = 'image/png'): string {
  const extension = type === 'image/webp' ? 'webp' : 'png';
  const base = withoutExtension(name);
  if (base.length === 0) return `image.${extension}`;
  return /^[0-9a-f]{64}$/.test(base) ? `${base}-edited.${extension}` : `${base}.${extension}`;
}

/**
 * What a file is told by on the screen: its own name, and for one that goes by a path or an address, as a picture
 * the app comes with or one linked from elsewhere, the last part of it, which is what tells it from the next.
 * One given no name goes by the address it is drawn from (`address`), unless it is held in the browser: the
 * address of such a file says nothing of it, and it goes by none.
 */
export function fileNameOf(name: string, address: string = ''): string {
  if (name === '') return address === '' || /^(?:blob|data):/i.test(address) ? '' : fileNameOf(address);
  if (!/^(\.{0,2}\/|[a-z][a-z\d+.-]*:\/\/)/i.test(name)) return name;
  const last = name
    .replace(/[?#].*$/, '')
    .split('/')
    .filter((part) => part !== '')
    .at(-1);
  if (!last) return name;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}
