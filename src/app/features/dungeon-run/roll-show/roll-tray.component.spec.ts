import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ROLL_ASPECT, type RollOnShow } from '@axe/application/adventure/roll-show.service';
import { DiceRenderService } from '@axe/application/dice/dice-render.service';
import { type DiceThrow, DiceThrowService } from '@axe/application/dice/dice-throw.service';
import type { ShownDie } from '@axe/core/event/rolls-shown';
import { closeTrayFor } from '@axe/domain/dice/dice-3d/tray-size';
import { RollTrayComponent } from '@axe/features/dungeon-run/roll-show/roll-tray.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('RollTrayComponent', () => {
  let fixture: ComponentFixture<RollTrayComponent>;
  const throws = signal<ReadonlyMap<string, DiceThrow>>(new Map());
  let register: ReturnType<typeof vi.fn>;
  let resize: ReturnType<typeof vi.fn>;
  let release: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    throws.set(new Map());
    resize = vi.fn();
    release = vi.fn();
    register = vi.fn(() => ({ resize, release }));
    TestBed.configureTestingModule({
      imports: [RollTrayComponent],
      providers: [
        ...TEST_PROVIDERS,
        { provide: DiceThrowService, useValue: { throws } },
        { provide: DiceRenderService, useValue: { register } },
      ],
    });
  });

  afterEach(() => fixture.destroy());

  function rollOf(...dice: ShownDie[]): RollOnShow {
    const told = { who: '', at: '', isFoe: false, dice, plus: 0, total: 1, of: '' };
    const who = { image: '', initial: 'a', name: 'a', isFoe: false };
    return { key: 'k', tray: closeTrayFor(dice.length), told, who, at: null };
  }

  function shown(roll: RollOnShow): void {
    fixture = TestBed.createComponent(RollTrayComponent);
    fixture.componentRef.setInput('roll', roll);
    fixture.componentRef.setInput('drawn', 100);
    fixture.componentRef.setInput('height', 50);
    fixture.componentRef.setInput('room', 70);
    fixture.detectChanges();
  }

  /** Has the dice come to lie at these places, `[x, y]` each, from where they were first seen. */
  function lie(phase: DiceThrow['phase'], ...places: readonly [number, number][]): void {
    const frames = [places.map(() => [9, 9, 9, 0, 0, 0, 1]), places.map(([x, y]) => [x, y, 0.5, 0, 0, 0, 1])];
    const result = { frameCount: 2, landed: places.map(() => 0), frames: Float32Array.from(frames.flat(2)) };
    throws.set(new Map([['k', { phase, result } as unknown as DiceThrow]]));
    fixture.detectChanges();
  }

  const host = () => fixture.nativeElement as HTMLElement;
  const canvas = () => host().querySelector('canvas')!;
  const placeOf = ({ style }: HTMLElement) => [parseFloat(style.left), parseFloat(style.top)];
  const idle = () => [...host().querySelectorAll<HTMLElement>('[data-testid="roll-tray-idle"]')];

  it('has the dice drawn in a picture larger than their room, and lets go of it as it leaves', () => {
    shown(rollOf({ sides: 20, face: 7 }));
    expect(register).toHaveBeenCalledWith(canvas(), 'k');
    expect(resize).toHaveBeenCalledWith(100 * ROLL_ASPECT, 100);
    expect([canvas().style.width, canvas().style.height]).toEqual([`${100 * ROLL_ASPECT}px`, '100px']);
    expect([host().style.width, host().style.height]).toEqual(['70px', '50px']);
    fixture.destroy();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('lays the picture so that they come to rest in the middle of their room, wherever that is in it', () => {
    shown(rollOf({ sides: 20, face: 7 }));
    const [left, top] = placeOf(canvas());
    expect([left, top]).toEqual([35 - 50 * ROLL_ASPECT, -25]);

    lie('rolling', [0, 0]);
    const middle = placeOf(canvas());
    lie('rolling', [1, 0]);
    const aside = placeOf(canvas());
    expect(aside[0]).toBeLessThan(middle[0] - 5);
    expect(aside[1]).toBeCloseTo(middle[1], 3);
    expect(host().style.width).toBe('70px');
  });

  it('makes room for dice that come to lie far apart', () => {
    shown(rollOf({ sides: 6, face: 1 }, { sides: 6, face: 2 }));
    lie('rolling', [-0.2, 0], [0.2, 0]);
    const close = parseFloat(host().style.width);
    lie('rolling', [-2.4, 0], [2.4, 0]);
    expect(parseFloat(host().style.width)).toBeGreaterThan(close + 30);
  });

  it('shades the one of two that does not count, where it lies, once both have come to rest', () => {
    shown(rollOf({ sides: 20, face: 7, as: 'idle' }, { sides: 20, face: 15 }));
    lie('rolling', [-1.3, 0], [1.3, 0]);
    expect(idle()).toEqual([]);
    lie('settled', [-1.3, 0], [1.3, 0]);
    expect(idle()).toHaveLength(1);
    const [x, y] = placeOf(idle()[0]);
    const across = parseFloat(host().style.width);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(across / 2);
    expect(y).toBeCloseTo(25, 3);
  });
});
