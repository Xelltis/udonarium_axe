import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalService } from '@axe/application/ui/modal.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { otherWindowPage } from '@axe/testing/other-window-page';
import { ContextMenuComponent } from '@axe/ui/components/context-menu/context-menu.component';

describe('ContextMenuComponent', () => {
  let component: ContextMenuComponent;
  let fixture: ComponentFixture<ContextMenuComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [ContextMenuComponent],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(ContextMenuComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('keeps the ordinary context menu on one shared panel', () => {
    component.contextMenuService.actions = [
      { name: 'Action 1', action: vi.fn() },
      { name: 'Action 2', action: vi.fn() },
    ];
    fixture.detectChanges();

    const root = component.rootElementRef().nativeElement;
    expect(root.classList.contains('bg-ui-menu')).toBe(true);
    expect(root.classList.contains('border')).toBe(true);
    expect(root.classList.contains('shadow-ui-lg')).toBe(true);
    expect(root.querySelector('[data-context-menu-backdrop]')).toBeTruthy();
    expect(root.querySelectorAll('[data-context-menu-item-gap]')).toHaveLength(0);
  });

  it('lists an index by line and name, and goes to the line of the row pressed', () => {
    const goTo = vi.fn();
    component.contextMenuService.title = component.indexTitle;
    component.contextMenuService.actions = [
      { name: '攻撃', line: 3, action: () => goTo(3) },
      { name: '防御', line: 9, action: () => goTo(9) },
    ];
    fixture.detectChanges();

    const rows = Array.from(
      component.rootElementRef().nativeElement.querySelectorAll<HTMLElement>('[data-context-menu-item]')
    );
    expect(rows.map((row) => row.textContent?.trim())).toEqual(['3:攻撃', '9:防御']);

    rows[1].click();

    expect(goTo).toHaveBeenCalledTimes(1);
    expect(goTo).toHaveBeenCalledWith(9);
  });

  it('draws an item that is not enabled dimmed, and does nothing when it is pressed', () => {
    const action = vi.fn();
    component.contextMenuService.actions = [
      { name: 'Unavailable', action, enabled: false },
      { name: 'Available', action: vi.fn() },
    ];
    fixture.detectChanges();
    const close = vi.spyOn(component, 'close');

    const [unavailable, available] = Array.from(
      component.rootElementRef().nativeElement.querySelectorAll<HTMLElement>('[data-context-menu-item]')
    );
    unavailable.click();

    expect(unavailable.getAttribute('aria-disabled')).toBe('true');
    expect(unavailable.querySelector('span')?.classList.contains('opacity-50')).toBe(true);
    expect(unavailable.classList.contains('hover:bg-ui-menu-hover')).toBe(false);
    expect(available.hasAttribute('aria-disabled')).toBe(false);
    expect(action).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it('closes at a press elsewhere in the window it was opened in, a window a panel was taken out into', async () => {
    const other = otherWindowPage();
    try {
      other.page.body.appendChild(fixture.nativeElement);
      const elsewhere = other.page.createElement('div');
      other.page.body.appendChild(elsewhere);
      component.contextMenuService.actions = [{ name: 'Action 1', action: vi.fn() }];
      fixture.detectChanges();
      await fixture.whenStable();
      const close = vi.spyOn(component, 'close').mockImplementation(() => undefined);

      component.rootElementRef().nativeElement.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      expect(close).not.toHaveBeenCalled();
      elsewhere.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      expect(close).toHaveBeenCalledOnce();
    } finally {
      fixture.destroy();
      other.restore();
    }
  });

  describe('worked with the keyboard', () => {
    let opener: HTMLElement;
    const run = vi.fn();

    /** Opens the menu while an element of the page has the keyboard. */
    function openFrom(tag: 'div' | 'button'): void {
      opener = document.createElement(tag);
      opener.tabIndex = 0;
      document.body.append(opener, fixture.nativeElement);
      opener.focus();
      component.contextMenuService.title = '';
      component.contextMenuService.actions = [
        { name: '移動', action: () => run('move') },
        { name: '使えない', enabled: false, action: () => run('off') },
        { name: '☑ 固定する', action: () => run('lock') },
        { name: '見た目', subActions: [{ name: '◉ 大きく', action: () => run('large') }, { name: '○ 小さく' }] },
      ];
      fixture.detectChanges();
    }

    beforeEach(() => run.mockReset());

    afterEach(() => {
      fixture.destroy();
      opener.remove();
    });

    const focused = () => document.activeElement?.querySelector('span')?.textContent?.trim().replace(/^✔ /, '') ?? '';
    const key = (key: string) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      (document.activeElement ?? document.body).dispatchEvent(event);
      fixture.detectChanges();
      return event;
    };

    it('is gone into with the arrows and along round its rows, past the one that cannot be pressed', () => {
      openFrom('div');
      expect(focused()).toBe('');
      expect(key('ArrowDown').defaultPrevented).toBe(true);
      expect(focused()).toBe('移動');
      key('ArrowDown');
      expect(focused()).toBe('固定する');
      key('End');
      expect(focused()).toBe('見た目');
      key('ArrowDown');
      expect(focused()).toBe('移動');
      key('ArrowUp');
      expect(focused()).toBe('見た目');
    });

    it('presses a row with Enter, and goes into the submenu of one and back out', () => {
      openFrom('div');
      key('ArrowUp');
      key('ArrowRight');
      expect(focused()).toBe('大きく');
      key('ArrowLeft');
      expect(focused()).toBe('見た目');
      expect(component.subMenu()).toBeUndefined();

      key('Enter');
      expect(focused()).toBe('大きく');
      key('Enter');
      expect(run.mock.calls).toEqual([['large']]);
    });

    it('is closed by Escape, from the page or from a row, and by nothing typed elsewhere', () => {
      openFrom('div');
      const close = vi.spyOn(component, 'close').mockImplementation(() => undefined);

      expect(key('a').defaultPrevented).toBe(false);
      expect(close).not.toHaveBeenCalled();
      key('Escape');
      key('ArrowDown');
      key('Escape');

      expect(close).toHaveBeenCalledTimes(2);
    });

    it('hangs from the button it was opened by with a key, and has the keyboard at once', () => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        return this === opener ? new DOMRect(300, 200, 24, 24) : new DOMRect(0, 0, 0, 0);
      });
      const laid = (side: 'left' | 'top') =>
        function (this: HTMLElement) {
          return parseFloat(this.style[side]) || 0;
        };
      vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(laid('left'));
      vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(laid('top'));
      openFrom('button');

      expect(focused()).toBe('移動');
      const root = component.rootElementRef().nativeElement;
      expect([root.style.left, root.style.top]).toEqual(['300px', '224px']);
      vi.restoreAllMocks();
    });

    it('gives the keyboard back to what had it before as it closes, and before what a row does', () => {
      vi.spyOn(component.contextMenuService, 'close').mockImplementation(() => undefined);
      openFrom('button');
      key('Escape');
      expect(document.activeElement).toBe(opener);

      key('ArrowDown');
      let had: Element | null = null;
      run.mockImplementation(() => (had = document.activeElement));
      key('Enter');
      expect(had).toBe(opener);
    });

    it('tells a reader what each row is, and how a switch stands', () => {
      openFrom('div');
      const rows = [...fixture.nativeElement.querySelectorAll('[data-context-menu-item]')] as HTMLElement[];

      expect(rows.map((row) => [row.getAttribute('role'), row.getAttribute('aria-checked')])).toEqual([
        ['menuitem', null],
        ['menuitem', null],
        ['menuitemcheckbox', 'true'],
        ['menuitem', null],
      ]);
      expect(rows[3].getAttribute('aria-haspopup')).toBe('menu');
    });
  });

  it('draws the tick of an item that is not enabled as one that cannot be ticked', () => {
    component.contextMenuService.actions = [{ name: '☑ 名前を隠す（GMのみ）', enabled: false }];
    fixture.detectChanges();

    const tick = component.rootElementRef().nativeElement.querySelector<HTMLInputElement>('input[type="checkbox"]');

    expect(tick?.checked).toBe(true);
    expect(tick?.disabled).toBe(true);
  });

  it('renders radial descendants as separate rounded rows with real transparent spacers', () => {
    component.contextMenuService.actions = [
      { name: 'Action 1', action: vi.fn() },
      { name: 'Action 2', action: vi.fn() },
      { name: 'Action 3', action: vi.fn() },
    ];
    fixture.componentRef.setInput('detachedItems', true);
    fixture.detectChanges();

    const root = component.rootElementRef().nativeElement;
    const items = Array.from(root.querySelectorAll<HTMLElement>('[data-context-menu-item]'));
    const gaps = Array.from(root.querySelectorAll<HTMLElement>('[data-context-menu-item-gap]'));
    expect(root.dataset['detachedItems']).toBe('true');
    expect(root.classList.contains('bg-ui-menu')).toBe(false);
    expect(root.classList.contains('border')).toBe(false);
    expect(root.classList.contains('shadow-ui-lg')).toBe(false);
    expect(root.querySelector('[data-context-menu-backdrop]')).toBeNull();
    expect(items).toHaveLength(3);
    expect(items.every((item) => item.classList.contains('bg-ui-menu'))).toBe(true);
    expect(items.every((item) => item.classList.contains('border'))).toBe(true);
    expect(items.every((item) => item.classList.contains('rounded-ui-sm'))).toBe(true);
    expect(gaps).toHaveLength(2);
    expect(gaps.every((gap) => gap.style.height === '2px')).toBe(true);
  });

  it('gives detached altitude controls their own opaque panels', () => {
    const altitudeHandle = { altitude: 1, update: vi.fn() } as unknown as TabletopObject;
    component.contextMenuService.actions = [
      { name: 'Reset altitude', action: vi.fn(), altitudeHandle },
      { name: 'Show altitude', action: vi.fn() },
    ];
    fixture.componentRef.setInput('detachedItems', true);
    fixture.detectChanges();

    const root = component.rootElementRef().nativeElement;
    const sliderPanel = root.querySelector<HTMLElement>('[data-context-menu-altitude-slider-panel]')!;
    const altitudeTitle = root.querySelector<HTMLElement>('[data-context-menu-altitude-title]')!;
    expect(sliderPanel.classList.contains('context-menu-detached-altitude-slider-panel')).toBe(true);
    expect(altitudeTitle.classList.contains('context-menu-detached-altitude-title')).toBe(true);
    expect(root.querySelector<HTMLInputElement>('input[name="altitude"]')).toBeTruthy();
    expect(root.querySelector<HTMLInputElement>('input[name="altitude-number"]')).toBeTruthy();
  });

  describe('the altitude controls', () => {
    let altitudeHandle: { altitude: number; update: ReturnType<typeof vi.fn> };

    function input(name: 'altitude' | 'altitude-number'): HTMLInputElement {
      return component.rootElementRef().nativeElement.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
    }

    function enter(name: 'altitude' | 'altitude-number', value: string): void {
      input(name).value = value;
      input(name).dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    beforeEach(() => {
      altitudeHandle = { altitude: 1.5, update: vi.fn() };
      component.contextMenuService.actions = [
        { name: 'Reset altitude', action: vi.fn(), altitudeHandle: altitudeHandle as unknown as TabletopObject },
      ];
      fixture.detectChanges();
    });

    it('show the altitude the piece stands at', () => {
      expect(input('altitude').value).toBe('1.5');
      expect(input('altitude-number').value).toBe('1.5');
    });

    it('lift the piece as the slider moves, and show the new altitude in the number beside it', () => {
      enter('altitude', '4');

      expect(altitudeHandle.altitude).toBe(4);
      expect(altitudeHandle.update).toHaveBeenCalled();
      expect(input('altitude-number').value).toBe('4');
    });

    it('lift the piece to the number typed, and move the slider with it', () => {
      enter('altitude-number', '-2.5');

      expect(altitudeHandle.altitude).toBe(-2.5);
      expect(altitudeHandle.update).toHaveBeenCalled();
      expect(input('altitude').value).toBe('-2.5');
    });

    it('leave the piece where it stands while the number is cleared to type another', () => {
      enter('altitude-number', '');

      expect(altitudeHandle.altitude).toBe(1.5);
      expect(altitudeHandle.update).not.toHaveBeenCalled();
      expect(input('altitude-number').value).toBe('');
    });
  });

  it('rotates the complete vertical menu toward the selected side', () => {
    component.contextMenuService.rotationDegrees = 90;
    fixture.detectChanges();

    const root = component.rootElementRef().nativeElement;
    expect(root.style.rotate).toBe('90deg');
    expect(root.style.transformOrigin).toBe('top left');
    expect(root.dataset['menuRotation']).toBe('90');
  });

  it('passes the menu direction to panels and modals opened by an action', () => {
    const action = vi.fn();
    const runPanelWithRotation = vi
      .spyOn(TestBed.inject(PanelService), 'runWithInitialRotation')
      .mockImplementation((_degrees, callback) => callback());
    const runModalWithRotation = vi
      .spyOn(TestBed.inject(ModalService), 'runWithInitialRotation')
      .mockImplementation((_degrees, callback) => callback());
    component.contextMenuService.rotationDegrees = 270;

    component.doAction({ name: 'Open panel', action });

    expect(runPanelWithRotation).toHaveBeenCalledWith(270, expect.any(Function));
    expect(runModalWithRotation).toHaveBeenCalledWith(270, action);
    expect(action).toHaveBeenCalledOnce();
  });

  it('opens a submenu immediately when its parent is clicked', () => {
    const leafAction = vi.fn();
    const parent = {
      name: 'Display',
      subActions: [{ name: 'Hide name', action: leafAction }],
    };
    component.contextMenuService.actions = [parent];
    component.contextMenuService.rotationDegrees = 180;
    fixture.detectChanges();

    const item = fixture.nativeElement.querySelector('li') as HTMLLIElement;
    item.click();
    fixture.detectChanges();

    expect(component.subMenu()).toEqual(parent.subActions);
    const submenu = fixture.nativeElement.querySelector('context-menu');
    expect(submenu).toBeTruthy();
    expect(submenu.textContent).toContain('Hide name');

    const outerAction = vi.spyOn(component, 'doAction');
    const submenuItem = submenu.querySelector('li') as HTMLLIElement;
    submenuItem.click();
    expect(leafAction).toHaveBeenCalledOnce();
    expect(outerAction).not.toHaveBeenCalled();
  });

  it('keeps the list scrolling while a submenu is up, and lays the submenu outside it', () => {
    const parent = { name: 'Display', subActions: [{ name: 'Hide name', action: vi.fn() }] };
    component.contextMenuService.actions = [parent];
    fixture.detectChanges();
    const list = fixture.nativeElement.querySelector('[data-context-menu-list]') as HTMLElement;
    expect(list.classList.contains('overflow-y-auto')).toBe(true);

    (fixture.nativeElement.querySelector('li') as HTMLLIElement).click();
    fixture.detectChanges();

    // A list that stops scrolling loses where it was scrolled to, and takes the rest of a long
    // menu out of reach for as long as the submenu is up.
    expect(list.classList.contains('overflow-y-auto')).toBe(true);
    // Laid outside the list, since a list that scrolls clips whatever leans out of it.
    const submenu = fixture.nativeElement.querySelector('context-menu') as HTMLElement;
    expect(list.contains(submenu)).toBe(false);
  });

  it('lets a submenu open a submenu of its own, clear of the list it scrolls', () => {
    const grandchild = { name: 'Torch', action: vi.fn() };
    const child = { name: 'Preset', subActions: [grandchild] };
    component.contextMenuService.actions = [{ name: 'Light', subActions: [child] }];
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('li') as HTMLLIElement).click();
    fixture.detectChanges();
    const submenu = fixture.nativeElement.querySelector('context-menu') as HTMLElement;
    (submenu.querySelector('li') as HTMLLIElement).click();
    fixture.detectChanges();

    const deepest = submenu.querySelector('context-menu') as HTMLElement;
    expect(deepest).toBeTruthy();
    expect(deepest.textContent).toContain('Torch');
    // A list that scrolls clips whatever leans out of it, and a submenu leans out to the side.
    const list = submenu.querySelector('[data-context-menu-list]') as HTMLElement;
    expect(list.contains(deepest)).toBe(false);
    expect(list.classList.contains('overflow-y-auto')).toBe(true);
    const root = submenu.querySelector('[data-context-menu-root]') as HTMLElement;
    expect(root.classList.contains('overflow-y-auto')).toBe(false);
  });

  /** Opens a submenu from a menu standing `menuLeft` pixels from the left of a 1024px screen, every menu 200px wide. */
  function openSubmenuFrom(menuLeft: number): HTMLElement {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const nested = this.hasAttribute('data-context-menu-root') && !!this.parentElement?.closest('context-menu');
      const left = menuLeft + (nested ? parseFloat((this as HTMLElement).style.left || '0') : 0);
      return { left, right: left + 200, top: 100, bottom: 160, width: 200, height: 60, x: left, y: 100 } as DOMRect;
    });
    component.contextMenuService.actions = [{ name: 'Display', subActions: [{ name: 'Hide name', action: vi.fn() }] }];
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('li') as HTMLLIElement).click();
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('context-menu [data-context-menu-root]') as HTMLElement;
  }

  it('opens a submenu to the right of its menu where there is room for it', () => {
    const submenu = openSubmenuFrom(100);

    expect(submenu.style.left).toBe('196px');
    vi.restoreAllMocks();
  });

  it('opens a submenu to the left of its menu where the right has no room, rather than over the menu', () => {
    const submenu = openSubmenuFrom(900);

    expect(submenu.style.left).toBe('-196px');
    vi.restoreAllMocks();
  });

  it('moves an open submenu to the row of the next one opened', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return this.textContent?.includes('Second') ? 120 : 40;
    });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      right: 300,
      top: 200,
      bottom: 260,
      width: 200,
      height: 60,
      x: 100,
      y: 200,
    } as DOMRect);
    component.contextMenuService.actions = [
      { name: 'First', subActions: [{ name: 'One', action: vi.fn() }] },
      { name: 'Second', subActions: [{ name: 'Two', action: vi.fn() }] },
    ];
    fixture.detectChanges();
    const [first, second] = Array.from(fixture.nativeElement.querySelectorAll('li')) as HTMLLIElement[];
    first.click();
    fixture.detectChanges();
    const submenu = () => fixture.nativeElement.querySelector('context-menu [data-context-menu-root]') as HTMLElement;
    const firstTop = submenu().style.top;

    second.click();
    fixture.detectChanges();

    expect(submenu().textContent).toContain('Two');
    expect(parseFloat(submenu().style.top) - parseFloat(firstTop)).toBe(80);
    vi.restoreAllMocks();
  });

  it('closes the submenu of a submenu whose rows are changed for another', () => {
    component.contextMenuService.actions = [
      { name: 'First', subActions: [{ name: 'Inner', subActions: [{ name: 'Deep', action: vi.fn() }] }] },
      { name: 'Second', subActions: [{ name: 'Two', action: vi.fn() }] },
    ];
    fixture.detectChanges();
    const [first, second] = Array.from(fixture.nativeElement.querySelectorAll(':scope li')) as HTMLLIElement[];
    first.click();
    fixture.detectChanges();
    const submenu = fixture.nativeElement.querySelector('context-menu') as HTMLElement;
    (submenu.querySelector('li') as HTMLLIElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Deep');

    second.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Two');
    expect(fixture.nativeElement.textContent).not.toContain('Deep');
  });

  it('inherits detached rows in recursively opened descendants', () => {
    const parent = {
      name: 'Display',
      subActions: [
        { name: 'Hide name', action: vi.fn() },
        { name: 'Hide aura', action: vi.fn() },
      ],
    };
    fixture.componentRef.setInput('isSubmenu', true);
    fixture.componentRef.setInput('actions', [parent]);
    fixture.componentRef.setInput('detachedItems', true);
    fixture.detectChanges();

    const outerItem = fixture.nativeElement.querySelector('[data-context-menu-item]') as HTMLLIElement;
    outerItem.click();
    fixture.detectChanges();

    const nestedHost = fixture.nativeElement.querySelector('context-menu') as HTMLElement;
    const nestedRoot = nestedHost.querySelector<HTMLElement>('[data-context-menu-root]')!;
    expect(nestedRoot.dataset['detachedItems']).toBe('true');
    expect(nestedRoot.classList.contains('bg-ui-menu')).toBe(false);
    expect(nestedRoot.querySelectorAll('[data-context-menu-item]')).toHaveLength(2);
    expect(nestedRoot.querySelectorAll('[data-context-menu-item-gap]')).toHaveLength(1);
  });

  it('draws at the original size unless the table asks for larger text', () => {
    component.contextMenuService.actions = [{ name: 'Action 1', action: vi.fn() }];
    fixture.detectChanges();

    expect(component.rootElementRef().nativeElement.style.getPropertyValue('--menu-font-scale')).toBe('1');
  });

  it('passes the table font scale to the items as a custom property', () => {
    component.contextMenuService.actions = [{ name: 'Action 1', action: vi.fn() }];
    component.contextMenuService.fontScale = 1.3;
    fixture.detectChanges();

    expect(component.rootElementRef().nativeElement.style.getPropertyValue('--menu-font-scale')).toBe('1.3');
  });
});
