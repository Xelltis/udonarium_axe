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

export interface StreamFileOptions extends Omit<FetchFileOptions, 'onProgress'> {
  /** Given each stretch of the file as it comes in, with how much has come so far. */
  readonly onBytes: (bytes: Uint8Array<ArrayBuffer>, received: number) => void;
}

/**
 * Fetches a file of another site as it is, telling that site nothing of this page or of who reads it: no cookies go
 * along and no referrer. Rejects with a {@link FetchFileError}, or as aborted where it was called off.
 */
export async function fetchFile(url: string, { onProgress, ...options }: FetchFileOptions): Promise<Blob> {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const type = await streamFile(url, {
    ...options,
    onBytes: (bytes, received) => {
      parts.push(bytes);
      onProgress?.(received);
    },
  });
  return new Blob(parts, { type });
}

/**
 * Fetches a file as {@link fetchFile} does and hands it on as it comes in, for what can be begun on before the last of
 * it is here. Answers what kind of file the site says it is. What the reader of its bytes throws ends the fetching.
 */
export async function streamFile(url: string, { maxBytes, signal, onBytes }: StreamFileOptions): Promise<string> {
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
  const reader = response.body?.getReader();
  const next = async () => {
    try {
      return await reader?.read();
    } catch (reason) {
      if (signal?.aborted) throw reason;
      throw new FetchFileError('blocked');
    }
  };
  let received = 0;
  for (let part = await next(); part && !part.done; part = await next()) {
    received += part.value.byteLength;
    try {
      if (received > maxBytes) throw new FetchFileError('tooLarge');
      onBytes(part.value, received);
    } catch (reason) {
      await reader?.cancel();
      throw reason;
    }
  }
  return response.headers.get('content-type') ?? '';
}
