import {
  emitCampaignDropped,
  emitCcfoliaRoomDropped,
  emitFileLoaded,
  emitFilesLoading,
  emitFilesTooLarge,
  emitImageDropped,
  emitMapFileDropped,
  emitPdfDropped,
  emitScenarioPackDropped,
  emitShelfDropped,
  emitStampPackDropped,
  emitXmlLoaded,
  type FileTooLarge,
} from '@axe/core/event/domain-events';
import { Logger } from '@axe/core/logging/logger';
import { Network } from '@axe/core/network/network';
import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { isCampaignArchive } from '@axe/core/storage/campaign-file';
import * as FileReaderUtil from '@axe/core/storage/file-reader-util';
import { gltfFactsOf, MAX_MODEL_TRIANGLES } from '@axe/core/storage/gltf-facts';
import type { ImageFile } from '@axe/core/storage/image-file';
import { imageTypeOf } from '@axe/core/storage/image-sniff';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { isMapFileName } from '@axe/core/storage/map-file';
import * as MimeType from '@axe/core/storage/mime-type';
import { MODEL_TYPE } from '@axe/core/storage/model-file';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { isPdfFile } from '@axe/core/storage/pdf-file';
import { ccfoliaRoomFolderOf } from '@axe/core/storage/room-archive';
import { scenarioPackFolderOf } from '@axe/core/storage/scenario-pack-archive';
import { isShelfArchive } from '@axe/core/storage/shelf-list-file';
import { stampPackFolderOf } from '@axe/core/storage/stamp-pack-archive';
import { createZipBlob, readZipEntries, ZipCodeUnavailableError } from '@axe/core/storage/zip-archive';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { downloadBlob } from '@axe/core/util/download-blob';
import { xml2element } from '@axe/core/util/xml-util';
import type { Unzipped } from 'fflate';

type MetaData = { percent: number; currentFile: string };
type UpdateCallback = (metadata: MetaData) => void;

/** The shape of the guard from the domain. Core does not know the domain, so it depends on
 *  a singleton in the store answering to this shape. */
interface LoadGuard extends GameObject {
  reloadCheckStart(isOnline: boolean): void;
  agreeInAdvance(): void;
  reset(): void;
  isLoadOk(): boolean;
  mayTakeRoomOwn(): boolean;
  answerWithheldCheck(): boolean;
  answerCheck(): boolean;
  wayIn(): Promise<'replace' | 'pick' | 'leave'>;
}

const MEGA_BYTE = 1024 * 1024;

/**
 * What only a whole room is saved with, kept as the room's own: its settings, its lists and who
 * added what. A seat the room keeps from bringing a room in is kept from these too.
 */
const ROOM_OWN_FILES: ReadonlySet<string> = new Set([
  'config.xml',
  'playlist.xml',
  'assetowner.xml',
  'imagelock.xml',
  'summary.xml',
  'ailment.xml',
]);

/** What is noted of the pictures, sounds and models a save carries, a piece saved on its own included. */
const ASSET_NOTE_FILES: ReadonlySet<string> = new Set([
  'imagetag.xml',
  'imagelink.xml',
  'audiotag.xml',
  'modeltag.xml',
]);

/** The largest image a load takes in. */
export const MAX_LOADED_IMAGE_BYTES = 2 * MEGA_BYTE;
/** The largest sound a load takes in. */
export const MAX_LOADED_AUDIO_BYTES = 10 * MEGA_BYTE;
/** How large a 3D model may be, the same as a sound. */
export const MAX_LOADED_MODEL_BYTES = 10 * MEGA_BYTE;
const DROP_STACK_OFFSET = 20;
const XML_MIME_TYPE = 'text/xml';

/** The file a save keeps beside its data and hands along with it: the parts of a piece saved with it. */
export const ALONG_DATA_FILE = 'parts.xml';
const INTERNAL_DRAG_TYPE = 'application/x-axe-internal-drag';

/** One listener a place files are dropped on is given, kept to be taken off it again. */
type DropListener = readonly [
  type: 'dragstart' | 'dragenter' | 'dragover' | 'drop',
  listener: EventListener,
  capture: boolean,
];

/** How a place added with {@link FileArchiver.addDropTarget} takes what is dropped on it. */
export interface DropTargetOptions {
  /**
   * Whether a point within the place is a point on the page the table is drawn on, so a drop there
   * hands on where it was let go of; true unless said. A panel's window of its own has no table
   * under it, so what is dropped there is loaded with no drop point, as a load from a panel is.
   */
  readonly onTablePage?: boolean;
}

