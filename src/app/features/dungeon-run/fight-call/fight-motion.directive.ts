import { afterNextRender, Directive, ElementRef, inject, input } from '@angular/core';
import { MotionService } from '@axe/application/ui/motion.service';
import {
  FIGHT_MOTIONS,
  type FightMotion,
  type FightMotionName,
} from '@axe/features/dungeon-run/fight-call/fight-call-motion';

/**
 * Moves its element as one part of the start of a fight does, once, from the moment it is there. Where
 * motion is stopped the element stays as its classes leave it.
 */
@Directive({ selector: '[fightMotion]' })
export class FightMotionDirective {
  readonly fightMotion = input.required<FightMotionName>();

  /** How much later than the rest of its part it goes, in ms. */
  readonly fightMotionDelay = input(0);

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const motion = inject(MotionService);
    afterNextRender(() => {
      if (!motion.enabled() || typeof element.animate !== 'function') return;
      const { frames, duration, delay, easing }: FightMotion = FIGHT_MOTIONS[this.fightMotion()];
      element.animate(frames, {
        duration,
        delay: delay + this.fightMotionDelay(),
        easing,
        fill: 'both',
      });
    });
  }
}
