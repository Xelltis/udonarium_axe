import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { ChatReactionService } from '@axe/application/chat/chat-reaction.service';
import { ChatTabNameService } from '@axe/application/chat/chat-tab-name.service';
import { StampPackService } from '@axe/application/chat/stamp-pack.service';
import { stampLabel } from '@axe/application/chat/stamp-words';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { FAULT_REPORT_OPENER } from '@axe/application/ui/overlay-components';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { Logger } from '@axe/core/logging/logger';
import { Network } from '@axe/core/network/network';
import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import { getAuthorityPeerId } from '@axe/core/network/peer-context-source';
import { AudioFile } from '@axe/core/storage/audio-file';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { isBundledModel } from '@axe/core/storage/bundled-models';
import { ALONG_DATA_FILE, FileArchiver } from '@axe/core/storage/file-archiver';
import * as FileReaderUtil from '@axe/core/storage/file-reader-util';
import { downscaleImageBlob } from '@axe/core/storage/image-downscale';
import { ImageFile, ImageState } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import * as MimeType from '@axe/core/storage/mime-type';
import { isModelMotion, MODEL_TYPE, type ModelFile, modelNameOf } from '@axe/core/storage/model-file';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { SCENARIO_PACK_ENTRY } from '@axe/core/storage/scenario-pack-archive';
import { createZipBlob, ZipCodeUnavailableError } from '@axe/core/storage/zip-archive';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { downloadBlob } from '@axe/core/util/download-blob';
import { formatXml } from '@axe/core/util/format-xml';
import { PromiseQueue } from '@axe/core/util/promise-queue';
import { xml2element } from '@axe/core/util/xml-util';
import { GameCharacter } from '@axe/domain/character/game-character';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import type { ChatLogImages, exportChatLog } from '@axe/domain/chat/chat-log-export';
import type {
  ChatLogImageSrcResolver,
  ChatLogTab,
  ChatLogTextDecoder,
  ChatLogTranslationResolver,
} from '@axe/domain/chat/chat-log-exporter';
import type { ChatLogLabels, ChatLogScope } from '@axe/domain/chat/chat-log-rich';
import { ChatLogStyle, isPlainChatLogStyle } from '@axe/domain/chat/chat-log-style';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { stampOf } from '@axe/domain/chat/stamp-catalog';
import { DataElementAttribute } from '@axe/domain/data/data-element';
import { DataSummarySetting } from '@axe/domain/data/data-summary-setting';
import { AssetOwnerList } from '@axe/domain/media/asset-owner-list';
import { AudioTagList } from '@axe/domain/media/audio-tag-list';
import { carriedImagesOf } from '@axe/domain/media/carried-images';
import { ImageLinkList } from '@axe/domain/media/image-link-list';
import { ImageTagList } from '@axe/domain/media/image-tag-list';
import { ImageTagLockList } from '@axe/domain/media/image-tag-lock-list';
import { modelMotionFilesOf } from '@axe/domain/media/model-motion-files';
import { ModelTagList } from '@axe/domain/media/model-tag-list';
import { PlaylistList } from '@axe/domain/media/playlist-list';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { Room } from '@axe/domain/peer/room';
import { isTableWithheld } from '@axe/domain/peer/withheld-table';
import { knownHere } from '@axe/domain/tabletop/board-switch/my-sight-seat';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
type UpdateCallback = (percent: number) => void;

/**
 * What an attribute naming a picture is called, rather than a list of the ones thought of.
 *
 * A save carries the pictures the room points at and finds them by walking its own XML, so a
 * picture named by an attribute nobody looks for is left behind: the room comes back with the
 * thing it was hanging on gone. A list has to be added to whenever a picture is, and a list
 * that misses the four walls brings the room back with blank walls and every piece standing on
 * one with nowhere to be drawn. The name is the rule instead, as it already is for a replay.
 */
const IMAGE_ATTRIBUTE = /ImageIdentifier$|^imageIdentifier$/;

/** Several pictures under one name, which is its own spelling and read on its own terms. */
const ATTACHMENT_IMAGE_ATTRIBUTE = 'attachmentImageIdentifiers';
/** The attributes that name stamps, a line's own or those put on a line, a space between each. */
const STAMP_ATTRIBUTE = /^stamps?$/;

const CHAT_LOG_IMAGE_DECODE_LIMIT = 4;

/** The root the parts of a piece are saved under, which no version reads as a piece of its own. */
const PIECE_PARTS_TAG = 'piece-parts';

/** How the data of a room and its chat are changed on their way into a file. */
export interface RoomRewrite {
  room(xml: string): string;
  chat(xml: string): string;
  settings(xml: string): string;
}

const AS_IT_IS: RoomRewrite = { room: (xml) => xml, chat: (xml) => xml, settings: (xml) => xml };

