import { Unzip, UnzipInflate } from 'fflate';

export interface StreamUnzipOptions {
  /** The most bytes any one entry may come to, past which the whole is given up on. */
  readonly maxEntryBytes: number;
}

/**
 * Takes the entries out of a zip as its bytes come in, each handed on as soon as it is whole, in the order they stand
 * in it. Bytes are pushed as they come, and `end` says that no more will: it throws where the zip was cut short.
 */
export class StreamUnzip {
  private readonly unzip: Unzip;
  private open = 0;
  private failed: unknown = null;

  constructor(onEntry: (name: string, bytes: Uint8Array<ArrayBuffer>) => void, { maxEntryBytes }: StreamUnzipOptions) {
    this.unzip = new Unzip((file) => {
      if (file.name.endsWith('/')) return;
      const parts: Uint8Array[] = [];
      let size = 0;
      this.open++;
      file.ondata = (error, chunk, isLast) => {
        size += chunk?.byteLength ?? 0;
        if (error || size > maxEntryBytes) {
          this.failed ??= error ?? new Error(`the entry ${file.name} is too large`);
          return;
        }
        parts.push(chunk);
        if (!isLast) return;
        this.open--;
        onEntry(file.name, joined(parts, size));
      };
      file.start();
    });
    this.unzip.register(UnzipInflate);
  }

  push(bytes: Uint8Array): void {
    this.unzip.push(bytes, false);
    if (this.failed) throw this.failed;
  }

  end(): void {
    this.unzip.push(new Uint8Array(0), true);
    if (this.failed) throw this.failed;
    if (this.open > 0) throw new Error('the zip was cut short');
  }
}

function joined(parts: readonly Uint8Array[], size: number): Uint8Array<ArrayBuffer> {
  const whole = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.byteLength;
  }
  return whole;
}
