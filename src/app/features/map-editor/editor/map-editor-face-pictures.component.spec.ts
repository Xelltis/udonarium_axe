import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { NO_FACE_IMAGES, type TerrainFaceImages } from '@axe/domain/tabletop/function-paint';
import { MapEditorFacePicturesComponent } from '@axe/features/map-editor/editor/map-editor-face-pictures.component';
import { TextureIntakeService } from '@axe/features/map-editor/editor/texture-intake.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MapEditorFacePicturesComponent', () => {
  let fixture: ComponentFixture<MapEditorFacePicturesComponent>;
  let imageStorage: { get: ReturnType<typeof vi.fn>; add: ReturnType<typeof vi.fn> };
  let worn: TerrainFaceImages[];

  interface Dresser {
    wearBundled(face: 'wall', url: string): void;
    askForFile(face: 'wall'): void;
    onFileSelected(event: Event): Promise<void>;
  }

  const dresser = () => fixture.componentInstance as unknown as Dresser;
  const fileChosen = () =>
    ({ target: { files: [new File([new Uint8Array([1])], 'x.png')], value: 'x' } }) as unknown as Event;

  beforeEach(() => {
    imageStorage = { get: vi.fn(), add: vi.fn() };
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.overrideProvider(ImageStorage, { useValue: imageStorage });
    fixture = TestBed.createComponent(MapEditorFacePicturesComponent);
    fixture.componentRef.setInput('images', { ...NO_FACE_IMAGES, top: 'moss' });
    worn = [];
    fixture.componentInstance.changed.subscribe((images) => worn.push(images));
  });

  afterEach(() => vi.restoreAllMocks());

  it('has a face wear a picture that ships with the app as an image the block can hold, the others as they were', () => {
    imageStorage.add.mockReturnValue({ identifier: 'wall-asset' });
    dresser().wearBundled('wall', 'assets/images/walls/wall_brick.webp');

    expect(imageStorage.add).toHaveBeenCalledWith('assets/images/walls/wall_brick.webp');
    expect(worn).toEqual([{ ...NO_FACE_IMAGES, top: 'moss', wall: 'wall-asset' }]);
  });

  it('takes up a picture kept already rather than keeping it twice', () => {
    imageStorage.get.mockReturnValue({ identifier: 'already-kept' });
    dresser().wearBundled('wall', 'assets/images/walls/wall_brick.webp');

    expect(imageStorage.add).not.toHaveBeenCalled();
    expect(worn[0].wall).toBe('already-kept');
  });

  it('wears a texture read in there and then, and nothing where the crop was left unfinished', async () => {
    const takeIn = vi.spyOn(TestBed.inject(TextureIntakeService), 'takeIn').mockResolvedValue(null);
    dresser().askForFile('wall');
    await dresser().onFileSelected(fileChosen());
    expect(worn).toEqual([]);

    takeIn.mockResolvedValue({ identifier: 'added-texture' } as never);
    dresser().askForFile('wall');
    await dresser().onFileSelected(fileChosen());
    expect(worn[0].wall).toBe('added-texture');
  });
});
