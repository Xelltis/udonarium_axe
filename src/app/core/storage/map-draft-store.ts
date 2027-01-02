import { MAP_DRAFT_DATABASE } from '@axe/core/storage/app-database-names';
import { KeptDatabase } from '@axe/core/storage/kept-database';
import { blobFromStored, storedBytesOf } from '@axe/core/storage/stored-bytes';

/** A map somebody was still making when it was last kept, with what tells which table it was for. */
export interface MapDraft {
  readonly id: string;
  /** The table it was for, and what that table went by, as a room read from a file gives its tables new identifiers. */
  readonly table: string;
  readonly tableName: string;
  /** The picture on the floor of that table. */
  readonly tablePicture: string;
  readonly savedAt: number;
  /** How many changes it holds that the table was not given. */
  readonly waiting: number;
  /** The map itself, as a map file writes it. */
  readonly scene: string;
  /** What of the map the table had been given, as the map editor writes it. */
  readonly onTable: string;
  /** The pictures the map uses that are kept with it, by identifier. */
  readonly pictures: readonly string[];
}

const DRAFTS = 'drafts';
const PICTURES = 'pictures';

function pictureKey(draft: string, picture: string): string {
  return `${draft}/${picture}`;
}

/**
 * The maps still being made in this browser, kept so that closing the map editor or the page loses none
 * of them: read by this browser alone, and no part of a room. The pictures of a map are kept apart from
 * it, so that a map written again after every change does not write its pictures again. Where the browser
 * keeps nothing for the site every read comes to null and every write to false.
 */
export class MapDraftStore {
  private static _instance: MapDraftStore;

  /** The page's one store, made on first use. */
  static get instance(): MapDraftStore {
    MapDraftStore._instance ??= new MapDraftStore();
    return MapDraftStore._instance;
  }

  private readonly database = new KeptDatabase(MAP_DRAFT_DATABASE, 'Map draft', {
    [DRAFTS]: { keyPath: 'id' },
    [PICTURES]: {},
  });

  /** The write begun last, which a read waits for: the editor may be opened again as the map it was closed on is still being kept. */
  private written: Promise<unknown> = Promise.resolve();

  /** Forgets the open handle, so a test can start again against a fresh database. */
  reset(): void {
    this.database.reset();
  }

  /** Every map kept, the one kept last first; null where they cannot be read. */
  async list(): Promise<MapDraft[] | null> {
    await this.written;
    const kept = await this.database.transact([DRAFTS], 'readonly', (store) => {
      const request = store(DRAFTS).getAll() as IDBRequest<MapDraft[]>;
      return () => request.result;
    });
    return kept && [...kept].sort((a, b) => b.savedAt - a.savedAt);
  }

  /** Keeps a map in place of what was kept of it, with those of its pictures not kept with it yet; false where it could not be. */
  put(draft: MapDraft, pictures: ReadonlyMap<string, Blob>): Promise<boolean> {
    const done = this.write(draft, pictures);
    this.written = done;
    return done;
  }

  private async write(draft: MapDraft, pictures: ReadonlyMap<string, Blob>): Promise<boolean> {
    const files = await Promise.all([...pictures].map(async ([id, blob]) => [id, await storedBytesOf(blob)] as const));
    const done = await this.database.transact([DRAFTS, PICTURES], 'readwrite', (store) => {
      store(DRAFTS).put(draft);
      for (const [id, file] of files) store(PICTURES).put(file, pictureKey(draft.id, id));
      return () => true;
    });
    return done === true;
  }

  /** The pictures kept with a map, by identifier; those that cannot be read are left out. */
  async picturesOf({ id, pictures }: MapDraft): Promise<ReadonlyMap<string, Blob>> {
    if (pictures.length < 1) return new Map();
    const kept = await this.database.transact([PICTURES], 'readonly', (store) => {
      const requests = pictures.map(
        (picture) => [picture, store(PICTURES).get(pictureKey(id, picture)) as IDBRequest<unknown>] as const
      );
      return () => requests.map(([picture, request]) => [picture, blobFromStored(request.result)] as const);
    });
    return new Map((kept ?? []).flatMap(([picture, blob]) => (blob ? [[picture, blob] as const] : [])));
  }

  /** Drops a map for good, with its pictures. */
  async remove({ id, pictures }: Pick<MapDraft, 'id' | 'pictures'>): Promise<boolean> {
    const done = await this.database.transact([DRAFTS, PICTURES], 'readwrite', (store) => {
      store(DRAFTS).delete(id);
      for (const picture of pictures) store(PICTURES).delete(pictureKey(id, picture));
      return () => true;
    });
    return done === true;
  }
}
