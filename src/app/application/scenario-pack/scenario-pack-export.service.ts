import { inject, Injectable } from '@angular/core';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { AudioFile } from '@axe/core/storage/audio-file';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { writeCarrying } from '@axe/core/sync/carried-identifiers';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DiceTable } from '@axe/domain/dice/dice-table';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { CutIn } from '@axe/domain/media/cut-in';
import {
  isDrawnIdentifier,
  mentionsOf,
  type PackKind,
  writeScenarioPack,
} from '@axe/domain/scenario-pack/scenario-pack';
import { ScenarioText } from '@axe/domain/scenario-text/scenario-text';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { piecesByKey, sceneCastOf } from '@axe/domain/scene/scene-cast';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { everySwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TextNote } from '@axe/domain/tabletop/text-note';

/** One thing of the room that may go into a pack of a scenario's parts. */
export interface PackCandidate {
  readonly kind: PackKind;
  readonly identifier: string;
  readonly name: string;
  readonly folder: string;
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

/** Whether a cut-in or an effect was made in a room, and is not one of those the app comes with. */
function isMadeHere(object: GameObject): boolean {
  return isDrawnIdentifier(object.identifier);
}

/** Where a thing stands, which a part leaves behind: a table it stood on is none of what it uses. */
const PLACE_ATTRIBUTES = /\slocation\.\w+="[^"]*"/g;

/** What the written data comes to once it is packed, as against its length: pictures are packed already. */
const XML_PACKED = 0.15;

/** The rows of a sheet, which nothing outside it points at. */
const ROW_ALIAS = 'data';

/** How far up the things a thing is held in are followed. */
const MOST_HOLDERS = 64;

/**
 * The parts of the room a game master may write out to be added to another room, as they stood when it was
 * opened: what there is, what each uses of the rest, how much it comes to, and writing it. What each writes
 * is worked out once and kept, as a table with all that stands on it is long.
 */
export class ScenarioPackSource {
  private readonly objects = new Map<string, GameObject>();
  private readonly written = new Map<string, string>();
  private readonly used = new Map<string, readonly string[]>();
  /** Finds a mention of what goes by a set name, as the things the first room is laid out with do. */
  private readonly setNames: RegExp | null;
  readonly candidates: readonly PackCandidate[];

  constructor(
    private readonly store: ObjectStore,
    private readonly saves: SaveDataService,
    private readonly audios: readonly AudioFile[]
  ) {
    this.candidates = this.gather();
    const named = store.getObjects().filter((object) => object.aliasName !== ROW_ALIAS);
    this.setNames = mentionsOf(named.map(({ identifier }) => identifier).filter((one) => !one.match(UUID)));
  }

  /** What a part uses of the others, by identifier: what it points at, or plays by name. */
  usedIn(identifier: string): readonly string[] {
    const known = this.used.get(identifier);
    if (known) return known;
    const object = this.objects.get(identifier);
    if (!object) return [];
    const found = new Set<string>();
    const xml = this.xmlOf(identifier).replace(PLACE_ATTRIBUTES, '');
    const mentions = [...(xml.match(UUID) ?? []), ...(this.setNames ? (xml.match(this.setNames) ?? []) : [])];
    for (const mentioned of new Set(mentions)) {
      const holder = this.candidateHolding(mentioned);
      if (holder) found.add(holder);
    }
    if (object instanceof BoardScene) for (const piece of this.castOf(object)) found.add(piece);
    for (const cue of this.cuesIn(object)) found.add(cue);
    found.delete(identifier);
    const used = [...found].filter((one) => this.objects.has(one));
    this.used.set(identifier, used);
    return used;
  }

  /** The music and sounds some parts name, held here in full. */
  audiosOf(identifiers: Iterable<string>): AudioFile[] {
    const xml = [...identifiers].map((identifier) => this.xmlOf(identifier)).join('');
    return this.audios.filter((audio) => !audio.isHidden && audio.blob !== null && xml.includes(audio.identifier));
  }

  /** How many bytes the parts come to, their pictures and 3D models among them, and the sounds given. */
  sizeOf(identifiers: readonly string[], audios: readonly AudioFile[]): number {
    const xml = identifiers.map((identifier) => this.xmlOf(identifier)).join('');
    const { images, models } = this.saves.assetsNamedIn(xml, this.carriersOf(identifiers));
    const blobs = [...images, ...models, ...audios].map((asset) => asset.blob?.size ?? 0);
    return blobs.reduce((sum, size) => sum + size, Math.round(xml.length * XML_PACKED));
  }