@Injectable({
  providedIn: 'root',
})
export class SaveDataService {
  private readonly imageStorage = inject(ImageStorage);
  private readonly audioStorage = inject(AudioStorage);
  private readonly modelStorage = inject(ModelStorage);
  private readonly fileArchiver = inject(FileArchiver);
  private get chatTabList(): ChatTabList {
    return ChatTabList.instance;
  }
  private get appConfig(): Config {
    return Config.instance;
  }
  private get dataSummarySetting(): DataSummarySetting {
    return DataSummarySetting.instance;
  }
  private get statusAilmentCatalog(): StatusAilmentCatalog {
    return StatusAilmentCatalog.instance;
  }
  private readonly translate = inject(TRANSLATE_FN);
  private readonly snackbar = inject(SnackbarService);
  private readonly reportFault = inject(FAULT_REPORT_OPENER);
  private readonly chatReactions = inject(ChatReactionService);
  private readonly stampPacks = inject(StampPackService);
  private readonly chatPreferences = inject(ChatPreferencesService);
  private readonly tabNames = inject(ChatTabNameService);
  private readonly objectStore = inject(ObjectStore);
  private readonly document = inject(DOCUMENT);

  // The exporter would write a raw `@i18n:key:{params}` message, as system notices are,
  // so the translated text is substituted before it gets there.
  private readonly chatLogTextDecoder: ChatLogTextDecoder = (text) => decodeI18nMessage(text, this.translate);

  private readonly queue = new PromiseQueue('SaveDataServiceQueue');

  /**
   * Saves the whole room as a zip download, named with a timestamp and reporting progress as a
   * percentage.
   *
   * The archive holds the room, chat, config, summary setting and status catalogue as XML, with the
   * pictures they refer to, the audio list and the playlists. Saves are queued, so one never
   * overlaps another.
   *
   * While a recording's board is shown in place of the table, cut off from the room, nothing is
   * saved and the reader is told why: the board is what the one who recorded it saw, which may be
   * only the shape a room server withheld from them, with no mark to say so.
   */
  saveRoomAsync(fileName: string = '', updateCallback?: UpdateCallback): Promise<void> {
    if (isNetworkIsolated()) {
      this.snackbar.show(this.translate('app.saveWhileReplayBoard'));
      return Promise.resolve();
    }
    return this.queue.add(() => this._saveRoomAsync(fileName, updateCallback));
  }

  /**
   * Builds the same archive as `saveRoomAsync` as a blob, without downloading it. Used for room
   * snapshots; queued with the saves. One taken in the background asks no reload when the code for
   * zips could not be fetched, since the reader hears of it from what they do; one the reader asked
   * for does, through the archiver.
   */
  createRoomArchiveAsync(options: { background?: boolean } = {}): Promise<Blob> {
    const files = () => this.buildRoomFiles(false);
    return this.queue.add(() =>
      options.background ? createZipBlob(files()) : this.fileArchiver.createZipBlobAsync(files())
    );
  }

  /**
   * The files of a scenario to be handed round: the room as it is saved, its data, chat and settings rewritten as told before
   * the pictures they name are looked for, so that a picture only a line taken out named is left out too. Who added
   * what and which tags are kept to whom stay behind, and so do the lists of the music unless some goes along. Queued
   * with the saves.
   */
  scenarioFilesAsync(rewrite: RoomRewrite, audios: readonly AudioFile[]): Promise<File[]> {
    return this.queue.add(() => {
      const left = new Set([
        'assetowner.xml',
        'imagelock.xml',
        'audiotag.xml',
        ...(audios.length ? [] : ['playlist.xml']),
      ]);
      const files = this.buildRoomFiles(false, false, rewrite).filter((file) => !left.has(file.name));
      if (audios.length > 0) {
        files.push(...audioArchiveFiles([...audios], files));
        const tags = this.convertToXml(AudioTagList.create([...audios]));
        files.push(new File([tags], 'audiotag.xml', { type: 'text/plain' }));
      }
      return Promise.resolve(files);
    });
  }

  /** The files the room is saved as, as `createRoomArchiveAsync` packs them. Queued with the saves. */
  roomFilesAsync(): Promise<File[]> {
    return this.queue.add(() => Promise.resolve(this.buildRoomFiles(false)));
  }

  /**
   * Builds the archive a browser starts on: the room as `createRoomArchiveAsync` writes it, with
   * every picture and sound this browser holds the bytes of, whether or not anything in the room
   * names it, so that the room comes back as it stood, image panel and jukebox included.
   */
  createWholeRoomArchiveAsync(): Promise<Blob> {
    return this.queue.add(() => this.fileArchiver.createZipBlobAsync(this.buildRoomFiles(false, true)));
  }

