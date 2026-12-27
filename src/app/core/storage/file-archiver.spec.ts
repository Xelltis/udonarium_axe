import {
  ccfoliaRoomDropped$,
  type CcfoliaRoomDroppedEvent,
  filesTooLarge$,
  type FilesTooLargeEvent,
  imageDropped$,
  type ImageDroppedEvent,
  scenarioPackDropped$,
  type ScenarioPackDroppedEvent,
  stampPackDropped$,
  type StampPackDroppedEvent,
  xmlLoaded$,
} from '@axe/core/event/domain-events';
import { Logger } from '@axe/core/logging/logger';
import { Network } from '@axe/core/network/network';
import { setNetworkIsolated } from '@axe/core/network/network-isolation';
import { AudioFile } from '@axe/core/storage/audio-file';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import {
  FileArchiver,
  isXmlCandidateFile,
  MAX_LOADED_AUDIO_BYTES,
  MAX_LOADED_IMAGE_BYTES,
  MAX_LOADED_MODEL_BYTES,
} from '@axe/core/storage/file-archiver';
import { calcSHA256Async } from '@axe/core/storage/file-reader-util';
import { MAX_MODEL_TRIANGLES } from '@axe/core/storage/gltf-facts';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { STAMP_PACK_ENTRY, STAMP_PACK_MARKER } from '@axe/core/storage/stamp-pack-archive';
import { useFflateLoader } from '@axe/core/storage/zip-archive';
import { ObjectStore } from '@axe/core/sync/object-store';
import { loadedBy } from '@axe/testing/module-imports';
import { movingPngBlob } from '@axe/testing/moving-picture-blob';
import { standInPictures } from '@axe/testing/picture-stand-ins';
import { stubUnloadableImages } from '@axe/testing/unloadable-image';
import { zipSync } from 'fflate';
import { strToU8, zip } from 'fflate';

/** A binary glTF file of a JSON chunk alone, which is all a model is taken in by. */
function glbOf(json: unknown): Uint8Array<ArrayBuffer> {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const padded = new Uint8Array(Math.ceil(text.length / 4) * 4).fill(0x20);
  padded.set(text);
  const bytes = new Uint8Array(20 + padded.length);
  const view = new DataView(bytes.buffer);
  bytes.set([0x67, 0x6c, 0x54, 0x46], 0);
  view.setUint32(4, 2, true);
  view.setUint32(8, bytes.length, true);
  view.setUint32(12, padded.length, true);
  view.setUint32(16, 0x4e4f534a, true);
  bytes.set(padded, 20);
  return bytes;
}

describe('isXmlCandidateFile', () => {
  function file(name: string, type: string): File {
    return new File(['<x />'], name, { type });
  }

  it('takes an xml file', () => {
    expect(isXmlCandidateFile(file('data.xml', 'text/xml'))).toBe(true);
    expect(isXmlCandidateFile(file('data.xml', 'text/plain'))).toBe(true);
  });

  it('takes text with no recognised extension', () => {
    expect(isXmlCandidateFile(file('data', 'text/plain'))).toBe(true);
  });

  it('refuses html', () => {
    expect(isXmlCandidateFile(file('page.html', 'text/html'))).toBe(false);
    expect(isXmlCandidateFile(file('page.html', 'text/plain'))).toBe(false);
    expect(isXmlCandidateFile(file('page.htm', 'text/plain'))).toBe(false);
  });

  it('refuses text that is not xml', () => {
    expect(isXmlCandidateFile(file('config.yaml', 'text/plain'))).toBe(false);
    expect(isXmlCandidateFile(file('style.css', 'text/css'))).toBe(false);
  });

  it('refuses anything that is not text', () => {
    expect(isXmlCandidateFile(file('piece.png', 'image/png'))).toBe(false);
    expect(isXmlCandidateFile(file('room.zip', 'application/zip'))).toBe(false);
  });
});

