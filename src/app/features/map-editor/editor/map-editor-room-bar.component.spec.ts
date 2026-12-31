import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WALL_DOOR_KINDS } from '@axe/domain/tabletop/dungeon/furnishing-models';
import { MapEditorRoomBarComponent } from '@axe/features/map-editor/editor/map-editor-room-bar.component';
import { MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MapEditorRoomBarComponent', () => {
  let fixture: ComponentFixture<MapEditorRoomBarComponent>;
  let rooms: MapEditorRooms;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [MapEditorRoomBarComponent],
      providers: [...TEST_PROVIDERS, MapEditorState, MapEditorRooms],
    });
    const state = TestBed.inject(MapEditorState);
    rooms = TestBed.inject(MapEditorRooms);
    state.newScene(24, 18, 50, 'transparent');
    state.tool.set('room');
    const bare = { shift: false, alt: false };
    rooms.down({ x: 4.5, y: 4.5 }, bare);
    rooms.move({ x: 11.5, y: 9.5 }, bare);
    rooms.up();
    rooms.unpick();
    rooms.down({ x: 7.5, y: 4.5 }, bare);
    rooms.up();
    fixture = TestBed.createComponent(MapEditorRoomBarComponent);
    await fixture.whenStable();
  });

  const deed = (id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[data-testid="map-editor-room-${id}"]`);
  async function press(id: string): Promise<void> {
    deed(id)!.click();
    await fixture.whenStable();
  }

  it('offers the kinds of door by their pictures once a wall is made one, and hangs the one pressed', async () => {
    expect(deed('door_iris')).toBeNull();
    expect(deed('round')!.disabled).toBe(true);
    await press('door');
    expect(WALL_DOOR_KINDS.every((kind) => deed(kind)?.querySelector('img'))).toBe(true);
    expect(deed('door_own')!.getAttribute('aria-pressed')).toBe('true');
    expect(deed('round')!.disabled).toBe(false);

    await press('door_iris');
    expect(rooms.doorKind()).toBe('door_iris');
    expect(deed('door_iris')!.getAttribute('aria-pressed')).toBe('true');
    expect(deed('door_own')!.getAttribute('aria-pressed')).toBe('false');
    await press('wall');
    expect(deed('door_iris')).toBeNull();
  });
});
