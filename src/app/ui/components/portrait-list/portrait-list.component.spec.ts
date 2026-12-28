import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import type { PortraitShelf } from '@axe/domain/character/portrait-shelf';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { PortraitListComponent } from '@axe/ui/components/portrait-list/portrait-list.component';

/** So many portraits, the first ten of them in 戦闘. */
function shelfOf(count: number, folder = '', folders: readonly string[] = ['戦闘', '変身後']): PortraitShelf {
  const choices = Array.from({ length: count }, (_, index) => ({
    index,
    name: index === 1 ? '笑顔' : '',
    url: index === 2 ? '' : `blob:${index}`,
    folder: index < 10 && folders.length > 0 ? '戦闘' : '',
  }));
  return { choices, folders, folder };
}

describe('PortraitListComponent', () => {
  let fixture: ComponentFixture<PortraitListComponent>;
  let popover: HTMLElement;
  let picked: number[];
  let turned: string[];

  /** The list hung off a face at the foot of a window 1440 by 900. */
  function setup(shelf: PortraitShelf, selected = 0): void {
    fixture = TestBed.createComponent(PortraitListComponent);
    const anchor = document.createElement('div');
    anchor.getBoundingClientRect = () => new DOMRect(700, 780, 80, 80);
    fixture.componentRef.setInput('shelf', shelf);
    fixture.componentRef.setInput('selectedIndex', selected);
    fixture.componentRef.setInput('anchor', anchor);
    picked = [];
    turned = [];
    fixture.componentInstance.picked.subscribe((index) => picked.push(index));
    fixture.componentInstance.folderPicked.subscribe((name) => turned.push(name));
    fixture.detectChanges();
    popover = fixture.nativeElement.querySelector('[popover]');
    popover.showPopover = () => undefined;
    popover.hidePopover = () => undefined;
  }

  function open(): void {
    fixture.componentInstance.toggle();
    fixture.detectChanges();
  }

  const tiles = () => [...popover.querySelectorAll<HTMLElement>('[role="option"]')];
  const tabs = () => [...popover.querySelectorAll<HTMLElement>('[role="tab"]')];
  const width = () => Number.parseFloat(popover.style.width);

  beforeEach(async () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1440);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(900);
    await TestBed.configureTestingModule({
      imports: [PortraitListComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  afterEach(() => {
    fixture?.componentInstance.close();
    localStorage.removeItem(STORAGE_KEYS.portraitListSize);
    vi.restoreAllMocks();
  });

  it('draws nothing until it is opened, and nothing once it is closed', () => {
    setup(shelfOf(30));
    expect(popover.childElementCount).toBe(0);

    open();
    expect(tiles()).toHaveLength(30);

    fixture.componentInstance.close();
    fixture.detectChanges();
    expect(popover.childElementCount).toBe(0);
  });

  it('marks the portrait in use, and calls one nobody has named by its number', () => {
    setup(shelfOf(3, '', []), 1);
    open();

    expect(tiles().map((tile) => tile.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
    expect(tiles().map((tile) => tile.title)).toEqual(['立ち絵 1', '笑顔', '立ち絵 3']);
  });

  it('says which portrait was picked and closes, and only closes on the one in use', () => {
    setup(shelfOf(3), 1);
    open();
    tiles()[2].click();
    expect(picked).toEqual([2]);
    expect(fixture.componentInstance.isOpen()).toBe(false);

    open();
    tiles()[1].click();
    expect(picked).toEqual([2]);
    expect(fixture.componentInstance.isOpen()).toBe(false);
  });

  it('is as wide as its portraits ask for, from three side by side to eight', () => {
    setup(shelfOf(2));
    open();
    expect(width()).toBe(3 * 92 + 32);
    fixture.componentInstance.close();

    setup(shelfOf(73));
    open();
    expect(width()).toBe(8 * 92 + 32);
  });

  it('opens on the folder in use, each with how many are in it, and turns to another on its tab', () => {
    setup(shelfOf(30, '戦闘'));
    open();
    expect(tabs().map((tab) => tab.textContent!.replace(/\s+/g, ''))).toEqual(['すべて30', '戦闘10', '変身後0']);
    expect(tiles()).toHaveLength(10);

    tabs()[2].click();
    fixture.detectChanges();
    expect(turned).toEqual(['変身後']);
    expect(tiles()).toHaveLength(0);
    expect(popover.textContent).toContain('このフォルダに立ち絵はありません');

    tabs()[0].click();
    fixture.detectChanges();
    expect(turned).toEqual(['変身後', '']);
    expect(tiles()).toHaveLength(30);
  });

  it('has no tabs for a character with no folders', () => {
    setup(shelfOf(5, '', []));
    open();

    expect(tabs()).toHaveLength(0);
    expect(popover.textContent).toContain('1/5');
  });

  it('offers to put the portraits in order only to a seat that may, closing as it does', () => {
    setup(shelfOf(5));
    open();
    const button = () => popover.querySelector<HTMLElement>('[data-testid="portrait-list-arrange"]');
    expect(button()).toBeNull();

    let asked = 0;
    fixture.componentInstance.arrange.subscribe(() => asked++);
    fixture.componentRef.setInput('mayKeep', true);
    fixture.detectChanges();
    button()!.click();

    expect(asked).toBe(1);
    expect(fixture.componentInstance.isOpen()).toBe(false);
  });

  it('moves the keys along the row and down the column', () => {
    setup(shelfOf(12));
    open();
    tiles().forEach((tile, index) => {
      Object.defineProperty(tile, 'offsetTop', { value: Math.floor(index / 5) * 146 });
    });
    const press = (at: number, key: string) => {
      const tile = tiles()[at];
      tile.focus();
      tile.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      return tiles().indexOf(document.activeElement as HTMLElement);
    };
    document.body.append(fixture.nativeElement);

    expect(press(0, 'ArrowRight')).toBe(1);
    expect(press(1, 'ArrowDown')).toBe(6);
    expect(press(6, 'ArrowUp')).toBe(1);
    expect(press(0, 'ArrowLeft')).toBe(0);
  });

  describe('drawn out by its corner', () => {
    /** Takes hold of the corner, moves it so far, and lets go. */
    function drawOut(right: number, down: number): void {
      popover.getBoundingClientRect = () => new DOMRect(300, 300, 768, 474);
      const grip = popover.querySelector<HTMLElement>('[data-testid="portrait-list-grip"]')!;
      const at = (type: string, x: number, y: number) =>
        grip.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, bubbles: true }));
      at('pointerdown', 1068, 300);
      at('pointermove', 1068 + right, 300 + down);
      at('pointerup', 1068 + right, 300 + down);
    }

    it('is as large as it was drawn, wherever it is opened from after that', () => {
      setup(shelfOf(73));
      open();

      drawOut(-200, -100);

      expect([popover.style.width, popover.style.height]).toEqual(['568px', '574px']);
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.portraitListSize)!)).toEqual({ width: 568, height: 574 });
      fixture.componentInstance.close();

      setup(shelfOf(3));
      open();
      expect([popover.style.width, popover.style.height]).toEqual(['568px', '574px']);
    });

    it('goes no narrower than three portraits, nor past the edge of the window', () => {
      setup(shelfOf(73));
      open();

      drawOut(-900, 900);
      expect([popover.style.width, popover.style.height]).toEqual(['308px', '176px']);

      drawOut(900, -900);
      expect([popover.style.width, popover.style.height]).toEqual(['1132px', '766px']);
    });

    it('goes back to the size its portraits ask for on a double press of the corner', () => {
      localStorage.setItem(STORAGE_KEYS.portraitListSize, JSON.stringify({ width: 500, height: 400 }));
      setup(shelfOf(73));
      open();
      expect(width()).toBe(500);

      popover.querySelector('[data-testid="portrait-list-grip"]')!.dispatchEvent(new MouseEvent('dblclick'));

      expect(width()).toBe(768);
      expect(localStorage.getItem(STORAGE_KEYS.portraitListSize)).toBeNull();
    });
  });
});
