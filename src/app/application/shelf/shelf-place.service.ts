import { inject, Injectable } from '@angular/core';
import { RoomSnapshotService } from '@axe/application/file/room-snapshot.service';
import { SavedAssetsService } from '@axe/application/file/saved-assets.service';
import type { PointerCoordinate } from '@axe/application/input/pointer-device.service';
import { WHOLE_SHEET_TAG } from '@axe/application/shelf/shelf.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { TabletopService, type WrittenThing } from '@axe/application/tabletop/tabletop.service';
import { TabletopActionService } from '@axe/application/tabletop/tabletop-action.service';
import { ALONG_DATA_FILE, FileArchiver } from '@axe/core/storage/file-archiver';
import type { ShelfEntry } from '@axe/core/storage/shelf-store';
import { xml2element } from '@axe/core/util/xml-util';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { PIECE_SETTING_SECTIONS } from '@axe/domain/character/piece-setting';
import type { DataElement } from '@axe/domain/data/data-element';
import { appendWrittenSheet } from '@axe/domain/data/data-element-templates';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';

/** Where a thing stood on the table it was saved from, in table px. */
interface Stood {
  readonly x: number;
  readonly y: number;
}

type Files = readonly File[];

/** Brings what is kept as files, on the shelf or copied, into the room. */
@Injectable({ providedIn: 'root' })
export class ShelfPlaceService {
  private readonly assets = inject(SavedAssetsService);
  private readonly tabletop = inject(TabletopService);
  private readonly tabletopAction = inject(TabletopActionService);
  private readonly history = inject(TableHistoryService);
  private readonly archiver = inject(FileArchiver);
  private readonly snapshots = inject(RoomSnapshotService);

  /**
   * Lays copies of things at a point of the table, standing against each other as they did, their middle at
   * the point, as one action to take back. Each is brought in as a file dropped there is:
   * a character goes to whoever laid it, in no party. Answers what was made.
   */
  async lay(things: readonly Files[], at: PointerCoordinate): Promise<TabletopObject[]> {
    await this.takeInAssets(things);
    const written = (await Promise.all(things.map(readThing))).filter((thing) => thing !== null);
    const [xs, ys] = [written.map(({ x }) => x), written.map(({ y }) => y)];
    const from = { x: midway(xs), y: midway(ys) };
    const laid = written.map(({ xmlElement, along, x, y }) => ({
      xmlElement,
      along,
      at: { x: at.x + x - from.x, y: at.y + y - from.y, z: at.z },
    }));
    return this.tabletop.bringInWritten(laid).filter((object) => object instanceof TabletopObject);
  }

  /**
   * Adds a kept sheet to the end of each of these characters' own, but for the settings of the piece it was
   * of. Answers whether there was anything to add.
   */
  async fillIn(files: Files, entry: ShelfEntry, characters: readonly GameCharacter[]): Promise<boolean> {
    const sheet = await this.sheetOf(files);
    if (!sheet) return false;
    return this.history.recordApart(() => {
      const added = characters.map((character) => {
        const { detailDataElement: detail } = character;
        return detail ? addSheet(detail, sheet, entry) : 0;
      });
      return added.some((count) => count > 0);
    });
  }

  /** Makes a new character with a kept sheet for its own at a point of the table, or null where it cannot be read. */
  async makeWith(files: Files, entry: ShelfEntry, at: PointerCoordinate): Promise<GameCharacter | null> {
    const sheet = await this.sheetOf(files);
    if (!sheet) return null;
    return this.history.recordApart(() => {
      const character = this.tabletopAction.createGameCharacterWith(at, entry.name, '');
      const { detailDataElement: detail } = character;
      if (!detail) return character;
      for (const section of [...detail.children] as DataElement[]) {
        if (!PIECE_SETTING_SECTIONS.has(section.name)) section.destroy();
      }
      addSheet(detail, sheet, entry);
      return character;
    });
  }

  /** Opens a kept room in the place of the one in play, once the reader has agreed to it. */
  openRoom(files: Files): Promise<boolean> {
    return this.snapshots.openArchive(() => this.archiver.createZipBlobAsync([...files]));
  }

  private takeInAssets(things: readonly Files[]): Promise<void> {
    return this.assets.takeIn(things.flat().map((file) => ({ name: file.name, blob: file, type: file.type })));
  }

  private async sheetOf(files: Files): Promise<Element | null> {
    await this.takeInAssets([files]);
    return readXml(files, 'data.xml');
  }
}

/** Adds a kept sheet to the end of a character's, and answers how many parts of it went in. */
function addSheet(detail: DataElement, sheet: Element, entry: ShelfEntry): number {
  return appendWrittenSheet(detail, sheet, entry.tag === WHOLE_SHEET_TAG, PIECE_SETTING_SECTIONS).length;
}

async function readThing(files: Files): Promise<(WrittenThing & Stood) | null> {
  const xmlElement = await readXml(files, 'data.xml');
  if (!xmlElement) return null;
  const along = (await readXml(files, ALONG_DATA_FILE)) ?? undefined;
  const placed = (name: string) => Number(xmlElement.getAttribute(`location.${name}`)) || 0;
  return { xmlElement, along, x: placed('x'), y: placed('y') };
}

async function readXml(files: Files, name: string): Promise<Element | null> {
  const file = files.find((one) => one.name === name);
  return file ? xml2element(await file.text()) : null;
}

function midway(values: readonly number[]): number {
  return values.length > 0 ? (Math.min(...values) + Math.max(...values)) / 2 : 0;
}
