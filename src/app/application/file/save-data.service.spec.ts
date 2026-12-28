import { inject, TestBed } from '@angular/core/testing';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { Logger } from '@axe/core/logging/logger';
import { Network } from '@axe/core/network/network';
import { setNetworkIsolated } from '@axe/core/network/network-isolation';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { BUNDLED_PIECE_MODELS } from '@axe/core/storage/bundled-models';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { ImageFile, ImageState } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import * as MimeType from '@axe/core/storage/mime-type';
import { MODEL_TYPE } from '@axe/core/storage/model-file';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { ZipCodeUnavailableError } from '@axe/core/storage/zip-archive';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DEFAULT_BATTLE_SETTINGS } from '@axe/domain/battle/battle-settings';
import { GameCharacter } from '@axe/domain/character/game-character';
import { newStatusAilment } from '@axe/domain/character/status-ailment';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { exportChatLog } from '@axe/domain/chat/chat-log-export';
import { CHAT_LOG_STYLES } from '@axe/domain/chat/chat-log-style';
import { ChatReaction } from '@axe/domain/chat/chat-reaction';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { SYSTEM_CHAT_TAB_NAME } from '@axe/domain/chat/constants';
import { AssetOwner } from '@axe/domain/media/asset-owner';
import { CutIn } from '@axe/domain/media/cut-in';
import { CutInLayer } from '@axe/domain/media/cut-in-layer';
import { CutInScene } from '@axe/domain/media/cut-in-scene';
import { ModelTag } from '@axe/domain/media/model-tag';
import { Playlist } from '@axe/domain/media/playlist';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { markLoadedWithheld, markSeatWithheld } from '@axe/domain/peer/withheld-table';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { BoardStash } from '@axe/domain/tabletop/board-switch/concealment';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TranslocoService } from '@jsverse/transloco';