/** What a load found out as it went. */
export interface LoadResult {
  /**
   * Whether the `data.xml` of a save was read and handed on, which is the room or object it holds;
   * true even where taking it in then failed partway, as the table is no longer as it was.
   */
  readonly dataRead: boolean;
  /** The identifiers of the pictures the load took in. */
  readonly images: readonly string[];
  /** The identifiers of the sounds the load took in. */
  readonly audios: readonly string[];
  /** The identifiers of the 3D models the load took in. */
  readonly models: readonly string[];
  /** True where the person declined the room data the load carried, which then took nothing in. */
  readonly declined?: true;
}

/**
 * How the room data a load may carry is asked about: `ask`, as any load is, before a room in play is
 * overwritten and before a save withheld in part goes in; `agreed`, for a load the person agreed to
 * before it began, as one an AI asks for is asked about on the seat's screen; `quiet`, for the room
 * the app sets out itself as it starts, before anyone is in it.
 */
export type LoadCheck = 'ask' | 'agreed' | 'quiet';

/** What one load carries along from file to file. */
interface LoadRun {
  readonly tooLarge: FileTooLarge[];
  /** The names of the pictures inside a zip that were over the size limit and were taken in made smaller. */
  readonly shrunk: string[];
  /** The names of the files dropped or chosen that nothing could be made of. */
  readonly unread: string[];
  /** Whether something was made of the file being read, or was refused with a word of its own. */
  known: boolean;
  /** Asked before each file inside a zip; once it answers false, the rest of the load is left. */
  readonly stillWanted: () => boolean;
  dataRead: boolean;
  readonly images: string[];
  readonly audios: string[];
  readonly models: string[];
}

/** What {@link FileArchiver.loadImages} took in and what it had to leave out. */
export interface ImageLoadResult {
  /** The entry the image store keeps for each image taken, in the order the files came. */
  readonly images: ImageFile[];
  /** The names of the images left out for being over the size limit. */
  readonly oversized: string[];
}

/**
 * A file as the sound it is, or null for one that is no sound. A browser's word for a file is
 * taken where it says a sound; otherwise the name decides, since browsers disagree about some
 * sounds (Firefox calls an `.ogg` a video, and some systems give no type at all), and the file is
 * then held under the type its name stands for.
 */
function asSound(file: File): File | null {
  if (file.type.startsWith('audio/')) return file;
  const byName = MimeType.type(file.name);
  return byName.startsWith('audio/') ? new File([file], file.name, { type: byName }) : null;
}

/**
 * Whether a dropped file may be room or object XML: typed as plain text or XML, and not
 * named as some other kind of file.
 *
 * Some systems report XML files as plain text, so the name is checked rather than the type
 * trusted alone.
 */
export function isXmlCandidateFile(file: File): boolean {
  if (!file.type.startsWith('text/')) return false;
  if (file.type !== 'text/plain' && file.type !== XML_MIME_TYPE) return false;

  const typeByName = MimeType.type(file.name);
  return typeByName === '' || typeByName === XML_MIME_TYPE;
}

export class FileArchiver {
  private static _instance: FileArchiver;
  /** The one file archiver for the page, created on first use. */
  static get instance(): FileArchiver {
    if (!FileArchiver._instance) FileArchiver._instance = new FileArchiver();
    return FileArchiver._instance;
  }

  networkService = Network.instance;

  /**
   * Whether the reader may bring dropped files in, asked at each drop. A guest may not. Until the
   * app puts in its own answer, every drop is taken.
   */
  mayLoadDrops: () => boolean = () => true;
  /**
   * Told when a zip could not be packed or unpacked because the code for it could not be fetched,
   * which a reload mends. The app puts in its notice; until then nothing is said.
   */
  onCodeUnavailable: () => void = () => {};
  /**
   * The guard that asks, during online play, before dropped data overwrites the room settings; null
   * until the domain has put one in the object store.
   */
  get reloadCheck(): LoadGuard | null {
    return ObjectStore.instance.get<LoadGuard>('ReloadCheck');
  }

  /** Every place files are taken from when dropped, with the listeners it was given. */
  private readonly dropTargets = new Map<EventTarget, readonly DropListener[]>();

  private constructor() {}

  /**
   * Starts taking files dropped anywhere on the page and loading them with `load`.
   *
   * Calling it again removes the earlier listeners first. Drags that began inside the page are
   * ignored when they are dropped.
   */
  initialize() {
    this.addDropTarget(document.body);
  }

