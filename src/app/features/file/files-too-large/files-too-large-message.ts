import { TranslateFn } from '@axe/application/i18n/translate.token';
import { FileTooLarge } from '@axe/core/event/domain-events';
import { MAX_LOADED_IMAGE_BYTES } from '@axe/core/storage/file-archiver';
import { MAX_MODEL_TRIANGLES } from '@axe/core/storage/gltf-facts';

const MEGA_BYTE = 1024 * 1024;

/**
 * What to tell the reader about the files a load found too large: how many pictures inside an
 * archive were made smaller to fit, and of those left out, the first one by name, how many more there
 * were, and how large each kind among them may be, a model in triangles as well as in bytes. The files
 * nothing could be made of are told of the same way.
 */
export function filesTooLargeMessage(
  files: readonly FileTooLarge[],
  t: TranslateFn,
  shrunk: readonly string[] = [],
  unread: readonly string[] = []
): string {
  return [shrunkMessage(shrunk, t), leftOutMessage(files, t), unreadMessage(unread, t)]
    .filter((said) => said.length > 0)
    .join(t('feature.file.tooLarge.sentenceSeparator'));
}

function shrunkMessage(shrunk: readonly string[], t: TranslateFn): string {
  if (shrunk.length === 0) return '';
  const params = { count: shrunk.length, mb: megabytes(MAX_LOADED_IMAGE_BYTES) };
  return shrunk.length === 1
    ? t('feature.file.tooLarge.shrunkOne', params)
    : t('feature.file.tooLarge.shrunkMany', params);
}

function leftOutMessage(files: readonly FileTooLarge[], t: TranslateFn): string {
  const [first] = files;
  if (!first) return '';
  const limits = new Map<FileTooLarge['kind'], number>();
  for (const file of files) if (!limits.has(file.kind)) limits.set(file.kind, file.limitBytes);
  const said = [...limits].map(([kind, bytes]) =>
    t(`feature.file.tooLarge.${kind}Limit`, {
      mb: megabytes(bytes),
      ...(kind === 'model' ? { triangles: MAX_MODEL_TRIANGLES.toLocaleString('en-US') } : {}),
    })
  );
  const params = { name: first.name, count: files.length - 1, limits: said.join(t('feature.file.tooLarge.separator')) };
  return files.length === 1 ? t('feature.file.tooLarge.one', params) : t('feature.file.tooLarge.many', params);
}

function unreadMessage(unread: readonly string[], t: TranslateFn): string {
  if (unread.length === 0) return '';
  const params = { name: unread[0], count: unread.length - 1 };
  return unread.length === 1
    ? t('feature.file.tooLarge.unreadOne', params)
    : t('feature.file.tooLarge.unreadMany', params);
}

function megabytes(bytes: number): number {
  return Math.round((bytes / MEGA_BYTE) * 10) / 10;
}