describe('SaveDataService', () => {
  type SaveDataServicePrivateApi = {
    _saveRoomAsync: (fileName?: string) => Promise<void>;
    _saveGameObjectAsync: (gameObject: object, fileName?: string) => Promise<void>;
    createChatLogImageSrc: (image: ImageFile, maxDimension: number, square?: boolean) => Promise<string>;
    convertToXml: (gameObject: unknown) => string;
    searchImageFiles: (xml: string) => ImageFile[];
    withCarried: (found: ImageFile[], carriers: readonly unknown[]) => ImageFile[];
    saveAsync: (files: File[], zipName: string, updateCallback?: (percent: number) => void) => Promise<void>;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, SaveDataService],
    });
  });

  it('should be created', inject([SaveDataService], (service: SaveDataService) => {
    expect(service).toBeTruthy();
  }));

  it('saves a room even when a finished image carries no blob', async () => {
    const service = TestBed.inject(SaveDataService);
    const privateApi = service as unknown as SaveDataServicePrivateApi;

    const imageWithNullBlob = {
      identifier: 'image-null-blob',
      state: ImageState.COMPLETE,
      blob: null,
    } as ImageFile;

    vi.spyOn(privateApi, 'convertToXml').mockReturnValue('<node />');
    vi.spyOn(privateApi, 'searchImageFiles').mockReturnValue([imageWithNullBlob]);
    const saveAsyncSpy = vi.spyOn(privateApi, 'saveAsync').mockResolvedValue(undefined);

    await expect(privateApi._saveRoomAsync('room')).resolves.toBeUndefined();

    const files = saveAsyncSpy.mock.calls[0][0] as File[];
    expect(files.some((file: File) => file.name.startsWith('image-null-blob.'))).toBe(false);
  });

  it('writes down the pictures the room holds only as a link to a file the app carries', async () => {
    const privateApi = TestBed.inject(SaveDataService) as unknown as SaveDataServicePrivateApi;
    const context = ImageFile.createEmpty('linked-goblin').toContext();
    context.url = './assets/images/piece_goblin.webp';
    const linked = ImageStorage.instance.add(context);
    vi.spyOn(privateApi, 'searchImageFiles').mockReturnValue([linked]);
    const saveAsyncSpy = vi.spyOn(privateApi, 'saveAsync').mockResolvedValue(undefined);

    try {
      await privateApi._saveRoomAsync('room');

      const files = saveAsyncSpy.mock.calls[0][0] as File[];
      const links = await files.find((file) => file.name === 'imagelink.xml')!.text();
      expect(links).toContain('image="linked-goblin" url="./assets/images/piece_goblin.webp"');
    } finally {
      ImageStorage.instance.delete('linked-goblin');
      vi.restoreAllMocks();
    }
  });

  describe('the archive a browser starts on', () => {
    const held = 'b'.repeat(64);

    beforeEach(() => {
      ImageStorage.instance.add({
        identifier: held,
        name: 'portrait.webp',
        type: 'image/webp',
        blob: new Blob(['picture'], { type: 'image/webp' }),
        url: 'blob:portrait',
        thumbnail: { type: '', blob: null, url: '' },
      });
      vi.spyOn(TestBed.inject(AudioStorage), 'audios', 'get').mockReturnValue([
        { identifier: 'sound', name: 'theme.mp3', blob: new Blob(['sound'], { type: 'audio/mpeg' }), isHidden: false },
      ] as never);
    });

    afterEach(() => {
      ImageStorage.instance.delete(held);
      vi.restoreAllMocks();
    });

    it('carries every picture and sound held here, named by the room or not, which a save leaves out', () => {
      const privateApi = TestBed.inject(SaveDataService) as unknown as {
        buildRoomFiles: (pretty: boolean, everything?: boolean) => File[];
      };

      const whole = privateApi.buildRoomFiles(false, true).map((file) => file.name);
      const saved = privateApi.buildRoomFiles(false).map((file) => file.name);

      expect(whole).toEqual(expect.arrayContaining([`${held}.webp`, 'theme.mp3']));
      expect(saved).not.toContain(`${held}.webp`);
      expect(saved).not.toContain('theme.mp3');
    });
  });

  describe('the 3D models in a room save', () => {
    const tree = { identifier: 'f'.repeat(64), name: 'tree.glb', blob: new Blob(['glTF'], { type: MODEL_TYPE }) };
    const rock = { identifier: 'd'.repeat(64), name: 'rock', blob: new Blob(['glTF'], { type: MODEL_TYPE }) };
    const bundled = {
      identifier: BUNDLED_PIECE_MODELS.goblin,
      name: 'goblin.glb',
      blob: new Blob(['glTF'], { type: MODEL_TYPE }),
    };

    beforeEach(() => {
      vi.spyOn(TestBed.inject(ModelStorage), 'models', 'get').mockReturnValue([tree, rock, bundled] as never);
    });

    afterEach(() => vi.restoreAllMocks());

    it('carries every model held here with everything, each a .glb under its own name, and none the room does not name otherwise', () => {
      const privateApi = TestBed.inject(SaveDataService) as unknown as {
        buildRoomFiles: (pretty: boolean, everything?: boolean) => File[];
      };

      const whole = privateApi.buildRoomFiles(false, true);
      const saved = privateApi.buildRoomFiles(false).map((file) => file.name);

      expect(whole.filter((file) => file.type === MODEL_TYPE).map((file) => file.name)).toEqual([
        'tree.glb',
        'rock.glb',
      ]);
      expect(saved).not.toContain('tree.glb');
    });

    it('carries a motion for VRM models as a .vrma, and the motions a model the room names is given along with it', () => {
      const avatar = { identifier: 'a'.repeat(64), name: 'avatar.vrm', blob: new Blob(['glTF'], { type: MODEL_TYPE }) };
      const wave = { identifier: 'b'.repeat(64), name: 'Wave.vrma', blob: new Blob(['glTF'], { type: MODEL_TYPE }) };
      vi.spyOn(TestBed.inject(ModelStorage), 'models', 'get').mockReturnValue([tree, avatar, wave] as never);
      ModelTag.giveMotions(avatar.identifier, JSON.stringify([wave.identifier]));
      const privateApi = TestBed.inject(SaveDataService) as unknown as {
        buildRoomFiles: (pretty: boolean, everything?: boolean) => File[];
        searchModelFiles: (xml: string) => { identifier: string }[];
      };

      const whole = privateApi.buildRoomFiles(false, true).filter((file) => file.type === MODEL_TYPE);
      const named = privateApi.searchModelFiles(`<character modelIdentifier="${avatar.identifier}"></character>`);

      expect(whole.map((file) => file.name)).toEqual(['tree.glb', 'avatar.glb', 'Wave.vrma']);
      expect(named.map((model) => model.identifier)).toEqual([avatar.identifier, wave.identifier]);
      ModelTag.get(avatar.identifier)?.destroy();
    });

    it('carries the model a cut-in saved on its own shows, with the motions it is given, and no model it does not name', async () => {
      const avatar = { identifier: 'a'.repeat(64), name: 'avatar.vrm', blob: new Blob(['glTF'], { type: MODEL_TYPE }) };
      const wave = { identifier: 'b'.repeat(64), name: 'Wave.vrma', blob: new Blob(['glTF'], { type: MODEL_TYPE }) };
      vi.spyOn(TestBed.inject(ModelStorage), 'models', 'get').mockReturnValue([tree, avatar, wave] as never);
      ModelTag.giveMotions(avatar.identifier, JSON.stringify([wave.identifier]));
      const cutIn = new CutIn();
      cutIn.initialize();
      cutIn.modelIdentifier = avatar.identifier;
      const privateApi = TestBed.inject(SaveDataService) as unknown as SaveDataServicePrivateApi;
      const saving = vi.spyOn(privateApi, 'saveAsync').mockResolvedValue(undefined);

      await privateApi._saveGameObjectAsync(cutIn, 'cut');

      const files = saving.mock.calls[0][0] as File[];
      expect(files.filter((file) => file.type === MODEL_TYPE).map((file) => file.name)).toEqual([
        'avatar.glb',
        'Wave.vrma',
      ]);
      const tags = (await files.find((file) => file.name === 'modeltag.xml')?.text()) ?? '';
      expect(tags).toContain(wave.identifier);
      expect(tags).toContain('adding="true"');
      cutIn.destroy();
      ModelTag.get(avatar.identifier)?.destroy();
    });

    it('writes no tags of models for an object saved on its own that names none', async () => {
      const privateApi = TestBed.inject(SaveDataService) as unknown as SaveDataServicePrivateApi;
      const saving = vi.spyOn(privateApi, 'saveAsync').mockResolvedValue(undefined);
      const piece = GameCharacter.create('一人', 1, '');

      await privateApi._saveGameObjectAsync(piece, 'one');

      expect((saving.mock.calls[0][0] as File[]).map((file) => file.name)).not.toContain('modeltag.xml');
      piece.destroy();
    });

    it('writes the tags of the models it carries and who added them, for the room to read back', async () => {
      const privateApi = TestBed.inject(SaveDataService) as unknown as {
        buildRoomFiles: (pretty: boolean, everything?: boolean) => File[];
      };
      ModelTag.tagWith(tree.identifier, '自然');
      AssetOwner.claim(tree.identifier, 'model', 'owner_tree');

      const files = privateApi.buildRoomFiles(false, true);
      const text = async (name: string) => (await files.find((file) => file.name === name)?.text()) ?? '';

      expect(await text('modeltag.xml')).toContain('自然');
      expect(await text('assetowner.xml')).toContain('owner_tree');
      ObjectStore.instance.remove(ModelTag.get(tree.identifier)!);
      ObjectStore.instance.remove(AssetOwner.get(tree.identifier)!);
    });

    it('writes the tags of the bundled models the room’s pieces wear, though it leaves out their bytes', async () => {
      const privateApi = TestBed.inject(SaveDataService) as unknown as {
        buildRoomFiles: (pretty: boolean, everything?: boolean) => File[];
        searchModelFiles: (xml: string) => unknown[];
      };
      vi.spyOn(privateApi, 'searchModelFiles').mockReturnValue([bundled]);
      ModelTag.tagWith(bundled.identifier, '敵');

      const files = privateApi.buildRoomFiles(false);

      expect(await files.find((file) => file.name === 'modeltag.xml')?.text()).toContain('敵');
      expect(files.map((file) => file.name)).not.toContain('goblin.glb');
      ObjectStore.instance.remove(ModelTag.get(bundled.identifier)!);
    });

    it('leaves out a model bundled with the app, which the app that opens the save has beside its page', () => {
      const privateApi = TestBed.inject(SaveDataService) as unknown as {
        buildRoomFiles: (pretty: boolean, everything?: boolean) => File[];
        searchModelFiles: (xml: string) => unknown[];
      };
      vi.spyOn(privateApi, 'searchModelFiles').mockReturnValue([bundled]);

      expect(privateApi.buildRoomFiles(false, true).map((file) => file.name)).not.toContain('goblin.glb');
      expect(privateApi.buildRoomFiles(false).map((file) => file.name)).not.toContain('goblin.glb');
    });
  });

  describe('the pictures the room keeps to fight on', () => {
    const kept = 'e'.repeat(64);

    afterEach(() => {
      Config.instance.battleSettings = { ...DEFAULT_BATTLE_SETTINGS };
      ImageStorage.instance.delete(kept);
    });

    it('saves a picture the battle stage keeps, which only the packed settings name', () => {
      ImageStorage.instance.add({
        identifier: kept,
        name: 'arena.webp',
        type: 'image/webp',
        blob: new Blob(['picture'], { type: 'image/webp' }),
        url: 'blob:arena',
        thumbnail: { type: '', blob: null, url: '' },
      });
      Config.instance.battleSettings = { ...DEFAULT_BATTLE_SETTINGS, pictures: [kept] };
      const privateApi = TestBed.inject(SaveDataService) as unknown as {
        buildRoomFiles: (pretty: boolean, everything?: boolean) => File[];
      };

      expect(privateApi.buildRoomFiles(false).map((file) => file.name)).toContain(`${kept}.webp`);
    });
  });

  describe('the pictures used as the icons of buffs and states', () => {
    const icon = 'f'.repeat(64);
    const dieFace = './assets/images/dice/6_dice/6_dice[1].png';

    beforeEach(() => {
      ImageStorage.instance.add({
        identifier: icon,
        name: 'poison.webp',
        type: 'image/webp',
        blob: new Blob(['picture'], { type: 'image/webp' }),
        url: 'blob:poison',
        thumbnail: { type: '', blob: null, url: '' },
      });
      ImageStorage.instance.add(dieFace);
    });

    afterEach(() => {
      StatusAilmentCatalog.instance.ailments = [];
      ImageStorage.instance.delete(icon);
      ImageStorage.instance.delete(dieFace);
    });

    it('saves a picture that only a state of the room uses as its icon, and links a bundled one', async () => {
      StatusAilmentCatalog.instance.ailments = [
        { ...newStatusAilment('毒'), icon },
        { ...newStatusAilment('麻痺'), icon: dieFace },
        { ...newStatusAilment('炎上'), icon: '🔥' },
      ];
      const privateApi = TestBed.inject(SaveDataService) as unknown as {
        buildRoomFiles: (pretty: boolean, everything?: boolean) => File[];
      };

      const files = privateApi.buildRoomFiles(false);
      expect(files.map((file) => file.name)).toContain(`${icon}.webp`);
      const links = await files.find((file) => file.name === 'imagelink.xml')!.text();
      expect(links).toContain(`url="${dieFace}"`);
    });

    it('saves a picture that only a buff on a piece uses as its icon, leaving a mark that names none', () => {
      const privateApi = TestBed.inject(SaveDataService) as unknown as SaveDataServicePrivateApi;
      // A piece's buffs as its XML writes them. happy-dom refuses the dotted attributes of a whole
      // piece, so the search is given the buffs alone.
      const xml =
        `<character><data name="buff"><data name="毒" cs-buff-icon="${icon}"></data>` +
        '<data name="炎上" cs-buff-icon="🔥"></data></data></character>';

      expect(privateApi.searchImageFiles(xml).map((image) => image.identifier)).toEqual([icon]);
    });
  });

  describe('a room saved on a room server', () => {
    afterEach(() => vi.restoreAllMocks());

    async function roomXmlSavedBy(isGameMaster: boolean, authority: string | null): Promise<string> {
      vi.spyOn(Network, 'authorityPeerId', 'get').mockReturnValue(authority);
      vi.spyOn(PeerCursor, 'isMyselfGameMaster', 'get').mockReturnValue(isGameMaster);
      const privateApi = TestBed.inject(SaveDataService) as unknown as SaveDataServicePrivateApi;
      const saveAsyncSpy = vi.spyOn(privateApi, 'saveAsync').mockResolvedValue(undefined);
      await privateApi._saveRoomAsync('room');
      const files = saveAsyncSpy.mock.calls[0][0] as File[];
      return files.find((file) => file.name === 'data.xml')!.text();
    }

    it('is marked as withheld when saved by anyone but the GM, who holds some of it only in part', async () => {
      expect(await roomXmlSavedBy(false, '@authority')).toContain('withheld="true"');
    });

    it('is marked after leaving the room server, as the table still holds what was withheld', async () => {
      markSeatWithheld(true, 'room');
      try {
        expect(await roomXmlSavedBy(false, null)).toContain('withheld="true"');
      } finally {
        markLoadedWithheld(false, false);
      }
    });

    it('is not marked when saved by the GM, or among peers', async () => {
      expect(await roomXmlSavedBy(true, '@authority')).not.toContain('withheld="true"');
      expect(await roomXmlSavedBy(false, null)).not.toContain('withheld="true"');
    });
  });

  it('saves an object even when a finished image carries no blob', async () => {
    const service = TestBed.inject(SaveDataService);
    const privateApi = service as unknown as SaveDataServicePrivateApi;

    const imageWithNullBlob = {
      identifier: 'image-null-blob',
      state: ImageState.COMPLETE,
      blob: null,
    } as ImageFile;

    vi.spyOn(privateApi, 'convertToXml').mockReturnValue('<node />');
    vi.spyOn(privateApi, 'searchImageFiles').mockReturnValue([imageWithNullBlob]);
    const saveAsyncSpy = vi.spyOn(privateApi, 'saveAsync').mockResolvedValue(undefined);

    await expect(privateApi._saveGameObjectAsync({}, 'obj')).resolves.toBeUndefined();

    const files = saveAsyncSpy.mock.calls[0][0] as File[];
    expect(files.some((file: File) => file.name.startsWith('image-null-blob.'))).toBe(false);
  });

  it('turns a blob image into a data url for the html log', async () => {
    const service = TestBed.inject(SaveDataService);
    const privateApi = service as unknown as SaveDataServicePrivateApi;
    const image = {
      blob: new Blob(['Test'], { type: 'text/plain' }),
      url: 'blob:stamp-image',
    } as ImageFile;

    await expect(privateApi.createChatLogImageSrc(image, 0)).resolves.toBe('data:text/plain;base64,VGVzdA==');
  });

  it('turns a fetchable url into a data url for the html log', async () => {
    const service = TestBed.inject(SaveDataService);
    const privateApi = service as unknown as SaveDataServicePrivateApi;
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      blob: () => Promise.resolve(new Blob(['UrlImage'], { type: 'text/plain' })),
    });
    vi.stubGlobal('fetch', fetchMock);
    const image = {
      blob: null,
      url: 'https://example.test/stamp.txt',
    } as ImageFile;

    try {
      await expect(privateApi.createChatLogImageSrc(image, 0)).resolves.toBe('data:text/plain;base64,VXJsSW1hZ2U=');
      expect(fetchMock).toHaveBeenCalledWith('https://example.test/stamp.txt');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('leaves the url alone when it cannot be fetched', async () => {
    const service = TestBed.inject(SaveDataService);
    const privateApi = service as unknown as SaveDataServicePrivateApi;
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network error')));
    const image = {
      blob: null,
      url: 'https://example.test/stamp.png',
    } as ImageFile;

    try {
      await expect(privateApi.createChatLogImageSrc(image, 0)).resolves.toBe('https://example.test/stamp.png');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  describe('the image registry in an exported log', () => {
    type RegistryApi = {
      prepareChatLogImages: (chatTabs: readonly unknown[]) => Promise<{
        resolver: (image: ImageFile) => string;
        registryScript: string;
      }>;
    };

    function makeTab(messages: { image?: ImageFile | null; attachmentImages?: ImageFile[] }[]): unknown {
      return {
        chatMessages: messages.map((m) => ({
          image: m.image ?? null,
          attachmentImages: m.attachmentImages ?? [],
        })),
      };
    }

    it('keeps one copy of an image used by several messages', async () => {
      const service = TestBed.inject(SaveDataService);
      const api = service as unknown as RegistryApi;
      const portrait = {
        identifier: 'portrait-1',
        blob: new Blob(['BIN'], { type: 'text/plain' }),
      } as unknown as ImageFile;
      const tab = makeTab([{ image: portrait }, { image: portrait }, { image: portrait }]);

      const { resolver, registryScript } = await api.prepareChatLogImages([tab]);

      const key = resolver(portrait);
      expect(key).toMatch(/^i\d+$/);
      // gives the same identifier the same key every time
      expect(resolver(portrait)).toBe(key);
      // writes each data url into the registry once
      const occurrences = (registryScript.match(/data:text\/plain;base64,QklO/g) ?? []).length;
      expect(occurrences).toBe(1);
    });

    it('carries the script that fills in each image source on load', async () => {
      const service = TestBed.inject(SaveDataService);
      const api = service as unknown as RegistryApi;
      const portrait = {
        identifier: 'p-1',
        blob: new Blob(['X'], { type: 'text/plain' }),
      } as unknown as ImageFile;
      const tab = makeTab([{ image: portrait }]);

      const { registryScript } = await api.prepareChatLogImages([tab]);

      expect(registryScript).toContain("querySelectorAll('img[data-img-key]')");
      expect(registryScript).toContain("setAttribute('src'");
    });

    it('writes no script at all for a tab with no images', async () => {
      const service = TestBed.inject(SaveDataService);
      const api = service as unknown as RegistryApi;
      const tab = makeTab([{}, {}]);

      const { registryScript } = await api.prepareChatLogImages([tab]);
      expect(registryScript).toBe('');
    });

    it('shrinks a portrait to 96 square', async () => {
      const service = TestBed.inject(SaveDataService);
      const privateApi = service as unknown as SaveDataServicePrivateApi;
      const api = service as unknown as RegistryApi;

      const spy = vi.spyOn(privateApi, 'createChatLogImageSrc').mockResolvedValue('data:text/plain;base64,X');
      const portrait = {
        identifier: 'portrait-dim',
        blob: new Blob(['P'], { type: 'text/plain' }),
      } as unknown as ImageFile;
      const tab = makeTab([{ image: portrait }]);

      await api.prepareChatLogImages([tab]);

      expect(spy).toHaveBeenCalledWith(portrait, 96, true);
    });

    it('shrinks an attachment to 360 on its longest side', async () => {
      const service = TestBed.inject(SaveDataService);
      const privateApi = service as unknown as SaveDataServicePrivateApi;
      const api = service as unknown as RegistryApi;

      const spy = vi.spyOn(privateApi, 'createChatLogImageSrc').mockResolvedValue('data:text/plain;base64,X');
      const attachment = {
        identifier: 'attach-dim',
        blob: new Blob(['A'], { type: 'text/plain' }),
      } as unknown as ImageFile;
      const tab = makeTab([{ attachmentImages: [attachment] }]);

      await api.prepareChatLogImages([tab]);

      expect(spy).toHaveBeenCalledWith(attachment, 360, false);
    });
  });

  describe('a chat log saved as plain text', () => {
    it('is written as a .txt file of the words, with no pictures prepared and no script', async () => {
      const service = TestBed.inject(SaveDataService);
      const tab = ChatTabList.instance.addChatTab('メイン');
      tab.addMessage({ from: 'someone', name: '誰か', text: 'こんにちは', timestamp: 1000 });
      const prepare = vi.spyOn(service, 'prepareChatLogImages');
      const saved: { name: string; blob: Blob }[] = [];
      let lastBlob: Blob | null = null;
      vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
        lastBlob = blob as Blob;
        return 'blob:log';
      });
      vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        saved.push({ name: this.download, blob: lastBlob! });
      });

      try {
        await service.saveChatLog('text', 'tab', [tab], 'メイン');
      } finally {
        tab.destroy();
        vi.restoreAllMocks();
      }

      expect(prepare).not.toHaveBeenCalled();
      expect(saved).toHaveLength(1);
      expect(saved[0].name).toMatch(/_log_メイン_[\d-]+_\d{4}\.txt$/);
      const text = await saved[0].blob.text();
      expect(text).toContain('誰か：こんにちは');
      expect(text).not.toContain('<script');
    });
  });

  describe('the tabs named in a saved log', () => {
    it('names the system tab in the reader language, in every style', () => {
      const service = TestBed.inject(SaveDataService);
      const system = ChatTabList.instance.ensureSystemTab();
      system.addMessage({ from: 'System', name: '案内', text: 'ノアが入室しました', timestamp: 1000 });
      TestBed.inject(TranslocoService).setActiveLang('en');
      try {
        for (const style of CHAT_LOG_STYLES) {
          const log = service.renderChatLog(exportChatLog, style, 'tab', [system], {
            resolver: () => '',
            registryScript: '',
          });

          expect(log, style).not.toContain(SYSTEM_CHAT_TAB_NAME);
        }
        expect(
          service.renderChatLog(exportChatLog, 'standard', 'tab', [system], { resolver: () => '', registryScript: '' })
        ).toContain('System');
      } finally {
        system.destroy();
      }
    });
  });

  describe('the stamps put on lines, in a saved log', () => {
    it('are named and counted for the log, the way the reader sees them', () => {
      const service = TestBed.inject(SaveDataService);
      const t = TestBed.inject(TRANSLATE_FN);
      const tab = ChatTabList.instance.addChatTab('メイン');
      const message = tab.addMessage({ from: 'someone', name: '誰か', text: 'こんにちは', timestamp: 1000 });
      const reaction = ChatReaction.create(message.identifier, 'noa', 'ノア');
      reaction.stamps = 'sfx:creepy';
      try {
        const log = service.renderChatLog(exportChatLog, 'text', 'tab', [tab], {
          resolver: () => '',
          registryScript: '',
        });

        expect(log).toContain(`${t('feature.chat.log.labels.reactions')}: ${t('ui.stamp.items.sfx.creepy.label')}×1`);
      } finally {
        reaction.destroy();
        tab.destroy();
      }
    });
  });

  describe('the pictures a scene puts on', () => {
    const night = 'd'.repeat(64);

    afterEach(() => ImageStorage.instance.delete(night));

    it('go into a saved room with the scene', async () => {
      ImageStorage.instance.add({
        identifier: night,
        name: 'night.webp',
        type: 'image/webp',
        blob: new Blob(['night'], { type: 'image/webp' }),
        url: 'blob:night',
        thumbnail: { type: '', blob: null, url: '' },
      });
      const scene = new BoardScene();
      scene.foregroundImageIdentifier = night;
      scene.initialize();
      const privateApi = TestBed.inject(SaveDataService) as unknown as SaveDataServicePrivateApi;
      const saved = vi.spyOn(privateApi, 'saveAsync').mockResolvedValue(undefined);

      await privateApi._saveRoomAsync('room');

      expect((saved.mock.calls[0][0] as File[]).map((file) => file.name)).toContain(`${night}.webp`);
      vi.restoreAllMocks();
    });
  });

  describe('the playlists of the jukebox', () => {
    it('go into a saved room, a snapshot and the archive a browser starts on alike', async () => {
      const first = new Playlist(Playlist.DEFAULT_IDENTIFIER);
      first.entries = ['town-theme'];
      first.initialize();
      Playlist.create('Battle', ['battle-theme']);
      const service = TestBed.inject(SaveDataService);
      const privateApi = service as unknown as SaveDataServicePrivateApi & {
        buildRoomFiles: (pretty: boolean, everything?: boolean) => File[];
      };
      const saved = vi.spyOn(privateApi, 'saveAsync').mockResolvedValue(undefined);

      await privateApi._saveRoomAsync('room');
      const playlistsOf = (files: File[]) => files.find((file) => file.name === 'playlist.xml')?.text();

      for (const files of [
        saved.mock.calls[0][0] as File[],
        privateApi.buildRoomFiles(false),
        privateApi.buildRoomFiles(false, true),
      ]) {
        const xml = await playlistsOf(files);
        expect(xml).toContain('<entry audio="town-theme"/>');
        expect(xml).toContain('name="Battle"');
      }
      vi.restoreAllMocks();
    });

    it('stay out of a piece saved on its own', async () => {
      const privateApi = TestBed.inject(SaveDataService) as unknown as SaveDataServicePrivateApi;
      const saved = vi.spyOn(privateApi, 'saveAsync').mockResolvedValue(undefined);

      await privateApi._saveGameObjectAsync(GameCharacter.create('一人', 1, ''), 'one');

      expect((saved.mock.calls[0][0] as File[]).map((file) => file.name)).not.toContain('playlist.xml');
      vi.restoreAllMocks();
    });
  });

  describe('a piece of many parts', () => {
    const made: GameCharacter[] = [];

    function piece(name: string, bodyOf?: GameCharacter): GameCharacter {
      const one = GameCharacter.create(name, 1, '');
      one.location.name = 'table';
      if (bodyOf) {
        one.ridingOn = bodyOf.identifier;
        one.rideSeat = 'part';
      }
      made.push(one);
      return one;
    }

    afterEach(() => {
      vi.restoreAllMocks();
      for (const one of made.splice(0)) one.destroy();
    });

    async function filesOf(saved: GameCharacter): Promise<Record<string, string>> {
      const privateApi = TestBed.inject(SaveDataService) as unknown as SaveDataServicePrivateApi;
      const saving = vi.spyOn(privateApi, 'saveAsync').mockResolvedValue(undefined);
      await privateApi._saveGameObjectAsync(saved, 'piece');
      const files = saving.mock.calls[0][0] as File[];
      return Object.fromEntries(await Promise.all(files.map(async (file) => [file.name, await file.text()])));
    }

    it('is saved whole, its parts beside it under a root no version reads as a piece', async () => {
      const body = piece('竜');
      piece('右腕', body);
      piece('左腕', body);
      const privateApi = TestBed.inject(SaveDataService) as unknown as SaveDataServicePrivateApi;
      const searched = vi.spyOn(privateApi, 'searchImageFiles');

      const files = await filesOf(body);

      expect(files['data.xml']).toContain('<data name="name">竜</data>');
      expect(files['data.xml']).not.toContain('<data name="name">右腕</data>');
      expect(files['parts.xml']).toMatch(/<piece-parts>/);
      expect(files['parts.xml'].match(/<character /g)).toHaveLength(2);
      expect(files['parts.xml']).toContain('<data name="name">右腕</data>');
      expect(files['parts.xml']).toContain('<data name="name">左腕</data>');
      const documents = searched.mock.calls.map(([xml]) => xml);
      expect(documents.some((xml) => xml.includes('右腕'))).toBe(true);
      for (const xml of documents) expect(xml.match(/<\?xml/g)).toHaveLength(1);
    });

    it('leaves out a part standing elsewhere, and saves a part on its own as it is', async () => {
      const body = piece('竜');
      const arm = piece('右腕', body);
      piece('尾', body).location.name = 'graveyard';

      const whole = await filesOf(body);
      vi.restoreAllMocks();
      const alone = await filesOf(arm);

      expect(whole['parts.xml'].match(/<character /g)).toHaveLength(1);
      expect(whole['parts.xml']).not.toContain('<data name="name">尾</data>');
      expect(Object.keys(alone)).not.toContain('parts.xml');
      expect(alone['data.xml']).toContain('<data name="name">右腕</data>');
    });

    it('is saved as it always was where it has no parts', async () => {
      expect(Object.keys(await filesOf(piece('一人')))).not.toContain('parts.xml');
    });
  });

  describe('the archive a room snapshot is taken from', () => {
    it('is packed without the archiver, which would ask for a reload over a snapshot in the background', async () => {
      const service = TestBed.inject(SaveDataService);
      const viaArchiver = vi.spyOn(TestBed.inject(FileArchiver), 'createZipBlobAsync');

      const archive = await service.createRoomArchiveAsync({ background: true });

      expect(archive).toBeInstanceOf(Blob);
      expect(viaArchiver).not.toHaveBeenCalled();
    });

    it('is packed through the archiver when the reader asked for it, to ask for the reload if need be', async () => {
      const service = TestBed.inject(SaveDataService);
      const viaArchiver = vi.spyOn(TestBed.inject(FileArchiver), 'createZipBlobAsync');

      await service.createRoomArchiveAsync();

      expect(viaArchiver).toHaveBeenCalledOnce();
    });
  });

  describe('who added the pictures and sounds', () => {
    afterEach(() => {
      for (const record of AssetOwner.all()) ObjectStore.instance.remove(record);
    });

    it('goes into a saved room with its locked tags, and stays out of a piece saved on its own and a replay', async () => {
      const service = TestBed.inject(SaveDataService);
      const privateApi = service as unknown as SaveDataServicePrivateApi;
      const saved = vi.spyOn(privateApi, 'saveAsync').mockResolvedValue(undefined);

      await privateApi._saveRoomAsync('room');
      await privateApi._saveGameObjectAsync(GameCharacter.create('一人', 1, ''), 'one');
      const replay = service.buildAssetFiles({ images: new Set(), audios: new Set() }).map((file) => file.name);

      const names = (call: number) => (saved.mock.calls[call][0] as File[]).map((file) => file.name);
      expect(names(0)).toEqual(expect.arrayContaining(['assetowner.xml', 'imagelock.xml']));
      expect(names(1)).not.toContain('assetowner.xml');
      expect(names(1)).not.toContain('imagelock.xml');
      expect(replay).not.toContain('assetowner.xml');
      expect(replay).not.toContain('imagelock.xml');
    });
  });

  describe('hands saving off to the file archiver', () => {
    it('reports a hundred percent when it finishes', async () => {
      const service = TestBed.inject(SaveDataService);
      const privateApi = service as unknown as SaveDataServicePrivateApi;

      const fileArchiver = TestBed.inject(FileArchiver);
      vi.spyOn(fileArchiver, 'saveAsync').mockImplementation(async (_files, _zipName, cb) => {
        cb?.({ percent: 0, currentFile: '' });
        cb?.({ percent: 100, currentFile: '' });
      });

      const callback = vi.fn();
      await privateApi.saveAsync([], 'test', callback);

      expect(callback).toHaveBeenCalledWith(0);
      expect(callback).toHaveBeenCalledWith(100);
    });

    it('settles a save that fails, so that nothing waits on it for ever', async () => {
      const service = TestBed.inject(SaveDataService);
      vi.spyOn(TestBed.inject(FileArchiver), 'saveAsync').mockRejectedValue(new Error('no code'));
      vi.spyOn(Logger, 'error').mockImplementation(() => {});

      await expect(service.saveRoomAsync('room')).resolves.toBeUndefined();
      expect(Logger.error).toHaveBeenCalled();
    });

    it('saves no room while a recording’s board is shown in place of the table, and says so', async () => {
      const service = TestBed.inject(SaveDataService);
      const t = TestBed.inject(TRANSLATE_FN);
      const shown = vi.spyOn(TestBed.inject(SnackbarService), 'show');
      const saved = vi.spyOn(TestBed.inject(FileArchiver), 'saveAsync').mockResolvedValue();
      setNetworkIsolated(true);
      try {
        await service.saveRoomAsync('room');

        expect(saved).not.toHaveBeenCalled();
        expect(shown).toHaveBeenCalledWith(t('app.saveWhileReplayBoard'));
      } finally {
        setNetworkIsolated(false);
      }
    });

    it('tells the reader of every save that fails, and to reload when the code could not be fetched', async () => {
      const service = TestBed.inject(SaveDataService);
      const t = TestBed.inject(TRANSLATE_FN);
      const shown = vi.spyOn(TestBed.inject(SnackbarService), 'show');
      vi.spyOn(Logger, 'error').mockImplementation(() => {});
      vi.spyOn(TestBed.inject(FileArchiver), 'saveAsync')
        .mockRejectedValueOnce(new ZipCodeUnavailableError(new TypeError('Failed to fetch')))
        .mockRejectedValueOnce(new ZipCodeUnavailableError(new TypeError('Failed to fetch')))
        .mockRejectedValueOnce(new Error('out of memory'));

      await service.saveRoomAsync('room');
      await service.saveRoomAsync('room');
      await service.saveRoomAsync('room');

      expect(shown.mock.calls.map(([message]) => message)).toEqual([
        t('common.dialog.saveFailedReload'),
        t('common.dialog.saveFailedReload'),
        t('common.dialog.saveFailed'),
      ]);
      expect(shown.mock.calls.map(([, options]) => options?.action?.label)).toEqual([
        undefined,
        undefined,
        t('feature.bugReport.title'),
      ]);
    });

    it('reports the same percentage only once', async () => {
      const service = TestBed.inject(SaveDataService);
      const privateApi = service as unknown as SaveDataServicePrivateApi;

      const fileArchiver = TestBed.inject(FileArchiver);
      vi.spyOn(fileArchiver, 'saveAsync').mockImplementation(async (_files, _zipName, cb) => {
        cb?.({ percent: 50, currentFile: '' });
        cb?.({ percent: 50, currentFile: '' }); // the same step again
        cb?.({ percent: 100, currentFile: '' });
      });

      const callback = vi.fn();
      await privateApi.saveAsync([], 'test', callback);

      expect(callback).toHaveBeenCalledTimes(2);
    });
  });

  describe('the pictures a composed cut-in is built from', () => {
    it("gathers the picture of every layer, not only the cut-in's own", () => {
      const service = TestBed.inject(SaveDataService);
      const privateApi = service as unknown as SaveDataServicePrivateApi;

      ImageStorage.instance.add(ImageFile.createEmpty('layer-image-01'));

      const cutIn = new CutIn();
      cutIn.initialize();
      cutIn.imageIdentifier = '';
      const scene = new CutInScene();
      scene.initialize();
      scene.cutInIdentifier = cutIn.identifier;
      const layer = new CutInLayer();
      layer.initialize();
      layer.imageIdentifier = 'layer-image-01';
      scene.appendChild(layer);

      const found = privateApi.searchImageFiles(ObjectSerializer.instance.toXml(cutIn));

      expect(found.map((image) => image.identifier)).toContain('layer-image-01');
    });
  });

  describe('the pictures a table hangs on its walls', () => {
    it('bundles the picture of every wall, not the floor alone', () => {
      const service = TestBed.inject(SaveDataService);
      const privateApi = service as unknown as SaveDataServicePrivateApi;
      const papers = ['north-paper', 'east-paper', 'south-paper', 'west-paper'];
      for (const paper of papers) ImageStorage.instance.add(ImageFile.createEmpty(paper));

      const table = new GameTable();
      table.initialize();
      table.northWallImageIdentifier = 'north-paper';
      table.eastWallImageIdentifier = 'east-paper';
      table.southWallImageIdentifier = 'south-paper';
      table.westWallImageIdentifier = 'west-paper';
      try {
        const found = privateApi.searchImageFiles(ObjectSerializer.instance.toXml(table));

        expect(found.map((image) => image.identifier).sort()).toEqual(papers.sort());
      } finally {
        table.destroy();
      }
    });

    it('goes by what the attribute is called, so a picture added later is carried too', () => {
      const service = TestBed.inject(SaveDataService);
      const privateApi = service as unknown as SaveDataServicePrivateApi;
      ImageStorage.instance.add(ImageFile.createEmpty('ceiling-paper'));

      const found = privateApi.searchImageFiles('<game-table ceilingImageIdentifier="ceiling-paper"></game-table>');

      expect(found.map((image) => image.identifier)).toEqual(['ceiling-paper']);
    });
  });

  describe('the pictures stamps are', () => {
    it('bundles a picture put on a line as a reaction, and one a line was sent as, whether or not a set still holds it', () => {
      const service = TestBed.inject(SaveDataService);
      const privateApi = service as unknown as SaveDataServicePrivateApi;
      for (const picture of ['reacted-cat', 'sent-dog']) ImageStorage.instance.add(ImageFile.createEmpty(picture));

      const found = privateApi.searchImageFiles(
        '<room><chat-reaction messageIdentifier="line-1" stamps="seal:ok image:reacted-cat"></chat-reaction>' +
          '<chat stamp="image:sent-dog">［いぬ］</chat></room>'
      );

      expect(found.map((image) => image.identifier).sort()).toEqual(['reacted-cat', 'sent-dog']);
    });
  });

  describe('the picture a roller put on their dice', () => {
    it('bundles the picture a chat line’s dice wear, so the line throws them in it when the room is loaded', () => {
      const service = TestBed.inject(SaveDataService);
      const privateApi = service as unknown as SaveDataServicePrivateApi;
      const picture = 'cd'.repeat(32);
      ImageStorage.instance.add(ImageFile.createEmpty(picture));

      const found = privateApi.searchImageFiles(`<chat diceImageIdentifier="${picture}">2d6</chat>`);

      expect(found.map((image) => image.identifier)).toEqual([picture]);
    });
  });

  describe('the pictures a board carries inside its drawing', () => {
    it('bundles a sticker that no walk of the XML would have found', () => {
      const service = TestBed.inject(SaveDataService);
      const privateApi = service as unknown as SaveDataServicePrivateApi;
      ImageStorage.instance.add(ImageFile.createEmpty('stuck-on-the-board'));

      const board = WhiteBoard.create('board', 6, 4, 1);
      board.scene = JSON.stringify({ layers: [{ kind: 'image', items: [{ imageIdentifier: 'stuck-on-the-board' }] }] });

      const bundled = privateApi.withCarried([], [board]);

      expect(bundled.map((image) => image.identifier)).toEqual(['stuck-on-the-board']);
    });

    it('bundles a picture only once, however it was come by', () => {
      const service = TestBed.inject(SaveDataService);
      const privateApi = service as unknown as SaveDataServicePrivateApi;
      const already = ImageStorage.instance.add(ImageFile.createEmpty('both-ways'));

      const board = WhiteBoard.create('board', 6, 4, 1);
      board.scene = JSON.stringify({ layers: [{ kind: 'image', items: [{ imageIdentifier: 'both-ways' }] }] });

      expect(privateApi.withCarried([already], [board])).toHaveLength(1);
    });

    it('carries nothing drawn on a board the master put out of sight but for the master', () => {
      const shown = 'b'.repeat(64);
      const hidden = 'c'.repeat(64);
      for (const identifier of [shown, hidden]) {
        ImageStorage.instance.add({
          identifier,
          name: 'drawn.webp',
          type: 'image/webp',
          blob: new Blob(['picture'], { type: 'image/webp' }),
          url: `blob:${identifier}`,
          thumbnail: { type: '', blob: null, url: '' },
        });
      }
      const table = new GameTable();
      table.initialize();
      const stash = new BoardStash();
      stash.initialize();
      table.appendChild(stash);
      const open = WhiteBoard.create('open', 6, 4, 1);
      open.scene = JSON.stringify({ layers: [{ kind: 'image', items: [{ imageIdentifier: shown }] }] });
      const kept = WhiteBoard.create('kept', 6, 4, 1);
      kept.scene = JSON.stringify({ layers: [{ kind: 'image', items: [{ imageIdentifier: hidden }] }] });
      stash.appendChild(kept);
      const privateApi = TestBed.inject(SaveDataService) as unknown as {
        buildRoomFiles: (pretty: boolean) => File[];
      };
      const before = PeerCursor.myCursor;
      try {
        const saved = privateApi.buildRoomFiles(false).map((file) => file.name);
        expect(saved).toContain(`${shown}.webp`);
        expect(saved).not.toContain(`${hidden}.webp`);

        PeerCursor.myCursor = { userId: 'master', isGameMaster: true } as PeerCursor;
        expect(privateApi.buildRoomFiles(false).map((file) => file.name)).toContain(`${hidden}.webp`);
      } finally {
        PeerCursor.myCursor = before;
        open.destroy();
        table.destroy();
        ImageStorage.instance.delete(shown);
        ImageStorage.instance.delete(hidden);
      }
    });

    it('passes over a picture the board names that the room has never held', () => {
      const service = TestBed.inject(SaveDataService);
      const privateApi = service as unknown as SaveDataServicePrivateApi;

      const board = WhiteBoard.create('board', 6, 4, 1);
      board.scene = JSON.stringify({ layers: [{ kind: 'image', items: [{ imageIdentifier: 'never-seen' }] }] });

      expect(privateApi.withCarried([], [board])).toEqual([]);
    });
  });

  describe('the sounds packed with a replay', () => {
    const packed = (audios: string[]) =>
      TestBed.inject(SaveDataService)
        .buildAssetFiles({ images: new Set(), audios: new Set(audios) })
        .filter((file) => !file.name.endsWith('.xml'));
    const hold = (identifier: string, name: string, blob: Blob | null) =>
      AudioStorage.instance.add({ identifier, name, type: blob?.type ?? '', blob, url: '' });

    afterEach(() => {
      for (const identifier of ['bgm-1', 'bgm-2', 'bgm-3']) AudioStorage.instance.delete(identifier);
    });

    it('packs the sounds a replay uses, and only those, under the names they were added with', () => {
      hold('bgm-1', '戦闘曲.mp3', new Blob(['mp3'], { type: 'audio/mpeg' }));
      hold('bgm-2', 'town.ogg', new Blob(['ogg'], { type: 'audio/ogg' }));

      const files = packed(['bgm-1']);

      expect(files.map((file) => file.name)).toEqual(['戦闘曲.mp3']);
      expect(MimeType.type(files[0].name).startsWith('audio/')).toBe(true);
    });

    it('gives a name without a sound extension one for its kind', () => {
      hold('bgm-1', 'battle', new Blob(['mp3'], { type: 'audio/mpeg' }));

      expect(packed(['bgm-1']).map((file) => file.name)).toEqual(['battle.mp3']);
    });

    it('keeps an Opus, Ogg audio or FLAC name as it is, which reads back as a sound', () => {
      hold('bgm-1', 'rain.opus', new Blob(['opus'], { type: 'audio/ogg' }));
      hold('bgm-2', 'wind.oga', new Blob(['oga'], { type: 'audio/ogg' }));
      hold('bgm-3', 'hall.flac', new Blob(['flac'], { type: 'audio/flac' }));

      const files = packed(['bgm-1', 'bgm-2', 'bgm-3']);

      expect(files.map((file) => file.name)).toEqual(['rain.opus', 'wind.oga', 'hall.flac']);
      expect(files.map((file) => file.type)).toEqual(['audio/ogg', 'audio/ogg', 'audio/flac']);
    });

    it('gives a FLAC without a sound extension its own', () => {
      hold('bgm-1', 'hall', new Blob(['flac'], { type: 'audio/flac' }));

      expect(packed(['bgm-1']).map((file) => file.name)).toEqual(['hall.flac']);
    });

    it('numbers a sound whose name another has taken, so neither is lost', () => {
      hold('bgm-1', 'theme.mp3', new Blob(['one'], { type: 'audio/mpeg' }));
      hold('bgm-2', 'Theme.mp3', new Blob(['two'], { type: 'audio/mpeg' }));

      expect(packed(['bgm-1', 'bgm-2']).map((file) => file.name)).toEqual(['theme.mp3', 'Theme (2).mp3']);
    });

    it('leaves out a sound whose bytes are not held here', () => {
      hold('bgm-3', 'linked.mp3', null);

      expect(packed(['bgm-3'])).toEqual([]);
    });
  });
});
