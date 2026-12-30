import { DestroyRef, inject, Injectable } from '@angular/core';
import { localDispatch } from '@axe/core/network/network-messaging';
import { bundledModelFileUrl, type BundledModelName, bundledModelName } from '@axe/core/storage/bundled-models';
import { calcSHA256Async } from '@axe/core/storage/file-reader-util';
import { MODEL_TYPE } from '@axe/core/storage/model-file';
import { ModelStorage } from '@axe/core/storage/model-storage';

/** How long a bundled model that could not be read is left before it is asked for again, in milliseconds. */
export const BUNDLED_MODEL_RETRY_MS = 30_000;

/**
 * How many bundled models are read at a time. They are by far the largest things the first table
 * draws, and a browser keeps only six ways open to a server over HTTP/1.1, which they would all take
 * from the code of the screens fetched beside them.
 */
export const BUNDLED_MODELS_AT_ONCE = 3;

/**
 * Reads the models bundled with the app from beside the page into the models held here, as the
 * table comes to draw a piece that names one or a light one stands for. Each seat reads its own, so none is waited for from
 * a peer, and a room that never draws one never reads it.
 */
@Injectable({ providedIn: 'root' })
export class BundledModelsService {
  private readonly modelStorage = inject(ModelStorage);
  /** The models that could not be read, each with when it is asked for again. */
  private readonly retries = new Map<string, ReturnType<typeof setTimeout>>();
  /** When each model was last asked for, in milliseconds of the page's clock. */
  private readonly askedAt = new Map<string, number>();
  /** The models being read now or waiting their turn to be. */
  private readonly reading = new Set<string>();
  /** The models waiting their turn, the first asked for first, each with the name its file has. */
  private readonly waiting: { readonly identifier: string; readonly name: BundledModelName }[] = [];
  private underWay = 0;
  /** When the models now on their way began to be read, and how many of them have come since. */
  private begunAt = 0;
  private come = 0;
  private readonly settled: (() => void)[] = [];

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      for (const retry of this.retries.values()) clearTimeout(retry);
      this.retries.clear();
    });
  }

  /**
   * Whether a model is bundled, not held here yet and still to come: not asked for yet, waiting its
   * turn, or being read now. One that could not be read is not, until it is asked for again.
   */
  isComing(identifier: string): boolean {
    if (!bundledModelName(identifier) || this.modelStorage.get(identifier)?.isReady) return false;
    return !this.askedAt.has(identifier) || this.reading.has(identifier);
  }

  /**
   * How long the models on their way are likely to take still, in milliseconds, going by how long those
   * read along with them took: none where none is on its way, and for ever where none has come yet.
   */
  remainingMs(): number {
    if (this.reading.size === 0) return 0;
    return this.come === 0 ? Infinity : ((performance.now() - this.begunAt) / this.come) * this.reading.size;
  }

  /** Calls back each time a model has been read in, or could not be. */
  onRead(listener: () => void): void {
    this.settled.push(listener);
  }

  /**
   * Reads a bundled model in, unless it is held here already, is on its way or was asked for a moment
   * ago; a model not bundled is left to come from peers. {@link BUNDLED_MODELS_AT_ONCE} are read at a
   * time and the rest wait their turn. Bytes that are not what the identifier names are not taken in.
   * A model that could not be read, as one asked for while the page was offline, is asked for again
   * once a while has passed, of itself: nothing else asks again for a model it is still missing.
   */
  read(identifier: string): void {
    const name = bundledModelName(identifier);
    if (!name || this.reading.has(identifier) || this.modelStorage.get(identifier)?.isReady) return;
    const asked = this.askedAt.get(identifier);
    if (asked !== undefined && performance.now() - asked < BUNDLED_MODEL_RETRY_MS) return;
    if (this.reading.size === 0) {
      this.begunAt = performance.now();
      this.come = 0;
    }
    this.reading.add(identifier);
    this.askedAt.set(identifier, performance.now());
    this.waiting.push({ identifier, name });
    this.readNext();
  }

  /** Reads the models waiting their turn, as many as there is room for. */
  private readNext(): void {
    while (this.underWay < BUNDLED_MODELS_AT_ONCE) {
      const next = this.waiting.shift();
      if (!next) return;
      this.underWay++;
      this.askedAt.set(next.identifier, performance.now());
      void this.readIn(next.identifier, next.name).then((given) => {
        this.underWay--;
        this.come++;
        this.reading.delete(next.identifier);
        if (!given) this.askAgainLater(next.identifier);
        this.readNext();
        for (const listener of this.settled) listener();
      });
    }
  }

  /**
   * Reads one model from beside the page into the models held here, and answers whether the server
   * gave it whole, whatever its bytes turned out to be. It is asked for as less pressing than the code and
   * the pictures asked for beside it, which the screen can do less without.
   */
  private async readIn(identifier: string, name: BundledModelName): Promise<boolean> {
    let given = false;
    try {
      const response = await fetch(bundledModelFileUrl(name), { priority: 'low' });
      if (!response.ok) return false;
      const bytes = await response.arrayBuffer();
      given = true;
      if ((await calcSHA256Async(bytes)) !== identifier) return true;
      const context = {
        identifier,
        name: `${name}.glb`,
        type: MODEL_TYPE,
        blob: new Blob([bytes], { type: MODEL_TYPE }),
        url: '',
      };
      this.modelStorage.add(context);
      localDispatch('UPDATE_MODEL_RESOURE', [context]);
    } catch {
      return given;
    }
    return true;
  }

  private askAgainLater(identifier: string): void {
    clearTimeout(this.retries.get(identifier));
    this.retries.set(
      identifier,
      setTimeout(() => {
        this.retries.delete(identifier);
        this.read(identifier);
      }, BUNDLED_MODEL_RETRY_MS)
    );
  }
}
