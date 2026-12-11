import { Directive, effect, ElementRef, inject, input } from '@angular/core';

/**
 * Moves an element with the classes of a motion, from the start again each time the cue it is given
 * changes, though the classes stay the same: the same hop for a second line said by the same speaker
 * hops again.
 *
 * Given how long the motion may run, a motion that goes round runs as many whole rounds as fit in
 * that time, read from the duration its classes give it, and comes to rest where a round ends rather
 * than stopping where it happens to be; at least one. With no time given it goes round for as long as
 * the classes stay.
 */
@Directive({ selector: '[appMotionCue]' })
export class MotionCueDirective {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** The classes of the motion; empty for none. */
  readonly motion = input('', { alias: 'appMotionCue' });
  /** What the motion is made for, as the line it comes up with: a new cue starts it again. */
  readonly cue = input<string | number | null>(null, { alias: 'appMotionCueKey' });
  /** How long the motion may run, in ms, or null for as long as the classes stay. */
  readonly runMs = input<number | null>(null, { alias: 'appMotionCueFor' });

  private applied: readonly string[] = [];
  private appliedCue: string | number | null = null;

  constructor() {
    effect(() => this.play(this.motion(), this.cue(), this.runMs()));
  }

  private play(motion: string, cue: string | number | null, runMs: number | null): void {
    const classes = motion.split(/\s+/).filter((name) => name.length > 0);
    const same =
      cue === this.appliedCue &&
      classes.length === this.applied.length &&
      classes.every((name, index) => name === this.applied[index]);
    if (same) return;
    const list = this.element.classList;
    for (const name of this.applied) list.remove(name);
    this.element.style.removeProperty('animation-iteration-count');
    this.applied = classes;
    this.appliedCue = cue;
    if (classes.length < 1) return;
    void this.element.offsetWidth;
    list.add(...classes);
    if (runMs != null) this.fitRounds(runMs);
  }

  /** Runs as many whole rounds of the motion as fit in the time it is given, and one at least. */
  private fitRounds(runMs: number): void {
    const style = this.element.ownerDocument.defaultView?.getComputedStyle(this.element);
    const roundMs = durationMs(style?.animationDuration ?? '');
    if (roundMs <= 0) return;
    const rounds = Math.max(1, Math.floor(runMs / roundMs));
    const counted = style?.animationIterationCount ?? '';
    if (counted !== 'infinite' && Number(counted) <= rounds) return;
    this.element.style.setProperty('animation-iteration-count', `${rounds}`);
  }
}

/** A CSS duration in ms, the first of a list; 0 for one it cannot read. */
function durationMs(written: string): number {
  const first = written.split(',')[0]?.trim() ?? '';
  const value = parseFloat(first);
  if (!Number.isFinite(value)) return 0;
  return first.endsWith('ms') ? value : value * 1000;
}
