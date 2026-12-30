import { ChangeDetectionStrategy, Component, input, signal, Type, viewChild, ViewContainerRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { CHAT_PORTRAIT_LOADER } from '@axe/application/ui/overlay-components';
import { PanelService } from '@axe/application/ui/panel.service';
import { ScreenPlacesService } from '@axe/application/ui/screen-places.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { setSeatDisplay } from '@axe/testing/seat-view';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { UIPanelComponent } from '@axe/ui/components/ui-panel/ui-panel.component';
import { hotbarPanelLayer, Z_FILLED_PANEL, Z_PANEL_OVER_MODAL } from '@axe/ui/z-layers';

@Component({
  standalone: true,
  selector: 'panel-title-test-host',
  changeDetection: ChangeDetectionStrategy.Eager,
  template: '<ng-template #layer></ng-template>',
})
class PanelTitleTestHostComponent {
  readonly layer = viewChild.required('layer', { read: ViewContainerRef });
}

@Component({
  selector: 'portrait-stand-in',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<span data-testid="portrait-stand-in">{{ chatTabidentifier() }}</span>',
})
class PortraitStandInComponent {
  readonly chatTabidentifier = input('');
  readonly isTilteTop = input(false);
  readonly dispByMouse = input(false);
}

describe('UIPanelComponent', () => {
  let component: UIPanelComponent;
  let fixture: ComponentFixture<UIPanelComponent>;
  let loadPortrait: ReturnType<typeof vi.fn<() => Promise<Type<unknown>>>>;

  beforeEach(async () => {
    loadPortrait = vi.fn(() => Promise.resolve<Type<unknown>>(PortraitStandInComponent));
    TestBed.configureTestingModule({
      imports: [UIPanelComponent],
      providers: [...TEST_PROVIDERS, { provide: CHAT_PORTRAIT_LOADER, useValue: () => loadPortrait() }],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(UIPanelComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('closes at once, or once a panel that would lose something with it lets it', async () => {
    const close = vi.spyOn(component.panelService, 'close').mockImplementation(() => {});
    component.close();
    expect(close).toHaveBeenCalledTimes(1);

    const mayClose = vi.fn(() => Promise.resolve(false));
    component.panelService.mayClose = mayClose;
    component.close();
    await Promise.resolve();
    expect(mayClose).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);

    mayClose.mockResolvedValue(true);
    component.close();
    await vi.waitFor(() => expect(close).toHaveBeenCalledTimes(2));
  });

  describe('the buttons the content puts in the bar', () => {
    function controls(): HTMLButtonElement[] {
      return [...fixture.nativeElement.querySelectorAll('.material-icons')]
        .filter((icon) => icon.textContent === 'inventory')
        .map((icon) => icon.closest('button') as HTMLButtonElement);
    }

    it('draws one for each the content asked for, and presses it', () => {
      const press = vi.fn();
      component.panelService.headerControls.set([{ icon: 'inventory', label: '荷物', active: false, press }]);
      fixture.detectChanges();

      expect(controls()).toHaveLength(1);
      expect(controls()[0].title).toBe('荷物');

      controls()[0].click();

      expect(press).toHaveBeenCalled();
    });

    it('names each by what it does, for a screen reader, rather than by its icon', () => {
      component.panelService.headerControls.set([{ icon: 'inventory', label: '荷物', active: false, press: vi.fn() }]);
      component.panelService.panelControls.set([
        { icon: 'open_in_new', label: '別ウィンドウ', press: () => undefined },
      ]);
      fixture.detectChanges();
      const opener = fixture.nativeElement.querySelector('[data-testid="panel-control-open_in_new"]') as HTMLElement;

      expect(controls()[0].getAttribute('aria-label')).toBe('荷物');
      expect(opener.getAttribute('aria-label')).toBe('別ウィンドウ');
      expect(opener.querySelector('.material-icons')!.getAttribute('aria-hidden')).toBe('true');
    });

    it('shows which of them is on', () => {
      component.panelService.headerControls.set([
        { icon: 'inventory', label: '荷物', active: true, press: () => undefined },
      ]);
      fixture.detectChanges();

      expect(controls()[0].getAttribute('aria-pressed')).toBe('true');
    });

    it('draws a control of the frame only while it says it is shown', () => {
      const shown = signal(false);
      component.panelService.panelControls.set([
        { icon: 'open_in_new', label: '別ウィンドウ', press: () => undefined, shown: () => shown() },
      ]);
      fixture.detectChanges();
      const opener = () => fixture.nativeElement.querySelector('[data-testid="panel-control-open_in_new"]');
      expect(opener()).toBeNull();

      shown.set(true);
      fixture.detectChanges();

      expect(opener()).not.toBeNull();
    });

    it('keeps them out of what a window of its own puts away', () => {
      component.panelService.headerControls.set([{ icon: 'inventory', label: '荷物', active: false, press: vi.fn() }]);
      component.panelService.panelControls.set([
        { icon: 'open_in_new', label: '別ウィンドウ', press: () => undefined },
      ]);
      fixture.detectChanges();

      const frame = fixture.nativeElement.querySelector('[data-panel-frame-controls]') as HTMLElement;
      const opener = fixture.nativeElement.querySelector('[data-testid="panel-control-open_in_new"]') as HTMLElement;

      expect(frame.contains(controls()[0])).toBe(false);
      expect(frame.contains(opener)).toBe(true);
    });
  });

  describe('the portraits over a chat', () => {
    function drawn(): HTMLElement | null {
      return fixture.nativeElement.querySelector('[data-testid="portrait-stand-in"]');
    }

    it('fetches nothing for a panel that holds no chat', async () => {
      fixture.detectChanges();
      await fixture.whenStable();

      expect(loadPortrait).not.toHaveBeenCalled();
      expect(drawn()).toBeNull();
    });

    it('fetches them once a chat is in front, and draws them over it for that chat', async () => {
      component.panelService.chatTab = new ChatTab('portrait-tab');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(loadPortrait).toHaveBeenCalledTimes(1);
      expect(drawn()?.textContent).toBe('portrait-tab');
    });

    it('draws nothing when they cannot be fetched', async () => {
      loadPortrait.mockImplementation(() => Promise.reject(new Error('offline')));
      component.panelService.chatTab = new ChatTab('portrait-tab');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(loadPortrait).toHaveBeenCalledTimes(1);
      expect(drawn()).toBeNull();
    });
  });

  describe('shrinking when the content asks', () => {
    it('shrinks the panel to its content when the content asks, without folding it', () => {
      component.panelService.attachTo(component);
      fixture.detectChanges();
      component.width = 450;

      component.panelService.shrinkRequest$.emit(true);
      fixture.detectChanges();

      expect(component.contentMinimized).toBe(true);
      expect(component.panelService.isShrunk()).toBe(true);
      expect(component.width).toBe(128);
      expect(component.isMinimized()).toBe(false);
      expect(component.panelService.isMinimized()).toBe(false);
    });

    it('lets it out again to the size it had', () => {
      component.panelService.attachTo(component);
      fixture.detectChanges();
      component.width = 450;
      const panel = fixture.nativeElement.querySelector('.draggable-panel') as HTMLElement;
      Object.defineProperty(panel, 'offsetWidth', { configurable: true, value: 450 });
      component.panelService.shrinkRequest$.emit(true);
      expect(component.panelService.isShrunk()).toBe(true);

      component.panelService.shrinkRequest$.emit(false);
      fixture.detectChanges();

      expect(component.contentMinimized).toBe(false);
      expect(component.panelService.isShrunk()).toBe(false);
      expect(component.width).toBe(450);
    });

    it('does nothing when it is already the way it was asked for', () => {
      fixture.detectChanges();
      component.panelService.shrinkRequest$.emit(true);
      const width = component.width;

      component.panelService.shrinkRequest$.emit(true);

      expect(component.contentMinimized).toBe(true);
      expect(component.width).toBe(width);
    });

    it('lets a panel shrunk while folded out to the height it had before it was folded', () => {
      fixture.detectChanges();
      const panel = fixture.nativeElement.querySelector('.draggable-panel') as HTMLElement;
      let drawnHeight = 400;
      Object.defineProperty(panel, 'offsetHeight', { configurable: true, get: () => drawnHeight });
      component.toggleMinimize();
      drawnHeight = 28;

      component.panelService.shrinkRequest$.emit(true);
      component.panelService.shrinkRequest$.emit(false);

      expect(component.height).toBe(400);
    });

    it('unfolds a panel folded to its bar before shrinking it', () => {
      fixture.detectChanges();
      component.toggleMinimize();

      component.panelService.shrinkRequest$.emit(true);

      expect(component.isMinimized()).toBe(false);
      expect(component.contentMinimized).toBe(true);
    });
  });

  describe('the minimise button', () => {
    it('folds a panel to its bar, and tells the content so', () => {
      component.panelService.attachTo(component);
      fixture.detectChanges();

      component.toggleMinimize();

      expect(component.isMinimized()).toBe(true);
      expect(component.panelService.isMinimized()).toBe(true);
      expect(component.contentMinimized).toBe(false);
      component.toggleMinimize();
      expect(component.panelService.isMinimized()).toBe(false);
    });

    it('lets a panel shrunk to its content out again rather than folding it', () => {
      fixture.detectChanges();
      component.panelService.shrinkRequest$.emit(true);

      component.toggleMinimize();

      expect(component.contentMinimized).toBe(false);
      expect(component.isMinimized()).toBe(false);
    });
  });

  describe("the names on the bar's own buttons", () => {
    function button(icon: string): HTMLButtonElement {
      const found = [...fixture.nativeElement.querySelectorAll('.material-icons')].find(
        (element) => element.textContent === icon
      );
      return found?.closest('button') as HTMLButtonElement;
    }

    it('names the fold, full-screen and close buttons', () => {
      fixture.detectChanges();

      expect(button('remove').title).toBe('最小化');
      expect(button('fullscreen').title).toBe('全画面');
      expect(button('close').title).toBe('閉じる');
      expect(button('close').getAttribute('aria-label')).toBe('閉じる');
    });

    it('calls the full-screen button a way back once the panel is full screen', () => {
      fixture.detectChanges();
      component.isFullScreen.set(true);
      fixture.detectChanges();

      expect(button('fullscreen').title).toBe('元の大きさに戻す');
    });

    it('names the button that lets a panel shrunk to its content back out', () => {
      fixture.detectChanges();
      component.panelService.shrinkRequest$.emit(true);
      fixture.detectChanges();

      expect(button('open_in_full').title).toBe('元の大きさに戻す');
    });
  });

  describe('growing to what the content asks for', () => {
    it('takes the size it is asked for and gives the old one back', () => {
      fixture.detectChanges();
      component.width = 450;
      component.height = 600;

      component.panelService.resizeRequest$.emit({ width: 700, height: 300 });

      expect(component.width).toBe(700);
      expect(component.height).toBe(300);

      component.panelService.resizeRequest$.emit(null);

      expect(component.width).toBe(450);
      expect(component.height).toBe(600);
    });

    it('gives back the size it had before the first ask, not the one after', () => {
      fixture.detectChanges();
      component.width = 450;

      component.panelService.resizeRequest$.emit({ width: 700, height: 300 });
      component.panelService.resizeRequest$.emit({ width: 800, height: 400 });
      component.panelService.resizeRequest$.emit(null);

      expect(component.width).toBe(450);
    });

    it('asks for nothing wider than the screen', () => {
      fixture.detectChanges();

      component.panelService.resizeRequest$.emit({ width: window.innerWidth + 500, height: 300 });

      expect(component.width).toBe(window.innerWidth);
    });

    it('leaves a panel filling the screen alone', () => {
      fixture.detectChanges();
      component.toggleFullScreen();
      const width = component.width;

      component.panelService.resizeRequest$.emit({ width: 200, height: 200 });

      expect(component.width).toBe(width);
    });

    it('widens a panel narrower than it is asked to stand, keeping its height, and gives the width back', () => {
      fixture.detectChanges();
      component.width = 420;
      component.height = 600;

      component.panelService.widenRequest$.emit(760);
      expect([component.width, component.height]).toEqual([760, 600]);

      component.panelService.widenRequest$.emit(null);
      expect([component.width, component.height]).toEqual([420, 600]);
    });

    it('leaves a panel already as wide as it is asked to stand as it is', () => {
      fixture.detectChanges();
      component.width = 900;

      component.panelService.widenRequest$.emit(760);
      component.panelService.widenRequest$.emit(null);

      expect(component.width).toBe(900);
    });

    it('keeps the size the reader resized a widened panel to, giving back nothing over it', () => {
      fixture.detectChanges();
      component.width = 420;
      const panel = fixture.nativeElement.querySelector('[data-testid="ui-panel"]') as HTMLElement;
      vi.spyOn(panel, 'offsetWidth', 'get').mockReturnValue(640);
      vi.spyOn(panel, 'offsetHeight', 'get').mockReturnValue(700);

      component.panelService.widenRequest$.emit(760);
      component.onPanelResizeEnd();
      component.panelService.widenRequest$.emit(null);

      expect([component.width, component.height]).toEqual([640, 700]);
    });
  });

  describe('resized by the reader', () => {
    it('tells the panel in front the size it was left at, and nothing for a size given from code', () => {
      fixture.detectChanges();
      const told: { width: number; height: number }[] = [];
      component.panelService.resized$.subscribe((size) => told.push(size));
      const panel = fixture.nativeElement.querySelector('[data-testid="ui-panel"]') as HTMLElement;
      vi.spyOn(panel, 'offsetWidth', 'get').mockReturnValue(612);
      vi.spyOn(panel, 'offsetHeight', 'get').mockReturnValue(488);

      component.panelService.resizeRequest$.emit({ width: 700, height: 300 });
      expect(told).toEqual([]);

      component.onPanelResizeEnd();

      expect(told).toEqual([{ width: 612, height: 488 }]);
      expect(component.width).toBe(612);
      expect(component.height).toBe(488);
    });

    it('has where it stands remembered for its panels', () => {
      fixture.detectChanges();
      const noteSettled = vi.spyOn(TestBed.inject(ScreenPlacesService), 'noteSettled').mockImplementation(() => {});

      component.onPanelResizeEnd();

      expect(noteSettled).toHaveBeenCalledWith(component);
    });
  });

  describe('moved by the reader', () => {
    type Grabbed = { onFrameDragStart(event: MouseEvent): void; onFrameDragEnd(): void };

    it('has where it was let go of remembered for its panels, and nothing for a press that moved nothing', () => {
      fixture.detectChanges();
      const noteSettled = vi.spyOn(TestBed.inject(ScreenPlacesService), 'noteSettled').mockImplementation(() => {});
      const grabbed = component as unknown as Grabbed;
      const panel = fixture.nativeElement.querySelector('[data-testid="ui-panel"]') as HTMLElement;
      const press = { target: panel } as unknown as MouseEvent;

      grabbed.onFrameDragStart(press);
      grabbed.onFrameDragEnd();
      expect(noteSettled).not.toHaveBeenCalled();

      grabbed.onFrameDragStart(press);
      panel.style.left = '320px';
      grabbed.onFrameDragEnd();
      expect(noteSettled).toHaveBeenCalledWith(component);
    });
  });

  describe('the bar of a panel shrunk to its content', () => {
    function panelService(): PanelService {
      return component.panelService;
    }

    it('drops the bar for fading it, which a narrow panel has no room for', () => {
      panelService().minimizeToContent = true;
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-testid="panel-transparency"]')).toBeTruthy();

      component.toggleMinimize();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="panel-transparency"]')).toBeNull();
    });

    it('keeps a way back out of it', () => {
      panelService().minimizeToContent = true;
      fixture.detectChanges();
      component.toggleMinimize();
      fixture.detectChanges();

      const icons = [...fixture.nativeElement.querySelectorAll('.material-icons')].map((icon) => icon.textContent);
      expect(icons).toContain('open_in_full');
    });
  });

  describe('a panel with its box taken off', () => {
    function panel(): HTMLElement {
      return fixture.nativeElement.querySelector('.draggable-panel');
    }

    function titleBar(): HTMLElement {
      return panel().firstElementChild as HTMLElement;
    }

    it('keeps its ground until it is asked to go', () => {
      fixture.detectChanges();

      expect(component.unboxed).toBe(false);
      expect(titleBar().style.background).toBe('');
    });

    it('drops the ground under itself and under its bar', () => {
      component.panelService.isGhost.set(true);
      fixture.detectChanges();

      expect(component.unboxed).toBe(true);
      expect(panel().classList.contains('bg-transparent!')).toBe(true);
      expect(titleBar().style.background).toBe('transparent');
    });

    it('leaves the buttons to be found, since nothing else is left to take hold of', () => {
      component.panelService.isGhost.set(true);
      fixture.detectChanges();

      const buttons = fixture.nativeElement.querySelectorAll('button');
      expect(buttons.length).toBeGreaterThan(0);
      const cluster = (fixture.nativeElement.querySelector('[data-testid="panel-controls"]') as HTMLElement).className;
      expect(cluster).toContain('bg-ui-ghost');
      expect(cluster).not.toContain('bg-black');
    });
  });

  describe('the name in the title bar', () => {
    it('gives way to the buttons of the bar however many there are, neither one laid over the other', () => {
      component.panelService.headerControls.set(
        ['a', 'b', 'c'].map((icon) => ({ icon, label: icon, active: false, press: vi.fn() }))
      );
      fixture.detectChanges();

      const buttons = fixture.nativeElement.querySelector('[data-testid="panel-controls"]') as HTMLElement;
      const name = buttons.parentElement!.querySelector(':scope > .truncate') as HTMLElement;
      expect(buttons.parentElement!.classList).toContain('flex');
      expect(buttons.classList).toContain('shrink-0');
      expect(buttons.classList).not.toContain('absolute');
      expect(name.classList).toContain('min-w-0');
      expect(name.classList).toContain('flex-1');
    });
  });

  describe('the bar that fades a panel', () => {
    const STORAGE_KEY = 'ui-panel-transparency';

    beforeEach(() => localStorage.removeItem(STORAGE_KEY));
    afterEach(() => localStorage.removeItem(STORAGE_KEY));

    function panel(): HTMLElement {
      return fixture.nativeElement.querySelector('.draggable-panel');
    }

    function bar(): HTMLInputElement | null {
      return fixture.nativeElement.querySelector('[data-testid="panel-transparency"]');
    }

    it('leaves a panel as it is until the bar is moved', () => {
      fixture.detectChanges();

      expect(component.panelOpacity()).toBe(1);
      expect(panel().style.opacity).toBe('');
    });

    it('fades the panel as the bar goes up', () => {
      component.setTransparency(50);
      fixture.detectChanges();

      expect(component.panelOpacity()).toBeCloseTo(0.625, 5);
      expect(Number(panel().style.opacity)).toBeCloseTo(0.625, 5);
    });

    it('still leaves a panel to be seen at the far end of the bar', () => {
      component.setTransparency(100);
      fixture.detectChanges();

      expect(component.panelOpacity()).toBe(0.25);
      expect(Number(panel().style.opacity)).toBeGreaterThan(0);
    });

    it('holds a panel whole while it has the focus, and lets it fade once that goes', () => {
      component.setTransparency(100);
      fixture.detectChanges();

      panel().dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      fixture.detectChanges();
      expect(component.panelOpacity()).toBe(1);
      expect(panel().style.opacity).toBe('');

      panel().dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
      fixture.detectChanges();
      expect(component.panelOpacity()).toBe(0.25);
    });

    it("keeps the focus while it moves between the panel's own parts", () => {
      component.setTransparency(100);
      fixture.detectChanges();
      panel().dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

      panel().dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: bar() }));
      fixture.detectChanges();

      expect(component.panelOpacity()).toBe(1);
    });

    it('shows what the bar is set to while the bar is the thing being used', () => {
      component.setTransparency(100);
      panel().dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      fixture.detectChanges();
      const input = bar()!;

      input.dispatchEvent(new FocusEvent('focus'));
      fixture.detectChanges();
      expect(component.panelOpacity()).toBe(0.25);

      input.dispatchEvent(new FocusEvent('blur'));
      fixture.detectChanges();
      expect(component.panelOpacity()).toBe(1);
    });

    it('holds the bar to its own two ends', () => {
      component.setTransparency(140);
      expect(component.transparency()).toBe(100);

      component.setTransparency(-20);
      expect(component.transparency()).toBe(0);

      component.setTransparency(Number.NaN);
      expect(component.transparency()).toBe(0);
    });

    it('takes what the reader drags the bar to', () => {
      fixture.detectChanges();
      const input = bar()!;

      input.value = '75';
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(component.transparency()).toBe(75);
    });

    function openAs(kind: string) {
      const opened = TestBed.createComponent(UIPanelComponent);
      opened.debugElement.injector.get(PanelService).panelKind.set(kind);
      opened.detectChanges();
      return opened;
    }

    it('opens the next panel of the same kind where the bar was left', () => {
      fixture.debugElement.injector.get(PanelService).panelKind.set('chat-window');
      component.setTransparency(70);

      expect(openAs('chat-window').componentInstance.transparency()).toBe(70);
      expect(localStorage.getItem(STORAGE_KEY)).toBe('{"chat-window":70}');
    });

    it('leaves the other kinds of panel as they were', () => {
      fixture.debugElement.injector.get(PanelService).panelKind.set('chat-window');
      component.setTransparency(70);

      expect(openAs('game-character-sheet').componentInstance.transparency()).toBe(0);
    });

    it('leaves the bar out where a panel fills the screen', () => {
      const viewport = TestBed.inject(ViewportService);
      (viewport as unknown as { _isCompact: { set(value: boolean): void } })._isCompact.set(true);
      fixture.detectChanges();

      expect(bar()).toBeNull();
    });
  });

  describe('without a frame', () => {
    function panel(): HTMLElement {
      return fixture.nativeElement.querySelector('.draggable-panel');
    }

    function titleBar(): HTMLElement {
      return fixture.nativeElement.querySelector('.bg-ui-titlebar');
    }

    function setFrameless(frameless: boolean): void {
      fixture.debugElement.injector.get(PanelService).frameless = frameless;
      fixture.detectChanges();
    }

    it('drops the box and the title bar', () => {
      setFrameless(true);

      expect(titleBar().style.display).toBe('none');
      expect(panel().classList.contains('bg-transparent!')).toBe(true);
      expect(panel().classList.contains('border-transparent!')).toBe(true);
      expect(panel().classList.contains('shadow-none!')).toBe(true);
    });

    it('lets what is under it be clicked', () => {
      setFrameless(true);

      expect(panel().style.pointerEvents).toBe('none');
    });

    it('keeps the box and the title bar otherwise', () => {
      setFrameless(false);

      expect(titleBar().style.display).toBe('');
      expect(panel().classList.contains('bg-transparent!')).toBe(false);
      expect(panel().style.pointerEvents).toBe('');
    });
  });

  describe('on a narrow screen', () => {
    function panel(): HTMLElement {
      return fixture.nativeElement.querySelector('.draggable-panel');
    }

    function setCompact(isCompact: boolean): void {
      const viewport = TestBed.inject(ViewportService);
      (viewport as unknown as { _isCompact: { set(value: boolean): void } })._isCompact.set(isCompact);
      fixture.detectChanges();
    }

    it('fills the screen', () => {
      setCompact(true);

      expect(panel().classList.contains('inset-0!')).toBe(true);
      expect(panel().classList.contains('w-screen!')).toBe(true);
      expect(panel().style.height).toContain('100dvh');
    });

    it('rises from the bottom of the screen as high as what it holds where it is asked to, the table seen above it', () => {
      fixture.debugElement.injector.get(PanelService).risesOnPhone = true;
      setCompact(true);

      expect(panel().classList.contains('inset-0!')).toBe(false);
      expect(panel().classList.contains('inset-x-0!')).toBe(true);
      expect(panel().classList.contains('top-auto!')).toBe(true);
      expect(panel().style.height).toBe('auto');
    });

    it('stands as it is put on a wide screen, though asked to rise on a phone', () => {
      fixture.debugElement.injector.get(PanelService).risesOnPhone = true;
      setCompact(false);

      expect(panel().classList.contains('inset-x-0!')).toBe(false);
      expect(panel().classList.contains('top-auto!')).toBe(false);
    });

    it('does not fill a wide screen', () => {
      setCompact(false);

      expect(panel().classList.contains('inset-0!')).toBe(false);
      expect(panel().classList.contains('w-screen!')).toBe(false);
    });

    it('hides the minimise and fullscreen buttons', () => {
      setCompact(true);
      const icons = [...fixture.nativeElement.querySelectorAll('.material-icons')].map((el) =>
        (el as HTMLElement).textContent?.trim()
      );

      expect(icons).not.toContain('remove');
      expect(icons).not.toContain('rotate_right');
      expect(icons).not.toContain('fullscreen');
      expect(icons).toContain('close');
    });
  });

  describe('quarter-turn rotation', () => {
    function panel(): HTMLElement {
      return fixture.nativeElement.querySelector('.draggable-panel');
    }

    it('keeps the title bar clear of the turn button until this screen asks for it', () => {
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="panel-rotate-90"]')).toBeNull();
    });

    it('adds a clockwise 90 degree button once this screen asks for it', () => {
      setSeatDisplay({ panelRotationEnabled: true });
      fixture.detectChanges();

      const button = fixture.nativeElement.querySelector('[data-testid="panel-rotate-90"]') as HTMLButtonElement;
      expect(button).toBeTruthy();
      expect(button.title).toBe('時計回りに90度回転');
      expect(button.textContent?.trim()).toBe('rotate_right');
    });

    it('cycles the whole panel through the four screen directions', () => {
      fixture.detectChanges();

      for (const degrees of [90, 180, 270, 0]) {
        component.rotatePanelClockwise();
        fixture.detectChanges();
        expect(component.rotationDegrees()).toBe(degrees);
        expect(panel().style.rotate).toBe(`${degrees}deg`);
        expect(panel().dataset['panelRotation']).toBe(`${degrees}`);
      }
    });

    it('starts in the direction supplied by the opening menu', () => {
      component.setInitialRotation(180);
      fixture.detectChanges();

      expect(component.rotationDegrees()).toBe(180);
      expect(panel().style.rotate).toBe('180deg');
    });

    it('swaps the fullscreen box dimensions while the panel is sideways', () => {
      fixture.detectChanges();
      component.rotatePanelClockwise();
      component.toggleFullScreen();
      fixture.detectChanges();

      expect(component.isFullScreen()).toBe(true);
      expect(panel().style.width).toBe(`${window.innerHeight}px`);
      expect(panel().style.height).toBe(`${window.innerWidth}px`);
      expect(panel().style.maxWidth).toBe('none');
      expect(panel().style.maxHeight).toBe('none');
    });
  });

  it('makes the panel ignore the pointer while anything is being dragged', () => {
    const pointerDeviceService = TestBed.inject(PointerDeviceService);
    pointerDeviceService.isDragging = true;

    fixture.detectChanges();

    const panel = fixture.nativeElement.querySelector('.draggable-panel');
    expect(panel.classList.contains('pointer-events-none')).toBe(true);
  });

  it('gives the panel the pointer back when the drag ends', async () => {
    const pointerDeviceService = TestBed.inject(PointerDeviceService);

    fixture.detectChanges();
    pointerDeviceService.isDragging = true;
    await fixture.whenStable();

    let panel = fixture.nativeElement.querySelector('.draggable-panel');
    expect(panel.classList.contains('pointer-events-none')).toBe(true);

    pointerDeviceService.isDragging = false;
    await fixture.whenStable();

    panel = fixture.nativeElement.querySelector('.draggable-panel');
    expect(panel.classList.contains('pointer-events-none')).toBe(false);
  });

  describe('fullscreen z-index', () => {
    it('leaves the panel below 201 normally', () => {
      fixture.detectChanges();

      const panel = fixture.nativeElement.querySelector('.draggable-panel') as HTMLElement;
      expect(panel.style.zIndex).not.toBe('201');
    });

    it('raises the panel to 201 in fullscreen', () => {
      fixture.detectChanges();
      component.toggleFullScreen();
      fixture.detectChanges();

      const panel = fixture.nativeElement.querySelector('.draggable-panel') as HTMLElement;
      expect(panel.style.zIndex).toBe('201');
    });

    it('drops the panel back below 201 when fullscreen ends', () => {
      fixture.detectChanges();
      component.toggleFullScreen();
      fixture.detectChanges();
      component.toggleFullScreen();
      fixture.detectChanges();

      const panel = fixture.nativeElement.querySelector('.draggable-panel') as HTMLElement;
      expect(panel.style.zIndex).not.toBe('201');
    });

    describe('for a panel opened on a layer of its own', () => {
      const zOf = () => (fixture.nativeElement.querySelector('.draggable-panel') as HTMLElement).style.zIndex;

      it('keeps one on a layer over 201 there while it fills the screen, and after', () => {
        component.panelService.layer = Z_PANEL_OVER_MODAL;
        fixture.detectChanges();

        component.toggleFullScreen();
        fixture.detectChanges();
        expect(zOf()).toBe(`${Z_PANEL_OVER_MODAL}`);
        component.toggleFullScreen();
        fixture.detectChanges();

        expect(zOf()).toBe(`${Z_PANEL_OVER_MODAL}`);
      });

      it('keeps one on a layer over 201 there on a narrow screen', () => {
        component.panelService.layer = hotbarPanelLayer(true);
        const viewport = TestBed.inject(ViewportService);
        (viewport as unknown as { _isCompact: { set(value: boolean): void } })._isCompact.set(true);
        fixture.detectChanges();

        expect(zOf()).toBe(`${hotbarPanelLayer(true)}`);
      });

      it('raises one on a layer under 201 to it while it fills the screen, and lets it back to its layer after', () => {
        component.panelService.layer = hotbarPanelLayer(false);
        fixture.detectChanges();

        component.toggleFullScreen();
        fixture.detectChanges();
        expect(zOf()).toBe(`${Z_FILLED_PANEL}`);
        component.toggleFullScreen();
        fixture.detectChanges();

        expect(zOf()).toBe(`${hotbarPanelLayer(false)}`);
      });
    });
  });

  describe('the title in the bar', () => {
    it('follows a title written after the panel was opened', async () => {
      const host = TestBed.createComponent(PanelTitleTestHostComponent);
      host.detectChanges();
      const layer = host.componentInstance.layer();
      const frame = layer.createComponent(UIPanelComponent, { index: layer.length, injector: layer.injector });
      host.detectChanges();

      frame.injector.get(PanelService).title = 'Written later';
      host.detectChanges();

      expect(host.nativeElement.textContent).toContain('Written later');
      host.destroy();
    });
  });

  describe('a panel whose content names a least size', () => {
    function panel(): HTMLElement {
      return fixture.nativeElement.querySelector('.draggable-panel');
    }

    async function draw(): Promise<void> {
      fixture.detectChanges();
      await fixture.whenStable();
    }

    it('leaves a panel that needs no least size as the reader sized it', async () => {
      await draw();
      panel().style.width = '100px';

      window.dispatchEvent(new Event('resize'));

      expect(panel().style.width).toBe('100px');
    });

    it('grows to the least size as it is drawn', async () => {
      component.panelService.leastSize = () => ({ width: 320, height: 180 });

      await draw();

      expect(panel().style.width).toBe('320px');
      expect(panel().style.height).toBe('180px');
    });

    it('is kept at the least size as the window is resized', async () => {
      component.panelService.leastSize = () => ({ width: 320, height: 180 });
      await draw();
      panel().style.width = '100px';

      window.dispatchEvent(new Event('resize'));

      expect(panel().style.width).toBe('320px');
    });

    it('stops watching once the frame goes', async () => {
      component.panelService.leastSize = () => ({ width: 320, height: 180 });
      await draw();
      const element = panel();

      fixture.destroy();
      element.style.width = '100px';
      window.dispatchEvent(new Event('resize'));

      expect(element.style.width).toBe('100px');
    });
  });
});
