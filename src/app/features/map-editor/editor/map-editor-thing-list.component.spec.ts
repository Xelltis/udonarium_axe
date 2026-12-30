import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorThingListComponent } from '@axe/features/map-editor/editor/map-editor-thing-list.component';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const { placement: _placement, altitude: _altitude, ...plain } = DEFAULT_FUNCTION_SPEC.terrain;

function thing(id: string, name: string, model: string): SceneThing {
  return { id, x: 2.5, y: 2.5, width: 1, depth: 1, turn: 0, lift: 0, look: { ...plain, name, model } };
}

describe('MapEditorThingListComponent', () => {
  let fixture: ComponentFixture<MapEditorThingListComponent>;
  let things: MapEditorThings;
  let sought: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS, MapEditorState, MapEditorThings] });
    const state = TestBed.inject(MapEditorState);
    things = TestBed.inject(MapEditorThings);
    state.newScene(20, 15, 50, 'transparent');
    state.applyCommitted((scene) => {
      scene.things = [
        thing('a', '木箱', 'prop_crate'),
        thing('b', '木箱', 'prop_crate'),
        thing('c', '樽', 'prop_barrel'),
        thing('d', '壁', 'wall_crypt'),
      ];
    });
    fixture = TestBed.createComponent(MapEditorThingListComponent);
    sought = [];
    fixture.componentInstance.sought.subscribe(({ id }) => sought.push(id));
    fixture.detectChanges();
  });

  const buttons = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button')];
  const press = (find: (button: HTMLButtonElement) => boolean) => {
    buttons().find(find)!.click();
    fixture.detectChanges();
  };
  const isRow = (name: string) => (button: HTMLButtonElement) => button.textContent!.includes(name) && !button.title;
  const picked = () => things.picked().map(({ id }) => id);

  it('lists what there is by kind, and by name once a kind is laid open', () => {
    expect(buttons().filter((one) => one.hasAttribute('aria-expanded'))).toHaveLength(2);
    expect(buttons().some(isRow('木箱'))).toBe(false);
    press(isRow('家具'));
    expect(buttons().filter(isRow('木箱'))).toHaveLength(1);
  });

  it('picks all of a name, or one after another, bringing a single one into view', () => {
    press(isRow('家具'));
    press(isRow('木箱'));
    expect(picked()).toEqual(['a', 'b']);
    expect(sought).toEqual([]);

    const next = (one: HTMLButtonElement) => one.title === '1つずつ選んで見る';
    press(next);
    press(next);
    press(next);
    expect(sought).toEqual(['a', 'b', 'a']);
    press(isRow('樽'));
    expect(sought.at(-1)).toBe('c');
  });

  it('puts a whole kind out of sight or holds it in place, and says so', () => {
    press((one) => one.title.startsWith('編集中だけ隠す'));
    expect([...things.hidden()]).toEqual(['d']);
    press((one) => one.title === '表示する');
    expect(things.hidden().size).toBe(0);

    press((one) => one.title === '動かないように固定');
    expect(
      things
        .all()
        .filter(({ pinned }) => pinned)
        .map(({ id }) => id)
    ).toEqual(['d']);
    press((one) => one.title === '固定を解く');
    expect(things.all().some(({ pinned }) => pinned)).toBe(false);
  });
});
