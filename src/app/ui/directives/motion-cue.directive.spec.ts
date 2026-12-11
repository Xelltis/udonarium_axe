import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MotionCueDirective } from '@axe/ui/directives/motion-cue.directive';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MotionCueDirective],
  template: `<div
    data-testid="moving"
    [appMotionCue]="motion()"
    [appMotionCueKey]="cue()"
    [appMotionCueFor]="runMs()"
  ></div>`,
})
class MovingHost {
  readonly motion = signal('animate-vn-hop');
  readonly cue = signal<string | number | null>(1);
  readonly runMs = signal<number | null>(null);
}

/** Two motions of 400 ms a round: one that goes round, one that goes once. */
const MOTIONS = `
  .test-round { animation-duration: 400ms; animation-iteration-count: infinite; }
  .test-once { animation-duration: 400ms; animation-iteration-count: 1; }
`;

describe('MotionCueDirective', () => {
  let sheet: HTMLStyleElement;

  beforeEach(() => {
    sheet = document.createElement('style');
    sheet.textContent = MOTIONS;
    document.head.appendChild(sheet);
  });

  afterEach(() => sheet.remove());

  function make(set: (host: MovingHost) => void = () => undefined) {
    TestBed.configureTestingModule({ imports: [MovingHost] });
    const fixture = TestBed.createComponent(MovingHost);
    set(fixture.componentInstance);
    fixture.detectChanges();
    const element = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-testid="moving"]')!;
    return { fixture, host: fixture.componentInstance, element };
  }

  it('moves with the classes it is given, and takes them off as they change', () => {
    const { fixture, host, element } = make((host) => host.motion.set('animate-vn-sway origin-bottom'));
    expect([...element.classList]).toEqual(['animate-vn-sway', 'origin-bottom']);

    host.motion.set('animate-vn-nod');
    fixture.detectChanges();
    expect([...element.classList]).toEqual(['animate-vn-nod']);

    host.motion.set('');
    fixture.detectChanges();
    expect([...element.classList]).toEqual([]);
  });

  it('starts the same motion again for a new cue, and leaves it running for the same one', () => {
    const { fixture, host, element } = make();
    const removed = vi.spyOn(element.classList, 'remove');

    fixture.detectChanges();
    expect(removed).not.toHaveBeenCalled();

    host.cue.set(2);
    fixture.detectChanges();
    expect(removed).toHaveBeenCalledWith('animate-vn-hop');
    expect([...element.classList]).toEqual(['animate-vn-hop']);
  });

  it('runs a motion that goes round as many whole rounds as fit in the time given, one at least', () => {
    const { fixture, host, element } = make((host) => {
      host.motion.set('test-round');
      host.runMs.set(1_000);
    });
    expect(element.style.getPropertyValue('animation-iteration-count')).toBe('2');

    host.runMs.set(100);
    host.cue.set(2);
    fixture.detectChanges();
    expect(element.style.getPropertyValue('animation-iteration-count')).toBe('1');
  });

  it('leaves a motion that goes once as it is, whatever time it is given', () => {
    const { element } = make((host) => {
      host.motion.set('test-once');
      host.runMs.set(10_000);
    });
    expect(element.style.getPropertyValue('animation-iteration-count')).toBe('');
    expect(getComputedStyle(element).animationIterationCount).toBe('1');
  });

  it('goes round for as long as the classes stay where it is given no time', () => {
    const { element } = make((host) => host.motion.set('test-round'));
    expect(element.style.getPropertyValue('animation-iteration-count')).toBe('');
    expect(getComputedStyle(element).animationIterationCount).toBe('infinite');
  });
});
