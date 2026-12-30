import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorThingDetailsComponent } from '@axe/features/map-editor/editor/map-editor-thing-details.component';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const { placement: _placement, altitude: _altitude, ...plain } = DEFAULT_FUNCTION_SPEC.terrain;

function thing(id: string, look: Partial<SceneThing['look']> = {}): SceneThing {
  return { id, x: 2.5, y: 2.5, width: 1, depth: 1, turn: 0, lift: 0, look: { ...plain, ...look } };
}

describe('MapEditorThingDetailsComponent', () => {
  let fixture: ComponentFixture<MapEditorThingDetailsComponent>;
  let state: MapEditorState;
  let things: MapEditorThings;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS, MapEditorState, MapEditorThings] });
    state = TestBed.inject(MapEditorState);
    things = TestBed.inject(MapEditorThings);
    state.newScene(20, 15, 50, 'transparent');
  });

  function show(...held: SceneThing[]): void {
    state.applyCommitted((scene) => (scene.things = held));
    things.pick(held.map(({ id }) => id));
    fixture = TestBed.createComponent(MapEditorThingDetailsComponent);
    fixture.detectChanges();
  }

  const field = <T extends HTMLElement = HTMLInputElement>(id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="thing-${id}"]`)!;

  function type(id: string, value: string): void {
    field(id).value = value;
    field(id).dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  function tick(id: string): void {
    field(id).click();
    fixture.detectChanges();
  }

  it('writes what is typed onto the thing picked, a step of the history for each', () => {
    show(thing('a', { name: '木箱', height: 1 }));
    expect(field('name').value).toBe('木箱');

    type('name', ' 火薬箱 ');
    type('height', '1.5');
    type('width', '2');
    type('lift', '0.5');
    type('turn', '-90');
    expect(things.all()[0]).toMatchObject({
      width: 2,
      lift: 0.5,
      turn: 270,
      look: { name: '火薬箱', height: 1.5 },
    });
    state.undo();
    expect(things.all()[0].turn).toBe(0);
  });

  it('writes no number that is none, and holds one to what a thing may be', () => {
    show(thing('a', { height: 1 }));
    type('height', '');
    expect(things.all()[0].look.height).toBe(1);
    type('height', '500');
    expect(things.all()[0].look.height).toBe(99);
  });

  it('shows what several are alike in, and changes all of them at once', () => {
    show(thing('a', { name: '木箱', blocksSight: true }), thing('b', { name: '樽', blocksSight: false }));
    expect(field('name').value).toBe('');
    expect(field('blocksSight').indeterminate).toBe(true);
    expect(field('height').value).not.toBe('');

    tick('blocksSight');
    expect(things.all().map(({ look }) => look.blocksSight)).toEqual([true, true]);
    state.undo();
    expect(things.all().map(({ look }) => look.blocksSight)).toEqual([true, false]);
  });

  it('dresses a wall of a kit, and offers no dress for anything else', () => {
    show(thing('a', { model: 'wall_crypt', blocksSight: true }));
    const dress = field<HTMLSelectElement>('dress');
    dress.selectedIndex = 1;
    dress.dispatchEvent(new Event('change'));
    expect(things.all()[0].look).toMatchObject({ wallLook: 'window', blocksSight: false });

    show(thing('a', { model: 'prop_crate' }));
    expect(field('dress')).toBeNull();
    expect(field('fold-faces')).toBeNull();
  });

  it('makes a door of a block and lights a lamp on it, once those are laid open', () => {
    show(thing('a', { model: '' }));
    expect(field('door')).toBeNull();
    tick('fold-door');
    expect(field('doorOpen')).toBeNull();
    const door = field<HTMLSelectElement>('door');
    door.selectedIndex = 1;
    door.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    tick('doorOpen');
    tick('fold-light');
    tick('light');

    expect(things.all()[0].look).toMatchObject({
      doorStyle: 'swing',
      doorOpen: true,
      light: { enabled: true, preset: 'torch' },
    });
    type('dimRadius', '3');
    expect(things.all()[0].look.light).toMatchObject({ dimRadius: 3, preset: 'custom' });
  });

  it('pins the thing while the map is made, apart from locking it on the table', () => {
    show(thing('a', { locked: false }));
    tick('pinned');
    expect(things.all()[0].pinned).toBe(true);
    expect(things.all()[0].look.locked).toBe(false);
    tick('locked');
    expect(things.all()[0].look.locked).toBe(true);
  });

  it('takes the model off a thing, which stands as the block under it, its faces to be chosen', () => {
    show(thing('a', { model: 'prop_crate' }));
    tick('model-off');
    expect(things.all()[0].look.model).toBe('');
    expect(field('fold-faces')).not.toBeNull();
  });
});