  /**
   * Archive files for the wanted pictures and audio: each loaded picture and each sound held here
   * as a file, with the picture and audio tag lists.
   *
   * Pictures still loading are left out, as is hidden audio and a sound whose bytes this browser
   * does not hold, such as one only linked to. A sound goes in under the name it was added with,
   * so it is read back under that name, with an extension for its kind where the name has none
   * and a number added where two share a name.
   */
  buildAssetFiles(wanted: { images: ReadonlySet<string>; audios: ReadonlySet<string> }): File[] {
    const files: File[] = [];
    const images = this.imageStorage.images.filter(
      (image) => image.state === ImageState.COMPLETE && wanted.images.has(image.identifier)
    );
    for (const image of images) {
      const file = this.createImageArchiveFile(image);
      if (file) files.push(file);
    }
    files.push(new File([this.convertToXml(ImageTagList.create(images))], 'imagetag.xml', { type: 'text/plain' }));

    const audios = this.audioStorage.audios.filter((audio) => !audio.isHidden && wanted.audios.has(audio.identifier));
    files.push(...audioArchiveFiles(audios, files));
    files.push(new File([this.convertToXml(AudioTagList.create(audios))], 'audiotag.xml', { type: 'text/plain' }));
    return files;
  }

  /**
   * Who added the given pictures, sounds and models as `assetowner.xml`, and the tags kept to someone as
   * `imagelock.xml`, so that both hold once the room is read back in. Only a whole room carries them:
   * a piece saved on its own, or a replay's pictures, may be carried into another room, which has
   * adders and locks of its own and would have them written over.
   */
  private roomRightsFiles(assets: readonly { identifier: string }[], pretty: boolean): File[] {
    const owners = this.convertToXml(AssetOwnerList.create(assets.map((asset) => asset.identifier)), pretty);
    const locks = this.convertToXml(ImageTagLockList.create(), pretty);
    return [
      new File([owners], 'assetowner.xml', { type: 'text/plain' }),
      new File([locks], 'imagelock.xml', { type: 'text/plain' }),
    ];
  }

  private _saveRoomAsync(fileName: string = '', updateCallback?: UpdateCallback): Promise<void> {
    return this.saveAsync(this.buildRoomFiles(), this.appendTimestamp(fileName), updateCallback);
  }

  /**
   * The room to write, marked as withheld when the table held here has some of it only in the shape
   * a room server withholds from this seat, which a load would spread as it is: as for anyone but
   * the GM on a room server, still so after leaving it.
   */
  private roomToSave(): Room {
    const room = new Room();
    if (this.isRoomWithheld()) room.withheld = 'true';
    return room;
  }

  /**
   * Whether the room would be saved marked as withheld: the table held here has some of it only in
   * the shape a room server withholds from this seat, as for anyone but the GM on a room server.
   */
  isRoomWithheld(): boolean {
    return isTableWithheld() || (getAuthorityPeerId() !== null && !PeerCursor.isMyselfGameMaster);
  }

  private buildRoomXmlParts(
    pretty: boolean,
    rewrite: RoomRewrite = AS_IT_IS
  ): { roomXml: string; chatXml: string; files: File[] } {
    const roomXml = rewrite.room(this.convertToXml(this.roomToSave(), pretty));
    const chatXml = rewrite.chat(this.convertToXml(this.chatTabList, pretty));
    const configXml = rewrite.settings(this.convertToXml(this.appConfig, pretty));
    const summarySetting = this.convertToXml(this.dataSummarySetting, pretty);
    const ailmentCatalog = this.convertToXml(this.statusAilmentCatalog, pretty);
    const files: File[] = [
      new File([roomXml], 'data.xml', { type: 'text/plain' }),
      new File([chatXml], 'chat.xml', { type: 'text/plain' }),
      new File([configXml], 'config.xml', { type: 'text/plain' }),
      new File([summarySetting], 'summary.xml', { type: 'text/plain' }),
      new File([ailmentCatalog], 'ailment.xml', { type: 'text/plain' }),
    ];
    return { roomXml, chatXml, files };
  }

