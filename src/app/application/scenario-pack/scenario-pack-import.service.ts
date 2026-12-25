import { inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import * as MimeType from '@axe/core/storage/mime-type';
import { SCENARIO_PACK_TAG } from '@axe/core/storage/scenario-pack-archive';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';
import { CARRIED_IDENTIFIER, readCarrying } from '@axe/core/sync/carried-identifiers';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { xml2element } from '@axe/core/util/xml-util';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  carryRoomIdentifiers,
  comesWithApp,
  giveFreshIdentifiers,
  type PackItem,
  packItemsOf,
  type PackKind,
} from '@axe/domain/scenario-pack/scenario-pack';
import { ScenarioText } from '@axe/domain/scenario-text/scenario-text';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { clearOwnershipTree, forgetChosenViewers } from '@axe/domain/tabletop/ownership';
import { isPartOf } from '@axe/domain/tabletop/ride/ride-rules';
import { benchIdOf, locationOnBench } from '@axe/domain/tabletop/table-surface';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';

/** Where a piece brought in is put, among the things the room shares. */
const STORE = 'common';

/** The notes a save keeps of its pictures, sounds and models, with the attribute each entry names one by. */
const NOTE_FILES: Readonly<Record<string, string>> = {
  'imagetag.xml': 'imageIdentifier',
  'imagelink.xml': 'image',
  'audiotag.xml': 'audioIdentifier',
  'modeltag.xml': 'modelIdentifier',
};

/** The entries a room, or parts of a scenario, are read from. */
const DATA_ENTRIES: ReadonlySet<string> = new Set(['scenario.xml', 'data.xml']);

/** What a zip holds that may be added to the room, opened to be picked from. */
export interface PackContents {
  readonly fileName: string;
  /** Whether it is a whole room, of which some is picked, rather than parts written to be added. */
  readonly isRoom: boolean;
  readonly items: readonly PackItem[];
  readonly root: Element;
  readonly entries: readonly ZipEntry[];
}

/** What came of adding: how many things of each kind went in. */
export type PackAdded = ReadonlyMap<PackKind, number>;

function baseNameOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/** Opens zips of scenario parts, or of whole rooms, and adds what is picked from them to the room as it stands. */
@Injectable({ providedIn: 'root' })
export class ScenarioPackImportService {
  private readonly archiver = inject(FileArchiver);
  private readonly permission = inject(RolePermissionService);
  private readonly store = inject(ObjectStore);
  private readonly serializer = inject(ObjectSerializer);
  private readonly history = inject(TableHistoryService);

  /** Whether this seat may add what a zip holds, as it may bring in a room. */
  mayAdd(): boolean {
    return this.permission.canBringInRoom();
  }

  /** What a zip holds to pick from, or null where there is nothing, or nothing that can be read. */
  async open(entries: readonly ZipEntry[], fileName: string): Promise<PackContents | null> {
    for (const entry of entries) {
      if (!DATA_ENTRIES.has(baseNameOf(entry.name))) continue;
      const root = xml2element(await entry.blob.text());
      if (root?.tagName !== SCENARIO_PACK_TAG && root?.tagName !== 'room') continue;
      const isRoom = root.tagName === 'room';
      if (isRoom) carryRoomIdentifiers(root);
      const items = packItemsOf(root).filter(({ element }) => !isWrittenPart(element));
      return items.length > 0 ? { fileName, isRoom, items, root, entries } : null;
    }
    return null;
  }

  /** Whether something of its kind in the room goes by the name of one that may be added. */
  isNameTaken(item: PackItem): boolean {
    return (
      item.name !== '' &&
      this.store.getObjects().some((object) => {
        if (object.aliasName !== item.element.tagName) return false;
        const named = object as unknown as { name?: unknown; title?: unknown };
        return `${named.name || named.title || ''}`.trim() === item.name;
      })
    );
  }

  /**
   * Adds what was picked, the parts of a piece with it, to the room as it stands. Nothing already there is
   * changed or taken away: all that comes in goes by identifiers of its own, which what points at it is
   * given too, so the same zip may be added again and again.
   *
   * Nothing turns up on the table being played on. A piece goes among the things the room shares, but for
   * one waiting on a bench that came with its table; a card or a note is put out of sight for the game
   * master to bring out. It is one thing to take back.
   */
  async add(contents: PackContents, picked: ReadonlySet<string>): Promise<PackAdded> {
    if (!this.mayAdd()) return new Map();
    const root = contents.root.cloneNode(true) as Element;
    this.keepPicked(root, picked);
    const written = root.outerHTML;
    await this.takeInAssets(contents, written);
    giveFreshIdentifiers(root);
    return this.history.recordApart(() => GameObject.batch(() => this.read(root)));
  }

