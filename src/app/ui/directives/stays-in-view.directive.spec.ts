import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { StaysInViewDirective } from '@axe/ui/directives/stays-in-view.directive';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div data-testid="ui-panel" [style.rotate]="turned()">
      <div data-button style="position: relative">
        @if (isOut()) {
          <div data-menu appStaysInView="start"></div>
        }
      </div>
      <details style="position: relative">
        <div data-folded appStaysInView></div>
      </details>
    </div>
  `,
  imports: [StaysInViewDirective],
})
class HostComponent {
  readonly isOut = signal(true);
  readonly turned = signal('0deg');
}

/** A menu 140 wide and 90 high, hanging off a button 30 high. */
describe('StaysInViewDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let buttonTop: number;
  const lifted = new Set<Element>();
  const at = (selector: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector)!;
  const placeOf = ({ style }: HTMLElement) => [style.position, style.left, style.top];

  beforeEach(() => {
    lifted.clear();
    buttonTop = 100;
    vi.stubGlobal('innerWidth', 1280);
    vi.stubGlobal('innerHeight', 700);
    Object.assign(HTMLElement.prototype, {
      showPopover(this: HTMLElement) {
        lifted.add(this);
      },
      hidePopover(this: HTMLElement) {
        lifted.delete(this);
      },
    });
    const matches = HTMLElement.prototype.matches;
    vi.spyOn(HTMLElement.prototype, 'matches').mockImplementation(function (this: HTMLElement, selector) {
      return selector === ':popover-open' ? lifted.has(this) : matches.call(this, selector);
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const isMenu = this.hasAttribute('appStaysInView');
      const [left, top, width, height] = isMenu ? [0, 0, 140, 90] : [500, buttonTop, 30, 30];
      return { left, top, width, height, right: left + width, bottom: top + height } as DOMRect;
    });
    fixture = TestBed.createComponent(HostComponent);
  });
  afterEach(() => {
    fixture.destroy();
    Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
    Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is lifted over the page under what it hangs off, or over it where there is no room below', () => {
    fixture.detectChanges();
    expect(lifted.has(at('[data-menu]'))).toBe(true);
    expect(placeOf(at('[data-menu]'))).toEqual(['fixed', '500px', '136px']);

    buttonTop = 640;
    window.dispatchEvent(new Event('resize'));
    expect(placeOf(at('[data-menu]'))).toEqual(['fixed', '500px', '544px']);
  });

  it('goes with what it hangs off as that is scrolled or carried', () => {
    fixture.detectChanges();
    buttonTop = 60;
    at('[data-testid="ui-panel"]').dispatchEvent(new Event('scroll'));
    expect(at('[data-menu]').style.top).toBe('96px');
    buttonTop = 80;
    document.dispatchEvent(new PointerEvent('pointermove', { buttons: 0 }));
    expect(at('[data-menu]').style.top).toBe('96px');
    document.dispatchEvent(new PointerEvent('pointermove', { buttons: 1 }));
    expect(at('[data-menu]').style.top).toBe('116px');
  });

  it('is out only as long as the details about it are open, lined up with their right edge', () => {
    fixture.detectChanges();
    const [details, menu] = [at('details') as HTMLDetailsElement, at('[data-folded]')];
    expect(lifted.has(menu)).toBe(false);
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    expect(lifted.has(menu)).toBe(true);
    expect(menu.style.left).toBe('390px');
    details.open = false;
    details.dispatchEvent(new Event('toggle'));
    expect(lifted.has(menu)).toBe(false);
    expect(placeOf(menu)).toEqual(['', '', '']);
  });

  it('stands where its classes put it in a panel turned to another side of the table', () => {
    fixture.componentInstance.turned.set('180deg');
    fixture.detectChanges();
    expect(lifted.size).toBe(0);
    expect(placeOf(at('[data-menu]'))).toEqual(['', '', '']);
  });

  it('listens to nothing once it is gone', () => {
    fixture.detectChanges();
    const menu = at('[data-menu]');
    const before = menu.style.top;
    fixture.componentInstance.isOut.set(false);
    fixture.detectChanges();
    buttonTop = 10;
    window.dispatchEvent(new Event('resize'));
    expect(menu.style.top).toBe(before);
  });
});
