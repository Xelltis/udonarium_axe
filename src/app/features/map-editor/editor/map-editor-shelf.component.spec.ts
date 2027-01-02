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
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS, MapEditorState, MapEditorThings] });
    fixture = TestBed.createComponent(MapEditorShelfComponent);
    things = TestBed.inject(MapEditorThings);
    host = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  afterEach(() => localStorage.clear());

  const items = () => [
    ...host.querySelectorAll<HTMLButtonElement>('[data-testid="map-editor-shelf-items"] button.cursor-grab'),
  ];
  const named = (name: string) => items().find((item) => item.title === name)!;
  const kind = (name: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('[data-testid="map-editor-shelf-kinds"] button')].find(
      (one) => one.textContent!.trim() === name
    )!;

  async function seek(words: string): Promise<string[]> {
    const search = host.querySelector<HTMLInputElement>('[data-testid="map-editor-shelf-search"]')!;
    search.value = words;
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    return items().map(({ title }) => title);
  }

  it('shows everything under the names of its shelves, and one shelf alone once it is chosen', async () => {
    const all = items().length;
    expect(all).toBeGreaterThan(230);
    expect(items().every((item) => item.title)).toBe(true);

    kind('家具').click();
    await fixture.whenStable();
    expect(items().length).toBeLessThan(40);
    expect(named('寝台')).toBeDefined();
    expect(named('オーク')).toBeUndefined();
  });

  it.each([
    ['いす', '椅子'],
    ['ベッド', '寝台'],
    ['たる', '樽'],
    ['たいまつ', 'たいまつ'],
    ['ツリー', 'オーク'],
    ['壁', '石造迷宮の壁'],
    ['机', '木のテーブル'],
    ['扉のない物', null],
  ])('finds by %s what it goes by: %s', async (words, name) => {
    const found = await seek(words);
    if (name) expect(found).toContain(name);
    else expect(found).toEqual([]);
    expect(host.querySelector('p') === null).toBe(name !== null);
  });

  it('keeps what was taken last and what was marked at its head, from one time to the next', async () => {
    named('本棚').click();
    named('樽').click();
    await fixture.whenStable();
    expect(
      items()
        .slice(0, 2)
        .map(({ title }) => title)
    ).toEqual(['樽', '本棚']);

    const star = named('宝箱').parentElement!.querySelector<HTMLButtonElement>('button:not(.cursor-grab)')!;
    star.click();
    await fixture.whenStable();
    expect(things.inHand()?.look.name).toBe('樽');

    fixture = TestBed.createComponent(MapEditorShelfComponent);
    host = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    expect(
      items()
        .slice(0, 3)
        .map(({ title }) => title)
    ).toEqual(['樽', '本棚', '宝箱']);
    kind('お気に入り').click();
    await fixture.whenStable();
    expect(items().map(({ title }) => title)).toEqual(['宝箱']);
  });

  it('has what is chosen take the place of what is picked while it is asked to, and holds nothing', async () => {
    const swapped = vi.spyOn(things, 'swapFor').mockImplementation(() => {});
    things.swapping.set(true);
    named('樽').dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerType: 'mouse' }));
    named('樽').click();
    expect(swapped.mock.calls[0][0].look.name).toBe('樽');
    expect(things.inHand()).toBeNull();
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