describe('FileArchiver', () => {
  beforeEach(() => {
    vi.spyOn(ObjectStore.instance, 'get').mockReturnValue({
      isLoadOk: () => true,
      mayTakeRoomOwn: () => true,
      reloadCheckStart: vi.fn(),
      agreeInAdvance: vi.fn(),
      reset: vi.fn(),
      answerWithheldCheck: () => true,
      answerCheck: () => true,
      wayIn: () => Promise.resolve('replace'),
    } as unknown as ReturnType<typeof ObjectStore.instance.get>);
    Object.defineProperty(Network.instance, 'peerContext', {
      get: () => ({ roomName: '' }),
      configurable: true,
    });
  });

  afterEach(() => {
    // The listeners are on the page itself, and the page outlives this file: left on, they
    // answer drops made up by every spec that runs after this one in the same worker.
    FileArchiver.instance.destroy();
    (FileArchiver as unknown as { _instance: FileArchiver | undefined })._instance = undefined;
    delete (Network.instance as unknown as Record<string, unknown>)['peerContext'];
    vi.restoreAllMocks();
  });

  it("starts every load's check afresh as it says it was agreed, ends it with the load, and says whether it was declined", async () => {
    let ok = true;
    const guard = {
      isLoadOk: () => ok,
      mayTakeRoomOwn: () => ok,
      reloadCheckStart: vi.fn(),
      agreeInAdvance: vi.fn(),
      reset: vi.fn(),
      answerWithheldCheck: () => true,
      answerCheck: () => true,
      wayIn: () => Promise.resolve('replace'),
    };
    vi.spyOn(ObjectStore.instance, 'get').mockReturnValue(
      guard as unknown as ReturnType<typeof ObjectStore.instance.get>
    );
    Object.defineProperty(Network.instance, 'peerContext', { get: () => ({ roomName: 'room' }), configurable: true });

    await FileArchiver.instance.load([], undefined, { check: 'agreed' });
    await FileArchiver.instance.load([]);
    await FileArchiver.instance.load([], undefined, { check: 'quiet' });
    ok = false;
    const declined = await FileArchiver.instance.load([]);

    expect(guard.agreeInAdvance).toHaveBeenCalledOnce();
    expect(guard.reloadCheckStart.mock.calls).toEqual([[true], [false], [true]]);
    expect(guard.reset).toHaveBeenCalledTimes(4);
    expect(guard.reset.mock.invocationCallOrder[0]).toBeLessThan(guard.reloadCheckStart.mock.invocationCallOrder[0]);
    expect(declined.declined).toBe(true);
  });

  describe('instance', () => {
    it('returns the one instance', () => {
      const a = FileArchiver.instance;
      const b = FileArchiver.instance;
      expect(a).toBe(b);
    });
  });

  describe('initialize', () => {
    it('survives being initialised', () => {
      FileArchiver.instance.initialize();
      expect(true).toBe(true);
    });

    it('survives a drop carrying no list of types', () => {
      FileArchiver.instance.initialize();

      const drop = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(drop, 'dataTransfer', { value: { effectAllowed: '', setData: vi.fn() } });

      expect(() => document.body.dispatchEvent(drop)).not.toThrow();
    });

    it('survives a drop before the guard exists', () => {
      // A drop can arrive before startup finishes, or where no guard exists at all.
      vi.spyOn(ObjectStore.instance, 'get').mockReturnValue(
        null as unknown as ReturnType<typeof ObjectStore.instance.get>
      );
      FileArchiver.instance.initialize();

      const drop = new Event('drop', { bubbles: true, cancelable: true });
      expect(() => document.body.dispatchEvent(drop)).not.toThrow();
    });
  });

  describe('a drop that began on the page', () => {
    const INTERNAL_DRAG_TYPE = 'application/x-axe-internal-drag';

    function dragStart(): { setData: ReturnType<typeof vi.fn> } {
      const dataTransfer = { setData: vi.fn(), types: [] as string[], files: [] as File[] };
      const event = new Event('dragstart', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: dataTransfer });
      document.body.dispatchEvent(event);
      return dataTransfer;
    }

    function drop(types: string[], files: File[]): void {
      const event = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: { types, files } });
      document.body.dispatchEvent(event);
    }

    it('marks what a drag begun on the page carries', () => {
      FileArchiver.instance.initialize();

      expect(dragStart().setData).toHaveBeenCalledWith(INTERNAL_DRAG_TYPE, '1');
    });

    it('lays out nothing from a picture the page was already showing', () => {
      const addAsync = vi.spyOn(ImageStorage.instance, 'addAsync');
      FileArchiver.instance.initialize();

      drop(['Files', INTERNAL_DRAG_TYPE], [new File([new Uint8Array([1])], 'a.png', { type: 'image/png' })]);

      expect(addAsync).not.toHaveBeenCalled();
    });

    it('takes nothing dropped while the reader may not bring files in', async () => {
      const addAsync = vi.spyOn(ImageStorage.instance, 'addAsync');
      FileArchiver.instance.initialize();
      FileArchiver.instance.mayLoadDrops = () => false;

      drop(['Files'], [new File([new Uint8Array([1])], 'a.png', { type: 'image/png' })]);
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(addAsync).not.toHaveBeenCalled();
    });

    it('still lays out a picture brought in from outside', async () => {
      const addAsync = vi
        .spyOn(ImageStorage.instance, 'addAsync')
        .mockImplementation(() => Promise.resolve(ImageFile.createEmpty('image-a.png')));
      FileArchiver.instance.initialize();

      drop(['Files'], [new File([new Uint8Array([1])], 'a.png', { type: 'image/png' })]);

      await vi.waitFor(() => expect(addAsync).toHaveBeenCalled());
      expect(addAsync.mock.calls[0][1]).toEqual({ putBack: true });
    });
  });

  describe('a place added to take drops, as a panel’s window of its own', () => {
    /** The document of a window a panel was taken out into, with nothing in it. */
    function windowDocument(): Document {
      return document.implementation.createHTMLDocument('panel');
    }

    function dropOn(target: EventTarget, files: File[], types: string[] = ['Files']): MouseEvent {
      const event = new MouseEvent('drop', { bubbles: true, cancelable: true, clientX: 40, clientY: 60 });
      Object.defineProperty(event, 'dataTransfer', { value: { types, files } });
      target.dispatchEvent(event);
      return event;
    }

    function dragOver(target: EventTarget): Event {
      const event = new Event('dragover', { bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event;
    }

    function stubbedLoad() {
      return vi.spyOn(FileArchiver.instance, 'load').mockResolvedValue({
        dataRead: false,
        images: [],
        audios: [],
        models: [],
      });
    }

    const picture = () => new File([new Uint8Array([1])], 'a.png', { type: 'image/png' });

    it('hands a drop on it to the same load a drop on the page goes to, with no point on the table', () => {
      const load = stubbedLoad();
      const paper = windowDocument();
      FileArchiver.instance.initialize();
      FileArchiver.instance.addDropTarget(paper, { onTablePage: false });
      const onPage = [picture()];
      const onWindow = [picture()];

      dropOn(document.body, onPage);
      dropOn(paper.body, onWindow);

      expect(load.mock.calls).toEqual([
        [onPage, { x: 40, y: 60 }],
        [onWindow, undefined],
      ]);
    });

    it('starts the check of a drop on it once, inside the load, as a drop on the page does', async () => {
      const guard = {
        isLoadOk: () => true,
        mayTakeRoomOwn: () => true,
        reloadCheckStart: vi.fn(),
        agreeInAdvance: vi.fn(),
        reset: vi.fn(),
        answerWithheldCheck: () => true,
        answerCheck: () => true,
        wayIn: () => Promise.resolve('replace'),
      };
      vi.spyOn(ObjectStore.instance, 'get').mockReturnValue(
        guard as unknown as ReturnType<typeof ObjectStore.instance.get>
      );
      const paper = windowDocument();
      FileArchiver.instance.addDropTarget(paper, { onTablePage: false });

      dropOn(paper.body, []);

      expect(guard.reloadCheckStart).toHaveBeenCalledOnce();
      expect(guard.agreeInAdvance).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(guard.reset).toHaveBeenCalledOnce());
    });

    it('keeps the browser from opening a file dragged over it or dropped on it in place of the panel', () => {
      stubbedLoad();
      const paper = windowDocument();
      FileArchiver.instance.addDropTarget(paper, { onTablePage: false });

      expect(dragOver(paper.body).defaultPrevented).toBe(true);
      expect(dropOn(paper.body, [picture()]).defaultPrevented).toBe(true);
    });

    it('takes nothing dropped on it while the reader may not bring files in, as on the page', () => {
      const load = stubbedLoad();
      const paper = windowDocument();
      FileArchiver.instance.addDropTarget(paper, { onTablePage: false });
      FileArchiver.instance.mayLoadDrops = () => false;

      dropOn(paper.body, [picture()]);

      expect(load).not.toHaveBeenCalled();
    });

    it('leaves alone a drag begun inside it, as the page leaves its own', () => {
      const load = stubbedLoad();
      const paper = windowDocument();
      FileArchiver.instance.addDropTarget(paper, { onTablePage: false });
      const start = new Event('dragstart', { bubbles: true, cancelable: true });
      const setData = vi.fn();
      Object.defineProperty(start, 'dataTransfer', { value: { setData } });

      paper.body.dispatchEvent(start);
      dropOn(paper.body, [picture()], ['Files', 'application/x-axe-internal-drag']);

      expect(setData).toHaveBeenCalledWith('application/x-axe-internal-drag', '1');
      expect(load).not.toHaveBeenCalled();
    });

    it('takes a drop once, however often the same place is added', () => {
      const load = stubbedLoad();
      const paper = windowDocument();
      FileArchiver.instance.addDropTarget(paper, { onTablePage: false });
      FileArchiver.instance.addDropTarget(paper, { onTablePage: false });

      dropOn(paper.body, [picture()]);

      expect(load).toHaveBeenCalledOnce();
    });

    it('takes nothing more from it once it is removed, and leaves the page taking drops', () => {
      const load = stubbedLoad();
      const paper = windowDocument();
      FileArchiver.instance.initialize();
      FileArchiver.instance.addDropTarget(paper, { onTablePage: false });

      FileArchiver.instance.removeDropTarget(paper);
      const over = dragOver(paper.body);
      dropOn(paper.body, [picture()]);
      dropOn(document.body, [picture()]);

      expect(over.defaultPrevented).toBe(false);
      expect(load).toHaveBeenCalledOnce();
      expect(load.mock.calls[0][1]).toEqual({ x: 40, y: 60 });
    });

    it('lets go of it along with the page when the archiver lets go of everything', () => {
      const load = stubbedLoad();
      const paper = windowDocument();
      FileArchiver.instance.initialize();
      FileArchiver.instance.addDropTarget(paper, { onTablePage: false });

      FileArchiver.instance.destroy();
      dropOn(paper.body, [picture()]);
      dropOn(document.body, [picture()]);

      expect(load).not.toHaveBeenCalled();
    });
  });

  describe('load', () => {
    it('survives an empty file list', async () => {
      await FileArchiver.instance.load([]);
    });

    it('survives a file list object', async () => {
      const fileList = {
        length: 0,
        [Symbol.iterator]: function* () {},
      } as unknown as FileList;
      await FileArchiver.instance.load(fileList);
    });
  });

  describe('what a load found out', () => {
    afterEach(() => vi.restoreAllMocks());

    it('says whether the data of a save was read, which a broken archive never is', async () => {
      const off = xmlLoaded$.subscribe(() => undefined);
      const saved = new File([zipSync({ 'data.xml': strToU8('<room></room>') }).slice()], 'room.zip', {
        type: 'application/zip',
      });
      const broken = new File([new Uint8Array([0, 1, 2, 3])], 'broken.zip', { type: 'application/zip' });
      try {
        expect(await FileArchiver.instance.load([saved])).toMatchObject({ dataRead: true });
        expect(await FileArchiver.instance.load([broken])).toMatchObject({ dataRead: false });
      } finally {
        off();
      }
    });

    it('counts the data read once it is handed on, though taking it in then fails partway', async () => {
      const off = xmlLoaded$.subscribe(() => {
        throw new Error('a piece that will not go in');
      });
      const saved = new File([zipSync({ 'data.xml': strToU8('<room></room>') }).slice()], 'room.zip', {
        type: 'application/zip',
      });
      try {
        expect(await FileArchiver.instance.load([saved])).toMatchObject({ dataRead: true });
      } finally {
        off();
      }
    });

    it('takes in a binary glTF file, as a .glb, a VRM or a motion for VRMs, as a 3D model, and leaves bytes under the name that are not one', async () => {
      const added = vi.spyOn(ModelStorage.instance, 'addAsync').mockResolvedValue(null);

      await FileArchiver.instance.load([
        new File([glbOf({ asset: { version: '2.0' } })], 'tree.glb'),
        new File([glbOf({ asset: { version: '2.0' }, extensionsUsed: ['VRMC_vrm'] })], 'avatar.VRM'),
        new File([glbOf({ asset: { version: '2.0' }, extensionsUsed: ['VRMC_vrm_animation'] })], 'wave.vrma'),
        new File([new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 1, 2, 3, 4])], 'cut-short.glb'),
        new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])], 'fake.glb'),
        new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])], 'fake.vrm'),
      ]);

      expect(added.mock.calls.map(([file]) => (file as File).name)).toEqual(['tree.glb', 'avatar.VRM', 'wave.vrma']);
    });

    it('leaves out a 3D model that draws more triangles than a model may, and says so', async () => {
      const added = vi.spyOn(ModelStorage.instance, 'addAsync').mockResolvedValue(null);
      const announced: FilesTooLargeEvent[] = [];
      const off = filesTooLarge$.subscribe((event) => announced.push(event));
      const mesh = (corners: number) => ({
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0 }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
        accessors: [{ count: corners }],
      });
      try {
        await FileArchiver.instance.load([
          new File([glbOf(mesh(MAX_MODEL_TRIANGLES * 3))], 'most.glb'),
          new File([glbOf(mesh(MAX_MODEL_TRIANGLES * 3 + 3))], 'dense.glb'),
        ]);
      } finally {
        off();
      }

      expect(added.mock.calls.map(([file]) => (file as File).name)).toEqual(['most.glb']);
      expect(announced[0].files).toEqual([{ name: 'dense.glb', kind: 'model', limitBytes: MAX_LOADED_MODEL_BYTES }]);
    });

    it('tells of the files nothing could be made of, a broken zip among them, and of no other', async () => {
      vi.spyOn(ImageStorage.instance, 'addAsync').mockResolvedValue(null);
      const announced: FilesTooLargeEvent[] = [];
      const off = filesTooLarge$.subscribe((event) => announced.push(event));
      const broken = () =>
        new File([new Uint8Array([0x50, 0x4b, 3, 4, 9, 9])], 'room.zip', { type: 'application/zip' });
      const files = () => [
        broken(),
        new File(['a line'], 'notes.rtf', { type: 'application/rtf' }),
        new File(['png'], 'gone.png', { type: 'image/png' }),
        new File(['<text-note />'], 'note.xml', { type: 'text/xml' }),
      ];
      try {
        await FileArchiver.instance.load(files());
        await FileArchiver.instance.load(files(), undefined, { tellsItself: true });
      } finally {
        off();
      }

      expect(announced).toEqual([{ files: [], unread: ['room.zip', 'notes.rtf'] }]);
    });

    it('leaves out a 3D model larger than a model may be, and says so', async () => {
      const added = vi.spyOn(ModelStorage.instance, 'addAsync').mockResolvedValue(null);
      const announced: FilesTooLargeEvent[] = [];
      const off = filesTooLarge$.subscribe((event) => announced.push(event));
      const huge = new File([new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0])], 'huge.glb');
      Object.defineProperty(huge, 'size', { value: MAX_LOADED_MODEL_BYTES + 1 });
      try {
        await FileArchiver.instance.load([huge]);
      } finally {
        off();
      }

      expect(added).not.toHaveBeenCalled();
      expect(announced[0].files).toEqual([{ name: 'huge.glb', kind: 'model', limitBytes: MAX_LOADED_MODEL_BYTES }]);
    });

    it('names the pictures and sounds it took in', async () => {
      vi.spyOn(ImageStorage.instance, 'addAsync').mockResolvedValue({ identifier: 'taken-picture' } as ImageFile);
      vi.spyOn(AudioStorage.instance, 'addAsync').mockResolvedValue({ identifier: 'taken-sound' } as AudioFile);

      const result = await FileArchiver.instance.load([
        new File([new Uint8Array([137, 80, 78, 71])], 'face.png', { type: 'image/png' }),
        new File([new Uint8Array([1, 2, 3])], 'theme.mp3', { type: 'audio/mpeg' }),
      ]);

      expect(result.images).toEqual(['taken-picture']);
      expect(result.audios).toEqual(['taken-sound']);
    });

    it('hands the parts a piece was saved with along with it, and not as data of their own', async () => {
      const read: { tag: string; along?: string }[] = [];
      const off = xmlLoaded$.subscribe((event) =>
        read.push({
          tag: event.xmlElement.tagName,
          ...(event.along ? { along: event.along.tagName } : {}),
        })
      );
      const saved = new File(
        [
          zipSync({
            'data.xml': strToU8('<character></character>'),
            'parts.xml': strToU8('<piece-parts><character></character></piece-parts>'),
          }).slice(),
        ],
        'piece.zip',
        { type: 'application/zip' }
      );

      try {
        await FileArchiver.instance.load([saved]);

        expect(read).toEqual([{ tag: 'character', along: 'piece-parts' }]);
      } finally {
        off();
      }
    });

    it('hands the parts along with the piece where both were dropped loose, taken out of their zip', async () => {
      const read: { tag: string; along?: string }[] = [];
      const off = xmlLoaded$.subscribe((event) =>
        read.push({
          tag: event.xmlElement.tagName,
          ...(event.along ? { along: event.along.tagName } : {}),
        })
      );

      try {
        await FileArchiver.instance.load([
          new File(['<piece-parts><character></character></piece-parts>'], 'parts.xml', { type: 'text/xml' }),
          new File(['<character></character>'], 'data.xml', { type: 'text/xml' }),
        ]);

        expect(read).toEqual([{ tag: 'character', along: 'piece-parts' }]);
      } finally {
        off();
      }
    });

    it('reads nothing of parts dropped loose without the data of the piece they go with, and logs it', async () => {
      const read: string[] = [];
      const off = xmlLoaded$.subscribe((event) => read.push(event.xmlElement.tagName));
      const warned = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

      try {
        await FileArchiver.instance.load([
          new File(['<piece-parts><character></character></piece-parts>'], 'parts.xml', { type: 'text/xml' }),
        ]);

        expect(read).toEqual(['piece-parts']);
        expect(warned).toHaveBeenCalledWith(expect.stringContaining('parts.xml'));
      } finally {
        off();
      }
    });

    it('leaves the rest of an archive once it is no longer wanted', async () => {
      const read: string[] = [];
      const off = xmlLoaded$.subscribe((event) => read.push(event.xmlElement.tagName));
      const saved = new File(
        [zipSync({ 'data.xml': strToU8('<room></room>'), 'config.xml': strToU8('<config></config>') }).slice()],
        'room.zip',
        { type: 'application/zip' }
      );

      try {
        const result = await FileArchiver.instance.load([saved], undefined, { stillWanted: () => false });

        expect(result).toMatchObject({ dataRead: false });
        expect(read).toEqual([]);
      } finally {
        off();
      }
    });
  });

  describe('a zip whose code could not be fetched', () => {
    afterEach(() => useFflateLoader(null));

    it('asks for a reload, saving or loading, and not for an archive that is merely broken', async () => {
      const told = vi.fn();
      FileArchiver.instance.onCodeUnavailable = told;
      const zipFile = new File([zipSync({ 'data.xml': new Uint8Array([60]) }).slice()], 'room.zip', {
        type: 'application/zip',
      });
      await FileArchiver.instance.load([
        new File([new Uint8Array([0, 1, 2, 3])], 'broken.zip', { type: 'application/zip' }),
      ]);
      expect(told).not.toHaveBeenCalled();

      useFflateLoader(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')));
      await FileArchiver.instance.load([zipFile]);
      await expect(FileArchiver.instance.saveAsync([zipFile], 'room')).rejects.toBeDefined();

      expect(told).toHaveBeenCalledTimes(2);
    });
  });

  describe('dropping an image', () => {
    function imageFile(name: string): File {
      return new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' });
    }

    beforeEach(() => {
      vi.spyOn(ImageStorage.instance, 'addAsync').mockImplementation((file) =>
        Promise.resolve(ImageFile.createEmpty(`image-${(file as File).name}`))
      );
    });

    it('announces each image when the drop has a position', async () => {
      const dropped: ImageDroppedEvent[] = [];
      const off = imageDropped$.subscribe((event) => dropped.push(event));

      await FileArchiver.instance.load([imageFile('a.png')], { x: 10, y: 20 });
      off();

      expect(dropped).toHaveLength(1);
      expect(dropped[0]).toMatchObject({ fileName: 'a.png', dropPoint: { x: 10, y: 20 } });
    });

    it('places nothing for a picture the room removed and this seat could not put back', async () => {
      const dropped: ImageDroppedEvent[] = [];
      const off = imageDropped$.subscribe((event) => dropped.push(event));
      vi.mocked(ImageStorage.instance.addAsync).mockImplementationOnce(() => Promise.resolve(null));

      try {
        await FileArchiver.instance.load([imageFile('a.png'), imageFile('b.png')], { x: 10, y: 20 });
      } finally {
        off();
      }

      expect(dropped.map((event) => event.fileName)).toEqual(['b.png']);
    });

    it('offsets several images dropped together so they do not stack', async () => {
      const dropped: ImageDroppedEvent[] = [];
      const off = imageDropped$.subscribe((event) => dropped.push(event));

      await FileArchiver.instance.load([imageFile('a.png'), imageFile('b.png')], { x: 10, y: 20 });
      off();

      expect(dropped.map((event) => event.dropPoint)).toEqual([
        { x: 10, y: 20 },
        { x: 30, y: 40 },
      ]);
    });

    it('makes no piece from an image inside an archive', async () => {
      const dropped: ImageDroppedEvent[] = [];
      const off = imageDropped$.subscribe((event) => dropped.push(event));

      const zipped = zipSync({
        'data.png': new Uint8Array([1, 2, 3]),
        'nested/other.png': new Uint8Array([4, 5, 6]),
      });
      const zipFile = new File([zipped.slice()], 'room.zip', { type: 'application/zip' });
      await FileArchiver.instance.load([zipFile], { x: 10, y: 20 });
      off();

      expect(dropped).toHaveLength(0);
    });

    it('announces nothing without a position, as when loading from a panel', async () => {
      const dropped: ImageDroppedEvent[] = [];
      const off = imageDropped$.subscribe((event) => dropped.push(event));

      await FileArchiver.instance.load([imageFile('a.png')]);
      off();

      expect(dropped).toHaveLength(0);
    });
  });

  describe('taking in assets alone', () => {
    afterEach(() => vi.restoreAllMocks());

    it('takes in a picture and opens no room data, zipped or not', async () => {
      const read: string[] = [];
      const off = xmlLoaded$.subscribe((event) => read.push(event.xmlElement.tagName));
      vi.spyOn(ImageStorage.instance, 'addAsync').mockResolvedValue(ImageFile.createEmpty('pictured'));
      const zipped = zipSync({ 'data.xml': strToU8('<room></room>') });
      try {
        const taken = await FileArchiver.instance.loadAssets([
          new File([new Uint8Array([1, 2, 3])], 'goblin.png', { type: 'image/png' }),
          new File([zipped.slice()], 'room.zip', { type: 'application/zip' }),
          new File(['<room></room>'], 'data.xml', { type: 'application/xml' }),
        ]);

        expect(taken).toMatchObject({ dataRead: false, images: ['pictured'], tooLarge: [] });
        expect(read).toEqual([]);
      } finally {
        off();
      }
    });

    it('takes a picture in though the last load of a room was declined', async () => {
      vi.spyOn(ObjectStore.instance, 'get').mockReturnValue({
        isLoadOk: () => false,
        mayTakeRoomOwn: () => false,
        reloadCheckStart: vi.fn(),
        agreeInAdvance: vi.fn(),
        reset: vi.fn(),
      } as unknown as ReturnType<typeof ObjectStore.instance.get>);
      vi.spyOn(ImageStorage.instance, 'addAsync').mockResolvedValue(ImageFile.createEmpty('after-decline'));

      const taken = await FileArchiver.instance.loadAssets([
        new File([new Uint8Array([1])], 'goblin.png', { type: 'image/png' }),
      ]);

      expect(taken.images).toEqual(['after-decline']);
    });

    it('names a picture too large to take in rather than offering it for making smaller', async () => {
      const big = new File([new Uint8Array(3 * 1024 * 1024)], 'huge.png', { type: 'image/png' });

      expect(await FileArchiver.instance.loadAssets([big])).toMatchObject({ images: [], tooLarge: ['huge.png'] });
    });

    it('tells a saved room, and one saved withheld in part, from any other file', async () => {
      const zipOf = (files: Record<string, Uint8Array>) =>
        new File([zipSync(files).slice()], 'x.zip', { type: 'application/zip' });

      expect(await FileArchiver.instance.roomIn(zipOf({ 'data.xml': strToU8('<room></room>') }))).toEqual({
        withheld: false,
      });
      expect(
        await FileArchiver.instance.roomIn(zipOf({ 'save/data.xml': strToU8('<room withheld="true"></room>') }))
      ).toEqual({ withheld: true });
      expect(await FileArchiver.instance.roomIn(zipOf({ 'face.png': new Uint8Array([1]) }))).toBeNull();
      expect(await FileArchiver.instance.roomIn(new File([new Uint8Array([0, 1])], 'x.zip'))).toBeNull();
    });
  });

  describe('a room archive whose load is declined', () => {
    const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);

    /** Answers no to a room's data withheld in part, and notes what goes in and what is asked. */
    function declineWithheld(): { asked: string[]; added: string[]; read: string[]; off: () => void } {
      let ok = true;
      const asked: string[] = [];
      vi.spyOn(ObjectStore.instance, 'get').mockReturnValue({
        isLoadOk: () => ok,
        mayTakeRoomOwn: () => ok,
        reloadCheckStart: vi.fn(),
        agreeInAdvance: vi.fn(),
        reset: vi.fn(),
        answerWithheldCheck: () => {
          asked.push('withheld');
          ok = false;
          return false;
        },
        answerCheck: () => {
          asked.push('overwrite');
          return ok;
        },
      } as unknown as ReturnType<typeof ObjectStore.instance.get>);
      const added: string[] = [];
      vi.spyOn(ImageStorage.instance, 'addAsync').mockImplementation(async (file) => {
        added.push((file as File).name);
        return ImageFile.createEmpty('x');
      });
      const read: string[] = [];
      const off = xmlLoaded$.subscribe((event) => read.push(event.xmlElement.tagName));
      return { asked, added, read, off };
    }

    it.each([
      ['as saved', ''],
      ['packed again inside a folder', 'save/'],
    ])(
      'takes none of its pictures or settings in once the room data it carries is declined, %s',
      async (_name, folder) => {
        const { asked, added, read, off } = declineWithheld();
        const zipped = zipSync({
          [`${folder}data.xml`]: strToU8('<room withheld="true"></room>'),
          [`${folder}face.png`]: PNG,
          [`${folder}${'a'.repeat(64)}.png`]: PNG,
          [`${folder}config.xml`]: strToU8('<config></config>'),
        });

        await FileArchiver.instance.load([new File([zipped.slice()], 'room.zip', { type: 'application/zip' })]);
        off();

        expect(added).toEqual([]);
        expect(read).not.toContain('config');
        expect(asked).toEqual(['withheld']);
      }
    );

    it.each(['config.xml', 'playlist.xml', 'summary.xml', 'assetowner.xml'])(
      'reads no %s in where the guard keeps what is the room’s own from this seat, the load going on',
      async (name) => {
        vi.spyOn(ObjectStore.instance, 'get').mockReturnValue({
          isLoadOk: () => true,
          mayTakeRoomOwn: () => false,
          reloadCheckStart: vi.fn(),
          agreeInAdvance: vi.fn(),
          reset: vi.fn(),
        } as unknown as ReturnType<typeof ObjectStore.instance.get>);
        const read: string[] = [];
        const off = xmlLoaded$.subscribe((event) => read.push(event.xmlElement.tagName));

        await FileArchiver.instance.load([
          new File(['<kept></kept>'], name, { type: 'text/xml' }),
          new File(['<character></character>'], 'character.xml', { type: 'text/xml' }),
        ]);
        off();

        expect(read).toEqual(['character']);
      }
    );

    it.each(['imagetag.xml', 'imagelink.xml', 'audiotag.xml', 'modeltag.xml'])(
      'reads %s in where the guard keeps only what is the room’s own from this seat, as a piece is saved with it',
      async (name) => {
        vi.spyOn(ObjectStore.instance, 'get').mockReturnValue({
          isLoadOk: () => true,
          mayTakeRoomOwn: () => false,
          reloadCheckStart: vi.fn(),
          agreeInAdvance: vi.fn(),
          reset: vi.fn(),
        } as unknown as ReturnType<typeof ObjectStore.instance.get>);
        const read: string[] = [];
        const off = xmlLoaded$.subscribe((event) => read.push(event.xmlElement.tagName));

        await FileArchiver.instance.load([new File(['<noted></noted>'], name, { type: 'text/xml' })]);
        off();

        expect(read).toEqual(['noted']);
      }
    );

    it('reads no playlists in beside a room whose load was declined', async () => {
      vi.spyOn(ObjectStore.instance, 'get').mockReturnValue({
        isLoadOk: () => false,
        mayTakeRoomOwn: () => false,
        reloadCheckStart: vi.fn(),
        agreeInAdvance: vi.fn(),
        reset: vi.fn(),
      } as unknown as ReturnType<typeof ObjectStore.instance.get>);
      const read: string[] = [];
      const off = xmlLoaded$.subscribe((event) => read.push(event.xmlElement.tagName));

      await FileArchiver.instance.load([
        new File(['<playlist-list></playlist-list>'], 'playlist.xml', { type: 'text/xml' }),
      ]);
      off();

      expect(read).toEqual([]);
    });
  });

  describe('an archive made elsewhere, naming its pictures by the bytes they came as', () => {
    const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
    const STORED = 'b'.repeat(64);

    async function loaded(entries: Record<string, Uint8Array>): Promise<{ xml: string[]; added: string[] }> {
      const xml: string[] = [];
      const off = xmlLoaded$.subscribe((event) => xml.push(event.xmlElement.outerHTML));
      const added: string[] = [];
      vi.spyOn(ImageStorage.instance, 'addAsync').mockImplementation(async (file) => {
        added.push((file as File).name);
        return ImageFile.createEmpty((file as File).name.startsWith('a'.repeat(64)) ? 'a'.repeat(64) : STORED);
      });
      const zipped = zipSync(entries);
      await FileArchiver.instance.load([new File([zipped.slice()], 'character.zip', { type: 'application/zip' })]);
      off();
      return { xml, added };
    }

    it('stores the picture as it stores any, and reads the room data under the id it was stored as', async () => {
      const original = await calcSHA256Async(new Blob([PNG]));
      const { xml, added } = await loaded({
        'character.xml': strToU8(`<character><data type="image" name="imageIdentifier">${original}</data></character>`),
        'face.png': PNG,
      });

      expect(added).toEqual(['face.png']);
      expect(xml).toHaveLength(1);
      expect(xml[0]).toContain(STORED);
      expect(xml[0]).not.toContain(original);
    });

    it.each([
      ['as saved', ''],
      ['packed again inside a folder', 'save/'],
    ])('hands a picture saved under its own id to the store under that name alone, %s', async (_name, folder) => {
      const saved = 'a'.repeat(64);
      const { added } = await loaded({ [`${folder}${saved}.png`]: PNG });

      expect(added).toEqual([`${saved}.png`]);
    });

    it('hands a sound and a picture packed again inside a folder to the stores under their own names', async () => {
      const sounds: string[] = [];
      vi.spyOn(AudioStorage.instance, 'addAsync').mockImplementation(async (file) => {
        sounds.push((file as File).name);
        return null as never;
      });
      const { added } = await loaded({
        'save/BGM.mp3': new Uint8Array([0x49, 0x44, 0x33, 1, 2, 3]),
        'save/maps/face.png': PNG,
      });

      expect(sounds).toEqual(['BGM.mp3']);
      expect(added).toEqual(['face.png']);
    });

    it('reads none of the room data once a recording’s board was shown or put away while the pictures came in', async () => {
      const xml: string[] = [];
      const off = xmlLoaded$.subscribe((event) => xml.push(event.xmlElement.tagName));
      vi.spyOn(ImageStorage.instance, 'addAsync').mockImplementation(async () => {
        setNetworkIsolated(true);
        return ImageFile.createEmpty(STORED);
      });
      const zipped = zipSync({ 'data.xml': strToU8('<room></room>'), 'face.png': PNG });
      try {
        await FileArchiver.instance.load([new File([zipped.slice()], 'room.zip', { type: 'application/zip' })]);
      } finally {
        setNetworkIsolated(false);
        off();
      }

      expect(xml).toEqual([]);
    });

    it('leaves alone room data that names a picture saved under its own id, and a longer run of hex digits', async () => {
      const saved = 'a'.repeat(64);
      const longer = 'c'.repeat(80);
      const { xml } = await loaded({
        'data.xml': strToU8(`<room><a imageIdentifier="${saved}"></a><b note="${longer}"></b></room>`),
        [`${saved}.png`]: PNG,
        'other.png': PNG,
      });

      expect(xml[0]).toContain(saved);
      expect(xml[0]).toContain(longer);
    });
  });

  describe('a picture over the size limit', () => {
    const STORED = 'b'.repeat(64);
    const SAVED = 'a'.repeat(64);
    const heavy = () => new Uint8Array(MAX_LOADED_IMAGE_BYTES + 1);
    const halfAByteAPixel = (width: number, height: number) => width * height * 0.5;
    let announced: FilesTooLargeEvent[];
    let added: File[];
    let off: () => void;

    beforeEach(() => {
      announced = [];
      added = [];
      off = filesTooLarge$.subscribe((event) => announced.push(event));
      vi.spyOn(ImageStorage.instance, 'addAsync').mockImplementation(async (file) => {
        added.push(file as File);
        return ImageFile.createEmpty(STORED);
      });
    });

    afterEach(() => {
      off();
      vi.unstubAllGlobals();
    });

    async function loadedArchive(entries: Record<string, Uint8Array>, stillWanted?: () => boolean): Promise<string[]> {
      const xml: string[] = [];
      const offXml = xmlLoaded$.subscribe((event) => xml.push(event.xmlElement.outerHTML));
      const archive = new File([zipSync(entries).slice()], 'character.zip', { type: 'application/zip' });
      try {
        await FileArchiver.instance.load([archive], undefined, stillWanted ? { stillWanted } : {});
      } finally {
        offXml();
      }
      return xml;
    }

    function characterNaming(identifier: string): Uint8Array {
      return strToU8(`<character><data type="image" name="imageIdentifier">${identifier}</data></character>`);
    }

    it('fetches the code that makes one smaller when it is wanted, rather than with the page', () => {
      expect(loadedBy('src/app/core/storage/file-archiver.ts')).not.toContain('@axe/core/storage/image-shrink');
    });

    it('takes one inside an archive in made smaller to fit, its proportions kept, and says so', async () => {
      const { written } = standInPictures({ width: 4000, height: 2000 }, halfAByteAPixel);
      const original = await calcSHA256Async(new Blob([heavy()]));

      const xml = await loadedArchive({ 'character.xml': characterNaming(original), 'scenery.png': heavy() });

      expect(added.map((file) => [file.name, file.type])).toEqual([['scenery.webp', 'image/webp']]);
      const kept = written[written.length - 1];
      expect(kept.width / kept.height).toBe(2);
      expect(halfAByteAPixel(kept.width, kept.height)).toBeLessThanOrEqual(MAX_LOADED_IMAGE_BYTES);
      expect(xml).toHaveLength(1);
      expect(xml[0]).toContain(STORED);
      expect(xml[0]).not.toContain(original);
      expect(announced).toEqual([{ files: [], shrunk: ['scenery.png'] }]);
    });

    it('takes one saved under its own id in under a name of its own, and reads the room data under the id it was stored as', async () => {
      standInPictures({ width: 4000, height: 2000 }, halfAByteAPixel);

      const xml = await loadedArchive({ 'character.xml': characterNaming(SAVED), [`${SAVED}.png`]: heavy() });

      expect(added.map((file) => file.name)).toEqual([`${SAVED}-edited.webp`]);
      expect(xml[0]).toContain(STORED);
      expect(xml[0]).not.toContain(SAVED);
      expect(announced).toEqual([{ files: [], shrunk: [`${SAVED}.png`] }]);
    });

    it('leaves out one that moves, as before, and says so', async () => {
      const { written } = standInPictures({ width: 4000, height: 2000 }, halfAByteAPixel);
      const moving = heavy();
      moving.set(new Uint8Array(await movingPngBlob().arrayBuffer()));

      await loadedArchive({ 'spinning.png': moving });

      expect(added).toEqual([]);
      expect(written).toEqual([]);
      expect(announced).toEqual([
        { files: [{ name: 'spinning.png', kind: 'image', limitBytes: MAX_LOADED_IMAGE_BYTES }] },
      ]);
    });

    it('leaves out one that will not fit at the smallest size tried, and says so', async () => {
      const { written } = standInPictures({ width: 4000, height: 2000 }, () => MAX_LOADED_IMAGE_BYTES + 1);

      await loadedArchive({ 'scenery.png': heavy() });

      expect(written.length).toBeGreaterThan(1);
      expect(added).toEqual([]);
      expect(announced).toEqual([
        { files: [{ name: 'scenery.png', kind: 'image', limitBytes: MAX_LOADED_IMAGE_BYTES }] },
      ]);
    });

    it('stores nothing, says nothing and draws no more once the load is no longer wanted', async () => {
      let wanted = true;
      const { written } = standInPictures({ width: 4000, height: 2000 }, (width, height) => {
        wanted = false;
        return halfAByteAPixel(width, height);
      });

      const xml = await loadedArchive(
        { 'character.xml': characterNaming(SAVED), 'scenery.png': heavy() },
        () => wanted
      );

      expect(written).toHaveLength(1);
      expect(added).toEqual([]);
      expect(announced).toEqual([]);
      expect(xml).toEqual([]);
    });

    it('makes none dropped or chosen on its own smaller, handing it back to be edited as before', async () => {
      const { written } = standInPictures({ width: 4000, height: 2000 }, halfAByteAPixel);
      const huge = new File([heavy()], 'huge.png', { type: 'image/png' });

      await FileArchiver.instance.load([huge], { x: 120, y: 80 });

      expect(written).toEqual([]);
      expect(added).toEqual([]);
      expect(announced).toEqual([
        {
          files: [
            {
              name: 'huge.png',
              kind: 'image',
              limitBytes: MAX_LOADED_IMAGE_BYTES,
              file: huge,
              dropPoint: { x: 120, y: 80 },
            },
          ],
        },
      ]);
    });
  });

  describe('loadImages', () => {
    function imageFile(name: string, size = 3): File {
      return new File([new Uint8Array(size)], name, { type: 'image/png' });
    }

    let addAsync: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      addAsync = vi
        .spyOn(ImageStorage.instance, 'addAsync')
        .mockImplementation((file) => Promise.resolve(ImageFile.createEmpty(`image-${(file as File).name}`)));
    });

    it('returns what the store keeps for each image, in the order given', async () => {
      const result = await FileArchiver.instance.loadImages([imageFile('a.png'), imageFile('b.png')]);

      expect(result.images.map((image) => image.identifier)).toEqual(['image-a.png', 'image-b.png']);
      expect(result.oversized).toEqual([]);
    });

    it('hands back no picture the room removed that this seat could not put back, nor names it too large', async () => {
      addAsync.mockImplementationOnce(() => Promise.resolve(null));

      const result = await FileArchiver.instance.loadImages([imageFile('a.png'), imageFile('b.png')]);

      expect(result.images.map((image) => image.identifier)).toEqual(['image-b.png']);
      expect(result.oversized).toEqual([]);
    });

    it('names an image over the size limit instead of storing it', async () => {
      const result = await FileArchiver.instance.loadImages([
        imageFile('huge.png', 2 * 1024 * 1024 + 1),
        imageFile('small.png'),
      ]);

      expect(result.oversized).toEqual(['huge.png']);
      expect(result.images.map((image) => image.identifier)).toEqual(['image-small.png']);
      expect(addAsync).toHaveBeenCalledTimes(1);
    });

    it('reads no room data and opens no archive', async () => {
      const loaded: Element[] = [];
      const offXml = xmlLoaded$.subscribe((event) => loaded.push(event.xmlElement));
      const zipped = zipSync({ 'inside.png': new Uint8Array([1, 2, 3]) });

      const result = await FileArchiver.instance.loadImages([
        new File(['<room />'], 'data.xml', { type: 'text/xml' }),
        new File([zipped.slice()], 'room.zip', { type: 'application/zip' }),
      ]);
      offXml();

      expect(loaded).toEqual([]);
      expect(addAsync).not.toHaveBeenCalled();
      expect(result.images).toEqual([]);
    });

    it('places nothing on the table', async () => {
      const dropped: ImageDroppedEvent[] = [];
      const off = imageDropped$.subscribe((event) => dropped.push(event));

      await FileArchiver.instance.loadImages([imageFile('a.png')]);
      off();

      expect(dropped).toHaveLength(0);
    });

    it('takes images even after a room load was declined', async () => {
      vi.spyOn(ObjectStore.instance, 'get').mockReturnValue({
        isLoadOk: () => false,
        mayTakeRoomOwn: () => false,
        reloadCheckStart: vi.fn(),
        agreeInAdvance: vi.fn(),
        reset: vi.fn(),
      } as unknown as ReturnType<typeof ObjectStore.instance.get>);

      const result = await FileArchiver.instance.loadImages([imageFile('a.png')]);

      expect(result.images).toHaveLength(1);
    });
  });

  describe('files too large to take', () => {
    let announced: FilesTooLargeEvent[];
    let off: () => void;

    function sized(name: string, type: string, bytes: number): File {
      const file = new File([new Uint8Array([1])], name, { type });
      Object.defineProperty(file, 'size', { value: bytes });
      return file;
    }

    beforeEach(() => {
      announced = [];
      off = filesTooLarge$.subscribe((event) => announced.push(event));
      vi.spyOn(AudioStorage.instance, 'addAsync').mockImplementation((file) =>
        Promise.resolve(AudioFile.createEmpty(`audio-${(file as File).name}`))
      );
      vi.spyOn(ImageStorage.instance, 'addAsync').mockImplementation((file) =>
        Promise.resolve(ImageFile.createEmpty(`image-${(file as File).name}`))
      );
    });

    afterEach(() => {
      off();
      vi.unstubAllGlobals();
    });

    it('names the sounds and pictures it left out, together, once the load is done', async () => {
      await FileArchiver.instance.load([
        sized('long.ogg', 'audio/ogg', MAX_LOADED_AUDIO_BYTES + 1),
        sized('short.ogg', 'audio/ogg', 1000),
        sized('huge.png', 'image/png', MAX_LOADED_IMAGE_BYTES + 1),
      ]);

      expect(announced).toEqual([
        {
          files: [
            { name: 'long.ogg', kind: 'audio', limitBytes: MAX_LOADED_AUDIO_BYTES },
            { name: 'huge.png', kind: 'image', limitBytes: MAX_LOADED_IMAGE_BYTES, file: expect.any(File) },
          ],
        },
      ]);
      expect(AudioStorage.instance.addAsync).toHaveBeenCalledTimes(1);
    });

    it('hands back a picture left out with where it was dropped, to be made smaller and added after all', async () => {
      const huge = sized('huge.png', 'image/png', MAX_LOADED_IMAGE_BYTES + 1);

      await FileArchiver.instance.load([huge], { x: 120, y: 80 });

      expect(announced[0].files).toEqual([
        {
          name: 'huge.png',
          kind: 'image',
          limitBytes: MAX_LOADED_IMAGE_BYTES,
          file: huge,
          dropPoint: { x: 120, y: 80 },
        },
      ]);
    });

    it('hands back no picture left out from inside an archive, which belongs to what the archive holds', async () => {
      stubUnloadableImages();
      const archive = zipSync({ 'scenery.png': new Uint8Array(MAX_LOADED_IMAGE_BYTES + 1) });
      const zipFile = new File([archive.slice()], 'room.zip', { type: 'application/zip' });

      await FileArchiver.instance.load([zipFile], { x: 120, y: 80 });

      expect(announced[0].files).toEqual([{ name: 'scenery.png', kind: 'image', limitBytes: MAX_LOADED_IMAGE_BYTES }]);
    });

    it('names a sound left out from inside an archive along with the rest', async () => {
      const archive = zipSync({ 'long.ogg': new Uint8Array(MAX_LOADED_AUDIO_BYTES + 1) });
      const zipFile = new File([archive.slice()], 'sounds.zip', { type: 'application/zip' });

      await FileArchiver.instance.load([zipFile, sized('huge.png', 'image/png', MAX_LOADED_IMAGE_BYTES + 1)]);

      expect(announced).toHaveLength(1);
      expect(announced[0].files.map((file) => file.name)).toEqual(['long.ogg', 'huge.png']);
    });

    it('takes sounds of every kind it knows from inside an archive', async () => {
      const archive = zipSync({
        'a.m4a': new Uint8Array([1]),
        'b.opus': new Uint8Array([2]),
        'c.oga': new Uint8Array([3]),
        'd.flac': new Uint8Array([4]),
        'e.aac': new Uint8Array([5]),
      });

      await FileArchiver.instance.load([new File([archive.slice()], 'sounds.zip', { type: 'application/zip' })]);

      const taken = vi
        .mocked(AudioStorage.instance.addAsync)
        .mock.calls.map(([file]) => [(file as File).name, file.type]);
      expect(taken).toEqual([
        ['a.m4a', 'audio/mp4'],
        ['b.opus', 'audio/ogg'],
        ['c.oga', 'audio/ogg'],
        ['d.flac', 'audio/flac'],
        ['e.aac', 'audio/aac'],
      ]);
    });

    it('takes a sound the browser calls something else by its name, as Firefox calls an .ogg a video', async () => {
      await FileArchiver.instance.load([
        sized('theme.ogg', 'video/ogg', 1000),
        sized('voice.ogg', 'application/ogg', 1000),
        sized('untyped.mp3', '', 1000),
        sized('clip.mp4', 'video/mp4', 1000),
      ]);

      const taken = vi
        .mocked(AudioStorage.instance.addAsync)
        .mock.calls.map(([file]) => [(file as File).name, file.type]);
      expect(taken).toEqual([
        ['theme.ogg', 'audio/ogg'],
        ['voice.ogg', 'audio/ogg'],
        ['untyped.mp3', 'audio/mp3'],
      ]);
    });

    it('says nothing when everything fits', async () => {
      await FileArchiver.instance.load([sized('short.ogg', 'audio/ogg', 1000)]);

      expect(announced).toEqual([]);
    });
  });

  describe('reading an archive', () => {
    it('unpacks an archive and handles what is inside', async () => {
      // build an archive for the test
      const zipBuffer = await new Promise<Uint8Array>((resolve, reject) => {
        zip({ 'data.xml': strToU8('<test />') }, (err, data) => {
          if (err) reject(err);
          else resolve(data);
        });
      });

      const zipFile = new File([zipBuffer.slice()], 'test.zip', { type: 'application/zip' });
      const loaded: Element[] = [];
      const off = xmlLoaded$.subscribe((event) => loaded.push(event.xmlElement));

      await FileArchiver.instance.load([zipFile]);
      off();

      expect(loaded.map((element) => element.tagName)).toEqual(['test']);
    });

    it('skips a broken archive without throwing', async () => {
      const badFile = new File([new Uint8Array([0, 1, 2, 3])], 'broken.zip', { type: 'application/zip' });
      await expect(FileArchiver.instance.load([badFile])).resolves.toMatchObject({ dataRead: false });
    });

    it('takes a picture inside it by its bytes where its name does not say what it is', async () => {
      const stored: File[] = [];
      vi.spyOn(ImageStorage.instance, 'addAsync').mockImplementation((file) => {
        stored.push(file as File);
        return Promise.resolve(ImageFile.createEmpty('image'));
      });
      const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
      const zipped = zipSync({
        portrait: png,
        'texture.dat': jpeg,
        'notes.dat': strToU8('not a picture'),
      });

      await FileArchiver.instance.load([new File([zipped.slice()], 'export.zip', { type: 'application/zip' })]);

      expect(stored.map((file) => [file.name, file.type])).toEqual([
        ['portrait', 'image/png'],
        ['texture.dat', 'image/jpeg'],
      ]);
    });

    it('announces a foreign room archive rather than unpacking it', async () => {
      const addAsync = vi
        .spyOn(ImageStorage.instance, 'addAsync')
        .mockImplementation(() => Promise.resolve(ImageFile.createEmpty('image')));
      const zipped = zipSync({
        '__data.json': strToU8('{"meta":{"version":"1.1.0"},"entities":{}}'),
        '.token': strToU8('0.abc'),
        'aaaa.png': new Uint8Array([1, 2, 3]),
      });
      const zipFile = new File([zipped.slice()], 'room.zip', { type: 'application/zip' });

      const dropped: CcfoliaRoomDroppedEvent[] = [];
      const off = ccfoliaRoomDropped$.subscribe((event) => dropped.push(event));
      await FileArchiver.instance.load([zipFile]);
      off();

      expect(dropped).toHaveLength(1);
      expect(Object.keys(dropped[0].entries)).toContain('__data.json');
      expect(addAsync).not.toHaveBeenCalled();
    });

    it('hands over a room archive from the other tool packed again inside a folder, as it was saved', async () => {
      const addAsync = vi
        .spyOn(ImageStorage.instance, 'addAsync')
        .mockImplementation(() => Promise.resolve(ImageFile.createEmpty('image')));
      const zipped = zipSync({
        'room/__data.json': strToU8('{"meta":{"version":"1.1.0"},"entities":{}}'),
        'room/aaaa.png': new Uint8Array([1, 2, 3]),
        '__MACOSX/room/._aaaa.png': new Uint8Array([0]),
      });
      const zipFile = new File([zipped.slice()], 'room.zip', { type: 'application/zip' });

      const dropped: CcfoliaRoomDroppedEvent[] = [];
      const off = ccfoliaRoomDropped$.subscribe((event) => dropped.push(event));
      await FileArchiver.instance.load([zipFile]);
      off();

      expect(dropped).toHaveLength(1);
      expect(Object.keys(dropped[0].entries).sort()).toEqual(['__data.json', 'aaaa.png']);
      expect(addAsync).not.toHaveBeenCalled();
    });

    describe('a zip to pick from', () => {
      async function load(entries: Record<string, Uint8Array>) {
        const heard: ScenarioPackDroppedEvent[] = [];
        const read: string[] = [];
        const offs = [
          scenarioPackDropped$.subscribe((event) => heard.push(event)),
          xmlLoaded$.subscribe((event) => read.push(event.xmlElement.tagName)),
        ];
        const addAsync = vi
          .spyOn(ImageStorage.instance, 'addAsync')
          .mockImplementation(() => Promise.resolve(ImageFile.createEmpty('image')));
        try {
          await FileArchiver.instance.load([
            new File([zipSync(entries).slice()], '第2話.zip', { type: 'application/zip' }),
          ]);
        } finally {
          for (const off of offs) off();
        }
        return { heard, read, added: addAsync.mock.calls.length };
      }

      const PICTURE = { [`${'a'.repeat(64)}.png`]: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) };

      it.each([
        ['as written', ''],
        ['packed again inside a folder', '第2話/'],
      ])('hands parts of a scenario on whole, taking nothing in, %s', async (_name, folder) => {
        const parts = strToU8('<?xml version="1.0" encoding="UTF-8"?><scenario-pack version="1"></scenario-pack>');

        const { heard, read, added } = await load({ [`${folder}scenario.xml`]: parts, ...PICTURE });

        expect(heard.map(({ fileName, entries }) => [fileName, entries.length])).toEqual([['第2話.zip', 2]]);
        expect([read, added]).toEqual([[], 0]);
      });

      it('hands a saved room on where some of it is to be picked, taking nothing in', async () => {
        vi.spyOn(ObjectStore.instance, 'get').mockReturnValue({
          reloadCheckStart: vi.fn(),
          reset: vi.fn(),
          isLoadOk: () => false,
          mayTakeRoomOwn: () => false,
          answerWithheldCheck: () => true,
          answerCheck: () => false,
          wayIn: () => Promise.resolve('pick'),
        } as unknown as ReturnType<typeof ObjectStore.instance.get>);

        const { heard, read, added } = await load({ 'data.xml': strToU8('<room></room>'), ...PICTURE });

        expect(heard).toHaveLength(1);
        expect([read, added]).toEqual([[], 0]);
      });
    });

    describe('a zip of a room’s stamp set', () => {
      async function dropped(entries: Record<string, Uint8Array>): Promise<StampPackDroppedEvent[]> {
        const heard: StampPackDroppedEvent[] = [];
        const off = stampPackDropped$.subscribe((event) => heard.push(event));
        try {
          await FileArchiver.instance.load([
            new File([zipSync(entries).slice()], 'cats.zip', { type: 'application/zip' }),
          ]);
        } finally {
          off();
        }
        return heard;
      }

      it('is handed on whole, by the mark its description carries, rather than unpacked into the room', async () => {
        const addAsync = vi
          .spyOn(ImageStorage.instance, 'addAsync')
          .mockImplementation(() => Promise.resolve(ImageFile.createEmpty('image')));
        const marked = strToU8(JSON.stringify({ kind: STAMP_PACK_MARKER, version: 1, name: 'ねこ', stamps: [] }));

        const heard = await dropped({ [STAMP_PACK_ENTRY]: marked, 'a.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47]) });

        expect(heard).toHaveLength(1);
        expect(heard[0].entries.map((entry) => entry.name).sort()).toEqual(['a.png', STAMP_PACK_ENTRY]);
        expect(addAsync).not.toHaveBeenCalled();
      });

      it('is read as any other zip where its description is not marked as a set’s', async () => {
        const addAsync = vi
          .spyOn(ImageStorage.instance, 'addAsync')
          .mockImplementation(() => Promise.resolve(ImageFile.createEmpty('image')));

        const heard = await dropped({
          [STAMP_PACK_ENTRY]: strToU8('{"kind":"something-else"}'),
          'a.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
        });

        expect(heard).toEqual([]);
        expect(addAsync).toHaveBeenCalledOnce();
      });

      it('is only told apart here, the set being read by code fetched when one is dropped', () => {
        const loaded = loadedBy('src/app/core/storage/file-archiver.ts');

        expect(loaded.filter((path) => /stamp/i.test(path))).toEqual(['@axe/core/storage/stamp-pack-archive']);
      });
    });
  });

  describe('writing an archive', () => {
    it('packs the files and hands the archive to the browser', async () => {
      const clickSpy = vi.fn();
      const revokeObjectURLSpy = vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
      const origCreate = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
        if (tag === 'a') {
          const el = origCreate('a') as HTMLAnchorElement;
          el.click = clickSpy;
          return el;
        }
        return origCreate(tag);
      });

      const file = new File(['hello'], 'hello.txt', { type: 'text/plain' });
      await FileArchiver.instance.saveAsync([file], 'archive');

      expect(clickSpy).toHaveBeenCalledTimes(1);
      // The url outlives the click, for a browser that reads the archive after it.
      expect(revokeObjectURLSpy).not.toHaveBeenCalled();
    });

    it('reports nought and a hundred percent', async () => {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
      vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
      const origCreate = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
        if (tag === 'a') {
          const el = origCreate('a') as HTMLAnchorElement;
          el.click = vi.fn();
          return el;
        }
        return origCreate(tag);
      });

      const callback = vi.fn();
      const file = new File(['data'], 'test.txt', { type: 'text/plain' });
      await FileArchiver.instance.saveAsync([file], 'out', callback);

      expect(callback).toHaveBeenCalledWith({ percent: 0, currentFile: '' });
      expect(callback).toHaveBeenCalledWith({ percent: 100, currentFile: '' });
    });

    it('survives writing an empty file list', async () => {
      await expect(FileArchiver.instance.saveAsync([], 'empty')).resolves.toBeUndefined();
    });
  });

  describe('onDrop', () => {
    it('survives a drop carrying no data', () => {
      const event = {
        preventDefault: vi.fn(),
        dataTransfer: null,
      } as unknown as DragEvent;

      expect(() =>
        (FileArchiver.instance as unknown as { onDrop: (event: DragEvent) => void }).onDrop(event)
      ).not.toThrow();
    });
  });
});
