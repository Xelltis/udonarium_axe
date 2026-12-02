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
