import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { AmbienceService } from '@axe/application/tabletop/ambience.service';
import { observeSize } from '@axe/core/util/observe-size';
import { CurrentCarry } from '@axe/domain/effect/ambience/current-carry';
import { underwaterLayer, underwaterWash } from '@axe/domain/effect/ambience/underwater-sight';
import type { EffectParticleLayer } from '@axe/domain/effect/particles/shared';
import { EffectCanvasComponent } from '@axe/features/effect/effect-canvas/effect-canvas.component';

/** The water an eye stands in: the colour of the light in it, how murky it is, and how it flows past the eye. */
export interface WaterRoundEye {
  readonly color: string;
  readonly density: number;
  /** In cells a second across the view to the right and toward the eye; null for still water. */
  readonly current: { readonly across: number; readonly toward: number } | null;
}

/** The water the eye stands in, laid over the whole view: its colour, and what drifts in it. */
@Component({
  selector: 'under-water-overlay',
  templateUrl: './under-water-overlay.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    // It takes no stacking order; with one it would come out in front of the panels,
    // which set none themselves, so whichever is placed later comes to the front.
    class: 'pointer-events-none absolute inset-0',
  },
  imports: [EffectCanvasComponent],
})
export class UnderWaterOverlayComponent {
  private readonly ambience = inject(AmbienceService);
  private readonly elementRef: ElementRef<HTMLElement> = inject(ElementRef);

  readonly water = input.required<WaterRoundEye>();

  /** Whether the table's scene draws what drifts in the water, as it does where the whole map is under water, which leaves its colour alone to draw. */
  readonly driftsInScene = input(false);

  private readonly size = signal<{ width: number; height: number }>({ width: 0, height: 0 });

  /** How far the water the eye stands in has carried what drifts in it. */
  private readonly carry = new CurrentCarry();

  readonly wash = computed<string>(() => underwaterWash(this.water().color, this.water().density));

  readonly layer = computed<EffectParticleLayer | null>(() => {
    const { width, height } = this.size();
    if (this.driftsInScene() || !this.ambience.motionEnabled() || width < 1 || height < 1) return null;
    const { color, density, current } = this.water();
    const now = this.ambience.now();
    const layer = underwaterLayer({
      color,
      density,
      elapsed: now,
      width,
      height,
      current: this.carry.advance(now, current),
    });
    return layer.particles.length > 0 ? layer : null;
  });

  constructor() {
    inject(DestroyRef).onDestroy(observeSize(this.elementRef.nativeElement, (size) => this.size.set(size)));
  }
}