  /**
   * Lets go of every place files were taken from, the page and any window added, which a test that
   * started one has to be able to ask for.
   */
  destroy() {
    for (const target of [...this.dropTargets.keys()]) this.removeDropTarget(target);
  }

  /**
   * Starts taking files dropped on `target`, the page's body or the document of a window a panel was
   * taken out into, and loading them with `load`, so a drop is taken in by the same rules wherever it
   * lands. Dragging over it stops the browser opening the file in place of the page, and a drag begun
   * inside it is marked as the app's own and left alone when it is dropped.
   *
   * Adding a place already added takes its earlier listeners off first, so no drop is taken twice;
   * {@link removeDropTarget} takes them off again.
   */
  addDropTarget(target: EventTarget, options: DropTargetOptions = {}): void {
    this.removeDropTarget(target);
    const onTablePage = options.onTablePage ?? true;
    const listeners: DropListener[] = [
      ['dragstart', (e) => this.onDragStart(e as DragEvent), true],
      ['dragenter', (e) => this.onDragEnter(e as DragEvent), false],
      ['dragover', (e) => this.onDragOver(e as DragEvent), false],
      ['drop', (e) => this.onDrop(e as DragEvent, onTablePage), false],
    ];
    for (const [type, listener, capture] of listeners) target.addEventListener(type, listener, capture);
    this.dropTargets.set(target, listeners);
  }

  /** Stops taking files dropped on a place {@link addDropTarget} added, and holds it no longer; nothing for any other. */
  removeDropTarget(target: EventTarget): void {
    const listeners = this.dropTargets.get(target);
    if (!listeners) return;
    this.dropTargets.delete(target);
    for (const [type, listener, capture] of listeners) target.removeEventListener(type, listener, capture);
  }

  private onDragStart(event: DragEvent) {
    event.dataTransfer?.setData(INTERNAL_DRAG_TYPE, '1');
  }

  private onDragEnter(event: DragEvent) {
    event.preventDefault();
  }

  private onDragOver(event: DragEvent) {
    event.preventDefault();
  }

  private onDrop(event: DragEvent, onTablePage: boolean) {
    event.preventDefault();
    // A drop made up rather than made by a browser may carry no list of types at all.
    if (event.dataTransfer?.types?.includes(INTERNAL_DRAG_TYPE)) return;
    if (!this.mayLoadDrops()) return;

    const files = event.dataTransfer?.files;
    if (!files) return;
    this.load(files, onTablePage ? { x: event.clientX, y: event.clientY } : undefined);
  }

  /**
   * Loads files as if dropped: images and audio into their stores, XML as room or object data, and
   * zips by loading what is inside.
   *
   * Images over 2 MB and audio over 10 MB are left out, those inside a zip included, and once the
   * load is done they are announced together, so the reader learns why they did not appear. An
   * image left out that was not inside a zip is announced with the file itself and where it was
   * dropped, so it can be made smaller and added after all. An image inside a zip over the limit is
   * made smaller to fit and taken in instead where it can be, and announced along with the rest as
   * made smaller; one that cannot be is left out as before. Given a drop point, each image is
   * announced for placing on the table, the next one offset a little from the last. Images inside
   * a zip are not placed, and a zip exported as a CCFOLIA room, or as a room's stamp set, is handed on
   * whole instead.
   *
   * The room data a load carries is asked about as `check` says (see {@link LoadCheck}), afresh for
   * every load, an earlier load's answers holding nothing here.
   *
   * A zip that cannot be read is logged rather than thrown, so whether a save's data was read at all
   * is answered in the result. It is announced with the files too large, as is any other file nothing
   * could be made of, unless the caller says it `tellsItself`. Given `stillWanted`, it is asked before each file inside a zip, and the
   * rest is left once it answers false.
   */
  async load(
    files: File[] | FileList,
    dropPoint?: { x: number; y: number },
    options: { stillWanted?: () => boolean; check?: LoadCheck; tellsItself?: boolean } = {}
  ): Promise<LoadResult> {
    const guard = this.reloadCheck;
    this.beginCheck(guard, options.check ?? 'ask');
    try {
      const running = this.loadRun(files, dropPoint, options);
      if (options.check !== 'quiet') emitFilesLoading({ done: running });
      const run = await running;
      return guard && !guard.isLoadOk() ? { ...run, declined: true } : run;
    } finally {
      guard?.reset();
    }
  }

