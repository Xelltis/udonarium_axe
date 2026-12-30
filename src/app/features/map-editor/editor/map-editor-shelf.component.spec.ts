import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MapEditorShelfComponent } from '@axe/features/map-editor/editor/map-editor-shelf.component';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MapEditorShelfComponent', () => {
  let fixture: ComponentFixture<MapEditorShelfComponent>;
  let things: MapEditorThings;
  let host: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS, MapEditorState, MapEditorThings] });
    fixture = TestBed.createComponent(MapEditorShelfComponent);
    things = TestBed.inject(MapEditorThings);
    host = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  const items = () => [...host.querySelectorAll<HTMLButtonElement>('[data-testid="map-editor-shelf-items"] button')];
  const named = (name: string) => items().find((item) => item.title === name)!;

  it('shows every bundled model by its picture and its name, and narrows them by kind and by name', async () => {
    const all = items().length;
    expect(all).toBeGreaterThan(150);
    expect(items().every((item) => item.querySelector('img') && item.title)).toBe(true);

    host.querySelectorAll<HTMLButtonElement>('[data-testid="map-editor-shelf-kinds"] button')[2].click();
    await fixture.whenStable();
    const furniture = items().length;
    expect(furniture).toBeLessThan(all);

    const search = host.querySelector<HTMLInputElement>('[data-testid="map-editor-shelf-search"]')!;
    search.value = '本棚';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(items().length).toBeGreaterThan(0);
    expect(items().every((item) => item.title.includes('本棚'))).toBe(true);

    search.value = 'そんな物はない';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(items()).toEqual([]);
    expect(host.querySelector('p')).not.toBeNull();
  });

  it('puts a thing in hand as a mouse presses it, and tells of the press that may carry it on', () => {
    const taken: PointerEvent[] = [];
    fixture.componentInstance.taken.subscribe((event) => taken.push(event));

    const press = new PointerEvent('pointerdown', { button: 0, pointerType: 'mouse', cancelable: true });
    named('本棚').dispatchEvent(press);

    expect(things.inHand()?.look.name).toBe('本棚');
    expect(taken).toEqual([press]);
  });

  it('leaves a finger to drag the shelf, and takes a thing in hand by a tap or a key, or puts it back', () => {
    named('本棚').dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerType: 'touch' }));
    expect(things.inHand()).toBeNull();

    named('本棚').click();
    expect(things.inHand()?.look.name).toBe('本棚');
    named('本棚').click();
    expect(things.inHand()).toBeNull();
  });
});
