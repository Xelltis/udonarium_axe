import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorStoreyPickerComponent } from '@axe/features/map-editor/editor/map-editor-storey-picker.component';
import { MapEditorStoreys } from '@axe/features/map-editor/editor/map-editor-storeys';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const { placement: _placement, altitude: _altitude, storey: _storey, ...plain } = DEFAULT_FUNCTION_SPEC.terrain;

describe('MapEditorStoreyPickerComponent', () => {
  let fixture: ComponentFixture<MapEditorStoreyPickerComponent>;
  let state: MapEditorState;

  const part = <T extends HTMLElement = HTMLButtonElement>(id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="map-editor-storey-${id}"]`);
  const press = (id: string) => {
    part(id)!.click();
    fixture.detectChanges();
  };
  const listed = () =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[aria-pressed]')].map((button) => [
      button.dataset['testid'],
      button.getAttribute('aria-pressed'),
    ]);

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [MapEditorStoreyPickerComponent],
      providers: [...TEST_PROVIDERS, MapEditorState, MapEditorStoreys],
    });
    state = TestBed.inject(MapEditorState);
    state.newScene(16, 12, 50, 'transparent');
    fixture = TestBed.createComponent(MapEditorStoreyPickerComponent);
    document.body.appendChild(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
  });

  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  it('shows nothing but the way to lay another on a map of one storey', () => {
    expect(part('add')).not.toBeNull();
    expect([listed(), part('rise')]).toEqual([[], null]);
  });

  it('lays a bare one at once where nothing under it closes anything in, and keeps the keys with the editor', () => {
    press('add');

    expect(part('begin')).toBeNull();
    expect(listed()).toEqual([
      ['map-editor-storey-2', 'true'],
      ['map-editor-storey-1', 'false'],
    ]);
    expect(document.activeElement).toBe(part('add'));
  });

  it('asks what to begin one with over a house, and is put away unanswered by the same button', () => {
    const wall = (id: string, col: number, row: number, width: number, depth: number): SceneThing => {
      const look = { ...plain, name: id, height: 2, blocksClimb: true };
      return { id, x: col + width / 2, y: row + depth / 2, width, depth, turn: 0, lift: 0, look };
    };
    const things = [wall('n', 2, 2, 5, 1), wall('s', 2, 6, 5, 1), wall('w', 2, 3, 1, 3), wall('e', 6, 3, 1, 3)];
    state.applyCommitted(() => (state.current.things = things));
    fixture.detectChanges();

    press('add');
    expect(part('begin')).not.toBeNull();
    press('add');
    expect(part('begin')).toBeNull();
    press('add');
    press('copy');
    expect(state.current.things).toHaveLength(4);
    expect(part('begin')).toBeNull();
  });

  it('goes to another storey, says how high one is over the one under it, and takes one off', () => {
    press('add');
    const rise = part<HTMLInputElement>('rise')!;
    expect(rise.valueAsNumber).toBe(2.5);
    rise.value = '4';
    rise.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(state.whole.upper![0].floorAt).toBe(4);

    press('1');
    expect([state.storey(), part('rise'), part('remove')]).toEqual([1, null, null]);
    press('2');
    press('remove');
    expect([state.storey(), listed()]).toEqual([1, []]);
  });
});
