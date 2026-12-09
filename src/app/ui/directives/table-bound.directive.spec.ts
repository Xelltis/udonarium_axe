import { readFileSync } from 'node:fs';

import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { DOCK_ISLAND_GAP_PX } from '@axe/domain/ui/panel-dock';
import { dockStandIns } from '@axe/testing/docked-stand-ins';

/** How far in from a docked column the table begins: the gaps either side of its island. */
const GAPS = 2 * DOCK_ISLAND_GAP_PX;
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { TableBoundDirective } from '@axe/ui/directives/table-bound.directive';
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

  it('marks the thing as standing where it was put only while it is not drawn in from there', async () => {
    await render();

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
