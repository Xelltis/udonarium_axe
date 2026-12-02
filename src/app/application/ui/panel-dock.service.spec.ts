import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import { PanelDockService, TABLE_LEFT_PROPERTY, TABLE_RIGHT_PROPERTY } from '@axe/application/ui/panel-dock.service';
import { COMPACT_VIEWPORT_QUERY, ViewportService } from '@axe/application/ui/viewport.service';
import { DOCK_SCREEN_LEAST_PX, DOCK_TABLE_LEAST_PX } from '@axe/domain/ui/panel-dock';

describe('PanelDockService', () => {
  const compact = signal(false);
  const overlay = signal(false);

  function setup(width = 1280, height = 800): PanelDockService {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(width);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(height);
    TestBed.configureTestingModule({
      providers: [
        { provide: ViewportService, useValue: { isCompact: compact } },
        { provide: OverlayModeService, useValue: { active: overlay } },
      ],
    });
    return TestBed.inject(PanelDockService);
  }

  function written(): { left: string; right: string } {
    const style = document.documentElement.style;
    return { left: style.getPropertyValue(TABLE_LEFT_PROPERTY), right: style.getPropertyValue(TABLE_RIGHT_PROPERTY) };
  }

  afterEach(() => {
    compact.set(false);
    overlay.set(false);
    TestBed.resetTestingModule();
    document.documentElement.style.removeProperty(TABLE_LEFT_PROPERTY);
    document.documentElement.style.removeProperty(TABLE_RIGHT_PROPERTY);
    vi.restoreAllMocks();
  });

  it('leaves the table the whole window, and writes nothing, while nothing is docked', () => {
    const dock = setup();
    TestBed.tick();

    expect(dock.columns()).toEqual({ left: 0, right: 0 });
    expect(dock.docked()).toBe(false);
    expect(dock.tableRange()).toEqual({ left: 0, top: 0, right: 1280, bottom: 800, width: 1280, height: 800 });
    expect(written()).toEqual({ left: '', right: '' });
  });

  it('leaves the table what the columns docked at its sides leave of the window, and writes their widths', () => {
    const dock = setup();
    dock.setColumns({ left: 300, right: 200 });
    TestBed.tick();

    expect(dock.docked()).toBe(true);
    expect(dock.tableRange()).toEqual({ left: 300, top: 0, right: 1080, bottom: 800, width: 780, height: 800 });
    expect(written()).toEqual({ left: '300px', right: '200px' });
  });

  it('takes back what it wrote once the columns are gone', () => {
    const dock = setup();
    dock.setColumns({ left: 0, right: 320 });
    TestBed.tick();
    dock.setColumns({ left: 0, right: 0 });
    TestBed.tick();

    expect(written()).toEqual({ left: '', right: '' });
    expect(dock.tableRange().width).toBe(1280);
  });

  it('fits the columns to the window as it is resized', () => {
    const dock = setup();
    dock.setColumns({ left: 400, right: 600 });
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1000);

    expect(dock.tableRange().width).toBe(DOCK_TABLE_LEAST_PX);
    window.dispatchEvent(new Event('resize'));
    TestBed.tick();
    const columns = dock.columns();
    expect(columns.left + columns.right).toBe(1000 - DOCK_TABLE_LEAST_PX);
    expect(written().left).toBe(`${columns.left}px`);
  });

  it('docks nothing on a compact screen, and docks the columns asked for again on a wider one', () => {
    const dock = setup();
    dock.setColumns({ left: 300, right: 0 });
    compact.set(true);
    TestBed.tick();

    expect(dock.allowed()).toBe(false);
    expect(dock.tableRange().left).toBe(0);
    expect(written().left).toBe('');

    compact.set(false);
    TestBed.tick();
    expect(dock.tableRange().left).toBe(300);
    expect(written().left).toBe('300px');
  });

  it('docks nothing on the screen laid over a stream', () => {
    const dock = setup();
    overlay.set(true);
    dock.setColumns({ left: 300, right: 300 });

    expect(dock.docked()).toBe(false);
    expect(dock.tableRange().width).toBe(1280);
  });

  it('docks nothing on a window narrower than docking is offered on', () => {
    const dock = setup(DOCK_SCREEN_LEAST_PX - 1);
    dock.setColumns({ left: 200, right: 200 });

    expect(dock.docked()).toBe(false);
  });

  it('takes the same narrowest screen as the one laid out for a phone', () => {
    expect(COMPACT_VIEWPORT_QUERY).toContain(`(max-width: ${DOCK_SCREEN_LEAST_PX - 1}px)`);
  });
});
