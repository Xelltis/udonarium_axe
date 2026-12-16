import { computed, effect, inject, Injectable } from '@angular/core';
import { EffectPlaybackService } from '@axe/application/effect/effect-playback.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { MotionService } from '@axe/application/ui/motion.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { EffectCast } from '@axe/domain/effect/effect-cast';
import { EffectField } from '@axe/domain/effect/effect-field';
import { EffectPreset } from '@axe/domain/effect/effect-preset';

/** How many cells across an effect left standing covers, one where it says none. */
function cellsAcross(field: EffectField): number {
  return field.size > 0 ? field.size : 1;
}

/** One frame of an effect left standing on the board. */
export interface EffectFieldRenderable {
  key: string;
  preset: EffectPreset;
  cast: EffectCast;
  elapsed: number;
  /** How long it has been playing, its loop not folded back, from a moment of its own. */
  playedMs: number;
}

/**
 * An effect left standing, such as a poison swamp or a wall of fire.
 *
 * It replays the same preset a cast would use, looping over its length.
 * It is an object on the board, so the room data keeps it and every seat sees it, but one the fog
 * keeps the ground from (see {@link EffectFieldService.isShown}).
 */
@Injectable({ providedIn: 'root' })
export class EffectFieldService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly tabletopService = inject(TabletopService);
  private readonly playbackService = inject(EffectPlaybackService);
  private readonly motion = inject(MotionService);
  private readonly vision = inject(VisionService);

  readonly fields = computed<EffectField[]>(() => {
    this.objectChange.collectionOf('effect-field')();
    const fields = this.objectStore.getObjects<EffectField>(EffectField);
    for (const field of fields) this.objectChange.versionOf(field.identifier)();
    return fields;
  });

  /** The effects left standing this seat is shown (see {@link isShown}), for what draws them or names them. */
  readonly shownFields = computed<EffectField[]>(() => this.fields().filter((field) => this.isShown(field)));

  /**
   * Whether this seat is shown an effect left standing: one standing on the table, so not one the master
   * put out of sight, and not one on ground nobody has walked to yet while the fog is on, as a lamp or a
   * note there is not, since where it burns would show what the fog hides. The fog hides none from the
   * game master.
   */
  isShown(field: EffectField): boolean {
    return field.isVisibleOnTable && !this.vision.isPieceHiddenByFog(field, cellsAcross(field));
  }

  constructor() {
    // The draw loop runs for as long as a field exists; unlike a cast, it never ends.
    effect(() => this.playbackService.setPersistent('effect-field', this.fields().length > 0 && this.motion.enabled()));
  }

  /**
   * Leaves an effect standing on the table at a point. It is a room object, so every peer sees it
   * and saves keep it.
   */
  place(preset: EffectPreset, x: number, y: number, z: number): EffectField {
    const field = new EffectField();
    field.presetIdentifier = preset.identifier;
    field.location.name = 'table';
    field.location.x = x;
    field.location.y = y;
    field.posZ = z;
    field.initialize();
    return field;
  }

  /** Takes a standing effect off the table for everyone. */
  remove(field: EffectField): void {
    field.destroy();
  }

  /** Takes every standing effect off the table for everyone. */
  removeAll(): void {
    for (const field of this.fields()) field.destroy();
  }

  /** The preset a standing effect replays, or null once that preset is gone from the room. */
  presetOf(field: EffectField): EffectPreset | null {
    const preset = this.objectStore.get<EffectPreset>(field.presetIdentifier);
    return preset instanceof EffectPreset ? preset : null;
  }

  /** One frame to draw, looping over the effect's length. */
  renderables(now: number): EffectFieldRenderable[] {
    // Motion turned off stops it as it stops a cast, which matters more here because a field never ends.
    if (!this.motion.enabled()) return [];

    const gridSize = this.tabletopService.gridSize();
    const renderables: EffectFieldRenderable[] = [];

    for (const field of this.shownFields()) {
      const preset = this.presetOf(field);
      if (!preset || !field.isVisibleOnTable) continue;

      const half = (gridSize * cellsAcross(field)) / 2;
      renderables.push({
        key: `field-${field.identifier}`,
        preset,
        cast: {
          presetIdentifier: preset.identifier,
          casterIdentifier: '',
          origin: null,
          targets: [
            { identifier: field.identifier, x: field.location.x + half, y: field.location.y + half, z: field.posZ },
          ],
          seed: field.phaseOffset,
        },
        elapsed: (now + field.phaseOffset) % preset.duration,
        playedMs: now + field.phaseOffset,
      });
    }
    return renderables;
  }
}
