import { readFileSync } from 'node:fs';

import { ChangeDetectionStrategy, Component, signal, type Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { WidgetLayoutService } from '@axe/application/ui/widget-layout.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { DOCK_ISLAND_GAP_PX } from '@axe/domain/ui/panel-dock';
import { dockStandIns } from '@axe/testing/docked-stand-ins';

/** How far in from a docked column the table begins: the gaps either side of its island. */
const GAPS = 2 * DOCK_ISLAND_GAP_PX;
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { TableBoundDirective } from '@axe/ui/directives/table-bound.directive';
import { ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';
import { PUT_BY_HAND_ATTRIBUTE } from '@axe/ui/tool-spread-marks';

@Component({
  imports: [DraggableDirective, TableBoundDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="fixed top-0 left-0" appDraggable appTableBound [tableBound.pulls]="pulls()"></div>`,
})
class HostComponent {
  readonly pulls = signal(true);
}

describe('TableBoundDirective', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(() => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    TestBed.configureTestingModule({ imports: [HostComponent] });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  async function render(pulls = true): Promise<void> {
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.pulls.set(pulls);
    fixture.detectChanges();
    await fixture.whenStable();
    box().style.left = '100px';
    box().style.top = '40px';
  }

  async function dock(left: number): Promise<void> {
    dockStandIns({ left });
    TestBed.tick();
    await fixture.whenStable();
  }

  function box(): HTMLElement {
    return fixture.nativeElement.querySelector('div');
  }

  function draggable(): DraggableDirective {
    return fixture.debugElement.query(By.directive(DraggableDirective)).injector.get(DraggableDirective);
  }

  it('draws the thing in from panels docked over it, and back where it stood once they are gone', async () => {
    await render();

    await dock(300);
    expect(box().style.left).toBe(`${300 + GAPS + 8}px`);

    await dock(360);
    expect(box().style.left).toBe(`${360 + GAPS + 8}px`);

    await dock(0);
    expect(box().style.left).toBe('100px');
    expect(box().style.top).toBe('40px');
  });

  it('marks the thing as standing where a hand put it once a hand has moved it, and only while it is not drawn in from there', async () => {
    await render();
    await dock(0);
    expect(box().hasAttribute(PUT_BY_HAND_ATTRIBUTE)).toBe(false);

    draggable().onstart.emit(new MouseEvent('mousedown'));
    box().style.left = '150px';
    draggable().onend.emit(new MouseEvent('mouseup'));
    await Promise.resolve();
    expect(box().hasAttribute(PUT_BY_HAND_ATTRIBUTE)).toBe(true);

    await dock(300);
    expect(box().hasAttribute(PUT_BY_HAND_ATTRIBUTE)).toBe(false);

    await dock(0);
    expect(box().hasAttribute(PUT_BY_HAND_ATTRIBUTE)).toBe(true);
  });

  it('leaves the thing where it was moved to while they were docked', async () => {
    await render();
    await dock(300);
    box().style.left = '500px';

    await dock(0);

    expect(box().style.left).toBe('500px');
  });

  it('moves nothing while nothing is docked', async () => {
    await render();
    await dock(0);

    expect(box().style.left).toBe('100px');
  });

  it('pulls nothing unless asked to, but still stops the thing at their edge as it is dragged', async () => {
    await render(false);
    await dock(300);
    expect(box().style.left).toBe('100px');

    draggable().onmove.emit(new MouseEvent('mousemove'));

    expect(box().style.left).toBe(`${300 + GAPS}px`);
  });

  it('lets the thing be dragged anywhere while nothing is docked', async () => {
    await render(false);

    draggable().onmove.emit(new MouseEvent('mousemove'));

    expect(box().style.left).toBe('100px');
  });
});

@Component({
  imports: [DraggableDirective, TableBoundDirective, ToolDockDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="fixed top-0 left-0" appDraggable appTableBound appToolDock="probe"></div>`,
})
class NamedHostComponent {}

describe('TableBoundDirective on a tool docked by a name', () => {
  let fixture: ComponentFixture<NamedHostComponent>;

  beforeEach(async () => {
    localStorage.removeItem(STORAGE_KEYS.widgetLayout);
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    TestBed.configureTestingModule({
      imports: [NamedHostComponent],
      providers: [
        { provide: TRANSLATE_FN, useValue: (key: string) => key },
        { provide: ViewportService, useValue: { isCompact: signal(false) } },
        { provide: OverlayModeService, useValue: { active: signal(false) } },
      ],
    });
    fixture = TestBed.createComponent(NamedHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    box().style.left = '100px';
    box().style.top = '40px';
  });

  afterEach(() => {
    localStorage.removeItem(STORAGE_KEYS.widgetLayout);
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  function box(): HTMLElement {
    return fixture.nativeElement.querySelector('div');
  }

  function directive<T>(type: Type<T>): T {
    return fixture.debugElement.query(By.directive(type)).injector.get(type);
  }

  async function carry(to: { left: number; top: number } | null, given: 'up' | 'down' = 'down'): Promise<void> {
    directive(DraggableDirective).onstart.emit(new MouseEvent('mousedown'));
    if (to) {
      box().style.left = `${to.left}px`;
      box().style.top = `${to.top}px`;
    }
    if (given === 'down') directive(DraggableDirective).onend.emit(new MouseEvent('mouseup'));
    else directive(DraggableDirective).oncancel.emit();
    await Promise.resolve();
  }

  function kept(): unknown {
    return TestBed.inject(WidgetLayoutService).spotOf('probe');
  }

  it('writes down where a hand moved it to under that name, let go of or given up, for it to open there', async () => {
    await carry({ left: 320, top: 200 });

    expect(kept()).toEqual({ left: 320, top: 200 });
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.widgetLayout)!)).toEqual({ probe: { left: 320, top: 200 } });

    await carry({ left: 400, top: 220 }, 'up');

    expect(kept()).toEqual({ left: 400, top: 220 });
  });

  it('writes nothing of a press that moved it nowhere, nor of one that docks it', async () => {
    await carry(null);

    expect(kept()).toBeNull();

    vi.spyOn(directive(ToolDockDirective), 'standsDocked').mockReturnValue(true);
    await carry({ left: 0, top: 300 });

    expect(kept()).toBeNull();
  });
});

describe('how wide the stylesheet draws a tool at most', () => {
  /** The blocks the stylesheet lays in the components layer, each whole. */
  function componentsLayer(sheet: string): string[] {
    const blocks: string[] = [];
    for (const start of sheet.matchAll(/@layer components \{/g)) {
      let depth = 1;
      let at = start.index + start[0].length;
      while (depth > 0 && at < sheet.length) {
        if (sheet[at] === '{') depth++;
        else if (sheet[at] === '}') depth--;
        at++;
      }
      blocks.push(sheet.slice(start.index, at));
    }
    return blocks;
  }

  it('gives way to the tool’s own max-width, floating over the table and docked in a band', () => {
    const sheet = readFileSync('src/styles/base.css', 'utf8');
    const layered = componentsLayer(sheet);
    const outside = layered.reduce((rest, block) => rest.replace(block, ''), sheet);
    const rules = [
      /\[data-table-fit\]:not\(\[data-docked-tool\]\) \{\s*max-width/,
      /\[data-docked-tool='bottom'\] \{\s*max-width/,
    ];

    for (const rule of rules) {
      expect(layered.join('\n')).toMatch(rule);
      expect(outside).not.toMatch(rule);
    }
  });
});
