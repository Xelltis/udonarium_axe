import { computed, inject, Injectable, signal } from '@angular/core';
import { EffectPlaybackService } from '@axe/application/effect/effect-playback.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { MotionService } from '@axe/application/ui/motion.service';
import { RenderLiteService } from '@axe/application/ui/render-lite.service';
import { readLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import {
  ambienceColorOf,
  ambienceDensityOf,
  type AmbienceKind,
  isAmbienceKind,
} from '@axe/domain/effect/ambience/ambience-kind';
import { weatherGroundOf, weatherWindOf } from '@axe/domain/tabletop/world/weather/weather-laid';

/** The weather over the whole map. */
export interface WeatherAmbience {
  kind: AmbienceKind;
  color: string;
  density: number;
  /** The colour chosen for it in place of its own, or null where none was. */
  chosenColor: string | null;
  /** How much it changes the ground, from 0 to 1. */
  ground: number;
  /** Which way its wind blows, in degrees clockwise from the top of the table. */
  wind: number;
}

/**
 * The step the ambience moves by while the table is drawn the lighter way: about every other
 * frame of a 60Hz screen, which halves the drawing.
 */
const LIGHT_RENDERING_FRAME_STEP_MS = 32;

/**
 * The step ambient effects are held to, read from `ui-ambience-frame-step` in local storage, or 0
 * when that is missing or not a positive number.
 *
 * Nothing in the app writes the key, so a step only takes effect when it is put there by hand. With
 * 0 the effects move every frame unless the table is being drawn the lighter way.
 */
export function storedAmbienceFrameStepMs(): number {
  const stored = Number(readLocal(STORAGE_KEYS.ambienceFrameStep));
  return Number.isFinite(stored) && stored > 0 ? stored : 0;
}

/**
 * The weather over the whole map, and the clock and the leave to move that what the page draws of the
 * water round an eye goes by. The weather belongs to the table, so switching maps switches it too.
 */
@Injectable({ providedIn: 'root' })
export class AmbienceService {
  private readonly tabletopService = inject(TabletopService);
  private readonly playbackService = inject(EffectPlaybackService);
  private readonly motion = inject(MotionService);
  private readonly renderLite = inject(RenderLiteService);

  readonly weather = computed<WeatherAmbience | null>(() => {
    const table = this.tabletopService.currentTableFields();
    if (!isAmbienceKind(table.weatherKind)) return null;
    return {
      kind: table.weatherKind,
      color: ambienceColorOf(table.weatherKind, table.weatherColor),
      density: ambienceDensityOf(table.weatherDensity),
      chosenColor: `${table.weatherColor ?? ''}`.trim() || null,
      ground: weatherGroundOf(table.weatherGround),
      wind: weatherWindOf(table.weatherWind),
    };
  });

  /**
   * Whether anything may move.
   */
  readonly motionEnabled = this.motion.enabled;

  readonly frameStepMs = signal(storedAmbienceFrameStepMs());

  readonly now = computed<number>(() => {
    const step = this.frameStepMs() || (this.renderLite.active() ? LIGHT_RENDERING_FRAME_STEP_MS : 0);
    const now = this.playbackService.now();
    return step > 0 ? Math.floor(now / step) * step : now;
  });
}