  /**
   * Starts the check of one load afresh, however the load came, so no answer to an earlier load holds
   * for it (see {@link LoadCheck}); a load ends it again (`reset`).
   */
  private beginCheck(guard: LoadGuard | null, check: LoadCheck): void {
    if (!guard) return;
    if (check === 'agreed') guard.agreeInAdvance();
    else guard.reloadCheckStart(check === 'ask' && this.networkService.peerContext?.roomName !== '');
  }

  private async loadRun(
    files: File[] | FileList,
    dropPoint: { x: number; y: number } | undefined,
    options: { stillWanted?: () => boolean; tellsItself?: boolean }
  ): Promise<LoadResult> {
    const run: LoadRun = {
      tooLarge: [],
      shrunk: [],
      unread: [],
      known: false,
      stillWanted: options.stillWanted ?? (() => true),
      dataRead: false,
      images: [],
      audios: [],
      models: [],
    };
    const loose = files instanceof FileList ? toArrayOfFileList(files) : [...files];
    const withData = loose.some((file) => baseNameOf(file.name) === 'data.xml');
    const along = withData ? await this.takeAlongData(loose, new Map()) : null;
    if (!withData && loose.some((file) => baseNameOf(file.name) === ALONG_DATA_FILE)) {
      Logger.warn('[FileArchiver] parts.xml は data.xml と一緒に読み込んでください');
    }
    await this.loadFiles(loose, dropPoint, true, run, along ?? undefined);
    const unread = options.tellsItself ? [] : run.unread;
    if (run.tooLarge.length > 0 || run.shrunk.length > 0 || unread.length > 0) {
      emitFilesTooLarge({
        files: run.tooLarge,
        ...(run.shrunk.length > 0 ? { shrunk: run.shrunk } : {}),
        ...(unread.length > 0 ? { unread } : {}),
      });
    }
    return { dataRead: run.dataRead, images: run.images, audios: run.audios, models: run.models };
  }

  private async loadFiles(
    files: File[] | FileList,
    dropPoint: { x: number; y: number } | undefined,
    placesDroppedImages: boolean,
    run: LoadRun,
    along?: Element
  ): Promise<void> {
    if (!files) return;
    const loadFiles: File[] = files instanceof FileList ? toArrayOfFileList(files) : files;

    let droppedImageCount = 0;
    for (const file of loadFiles) {
      if (placesDroppedImages) run.known = false;
      if (isMapFileName(file.name)) {
        emitMapFileDropped({ file });
        emitFileLoaded();
        continue;
      }
      if (isPdfFile(file)) {
        emitPdfDropped({ file });
        emitFileLoaded();
        continue;
      }
      const imageDropPoint = placesDroppedImages ? this.offsetDropPoint(dropPoint, droppedImageCount) : undefined;
      const isImageDropped = await this.handleImage(file, imageDropPoint, run, placesDroppedImages);
      if (isImageDropped) droppedImageCount++;
      await this.handleAudio(file, run);
      await this.handleModel(file, run);
      await this.handleText(file, dropPoint, run, along);
      await this.handleZip(file, dropPoint, run);
      if (placesDroppedImages && !run.known) run.unread.push(file.name);
      emitFileLoaded();
    }
  }

  private offsetDropPoint(
    dropPoint: { x: number; y: number } | undefined,
    index: number
  ): { x: number; y: number } | undefined {
    if (!dropPoint) return undefined;
    const offset = index * DROP_STACK_OFFSET;
    return { x: dropPoint.x + offset, y: dropPoint.y + offset };
  }

  /**
   * Takes in the pictures, sounds and 3D models among the files under the limits and checks a drop
   * holds them to, and nothing else: no room data or zip is opened and nothing is placed on the
   * table. What is too large is named in the result rather than offered for making smaller, as no
   * reader is there to make it so.
   */
  async loadAssets(files: readonly File[]): Promise<LoadResult & { readonly tooLarge: readonly string[] }> {
    const run: LoadRun = {
      tooLarge: [],
      shrunk: [],
      unread: [],
      known: false,
      stillWanted: () => true,
      dataRead: false,
      images: [],
      audios: [],
      models: [],
    };
    for (const file of files) {
      if (file.type.startsWith('image/')) await this.takeImage(file, undefined, run, false);
      await this.handleAudio(file, run);
      await this.handleModel(file, run);
    }
    if (run.images.length + run.audios.length + run.models.length > 0) emitFileLoaded();
    return {
      dataRead: false,
      images: run.images,
      audios: run.audios,
      models: run.models,
      tooLarge: run.tooLarge.map((each) => each.name),
    };
  }

