import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { ViewGlide } from '@axe/features/map-editor/editor/map-editor-glide';
import { MapEditorViewPadComponent } from '@axe/features/map-editor/editor/map-editor-view-pad.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MapEditorViewPadComponent', () => {
  let fixture: ComponentFixture<MapEditorViewPadComponent>;
  const glide = { hold: vi.fn(), letGo: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({ imports: [MapEditorViewPadComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(MapEditorViewPadComponent);
    fixture.componentRef.setInput('glide', glide as unknown as ViewGlide);
    fixture.detectChanges();
  });

  const button = (id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="map-editor-pad-${id}"]`)!;
  const pointer = (type: string, on: EventTarget) =>
    on.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 3 }));

  it('goes the way of a button until what holds it is lifted, wherever that is', () => {
    pointer('pointerdown', button('ahead'));
    expect(glide.hold).toHaveBeenCalledWith('pad ahead', { ahead: 1 });
    expect(glide.letGo).not.toHaveBeenCalled();
    pointer('pointerup', document.body);
    expect(glide.letGo).toHaveBeenCalledWith('pad ahead');
    pointer('pointerup', document.body);
    expect(glide.letGo).toHaveBeenCalledTimes(1);
  });

  it('goes a little way at a press of a key, and hands on what takes hold of its grip', () => {
    button('turnLeft').click();
    expect(glide.hold).toHaveBeenCalledWith('pad turnLeft', { turn: 1 });
    expect(glide.letGo).toHaveBeenCalledWith('pad turnLeft');

    const grabbed = vi.fn();
    fixture.componentInstance.grabbed.subscribe(grabbed);
    pointer('pointerdown', button('grab'));
    expect(grabbed).toHaveBeenCalledTimes(1);
  });
});