  /**
   * The files of a room save: the room's XML, the pictures and the 3D models it names, with what the
   * white boards this seat may know of have drawn on them, the pictures' tags and links, the models'
   * tags, the list of sounds and the jukebox's playlists. With
   * `everything`, every picture, sound and model this browser holds the bytes of goes in as well,
   * named by the room or not. With `rewrite`, the room's data, chat and settings go in as that writes them.
   */
  private buildRoomFiles(pretty = true, everything = false, rewrite?: RoomRewrite): File[] {
    const { roomXml, chatXml, files } = this.buildRoomXmlParts(pretty, rewrite);

    const named: ImageFile[] = this.withCarried(
      [...this.searchImageFiles(roomXml), ...this.searchImageFiles(chatXml)],
      [...this.objectStore.getObjects(WhiteBoard).filter(knownHere), this.appConfig, this.statusAilmentCatalog]
    );
    const images = everything ? this.withEveryHeld(named) : named;
    for (const image of images) {
      const file = this.createImageArchiveFile(image);
      if (file) files.push(file);
    }

    const imageTagXml = this.convertToXml(ImageTagList.create(images), pretty);
    files.push(new File([imageTagXml], 'imagetag.xml', { type: 'text/plain' }));
    const imageLinkXml = this.convertToXml(ImageLinkList.create(named), pretty);
    files.push(new File([imageLinkXml], 'imagelink.xml', { type: 'text/plain' }));

    const audios: AudioFile[] = this.audioStorage.audios.filter((a) => !a.isHidden);
    if (everything) files.push(...audioArchiveFiles(audios, files));
    const models = this.carryModels(
      everything ? this.modelStorage.models : this.searchModelFiles(roomXml),
      files,
      pretty
    );
    const audioTagXml = this.convertToXml(AudioTagList.create(audios), pretty);
    files.push(new File([audioTagXml], 'audiotag.xml', { type: 'text/plain' }));
    const playlistXml = this.convertToXml(new PlaylistList(), pretty);
    files.push(new File([playlistXml], 'playlist.xml', { type: 'text/plain' }));
    files.push(...this.roomRightsFiles([...images, ...audios, ...models], pretty));

    return files;
  }

  /**
   * Adds to the files of a save the 3D models it names, and the tags of them, as the motions a VRM
   * is given: every one but those bundled with the app, which every seat has beside its own page, and
   * no tags where it names none. The tags of an object saved on its own are written as `adding` to a
   * room's (see `ModelTag.parseInnerXml`). Answers the models whose files were added.
   */
  private carryModels(
    named: readonly ModelFile[],
    files: File[],
    pretty: boolean,
    { adding = false }: { readonly adding?: boolean } = {}
  ): ModelFile[] {
    const models = named.filter((model) => !isBundledModel(model.identifier));
    files.push(...modelArchiveFiles(models, files));
    if (named.length > 0) {
      const modelTagXml = this.convertToXml(ModelTagList.create(named, { adding }), pretty);
      files.push(new File([modelTagXml], 'modeltag.xml', { type: 'text/plain' }));
    }
    return models;
  }

  /** The pictures named, with every other picture this browser holds in full. */
  private withEveryHeld(named: readonly ImageFile[]): ImageFile[] {
    const kept = new Map(named.map((image) => [image.identifier, image]));
    for (const image of this.imageStorage.images) {
      if (!kept.has(image.identifier) && image.state === ImageState.COMPLETE) kept.set(image.identifier, image);
    }
    return [...kept.values()];
  }

  /**
   * Saves one object, such as a character, table or chat tab, as a zip download with the pictures
   * and the 3D models it refers to. A character is saved with the parts that stand with it, beside it in `parts.xml`,
   * which a version that knows nothing of parts leaves unread.
   *
   * The file is named with a timestamp and progress is reported as a percentage. Queued with the
   * other saves.
   */
  saveGameObjectAsync(
    gameObject: GameObject,
    fileName: string = 'xml_data',
    updateCallback?: UpdateCallback
  ): Promise<void> {
    return this.queue.add(() => this._saveGameObjectAsync(gameObject, fileName, updateCallback));
  }

  private _saveGameObjectAsync(
    gameObject: GameObject,
    fileName: string = 'xml_data',
    updateCallback?: UpdateCallback
  ): Promise<void> {
    return this.saveAsync(this.objectFiles(gameObject), this.appendTimestamp(fileName), updateCallback);
  }

  /**
   * The files one object is saved as: its data, the parts that stand with a character beside it, the
   * pictures and the 3D models they refer to, and the tags and links of those.
   */
  objectFiles(gameObject: GameObject): File[] {
    const files: File[] = [];
    const xml: string = this.convertToXml(gameObject);

    files.push(new File([xml], 'data.xml', { type: 'text/plain' }));
    const parts = gameObject instanceof GameCharacter ? gameObject.partsAlong() : [];
    const partsXml = parts.length > 0 ? this.partsToXml(parts) : '';
    if (partsXml) files.push(new File([partsXml], ALONG_DATA_FILE, { type: 'text/plain' }));
    const named = [xml, partsXml].flatMap((written) => (written ? this.searchImageFiles(written) : []));
    const images: ImageFile[] = this.withCarried(named, [gameObject, ...parts]);
    for (const image of images) {
      const file = this.createImageArchiveFile(image);
      if (file) files.push(file);
    }

    const imageTagXml = this.convertToXml(ImageTagList.create(images));
    files.push(new File([imageTagXml], 'imagetag.xml', { type: 'text/plain' }));
    const imageLinkXml = this.convertToXml(ImageLinkList.create(images));
    files.push(new File([imageLinkXml], 'imagelink.xml', { type: 'text/plain' }));
    this.carryModels(this.searchModelFiles(xml + partsXml), files, true, { adding: true });
    return files;
  }