  /**
   * Whether a zip is a saved room, and whether it was saved by somebody who saw some of it only in
   * the shape a room server withholds, as a load asks before it goes in; null for a file that is no
   * readable zip or holds no room.
   */
  async roomIn(file: File): Promise<{ readonly withheld: boolean } | null> {
    let entries: ZipEntry[];
    try {
      entries = await readZipEntries(file);
    } catch {
      return null;
    }
    const root = await this.roomRootOf(entries);
    return root === null ? null : { withheld: /\swithheld="true"/.test(root) };
  }

  /**
   * Stores only the images among the files, for a picker that wants pictures and nothing else.
   *
   * Other kinds of file are ignored rather than read, so no room data or zip is opened and
   * nothing is placed on the table. Images over 2 MB are left out and named in the result.
   */
  async loadImages(files: File[] | FileList): Promise<ImageLoadResult> {
    const images: ImageFile[] = [];
    const oversized: string[] = [];
    for (const file of files instanceof FileList ? toArrayOfFileList(files) : files) {
      if (!file.type.startsWith('image/')) continue;
      const image = await this.storeImage(file);
      if (image === 'oversized') oversized.push(file.name);
      else if (image) images.push(image);
    }
    if (images.length) emitFileLoaded();
    return { images, oversized };
  }

  private async handleImage(
    file: File,
    dropPoint: { x: number; y: number } | undefined,
    run: LoadRun,
    handsBackTooLarge: boolean
  ): Promise<boolean> {
    if (!file.type.startsWith('image/')) return false;
    run.known = true;
    // With no guard there is nothing to stop it.
    if (!(this.reloadCheck?.isLoadOk() ?? true)) return false;
    return this.takeImage(file, dropPoint, run, handsBackTooLarge);
  }

  /** Stores a picture and notes it, or notes it too large, as {@link handleImage} does once a load lets it in. */
  private async takeImage(
    file: File,
    dropPoint: { x: number; y: number } | undefined,
    run: LoadRun,
    handsBackTooLarge: boolean
  ): Promise<boolean> {
    const image = await this.storeImage(file);
    if (image === 'oversized') {
      run.tooLarge.push({
        name: file.name,
        kind: 'image',
        limitBytes: MAX_LOADED_IMAGE_BYTES,
        ...(handsBackTooLarge ? { file, ...(dropPoint ? { dropPoint } : {}) } : {}),
      });
      return false;
    }
    if (!image) return false;
    run.images.push(image.identifier);
    if (dropPoint) emitImageDropped({ identifier: image.identifier, fileName: file.name, dropPoint });
    return dropPoint != null;
  }

  /** The picture as stored, `oversized` for one too large to take in, or null for one the room removed and keeps out. */
  private async storeImage(file: File): Promise<ImageFile | 'oversized' | null> {
    if (file.size > MAX_LOADED_IMAGE_BYTES) {
      Logger.warn(`[FileArchiver] ファイルサイズ制限超過: ${file.name} (${(file.size / 1024 / 1024).toFixed(2)}MB)`);
      return 'oversized';
    }
    return ImageStorage.instance.addAsync(file, { putBack: true });
  }

  private async handleAudio(given: File, run: LoadRun) {
    const file = asSound(given);
    if (!file) return;
    run.known = true;
    if (file.size > MAX_LOADED_AUDIO_BYTES) {
      Logger.warn(`[FileArchiver] ファイルサイズ制限超過: ${file.name} (${(file.size / 1024 / 1024).toFixed(2)}MB)`);
      run.tooLarge.push({ name: file.name, kind: 'audio', limitBytes: MAX_LOADED_AUDIO_BYTES });
      return;
    }
    const audio = await AudioStorage.instance.addAsync(file, { putBack: true });
    if (audio) run.audios.push(audio.identifier);
  }

