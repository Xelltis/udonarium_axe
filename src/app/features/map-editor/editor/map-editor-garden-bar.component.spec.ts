import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MapEditorGardenBarComponent } from '@axe/features/map-editor/editor/map-editor-garden-bar.component';
import { MapEditorGardenToolComponent } from '@axe/features/map-editor/editor/map-editor-garden-tool.component';
import { MapEditorGardens } from '@axe/features/map-editor/editor/map-editor-gardens';
import { MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('what a garden is laid out and changed with', () => {
  let gardens: MapEditorGardens;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [MapEditorGardenBarComponent, MapEditorGardenToolComponent],
      providers: [...TEST_PROVIDERS, MapEditorState, MapEditorGardens, MapEditorRooms],
    });
    const state = TestBed.inject(MapEditorState);
    gardens = TestBed.inject(MapEditorGardens);
    state.newScene(30, 24, 50, 'transparent');
    state.tool.set('garden');
  });

  const button = (fixture: ComponentFixture<unknown>, id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[data-testid="map-editor-garden-${id}"]`);

  it('takes the kind pressed up for the next garden, and shows which is in hand', async () => {
    const tool = TestBed.createComponent(MapEditorGardenToolComponent);
    await tool.whenStable();
    expect(button(tool, 'kind-raked')!.getAttribute('aria-pressed')).toBe('true');
    button(tool, 'kind-shrine')!.click();
    await tool.whenStable();
    expect(gardens.kind()).toBe('shrine');
    expect(button(tool, 'kind-shrine')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('stands over the garden picked with the kinds there is room for, and is gone with it', async () => {
    const bar = TestBed.createComponent(MapEditorGardenBarComponent);
    await bar.whenStable();
    expect(button(bar, 'relay')).toBeNull();
    gardens.down({ x: 4.5, y: 4.5 });
    gardens.move({ x: 12.5, y: 12.5 });
    gardens.up();
    await bar.whenStable();
    expect([button(bar, 'raked'), button(bar, 'roji')].every((kind) => kind !== null)).toBe(true);
    // Nine cells either way are too few for a shrine.
    expect(button(bar, 'shrine')).toBeNull();
    button(bar, 'roji')!.click();
    await bar.whenStable();
    expect(gardens.garden()!.kind).toBe('roji');
    button(bar, 'round')!.click();
    expect(gardens.garden()!.front).toBe('w');
    button(bar, 'remove')!.click();
    await bar.whenStable();
    expect([gardens.garden(), button(bar, 'relay')]).toEqual([null, null]);
  });
});