  /**
   * The pictures and 3D models some written data names, held here, with those the things in it have drawn
   * on them: what a save of that data carries.
   */
  assetsNamedIn(
    xml: string,
    carriers: readonly unknown[]
  ): { readonly images: readonly ImageFile[]; readonly models: readonly ModelFile[] } {
    const wrapped = /^\s*<\?xml/.test(xml) ? xml : `<parts>${xml}</parts>`;
    return {
      images: this.withCarried(this.searchImageFiles(wrapped), carriers),
      models: this.searchModelFiles(xml).filter((model) => !isBundledModel(model.identifier)),
    };
  }

  /**
   * Saves parts of a scenario, as `writeScenarioPack` wrote them, as a zip download with the pictures and
   * the 3D models they name and the sounds given. Nothing of the room's own goes with them, its settings or
   * who added what, as they are added to a room that has its own. Queued with the other saves.
   */
  saveScenarioPackAsync(
    xml: string,
    carriers: readonly unknown[],
    audios: readonly AudioFile[],
    fileName: string,
    updateCallback?: UpdateCallback
  ): Promise<void> {
    return this.queue.add(() => {
      const files: File[] = [new File([xml], SCENARIO_PACK_ENTRY, { type: 'text/plain' })];
      const images = this.withCarried(this.searchImageFiles(xml), carriers);
      for (const image of images) {
        const file = this.createImageArchiveFile(image);
        if (file) files.push(file);
      }
      files.push(new File([this.convertToXml(ImageTagList.create(images))], 'imagetag.xml', { type: 'text/plain' }));
      files.push(new File([this.convertToXml(ImageLinkList.create(images))], 'imagelink.xml', { type: 'text/plain' }));
      this.carryModels(this.searchModelFiles(xml), files, true, { adding: true });
      if (audios.length > 0) {
        files.push(...audioArchiveFiles([...audios], files));
        files.push(
          new File([this.convertToXml(AudioTagList.create([...audios]))], 'audiotag.xml', { type: 'text/plain' })
        );
      }
      return this.saveAsync(files, this.appendTimestamp(fileName), updateCallback);
    });
  }

  /**
   * Packs and downloads the files. A save that fails is logged and settles all the same, so that
   * whoever waits on it is not left saving for ever, and the reader is told every time, since the
   * reload the archiver asks for once when the code could not be fetched is asked only once a page.
   * Then the notice says to reload.
   */
  private async saveAsync(files: File[], zipName: string, updateCallback?: UpdateCallback): Promise<void> {
    let progressPercent = -1;
    try {
      await this.fileArchiver.saveAsync(files, zipName, (meta) => {
        const percent = meta.percent | 0;
        if (percent <= progressPercent) return;
        progressPercent = percent;
        updateCallback?.(progressPercent);
      });
    } catch (reason) {
      Logger.error('[SaveDataService] 保存に失敗しました', zipName, reason);
      if (reason instanceof ZipCodeUnavailableError) {
        this.snackbar.show(this.translate('common.dialog.saveFailedReload'));
        return;
      }
      this.snackbar.show(this.translate('common.dialog.saveFailed'), {
        action: { label: this.translate('feature.bugReport.title'), run: this.reportFault },
      });
    }
  }

  private createImageArchiveFile(image: ImageFile): File | null {
    if (image.state !== ImageState.COMPLETE) return null;

    const blob = image.blob;
    if (!blob) return null;

    return new File([blob], image.identifier + '.' + MimeType.extension(blob.type), {
      type: blob.type,
    });
  }

  /** The parts of a piece as saved beside it, each as it would be saved on its own, under one root. */
  private partsToXml(parts: readonly GameObject[]): string {
    const xml = `<?xml version="1.0" encoding="UTF-8"?><${PIECE_PARTS_TAG}>${parts.map((part) => part.toXml()).join('')}</${PIECE_PARTS_TAG}>`;
    return formatXml(xml, { indentation: '  ', lineSeparator: '\n' });
  }

  private convertToXml(gameObject: GameObject, pretty = true): string {
    const xmlDeclaration = '<?xml version="1.0" encoding="UTF-8"?>';
    const xml = xmlDeclaration + gameObject.toXml();
    return pretty ? formatXml(xml, { indentation: '  ', lineSeparator: '\n' }) : xml;
  }
  /** Adds the pictures an object names for itself, which no walk of its XML could find. */
  private withCarried(found: ImageFile[], carriers: readonly unknown[]): ImageFile[] {
    const kept = new Map(found.map((image) => [image.identifier, image]));
    for (const carrier of carriers) {
      for (const identifier of carriedImagesOf(carrier)) {
        if (kept.has(identifier)) continue;
        const image = this.imageStorage.get(identifier);
        if (image) kept.set(identifier, image);
      }
    }
    return [...kept.values()];
  }