  /**
   * Takes in a binary glTF file as a 3D model: one named `.glb`, `.vrm` or `.vrma` (a motion for VRM models), or sent as one, whose JSON can be
   * read. Anything else under the name is left alone, and a model that draws more triangles than a
   * model may is left out as one too large.
   */
  private async handleModel(file: File, run: LoadRun) {
    if (file.type !== MODEL_TYPE && !/\.(glb|vrm|vrma)$/i.test(file.name)) return;
    if (file.size > MAX_LOADED_MODEL_BYTES) {
      run.known = true;
      Logger.warn(`[FileArchiver] ファイルサイズ制限超過: ${file.name} (${(file.size / 1024 / 1024).toFixed(2)}MB)`);
      run.tooLarge.push({ name: file.name, kind: 'model', limitBytes: MAX_LOADED_MODEL_BYTES });
      return;
    }
    const facts = gltfFactsOf(await FileReaderUtil.readAsArrayBufferAsync(file));
    if (!facts) return;
    run.known = true;
    if (facts.triangles > MAX_MODEL_TRIANGLES) {
      Logger.warn(`[FileArchiver] 三角形数の上限超過: ${file.name} (${facts.triangles})`);
      run.tooLarge.push({ name: file.name, kind: 'model', limitBytes: MAX_LOADED_MODEL_BYTES });
      return;
    }
    const model = await ModelStorage.instance.addAsync(file, { putBack: true });
    if (model) run.models.push(model.identifier);
  }

  /**
   * Hands on the data a file holds as XML. What a save keeps beside its data, as the parts of a piece
   * saved with it, goes along with the data rather than on its own.
   */
  private async handleText(
    file: File,
    dropPoint: { x: number; y: number } | undefined,
    run: LoadRun,
    along?: Element
  ): Promise<void> {
    if (!isXmlCandidateFile(file)) return;

    const name = baseNameOf(file.name);
    // room data passes here and is confirmed later, once its contents are known
    const isLoadOk = ROOM_OWN_FILES.has(name)
      ? (this.reloadCheck?.mayTakeRoomOwn() ?? true)
      : ASSET_NOTE_FILES.has(name)
        ? (this.reloadCheck?.isLoadOk() ?? true)
        : true;
    if (!isLoadOk) run.known = true;

    if (isLoadOk) {
      try {
        const xmlElement: Element | null = xml2element(await FileReaderUtil.readAsTextAsync(file));
        if (xmlElement) {
          run.known = true;
          if (name === 'data.xml') run.dataRead = true;
          const alongData = name === 'data.xml' && along ? { along } : {};
          emitXmlLoaded({ xmlElement, dropPoint, ...alongData });
        }
      } catch (reason) {
        Logger.warn('[FileArchiver] XML読み込みエラー', reason);
      }
    }
  }

  private async handleZip(file: File, dropPoint: { x: number; y: number } | undefined, run: LoadRun) {
    if (!file.type.includes('application/') && file.type.length > 0) return;
    let entries: ZipEntry[];
    try {
      entries = await readZipEntries(file);
    } catch (reason) {
      Logger.warn('[FileArchiver] ZIP読み込みエラー', reason);
      if (reason instanceof ZipCodeUnavailableError) run.known = true;
      this.noticeCodeUnavailable(reason);
      return;
    }
    // A zip with nothing in it for the app is known by none of its files being so.
    const ccfoliaFolder = ccfoliaRoomFolderOf(entries.map((entry) => entry.name));
    if (ccfoliaFolder !== null) {
      run.known = true;
      const inFolder = entries
        .filter((entry) => entry.name.startsWith(ccfoliaFolder))
        .map((entry) => ({ ...entry, name: entry.name.slice(ccfoliaFolder.length) }));
      emitCcfoliaRoomDropped({ entries: await toUnzipped(inFolder) });
      return;
    }
    if ((await stampPackFolderOf(entries)) !== null) {
      run.known = true;
      emitStampPackDropped({ entries });
      return;
    }

    if ((await scenarioPackFolderOf(entries)) !== null) {
      run.known = true;
      emitScenarioPackDropped({ entries, fileName: file.name });
      return;
    }

    // Asked before the shelf: the rooms a book keeps are packed as things on a shelf are.
    if (await isCampaignArchive(entries)) {
      run.known = true;
      emitCampaignDropped({ entries });
      return;
    }

    if (await isShelfArchive(entries)) {
      run.known = true;
      emitShelfDropped({ entries });
      return;
    }

    if (!(await this.roomLoadAgreed(entries, file.name))) {
      run.known = true;
      return;
    }
    const isolated = isNetworkIsolated();

    // Pictures first, so the room data beside them can be read under the ids they were stored as.
    const renamed = new Map<string, string>();
    const rest: File[] = [];
    for (const entry of entries) {
      if (!run.stillWanted()) {
        run.known = true;
        return;
      }
      try {
        const type = entry.type || (await imageTypeOf(entry.blob));
        const name = baseNameOf(entry.name);
        const saved = type.startsWith('image/') && SAVED_IMAGE_NAME.test(name);
        const file = new File([entry.blob], name, { type });
        if (type.startsWith('image/') && (!saved || file.size > MAX_LOADED_IMAGE_BYTES)) {
          run.known = true;
          await this.loadArchivedImage(file, renamed, run);
        } else {
          rest.push(file);
        }
      } catch (reason) {
        Logger.warn('[FileArchiver] ZIP展開エラー', reason);
      }
    }
    const along = await this.takeAlongData(rest, renamed);
    for (const entry of rest) {
      if (isNetworkIsolated() !== isolated) {
        Logger.warn('[FileArchiver] 読み込みの途中で盤面と卓が入れ替わったので、残りを読みません');
        return;
      }
      if (!run.stillWanted()) return;
      try {
        const file = renamed.size > 0 && isXmlCandidateFile(entry) ? await withImagesRenamed(entry, renamed) : entry;
        await this.loadFiles([file], dropPoint, false, run, along ?? undefined);
      } catch (reason) {
        Logger.warn('[FileArchiver] ZIP展開エラー', reason);
      }
    }
  }