  private keepPicked(root: Element, picked: ReadonlySet<string>): void {
    const kept = new Set(
      packItemsOf(root)
        .filter(({ identifier, element }) => picked.has(identifier) || this.isPartOfPicked(element, picked))
        .map(({ element }) => element)
    );
    for (const child of Array.from(root.children)) {
      if (!kept.has(child) || this.isHereAlready(child)) child.remove();
    }
  }

  private isPartOfPicked(element: Element, picked: ReadonlySet<string>): boolean {
    return isWrittenPart(element) && picked.has(element.getAttribute('ridingOn') ?? '');
  }

  /** Whether something the app comes with is here already, which goes by one identifier in every room. */
  private isHereAlready(element: Element): boolean {
    return comesWithApp(element) && this.store.get(element.getAttribute('identifier') ?? '') !== null;
  }

  /**
   * Takes in the pictures and models the picked things name, and what was noted of those alone; and the
   * sounds of a pack, which go in under titles that say nothing of who plays them. Those a whole room was
   * kept with stay behind, as most are nothing to do with what was picked.
   */
  private async takeInAssets({ entries, isRoom }: PackContents, written: string): Promise<void> {
    const files: File[] = [];
    const notes: Element[] = [];
    for (const entry of entries) {
      const name = baseNameOf(entry.name);
      const noted = NOTE_FILES[name];
      if (noted) {
        const list = xml2element(await entry.blob.text());
        if (!list) continue;
        for (const note of Array.from(list.children)) {
          if (!written.includes(note.getAttribute(noted) || '\0')) note.remove();
        }
        if (list.children.length > 0) notes.push(list);
        continue;
      }
      if (name.endsWith('.xml')) continue;
      const stem = name.replace(/\.[^.]*$/, '');
      const type = entry.type || entry.blob.type || MimeType.type(name);
      const wanted = type.startsWith('audio/') ? !isRoom : written.includes(stem);
      if (wanted) files.push(new File([entry.blob], name, { type }));
    }
    await this.archiver.loadAssets(files);
    for (const list of notes) this.serializer.parseXml(list);
  }

  private read(root: Element): PackAdded {
    const added = new Map<PackKind, number>();
    // A table looked at as it was saved would take the whole room over to it as it came in.
    for (const table of root.querySelectorAll('game-table')) table.setAttribute('selected', 'false');
    const items = packItemsOf(root);
    const objects = readCarrying(() =>
      items.map(({ kind, element }) => ({
        kind,
        part: isWrittenPart(element),
        object: this.serializer.parseXml(element),
      }))
    );
    for (const { kind, part, object } of objects) {
      if (!object) continue;
      if (object instanceof ObjectNode) clearOwnershipTree(object);
      forgetChosenViewers([object]);
      this.putAway(object);
      if (object instanceof BoardScene) object.order = BoardScene.nextOrder();
      if (object instanceof ScenarioText) object.order = ScenarioText.nextOrder();
      if (!part) added.set(kind, (added.get(kind) ?? 0) + 1);
    }
    return added;
  }

  /** Puts what stood somewhere in its own room where it is out of the way here. */
  private putAway(object: GameObject): void {
    if (!(object instanceof TabletopObject) || object.parent !== null) return;
    if (object instanceof GameCharacter) {
      if (this.store.get(benchIdOf(object)) instanceof WhiteBoard) return;
      if (object.location.name === 'graveyard' || object.location.name === CONCEALED_LOCATION) return;
      object.location = locationOnBench(object.location, '');
      object.setLocation(STORE);
      return;
    }
    if (this.permission.isGameMaster()) object.setLocation(CONCEALED_LOCATION);
  }
}

/** Whether a saved piece is a part of another beside it, which goes where that one does. */
function isWrittenPart(element: Element): boolean {
  const ridingOn = element.getAttribute('ridingOn') ?? '';
  return (
    element.tagName === GameCharacter.aliasName &&
    isPartOf({
      id: element.getAttribute(CARRIED_IDENTIFIER) ?? '',
      ridingOn,
      rideSeat: element.getAttribute('rideSeat') ?? '',
    })
  );
}