  /**
   * The 3D models the pieces and blocks in some room data wear, held here in full, and the motions for
   * VRM models they are given, which go with them.
   */
  private searchModelFiles(xml: string): ModelFile[] {
    const named = new Set([...xml.matchAll(/\bmodelIdentifier="([^"]+)"/g)].map((match) => match[1]));
    for (const model of [...named]) {
      for (const motion of modelMotionFilesOf(model)) named.add(motion.identifier);
    }
    return this.modelStorage.models.filter((model) => named.has(model.identifier));
  }

  /**
   * The pictures some written data names, held here. It is read as one document: two of them put together
   * are none to a browser, which would find no picture in either.
   */
  private searchImageFiles(xml: string): ImageFile[] {
    const xmlElement: Element | null = xml2element(xml);

    const files: ImageFile[] = [];
    if (!xmlElement) return files;

    const images: { [identifier: string]: ImageFile | null } = {};
    const imageElements = xmlElement.ownerDocument.querySelectorAll('*[type="image"]');

    for (let i = 0; i < imageElements.length; i++) {
      const identifier = imageElements[i].innerHTML;
      images[identifier] = this.imageStorage.get(identifier);
    }

    for (const element of xmlElement.ownerDocument.querySelectorAll('*')) {
      for (const name of element.getAttributeNames()) {
        const value = element.getAttribute(name);
        if (!value) continue;
        if (IMAGE_ATTRIBUTE.test(name)) images[value] = this.imageStorage.get(value);
        // A buff's icon is a mark or the name of a picture; only a picture held here is kept.
        if (name === DataElementAttribute.BUFF_ICON && this.imageStorage.get(value)) {
          images[value] = this.imageStorage.get(value);
        }
        if (!STAMP_ATTRIBUTE.test(name)) continue;
        for (const stampId of value.split(/\s+/)) {
          const ref = stampOf(stampId);
          if (ref?.kind === 'image') images[ref.imageIdentifier] = this.imageStorage.get(ref.imageIdentifier);
        }
      }
      const attachmentImageIdentifiers = element.getAttribute(ATTACHMENT_IMAGE_ATTRIBUTE);
      if (!attachmentImageIdentifiers) continue;
      for (const attachmentImageIdentifier of this.parseAttachmentImageIdentifiers(attachmentImageIdentifiers)) {
        if (attachmentImageIdentifier) {
          images[attachmentImageIdentifier] = this.imageStorage.get(attachmentImageIdentifier);
        }
      }
    }
    for (const image of Object.values(images)) {
      if (image) {
        files.push(image);
      }
    }
    return files;
  }

  private parseAttachmentImageIdentifiers(value: string): string[] {
    const rawValue = value.trim();
    if (rawValue.startsWith('[')) {
      try {
        const parsed = JSON.parse(rawValue) as unknown;
        if (Array.isArray(parsed)) return parsed.map((identifier) => String(identifier));
      } catch {
        return [];
      }
    }
    return rawValue.split(/\n+/);
  }

  /**
   * Downloads chat tabs as an HTML log named after the room, with portraits and attachments shrunk
   * and embedded, or as a `.txt` file of plain text for the `text` style.
   *
   * Asked to leave out deleted lines, it leaves out their pictures as well.
   */
  async saveChatLog(
    style: ChatLogStyle,
    scope: ChatLogScope,
    tabs: readonly ChatLogTab[],
    label: string,
    options: { omitDeleted?: boolean; translationOf?: ChatLogTranslationResolver } = {}
  ): Promise<void> {
    // Fetched only now: the log's pages and their themes are no part of starting the app.
    const [{ exportChatLog: render }, { ChatLogExporter }] = await Promise.all([
      import('@axe/domain/chat/chat-log-export'),
      import('@axe/domain/chat/chat-log-exporter'),
    ]);
    const logTabs = options.omitDeleted ? ChatLogExporter.withoutDeleted(tabs) : tabs;
    const plain = isPlainChatLogStyle(style);
    const images = plain ? SaveDataService.NO_CHAT_LOG_IMAGES : await this.prepareChatLogImages(logTabs);
    const text = this.renderChatLog(render, style, scope, logTabs, images, options.translationOf);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    downloadBlob(blob, this.appendTimestamp(`${this.chatLogRoomName()}_log_${label}`) + (plain ? '.txt' : '.html'));
  }

  private static readonly NO_CHAT_LOG_IMAGES: ChatLogImages = { resolver: () => '', registryScript: '' };

  /**
   * Renders chat tabs as a log with `render` (`exportChatLog`, which its caller fetches), an HTML
   * page using images already prepared by `prepareChatLogImages` or plain text for the `text`
   * style, without downloading anything. Each tab goes by the name the reader is shown it under.
   */
  renderChatLog(
    render: typeof exportChatLog,
    style: ChatLogStyle,
    scope: ChatLogScope,
    tabs: readonly ChatLogTab[],
    images: ChatLogImages,
    translationOf?: ChatLogTranslationResolver
  ): string {
    const named = tabs.map((tab) => ({
      name: this.tabNames.nameOf(tab),
      isSystemTab: tab.isSystemTab,
      chatMessages: tab.chatMessages,
    }));
    const body = render(style, scope, named, {
      imageSrcResolver: images.resolver,
      textDecoder: this.chatLogTextDecoder,
      showTime: this.chatTabList.simpleDispFlagTime,
      roomName: Network.instance.peerContext?.roomName || undefined,
      labels: this.chatLogLabels(),
      lang: this.document.documentElement.lang || undefined,
      exportedAt: Date.now(),
      ruby: this.chatPreferences.rubyDisplay(),
      translationOf,
      reactionsOf: (messageIdentifier) =>
        this.chatReactions.talliesOf(messageIdentifier).map((tally) => ({
          label: stampLabel(tally.stampId, this.translate, (imageIdentifier) =>
            this.stampPacks.nameOf(imageIdentifier)
          ),
          count: tally.count,
        })),
    });
    return isPlainChatLogStyle(style) ? body : SaveDataService.injectImageRegistry(body, images.registryScript);
  }

  private chatLogRoomName(): string {
    return Network.instance.peerContext?.roomName || this.translate('app.roomDataDefault');
  }

  private chatLogLabels(): ChatLogLabels {
    const label = (key: string, params?: Record<string, unknown>) =>
      this.translate(`feature.chat.log.labels.${key}`, params);
    return {
      secret: label('secret'),
      edited: label('edited'),
      pseudoDeleted: label('pseudoDeleted'),
      quote: label('quote'),
      reply: label('reply'),
      critical: label('critical'),
      fumble: label('fumble'),
      success: label('success'),
      failure: label('failure'),
      allTabs: label('allTabs'),
      everyTab: label('everyTab'),
      messages: (count) => label('messages', { count }),
      exportedWith: label('exportedWith'),
      reactions: label('reactions'),
    };
  }

  private static readonly PORTRAIT_MAX_DIMENSION = 96;
  private static readonly ATTACHMENT_MAX_DIMENSION = 360;

  /**
   * In case an image appears more than once, a registry maps a short key to each data url and
   * each image carries only that key. A script fills in the sources on load, which removes the
   * duplicated base64 and shrinks the html enormously.
   */
  async prepareChatLogImages(chatTabs: readonly ChatLogTab[]): Promise<ChatLogImages> {
    const portraitIds = new Set<string>();
    const seen = new Map<string, ImageFile>();
    for (const chatTab of chatTabs) {
      for (const message of chatTab.chatMessages) {
        const portrait = message.image;
        if (portrait) {
          seen.set(portrait.identifier, portrait);
          portraitIds.add(portrait.identifier);
        }
        for (const image of message.attachmentImages) {
          if (!seen.has(image.identifier)) seen.set(image.identifier, image);
        }
      }
    }

    const keyByIdentifier = new Map<string, string>();
    const srcByKey: Record<string, string> = {};
    let nextIndex = 0;
    const images = [...seen.values()];
    for (let from = 0; from < images.length; from += CHAT_LOG_IMAGE_DECODE_LIMIT) {
      await Promise.all(
        images.slice(from, from + CHAT_LOG_IMAGE_DECODE_LIMIT).map(async (image) => {
          const isPortrait = portraitIds.has(image.identifier);
          const maxDimension = isPortrait
            ? SaveDataService.PORTRAIT_MAX_DIMENSION
            : SaveDataService.ATTACHMENT_MAX_DIMENSION;
          const src = await this.createChatLogImageSrc(image, maxDimension, isPortrait);
          if (!src) return;
          const key = `i${nextIndex++}`;
          keyByIdentifier.set(image.identifier, key);
          srcByKey[key] = src;
        })
      );
    }

    const resolver: ChatLogImageSrcResolver = (image) => keyByIdentifier.get(image.identifier) ?? '';
    const registryScript = SaveDataService.buildImageRegistryScript(srcByKey);
    return { resolver, registryScript };
  }

  private async createChatLogImageSrc(image: ImageFile, maxDimension: number, square = false): Promise<string> {
    let blob = image.blob;
    if (blob) {
      if (maxDimension > 0) {
        blob = (await downscaleImageBlob(blob, maxDimension, { square })) ?? blob;
      }
      return FileReaderUtil.readAsDataURLAsync(blob);
    }

    const url = image.url;
    if (!url || url.startsWith('data:')) return url;
    return (await this.createChatLogImageSrcFromUrl(url, maxDimension, square)) ?? url;
  }

  private async createChatLogImageSrcFromUrl(
    url: string,
    maxDimension: number,
    square: boolean
  ): Promise<string | null> {
    try {
      const response = await fetch(url);
      if (!response.ok) return null;
      let blob = await response.blob();
      if (maxDimension > 0) {
        blob = (await downscaleImageBlob(blob, maxDimension, { square })) ?? blob;
      }
      return FileReaderUtil.readAsDataURLAsync(blob);
    } catch {
      return null;
    }
  }

  private static buildImageRegistryScript(srcByKey: Record<string, string>): string {
    if (Object.keys(srcByKey).length === 0) return '';
    // neither base64 nor a fetched url can carry a closing script tag, but escape it anyway
    const json = JSON.stringify(srcByKey).replace(/<\/(script)/gi, '<\\/$1');
    return (
      `<script>(function(){var m=${json};` +
      `document.querySelectorAll('img[data-img-key]').forEach(function(el){` +
      `var k=el.getAttribute('data-img-key');` +
      `if(k&&Object.prototype.hasOwnProperty.call(m,k))el.setAttribute('src',m[k]);` +
      `});})();</script>`
    );
  }

  private static injectImageRegistry(html: string, registryScript: string): string {
    if (!registryScript) return html;
    const lastBodyClose = html.lastIndexOf('</body>');
    if (lastBodyClose < 0) return html + '\n' + registryScript;
    return html.slice(0, lastBodyClose) + registryScript + '\n' + html.slice(lastBodyClose);
  }

  private appendTimestamp(fileName: string): string {
    const date = new Date();
    const year = date.getFullYear();
    const month = ('00' + (date.getMonth() + 1)).slice(-2);
    const day = ('00' + date.getDate()).slice(-2);
    const hours = ('00' + date.getHours()).slice(-2);
    const minutes = ('00' + date.getMinutes()).slice(-2);

    return fileName + `_${year}-${month}-${day}_${hours}${minutes}`;
  }
}

const AUDIO_EXTENSION_OF_TYPE: Readonly<Record<string, string>> = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/wave': 'wav',
  'audio/x-wav': 'wav',
  'audio/aac': 'm4a',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/ogg': 'ogg',
  'audio/opus': 'opus',
  'audio/flac': 'flac',
  'audio/x-flac': 'flac',
};