  /**
   * Takes out of a save's files the one it keeps beside its data, `parts.xml`, read under the
   * pictures' new ids, to go along with the data: of those in a zip, or of those dropped loose beside a
   * `data.xml`, as a save taken out of its zip is; dropped without one, nothing is read of it, which
   * is logged. Null where there is none, or none that reads.
   */
  private async takeAlongData(files: File[], renamed: ReadonlyMap<string, string>): Promise<Element | null> {
    const index = files.findIndex((file) => baseNameOf(file.name) === ALONG_DATA_FILE);
    if (index < 0) return null;
    const [file] = files.splice(index, 1);
    try {
      const read = renamed.size > 0 ? await withImagesRenamed(file, renamed) : file;
      return xml2element(await FileReaderUtil.readAsTextAsync(read));
    } catch (reason) {
      Logger.warn('[FileArchiver] XML読み込みエラー', reason);
      return null;
    }
  }

  /**
   * Whether the room data an archive carries may go in, asked before its pictures are taken in, which
   * would otherwise go up to the room for a load then declined. Asked as reading the room data asks:
   * first about a save withheld in part, then about overwriting the room in play; the answers hold
   * for the rest of the load.
   */
  private async roomLoadAgreed(entries: ZipEntry[], fileName: string): Promise<boolean> {
    const guard = this.reloadCheck;
    if (!guard) return true;
    const root = await this.roomRootOf(entries);
    if (root === null) return true;
    if (/\swithheld="true"/.test(root) && !guard.answerWithheldCheck()) return false;
    const way = await guard.wayIn();
    if (way === 'pick') emitScenarioPackDropped({ entries, fileName });
    return way === 'replace';
  }

  /** The opening tag of the room an archive's `data.xml` holds, or null where it holds none. */
  private async roomRootOf(entries: readonly ZipEntry[]): Promise<string | null> {
    const data = entries.find((entry) => baseNameOf(entry.name) === 'data.xml');
    if (!data) return null;
    return /<room\b[^>]*>/.exec(await data.blob.slice(0, ROOM_HEAD_BYTES).text())?.[0] ?? null;
  }

  /**
   * Stores a picture an archive carries under a name of its own, as any picture is stored: turned
   * into a WebP where it can be, and known by the hash of what it is stored as. Room data made
   * elsewhere may name the picture by the hash of the bytes it came as instead; where the two
   * differ, the one is noted against the other in `renamed`, for that data to be read under the id
   * the picture is kept under.
   *
   * A picture over the size limit, one saved under its own id among them, is made smaller to fit
   * first ({@link fitArchivedImage}) and stored under the id of what it became, noted against the id
   * the room data names it by: the hash of the bytes it came as, or the one it was saved under. One
   * that cannot be made to fit is left out as too large, and nothing is stored or said of one whose
   * load stopped being wanted while it was made smaller.
   */
  private async loadArchivedImage(file: File, renamed: Map<string, string>, run: LoadRun): Promise<void> {
    if (!(this.reloadCheck?.isLoadOk() ?? true)) return;
    const original = SAVED_IMAGE_NAME.exec(file.name)?.[1] ?? (await FileReaderUtil.calcSHA256Async(file));
    let fitting: File | null = file;
    if (file.size > MAX_LOADED_IMAGE_BYTES) {
      fitting = await this.fitArchivedImage(file, run);
      if (!run.stillWanted()) return;
    }
    const image = await this.storeImage(fitting ?? file);
    if (image === 'oversized') {
      run.tooLarge.push({ name: file.name, kind: 'image', limitBytes: MAX_LOADED_IMAGE_BYTES });
    } else if (image) {
      run.images.push(image.identifier);
      if (fitting !== file) run.shrunk.push(file.name);
      if (image.identifier !== original) renamed.set(original, image.identifier);
    }
    emitFileLoaded();
  }

