import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { DockedToolHeadComponent } from '@axe/ui/components/docked-tool-head/docked-tool-head.component';

describe('DockedToolHeadComponent', () => {
  let fixture: ComponentFixture<DockedToolHeadComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [DockedToolHeadComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(DockedToolHeadComponent);
    fixture.componentRef.setInput('icon', 'schedule');
    fixture.componentRef.setInput('label', 'app.fab.clock');
    fixture.detectChanges();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  function host(): HTMLElement {
    return fixture.nativeElement;
  }

  function button(testId: 'docked-tool-fold' | 'docked-tool-menu'): HTMLButtonElement {
    return host().querySelector(`[data-testid="${testId}"]`)!;
  }

  it('names the tool beside its mark, and its buttons for it', () => {
    expect(host().querySelector('[data-testid="docked-tool-head-name"]')!.textContent).toBe('時計');
    expect(host().querySelector('.material-icons')!.textContent).toBe('schedule');
    expect(button('docked-tool-fold').getAttribute('aria-label')).toBe('時計を畳む');
    expect(button('docked-tool-fold').getAttribute('aria-expanded')).toBe('true');
    expect(button('docked-tool-menu').getAttribute('aria-label')).toBe('時計のメニュー');
    expect(button('docked-tool-menu').getAttribute('aria-haspopup')).toBe('menu');
  });

  it('offers to unfold the tool while it is folded', () => {
    fixture.componentRef.setInput('folded', true);
    fixture.detectChanges();

    expect(button('docked-tool-fold').getAttribute('aria-label')).toBe('時計を広げる');
    expect(button('docked-tool-fold').getAttribute('aria-expanded')).toBe('false');
    expect(button('docked-tool-fold').textContent).toContain('expand_more');
  });

  it('asks for the fold as its button is pressed', () => {
    let asked = 0;
    fixture.componentInstance.fold.subscribe(() => asked++);

    button('docked-tool-fold').click();

    expect(asked).toBe(1);
  });

  it('hangs what opens from its menu button at the foot of that button, pressed by a pointer or a key', () => {
    const points: { x: number; y: number }[] = [];
    fixture.componentInstance.menu.subscribe((point) => points.push(point));
    vi.spyOn(button('docked-tool-menu'), 'getBoundingClientRect').mockReturnValue(new DOMRect(1400, 12, 22, 22));

    button('docked-tool-menu').click();

    expect(points).toEqual([{ x: 1400, y: 34 }]);
  });

  it('stands over the tool in a column, with a line above it unless it is the first, and at its left in a band', () => {
    expect(host().classList).toContain('h-[30px]');
    expect(host().className).not.toContain('before:');

    fixture.componentRef.setInput('first', false);
    fixture.detectChanges();

    expect(host().className).toContain('before:h-px');

    fixture.componentRef.setInput('across', true);
    fixture.detectChanges();

    expect(host().classList).toContain('w-[124px]');
    expect(host().className).toContain('before:w-px');
  });
});