  /** Writes the parts into a zip and hands it to the reader. */
  save(
    identifiers: readonly string[],
    audios: readonly AudioFile[],
    fileName: string,
    progress?: (percent: number) => void
  ): Promise<void> {
    const xml = writeScenarioPack(identifiers.map((identifier) => this.xmlOf(identifier)));
    return this.saves.saveScenarioPackAsync(xml, this.carriersOf(identifiers), audios, fileName, progress);
  }

  /** What a part is written as, with every identifier carried, and the parts of a piece after their body. */
  private xmlOf(identifier: string): string {
    const known = this.written.get(identifier);
    if (known !== undefined) return known;
    const object = this.objects.get(identifier);
    const all = object instanceof GameCharacter ? [object, ...object.partsAlong()] : object ? [object] : [];
    const xml = writeCarrying(() => all.map((one) => one.toXml()).join(''));
    this.written.set(identifier, xml);
    return xml;
  }

  private carriersOf(identifiers: readonly string[]): unknown[] {
    const treeOf = (object: GameObject): GameObject[] => [
      object,
      ...(object instanceof ObjectNode ? object.children.flatMap(treeOf) : []),
    ];
    return identifiers.flatMap((identifier) => {
      const object = this.objects.get(identifier);
      return object ? treeOf(object) : [];
    });
  }

  /** The candidate a thing is, or is held in, as a block is in its table. */
  private candidateHolding(identifier: string): string | null {
    let thing: unknown = this.store.get(identifier);
    for (let depth = 0; depth < MOST_HOLDERS && thing instanceof GameObject; depth++) {
      if (this.objects.has(thing.identifier)) return thing.identifier;
      if (thing instanceof GameCharacter && thing.isWrittenAsPart) return thing.ridingOn;
      thing = thing instanceof ObjectNode ? thing.parent : null;
    }
    return null;
  }

  private castOf(scene: BoardScene): string[] {
    const pieces = piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter));
    return (sceneCastOf(scene.castMembers) ?? []).flatMap(({ key }) => pieces.get(key)?.identifier ?? []);
  }

  /** The cut-ins and effects the switches in a thing play, which they call by name. */
  private cuesIn(object: GameObject): string[] {
    const switches = this.carriersOf([object.identifier]).filter(
      (one): one is BoardSwitch => one instanceof BoardSwitch
    );
    const cues = switches.flatMap(({ def }) => everySwitchAction([...def.actions, ...def.offActions]));
    return cues.flatMap((cue) => {
      if (cue.kind !== 'cutIn' && cue.kind !== 'effect') return [];
      const found = this.candidates.find((candidate) => candidate.kind === cue.kind && candidate.name === cue.name);
      return found ? [found.identifier] : [];
    });
  }

  private gather(): PackCandidate[] {
    const candidates: PackCandidate[] = [];
    const add = (kind: PackKind, objects: readonly GameObject[], named: (object: never) => [string, string?]) => {
      for (const object of objects) {
        const [name, folder] = named(object as never);
        this.objects.set(object.identifier, object);
        candidates.push({ kind, identifier: object.identifier, name, folder: `${folder ?? ''}`.trim() });
      }
    };
    const own = ({ name }: { name: string }): [string] => [name];
    add('scene', BoardScene.all(), (scene: BoardScene) => [scene.name, scene.folderName]);
    add('table', this.store.getObjects(GameTable), own);
    add(
      'character',
      this.store.getObjects<GameCharacter>(GameCharacter).filter((piece) => !piece.isWrittenAsPart),
      own
    );
    add('card', this.store.getObjects(CardStack), own);
    add(
      'card',
      this.store.getObjects(Card).filter((card) => card.parent === null),
      own
    );
    add('note', this.store.getObjects(TextNote), (note: TextNote) => [note.title]);
    add('scenarioText', ScenarioText.all(), (text: ScenarioText) => [text.title, text.folderName]);
    // What the app comes with is in every room under the same identifier, so there is nothing to carry.
    add('cutIn', this.store.getObjects(CutIn).filter(isMadeHere), own);
    add('effect', this.store.getObjects(EffectPreset).filter(isMadeHere), own);
    add('diceTable', this.store.getObjects(DiceTable), own);
    return candidates;
  }
}

/** Opens the room for the game master to write parts of it out, which nobody else does. */
@Injectable({ providedIn: 'root' })
export class ScenarioPackExportService {
  private readonly permission = inject(RolePermissionService);
  private readonly store = inject(ObjectStore);
  private readonly saves = inject(SaveDataService);
  private readonly audioStorage = inject(AudioStorage);

  /** Whether this seat may write parts of the room out: the game master, who holds all of it as it is. */
  mayExport(): boolean {
    return this.permission.isGameMaster() && !this.saves.isRoomWithheld();
  }

  /** The parts of the room as they stand now. */
  open(): ScenarioPackSource {
    return new ScenarioPackSource(this.store, this.saves, this.audioStorage.audios);
  }
}