  /**
   * A picture from an archive that is over the size limit, written out again smaller to fit under a
   * name of its own, or null for one that cannot be made to fit (see `shrinkFileToFit`) or whose code
   * for it could not be fetched. The code is fetched the first time it is wanted, and the drawing
   * stops once the load is no longer wanted.
   */
  private async fitArchivedImage(file: File, run: LoadRun): Promise<File | null> {
    try {
      const { shrinkFileToFit } = await fetchImageShrink();
      return await shrinkFileToFit(file, MAX_LOADED_IMAGE_BYTES, { stillWanted: run.stillWanted });
    } catch (reason) {
      Logger.warn('[FileArchiver] 画像を縮められませんでした', file.name, reason);
      return null;
    }
  }

  /** Unpacks a zip into its entries, in a worker where one can be used. */
  async readZipEntriesAsync(file: File | Blob): Promise<ZipEntry[]> {
    try {
      return await readZipEntries(file);
    } catch (reason) {
      this.noticeCodeUnavailable(reason);
      throw reason;
    }
  }

  /**
   * Packs files into a zip, reporting 0% before and 100% after, since packing
   * reports no progress in between.
   */
  async createZipBlobAsync(files: File[] | FileList, updateCallback?: UpdateCallback): Promise<Blob> {
    const saveFiles: File[] = files instanceof FileList ? toArrayOfFileList(files) : files;

    updateCallback?.({ percent: 0, currentFile: '' });

    let blob: Blob;
    try {
      blob = await createZipBlob(saveFiles);
    } catch (reason) {
      this.noticeCodeUnavailable(reason);
      throw reason;
    }

    updateCallback?.({ percent: 100, currentFile: '' });
    return blob;
  }

  /** Packs files into a zip and hands it to the browser as a download named after `zipName`. */
  async saveAsync(files: File[] | FileList, zipName: string, updateCallback?: UpdateCallback): Promise<void> {
    if (!files) return;
    const blob = await this.createZipBlobAsync(files, updateCallback);
    downloadBlob(blob, `${zipName}.zip`);
  }

  private noticeCodeUnavailable(reason: unknown): void {
    if (reason instanceof ZipCodeUnavailableError) this.onCodeUnavailable();
  }
}

async function toUnzipped(entries: readonly ZipEntry[]): Promise<Unzipped> {
  const unzipped: Unzipped = {};
  for (const entry of entries) {
    unzipped[entry.name] = new Uint8Array(await entry.blob.arrayBuffer());
  }
  return unzipped;
}

function toArrayOfFileList(fileList: FileList): File[] {
  return Array.from(fileList);
}

/**
 * The name of a file within an archive, without the folders it sits in: a save unpacked and packed
 * again as a folder holds its files under that folder's name.
 */
function baseNameOf(name: string): string {
  return name.slice(name.lastIndexOf('/') + 1);
}

/** How much of a room's data is read to find the room's own element, which opens it. */
const ROOM_HEAD_BYTES = 4096;

/** The name a picture is saved under in a room's archive: the hash it is known by, then its extension. */
const SAVED_IMAGE_NAME = /^([0-9a-f]{64})\./;

/**
 * The code that makes a picture smaller to fit the size limit, fetched only when an archive holds a
 * picture over it, as nothing needs it at start.
 */
function fetchImageShrink(): Promise<typeof import('@axe/core/storage/image-shrink')> {
  return import('@axe/core/storage/image-shrink');
}

/** A picture's id, as a run of 64 hex digits standing on its own. */
const IMAGE_ID = /(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])/g;

/** Room data with every picture id in `renamed` given the id the picture was stored under. */
async function withImagesRenamed(file: File, renamed: ReadonlyMap<string, string>): Promise<File> {
  const text = await FileReaderUtil.readAsTextAsync(file);
  const rewritten = text.replace(IMAGE_ID, (id) => renamed.get(id) ?? id);
  return rewritten === text ? file : new File([rewritten], file.name, { type: file.type });
}
