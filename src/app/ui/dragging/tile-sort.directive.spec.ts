import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { type TileDrop, type TileHandover, TileSortDirective } from '@axe/ui/dragging/tile-sort.directive';

@Component({
  imports: [TileSortDirective],
  template: `
    <div
      [appTileSort]="along()"
      [tileSortHeld]="held"
      [tileSortHands]="true"
      (tileDropped)="dropped.push($event)"
      (tileHanded)="handed.push($event)"
    >
      @for (name of names; track name) {
        <button [attr.data-sort-tile]="name" (click)="clicked.push(name)" (contextmenu)="menus.push(name)">
          {{ name }}<input />
        </button>
      }
    </div>
    <span data-sort-into="変身後"></span>
  `,
})
class HostComponent {
  readonly along = signal<'grid' | 'column' | 'off'>('grid');
  readonly names = ['a', 'b', 'c', 'd'];
  readonly together: string[] = [];
  readonly held = (tile: string) => (this.together.includes(tile) ? this.together : [tile]);
  readonly dropped: TileDrop[] = [];
  readonly handed: TileHandover[] = [];
  readonly clicked: string[] = [];
  readonly menus: string[] = [];
}

describe('TileSortDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  const tile = (name: string) => fixture.nativeElement.querySelector(`[data-sort-tile="${name}"]`) as HTMLElement;
  const folder = () => fixture.nativeElement.querySelector('[data-sort-into]') as HTMLElement;
  const marked = (attribute: string) =>
    [...fixture.nativeElement.querySelectorAll(`[${attribute}]`)].map(
      (element) => (element as HTMLElement).dataset['sortTile']
    );
  const ghost = () => document.body.querySelector<HTMLElement>(':scope > .pointer-events-none.fixed');

  /** Four tiles 100px wide and 40px high side by side, and a folder at the left of them. */
  function pointed(x: number, y: number): Element | null {
    if (x < 0) return folder();
    return y >= 0 && y < 40 ? (tile(host.names[Math.floor(x / 100)] ?? '') ?? null) : null;
  }

  function send(type: string, x: number, y = 20, more: PointerEventInit = {}): PointerEvent {
    const event = new PointerEvent(type, {
      clientX: x,
      clientY: y,
      pointerId: 1,
      pointerType: 'mouse',
      bubbles: true,
      cancelable: true,
      ...more,
    });
    (type === 'pointerdown' ? (pointed(x, y) ?? document) : document).dispatchEvent(event);
    return event;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
    document.body.append(fixture.nativeElement);
    host.names.forEach((name, index) => {
      tile(name).getBoundingClientRect = () => new DOMRect(index * 100, 0, 100, 40);
    });
    document.elementFromPoint = pointed;
  });

  afterEach(() => {
    fixture.destroy();
    Reflect.deleteProperty(document, 'elementFromPoint');
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it('moves a tile beside the one it is let go of on, on the side of it the pointer is', () => {
    send('pointerdown', 50);
    send('pointermove', 270);
    expect(marked('data-sort-held')).toEqual(['a']);
    expect(tile('c').getAttribute('data-sort-edge')).toBe('after');

    send('pointermove', 220);
    expect(tile('c').getAttribute('data-sort-edge')).toBe('before');
    send('pointerup', 220);

    expect(host.dropped).toEqual([{ held: ['a'], over: 'c', side: 'before' }]);
    expect([marked('data-sort-held'), marked('data-sort-edge'), ghost()]).toEqual([[], [], null]);
  });

  it('takes no press for a move until the pointer has gone some way, and clicks the tile then', () => {
    send('pointerdown', 50);
    send('pointermove', 53);
    send('pointerup', 53);
    tile('a').click();

    expect(host.dropped).toEqual([]);
    expect(host.clicked).toEqual(['a']);
  });

  it('takes no click of letting go for a press on a tile', () => {
    send('pointerdown', 50);
    send('pointermove', 150);
    send('pointerup', 150);
    tile('b').click();
    expect(host.clicked).toEqual([]);

    vi.runOnlyPendingTimers();
    tile('b').click();
    expect(host.clicked).toEqual(['b']);
  });

  it('carries all that are held with the tile lifted, saying how many, and drops them on none of themselves', () => {
    host.together.push('a', 'b');

    send('pointerdown', 50);
    send('pointermove', 150);
    expect(marked('data-sort-held')).toEqual(['a', 'b']);
    expect(ghost()!.textContent).toContain('2');
    expect(marked('data-sort-edge')).toEqual([]);
    send('pointerup', 150);
    expect(host.dropped).toEqual([]);

    vi.runOnlyPendingTimers();
    send('pointerdown', 150);
    send('pointermove', 390);
    send('pointerup', 390);
    expect(host.dropped).toEqual([{ held: ['a', 'b'], over: 'd', side: 'after' }]);
  });

  it('hands what is carried to what takes it', () => {
    send('pointerdown', 50);
    send('pointermove', -20);
    expect(folder().hasAttribute('data-sort-over')).toBe(true);
    send('pointerup', -20);

    expect(host.handed).toEqual([{ held: ['a'], into: '変身後' }]);
    expect(host.dropped).toEqual([]);
    expect(folder().hasAttribute('data-sort-over')).toBe(false);
  });

  it('tells the side by the height where the tiles stand one under another', () => {
    host.along.set('column');
    fixture.detectChanges();

    send('pointerdown', 50);
    send('pointermove', 210, 30);
    send('pointerup', 210, 30);

    expect(host.dropped).toEqual([{ held: ['a'], over: 'c', side: 'after' }]);
  });

  it('lifts a tile a finger has rested on, and leaves one it slides over to the page to scroll', () => {
    const touch = { pointerType: 'touch' };
    send('pointerdown', 50, 20, touch);
    send('pointermove', 50, 45, touch);
    vi.advanceTimersByTime(1000);
    expect(marked('data-sort-held')).toEqual([]);

    send('pointerdown', 50, 20, touch);
    vi.advanceTimersByTime(400);
    expect(marked('data-sort-held')).toEqual(['a']);
    const scroll = new Event('touchmove', { bubbles: true, cancelable: true });
    document.dispatchEvent(scroll);
    expect(scroll.defaultPrevented).toBe(true);
    send('pointermove', 380, 20, touch);
    send('pointerup', 380, 20, touch);

    expect(host.dropped).toEqual([{ held: ['a'], over: 'd', side: 'after' }]);
  });

  it('opens no menu of a tile under a finger that rests on it, nor just after it was let go of, and leaves a right-click its own', () => {
    const touch = { pointerType: 'touch' };
    const askMenu = () => {
      tile('a').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      return host.menus.length;
    };
    expect(askMenu()).toBe(1);

    send('pointerdown', 50, 20, touch);
    vi.advanceTimersByTime(600);
    expect(askMenu()).toBe(1);
    send('pointerup', 380, 20, touch);
    vi.advanceTimersByTime(100);
    expect(askMenu()).toBe(1);

    vi.advanceTimersByTime(1000);
    expect(askMenu()).toBe(2);
  });

  it('puts everything back on Escape, on a drag taken away, and moves nothing for the second button', () => {
    send('pointerdown', 50);
    send('pointermove', 270);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    send('pointerup', 270);

    send('pointerdown', 50);
    send('pointermove', 270);
    send('pointercancel', 270);
    send('pointerup', 270);

    send('pointerdown', 50, 20, { button: 2 });
    send('pointermove', 270);
    send('pointerup', 270);

    expect(host.dropped).toEqual([]);
    expect([marked('data-sort-held'), ghost()]).toEqual([[], null]);
  });

  it('leaves the tiles where they are while it is off, and one with a name being typed into it', () => {
    tile('a')
      .querySelector('input')!
      .dispatchEvent(new PointerEvent('pointerdown', { clientX: 50, clientY: 20, pointerId: 1, bubbles: true }));
    send('pointermove', 270);
    send('pointerup', 270);

    host.along.set('off');
    fixture.detectChanges();
    send('pointerdown', 50);
    send('pointermove', 270);
    send('pointerup', 270);

    expect(host.dropped).toEqual([]);
  });
});
