/**
 * Why a file of another site could not be fetched: the site does not let pages of others read it, or cannot be
 * reached, which a browser does not tell apart (`blocked`); it is not there any more (`gone`); the site answered
 * otherwise than with it (`refused`); or it is larger than is taken (`tooLarge`).
 */
export type FetchFileProblem = 'blocked' | 'gone' | 'refused' | 'tooLarge';

export class FetchFileError extends Error {
  constructor(readonly problem: FetchFileProblem) {
    super(`could not fetch the file: ${problem}`);
    this.name = 'FetchFileError';
  }
}

export interface FetchFileOptions {
  /** The most bytes taken; one that turns out larger is given up on at once. */
  readonly maxBytes: number;
  readonly signal?: AbortSignal;
  /** Told how much has come so far. */
  readonly onProgress?: (received: number) => void;
}

/**
 * Fetches a file of another site as it is, telling that site nothing of this page or of who reads it: no cookies go
 * along and no referrer. Rejects with a {@link FetchFileError}, or as aborted where it was called off.
 */
export async function fetchFile(url: string, { maxBytes, signal, onProgress }: FetchFileOptions): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch (reason) {
    if (signal?.aborted) throw reason;
    throw new FetchFileError('blocked');
  }
  if (response.status === 404 || response.status === 410) throw new FetchFileError('gone');
  if (!response.ok) throw new FetchFileError('refused');
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel();
    throw new FetchFileError('tooLarge');
  }
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let received = 0;
  const reader = response.body?.getReader();
  try {
    for (let part = await reader?.read(); part && !part.done; part = await reader?.read()) {
      received += part.value.byteLength;
      if (received > maxBytes) {
        await reader?.cancel();
        throw new FetchFileError('tooLarge');
      }
      parts.push(part.value);
      onProgress?.(received);
    }
  } catch (reason) {
    if (signal?.aborted || reason instanceof FetchFileError) throw reason;
    throw new FetchFileError('blocked');
  }
  return new Blob(parts, { type: response.headers.get('content-type') ?? '' });
}
