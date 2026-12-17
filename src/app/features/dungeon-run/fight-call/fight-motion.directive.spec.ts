import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MotionService } from '@axe/application/ui/motion.service';
import { FIGHT_MOTIONS } from '@axe/features/dungeon-run/fight-call/fight-call-motion';
import { FightMotionDirective } from '@axe/features/dungeon-run/fight-call/fight-motion.directive';

@Component({ template: `<i fightMotion="shard" [fightMotionDelay]="40"></i>`, imports: [FightMotionDirective] })
class MovingComponent {}

describe('FightMotionDirective', () => {
  const animate = vi.fn();
  const before = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');

  beforeEach(() => {
    animate.mockClear();
    Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: animate });
  });

  afterEach(() => {
    if (before) Object.defineProperty(HTMLElement.prototype, 'animate', before);
    else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  });

  it('moves its element once as its part does, as much later as it is asked to', () => {
    const fixture = TestBed.createComponent(MovingComponent);
    fixture.detectChanges();
    fixture.detectChanges();
    const { frames, duration, delay, easing } = FIGHT_MOTIONS.shard;
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate).toHaveBeenCalledWith(frames, { duration, delay: delay + 40, easing, fill: 'both' });
  });

  it('leaves it where it is with motion stopped', () => {
    TestBed.overrideProvider(MotionService, { useValue: { enabled: signal(false) } });
    TestBed.createComponent(MovingComponent).detectChanges();
    expect(animate).not.toHaveBeenCalled();
  });
});
