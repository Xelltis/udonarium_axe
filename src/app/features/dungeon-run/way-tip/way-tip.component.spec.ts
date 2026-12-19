import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { HandSpot } from '@axe/features/dungeon-run/hand-press.service';
import { WayTipComponent } from '@axe/features/dungeon-run/way-tip/way-tip.component';

describe('WayTipComponent', () => {
  let fixture: ComponentFixture<WayTipComponent>;

  afterEach(() => fixture.destroy());

  /** Where the tip stands told at a spot, as the edges of the page it is set from, in pixels. */
  function placedAt(spot: HandSpot): Record<string, number> {
    fixture = TestBed.createComponent(WayTipComponent);
    fixture.componentRef.setInput('spot', spot);
    fixture.componentRef.setInput('title', '2マス歩く');
    fixture.componentRef.setInput('testId', 'tip');
    fixture.detectChanges();
    const { style } = fixture.nativeElement.querySelector('[data-testid="tip"]') as HTMLElement;
    const edges = { left: style.left, right: style.right, top: style.top, bottom: style.bottom };
    return Object.fromEntries(
      Object.entries(edges)
        .filter(([, value]) => value !== '')
        .map(([edge, value]) => [edge, parseFloat(value)])
    );
  }

  it('stands below and to the right of a pointer', () => {
    expect(placedAt({ x: 300, y: 200, isFinger: false, isPressed: false })).toEqual({ left: 318, top: 218 });
  });

  it('stands on the side a piece is carried towards, clear of the way it came', () => {
    const from = { x: 500, y: 400 };
    const placed = placedAt({ x: 300, y: 200, isFinger: false, isPressed: false, from });
    expect(placed).toEqual({ right: innerWidth - 282, bottom: innerHeight - 182 });
  });

  it('stands clear over a finger', () => {
    const placed = placedAt({ x: 300, y: 300, isFinger: true, isPressed: false });
    expect(placed).toEqual({ left: 300 - 116, bottom: innerHeight - 256 });
  });
});