/**
 * Archive files for the 3D models held here in full, each a `.glb` under the name it was added with,
 * or a `.vrma` for a motion for VRM models, which is told by it as it is read back, numbered where the
 * name is taken by another model or a file alongside.
 */
function modelArchiveFiles(models: readonly ModelFile[], alongside: readonly File[]): File[] {
  const taken = new Set(alongside.map((file) => file.name.toLowerCase()));
  const files: File[] = [];
  for (const model of models) {
    if (!model.blob) continue;
    const stem = modelNameOf(model.name).trim() || model.identifier;
    const extension = isModelMotion(model) ? 'vrma' : 'glb';
    let name = `${stem}.${extension}`;
    for (let copy = 2; taken.has(name.toLowerCase()); copy++) name = `${stem} (${copy}).${extension}`;
    taken.add(name.toLowerCase());
    files.push(new File([model.blob], name, { type: MODEL_TYPE }));
  }
  return files;
}

/** Archive files for the sounds held here as files, named apart from each other and from the files alongside. */
function audioArchiveFiles(audios: readonly AudioFile[], alongside: readonly File[]): File[] {
  const taken = new Set(alongside.map((file) => file.name.toLowerCase()));
  const files: File[] = [];
  for (const audio of audios) {
    const file = createAudioArchiveFile(audio, taken);
    if (file) files.push(file);
  }
  return files;
}

/**
 * A sound as a file of its own, under the name it was added with and an extension that is read
 * back as a sound, numbered where the name is `taken` already. Null when its bytes are not held
 * here or its kind has no such extension.
 */
function createAudioArchiveFile(audio: AudioFile, taken: Set<string>): File | null {
  const blob = audio.blob;
  if (!blob) return null;
  const dot = audio.name.lastIndexOf('.');
  const named = dot > 0 ? audio.name.slice(dot + 1).toLowerCase() : '';
  const isSoundName = MimeType.type(`sound.${named}`).startsWith('audio/');
  const extension = isSoundName ? named : AUDIO_EXTENSION_OF_TYPE[blob.type];
  if (!extension) return null;
  const stem = (isSoundName ? audio.name.slice(0, dot) : audio.name).trim() || audio.identifier;
  let name = `${stem}.${extension}`;
  for (let copy = 2; taken.has(name.toLowerCase()); copy++) name = `${stem} (${copy}).${extension}`;
  taken.add(name.toLowerCase());
  return new File([blob], name, { type: MimeType.type(`sound.${extension}`) });
}
