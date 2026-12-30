import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { MapEditorFunctionPaintComponent } from '@axe/features/map-editor/editor/map-editor-function-paint.component';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MapEditorFunctionPaintComponent', () => {
  let fixture: ComponentFixture<MapEditorFunctionPaintComponent>;
  let imageStorage: { get: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    imageStorage = { get: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [MapEditorFunctionPaintComponent],
      providers: [...TEST_PROVIDERS, MapEditorState],
    }).compileComponents();
    TestBed.overrideProvider(ImageStorage, { useValue: imageStorage });
    fixture = TestBed.createComponent(MapEditorFunctionPaintComponent);
  });

  it('offers what is painted on the ground, and nothing that stands on it, which is set down as a thing', async () => {
    await fixture.whenStable();
    const [roles] = (fixture.nativeElement as HTMLElement).querySelectorAll('select');
    expect([...roles.options].map(({ textContent }) => textContent!.trim())).toEqual([
      '移動コスト',
      '危険地帯',
      'マップマスク',
      'イベント',
    ]);
  });
});
