import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { PanelService } from '@axe/application/ui/panel.service';
import { PanelContentFit, type PanelContentFitHost } from '@axe/ui/components/ui-panel/panel-content-fit';

describe('PanelContentFit of a panel in a window of its own', () => {
  let view: {
    innerWidth: number;
    outerWidth: number;
    screenX: number;
    screen: { availWidth: number };
    resizeBy(by: number, down: number): void;
    moveBy(by: number, down: number): void;
  };
  let setSize: ReturnType<typeof vi.fn<(width: number, height: number) => void>>;
  let fit: PanelContentFit;

  beforeEach(() => {
    view = {
      innerWidth: 660,
      outerWidth: 676,
      screenX: 900,
      screen: { availWidth: 1920 },
      resizeBy(by) {
        this.innerWidth += by;
        this.outerWidth += by;
      },
      moveBy(by) {
        this.screenX += by;
      },
    };
    setSize = vi.fn<(width: number, height: number) => void>();
    const host = {
      panel: () => ({ windowed: signal(true) }) as unknown as PanelService,
      element: () => ({ ownerDocument: { defaultView: view } }) as unknown as HTMLElement,
      width: () => 660,
      setSize,
    } as unknown as PanelContentFitHost;
    TestBed.configureTestingModule({});
    fit = TestBed.runInInjectionContext(() => new PanelContentFit(host));
  });

  it('widens the window for its content, drawn in from the edge of the screen, and gives the width back', () => {
    fit.widenTo(1010);
    expect(view.innerWidth).toBe(1010);
    expect(view.screenX + view.outerWidth).toBe(1920);

    fit.widenTo(null);
    expect(view.innerWidth).toBe(660);
    expect(setSize).not.toHaveBeenCalled();
  });

  it('gives no width back from one its reader has resized since, or that had no room to grow so far', () => {
    fit.widenTo(1010);
    view.innerWidth = 820;
    fit.widenTo(null);
    expect(view.innerWidth).toBe(820);

    view.resizeBy = () => undefined;
    fit.widenTo(1010);
    fit.widenTo(null);
    expect(view.innerWidth).toBe(820);
  });

  it('leaves one already as wide as it is, and gives nothing back for it', () => {
    fit.widenTo(600);
    fit.widenTo(null);

    expect([view.innerWidth, view.screenX]).toEqual([660, 900]);
  });
});
