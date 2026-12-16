import { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { PanelOption, PanelService } from '@axe/application/ui/panel.service';
import { PieceContextMenuService } from '@axe/application/ui/piece-context-menu.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { LightSettingsComponent } from '@axe/features/light-settings/light-settings.component';
import { LightSourceComponent } from '@axe/features/tabletop/light-source/light-source.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { FileSelecterComponent } from '@axe/ui/components/file-selecter/file-selecter.component';
import { HOVER_GRACE_MS } from '@axe/ui/tabletop/hover-grace';

describe('LightSourceComponent', () => {
  let component: LightSourceComponent;
  let fixture: ComponentFixture<LightSourceComponent>;
  let light: LightSource;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [LightSourceComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(LightSourceComponent);
    component = fixture.componentInstance;
    light = LightSource.create('lantern');
    fixture.componentRef.setInput('lightSource', light);
  });

  afterEach(() => {
    fixture.destroy();
    light.destroy();
    vi.restoreAllMocks();
  });

  it('keeps the cone’s handle out a moment after the pointer leaves the light, for it to reach the handle', () => {
    vi.useFakeTimers();
    const canHover = (TestBed.inject(ViewportService) as unknown as { _canHover: WritableSignal<boolean> })._canHover;
    const couldHover = canHover();
    try {
      canHover.set(true);
      light.lightAngle = 90;
      fixture.detectChanges();
      const root = fixture.nativeElement.querySelector('.group') as HTMLElement;
      const grab = fixture.nativeElement.querySelector('.rotate-grab') as HTMLElement;
      expect(grab.className).toContain('in-data-handles-out:opacity-90');

      root.dispatchEvent(new PointerEvent('pointerenter'));
      fixture.detectChanges();
      expect(root.hasAttribute('data-handles-out')).toBe(true);

      root.dispatchEvent(new PointerEvent('pointerleave'));
      fixture.detectChanges();
      expect(root.hasAttribute('data-handles-out')).toBe(true);

      vi.advanceTimersByTime(HOVER_GRACE_MS);
      fixture.detectChanges();
      expect(root.hasAttribute('data-handles-out')).toBe(false);

      canHover.set(false);
      root.dispatchEvent(new PointerEvent('pointerenter'));
      fixture.detectChanges();
      expect(root.hasAttribute('data-handles-out')).toBe(false);
    } finally {
      canHover.set(couldHover);
      vi.useRealTimers();
    }
  });

  it('fetches the picture selector and wears the picture chosen from the room’s', async () => {
    const open = vi.spyOn(fixture.debugElement.injector.get(ModalService), 'open').mockResolvedValue('chosen-picture');

    (component as unknown as { applySkin(light: LightSource, skin: 'library'): void }).applySkin(light, 'library');

    await vi.waitFor(() =>
      expect(light.imageDataElement?.getFirstElementByName('imageIdentifier')?.value).toBe('chosen-picture')
    );
    expect(open.mock.calls[0][0]).toBe(FileSelecterComponent);
    expect(open.mock.calls[0][1]).toEqual({ isAllowedEmpty: true });
  });

  it('opens its settings about this light with every setting shown', async () => {
    const openLazy = vi.spyOn(fixture.debugElement.injector.get(PanelService), 'openLazy').mockImplementation(() => {});

    (component as unknown as { openSettings(light: LightSource): void }).openSettings(light);

    const [factory, option, setup] = openLazy.mock.calls[0] as [
      () => Promise<unknown>,
      PanelOption,
      (instance: LightSettingsComponent) => void,
    ];
    expect(await factory()).toBe(LightSettingsComponent);
    const settings = {} as LightSettingsComponent;
    setup(settings);
    expect(settings.target).toBe(light);
    expect(settings.advanced).toBe(true);
    expect(option.about).toBe(light);
  });

  describe('context menu display', () => {
    function openMenu(mode2d: boolean, menuStyle: 'four-way' | 'radial' | 'standard'): void {
      const table = TestBed.inject(TabletopService).currentTable;
      table.mode2d = mode2d;
      table.tabletopMenuStyle = menuStyle;
      table.radialMenuRotationSpeed = 9;
      fixture.detectChanges();
      vi.spyOn(TestBed.inject(PieceContextMenuService), 'openForSelection').mockReturnValue(false);
      TestBed.inject(PointerDeviceService).primeForContextMenu(240, 180);

      component.onContextMenu(new Event('contextmenu', { cancelable: true }));
    }

    it.each(['four-way', 'radial'] as const)('opens the four-way menu when the style is %s', (style) => {
      const menus = TestBed.inject(ContextMenuService);
      const openRadial = vi.spyOn(menus, 'openRadial').mockImplementation(() => undefined);
      const openOrdinary = vi.spyOn(menus, 'open').mockImplementation(() => undefined);
      openMenu(true, style);

      expect(openRadial).toHaveBeenCalledWith(
        expect.objectContaining({ x: 240, y: 180 }),
        expect.any(Array),
        expect.any(Array),
        'lantern',
        style === 'radial',
        9,
        1
      );
      expect(openRadial.mock.calls[0]?.[2].map((group) => group.name)).toEqual([
        '光源・見た目',
        '位置・追従',
        'オブジェクト操作',
      ]);
      expect(openOrdinary).not.toHaveBeenCalled();
    });

    it('keeps the ordinary menu outside 2D mode', () => {
      const menus = TestBed.inject(ContextMenuService);
      const openRadial = vi.spyOn(menus, 'openRadial').mockImplementation(() => undefined);
      const openOrdinary = vi.spyOn(menus, 'open').mockImplementation(() => undefined);
      openMenu(false, 'radial');

      expect(openOrdinary).toHaveBeenCalledWith(
        expect.objectContaining({ x: 240, y: 180 }),
        expect.any(Array),
        'lantern'
      );
      expect(openRadial).not.toHaveBeenCalled();
    });
  });
});
