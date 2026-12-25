import { TestBed } from '@angular/core/testing';
import { SavedAssetsService, type SavedFile } from '@axe/application/file/saved-assets.service';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import * as FileReaderUtil from '@axe/core/storage/file-reader-util';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const PICTURE = 'a'.repeat(64);
const STRAY = 'b'.repeat(64);

describe('SavedAssetsService', () => {
  let service: SavedAssetsService;
  let loaded: string[];
  let noted: string[];

  const file = (name: string, content: string, type = ''): SavedFile => ({ name, blob: new Blob([content], { type }) });

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(SavedAssetsService);
    loaded = [];
    noted = [];
    vi.spyOn(TestBed.inject(FileArchiver), 'loadAssets').mockImplementation(async (files) => {
      loaded = files.map(({ name }) => name);
      return { dataRead: false, images: [], audios: [], models: [], tooLarge: [] };
    });
    vi.spyOn(TestBed.inject(ObjectSerializer), 'parseXml').mockImplementation((xml) => {
      noted.push((xml as Element).outerHTML);
      return null;
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('takes in the pictures and models a thing names, a model by the hash of its bytes whatever its file is called', async () => {
    const model = await FileReaderUtil.calcSHA256Async(new Blob(['orc in 3D']));
    const motion = await FileReaderUtil.calcSHA256Async(new Blob(['a wave']));
    await service.takeIn(
      [
        file('data.xml', '<x/>'),
        file(`${PICTURE}.webp`, 'picture', 'image/webp'),
        file(`${STRAY}.webp`, 'another', 'image/webp'),
        file('オーク.glb', 'orc in 3D', 'model/gltf-binary'),
        file('別人.glb', 'somebody else', 'model/gltf-binary'),
        file('手を振る.vrma', 'a wave', 'model/gltf-binary'),
        file('曲.mp3', 'tune', 'audio/mpeg'),
        file(
          'modeltag.xml',
          `<model-tag-list><model-tag modelIdentifier="${model}" motions="${motion}"/><model-tag modelIdentifier="elsewhere"/></model-tag-list>`
        ),
      ],
      { namedIn: `<character imageIdentifier="${PICTURE}" modelIdentifier="${model}"/>` }
    );

    expect(loaded).toEqual([`${PICTURE}.webp`, 'オーク.glb', '手を振る.vrma']);
    expect(noted).toHaveLength(1);
    expect(noted[0]).toContain(model);
    expect(noted[0]).not.toContain('elsewhere');
  });

  it('takes in the sounds only on asking, and everything where nothing is said to be named', async () => {
    const files = [file(`folder/${STRAY}.webp`, 'another', 'image/webp'), file('曲.mp3', 'tune', 'audio/mpeg')];

    await service.takeIn(files);
    expect(loaded).toEqual([`${STRAY}.webp`]);

    await service.takeIn(files, { sounds: true });
    expect(loaded).toEqual([`${STRAY}.webp`, '曲.mp3']);
  });
});
