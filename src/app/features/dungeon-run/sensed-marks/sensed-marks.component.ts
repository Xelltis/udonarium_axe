import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { creatureTypeKey } from '@axe/application/adventure/creature-types.service';
import { SensedService } from '@axe/application/adventure/sensed.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { drawnScaleAt, pageOfTablePoint } from '@axe/domain/tabletop/camera/table-camera';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoService } from '@jsverse/transloco';

/** How wide the ring of a mark is, in pixels. */
const MARK_PX = 30;

/** What stands in the ring about each sort of thing found, and in that about a creature sensed. */
const ICONS = { creature: 'sensors', magic: 'auto_awesome', poison: 'science', hallowed: 'church' };

/** One sensed on the table, where it is drawn on the page: the middle of its ring, and what is said of it. */
interface SensedMark {
  readonly key: string;
  readonly icon: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
}

/** Somewhere on the table to be marked. */
interface Marked extends Omit<SensedMark, 'x' | 'y'> {
  /** Where it is on the table, in pixels of it. */
  readonly at: readonly [x: number, y: number, z: number];
}

/**
 * A mark on each creature the characters of this seat sense and it is not shown: a ring over the middle of where it
 * stands, with what sort of creature it is where that is told, and never which one; and one on each thing their spells
 * find: what bears magic, is poisonous, or is hallowed. The marks go with the camera, are
 * left out of the part of the screen the table is not drawn in, and let every press through to the table.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'sensed-marks',
  templateUrl: './sensed-marks.component.html',
  host: { class: 'contents' },
})
export class SensedMarksComponent {
  private readonly adventure = inject(AdventureRunService);
  private readonly camera = inject(TableCameraService);
  private readonly dock = inject(PanelDockService);
  private readonly senses = inject(SensedService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });

  protected readonly zIndex = Z_TABLE_BANDS;
  protected readonly size = MARK_PX;

  protected readonly marks = computed<readonly SensedMark[]>(() => {
    const marked = this.marked();
    const scene = this.camera.sceneMatrix();
    if (marked.length < 1 || !scene) return [];
    this.camera.version();
    const range = this.dock.tableRange();
    return marked.flatMap(({ at: [x, y, z], ...mark }) => {
      if (drawnScaleAt(scene, x, y, z) <= 0) return [];
      const page = pageOfTablePoint(scene, x, y, z);
      if (page.x < range.left || page.x > range.right || page.y < range.top || page.y > range.bottom) return [];
      return [{ ...mark, x: page.x, y: page.y }];
    });
  });

  /** Everything there is to mark, wherever on the table it is. */
  private readonly marked = computed<readonly Marked[]>(() => {
    const table = this.adventure.run()?.table;
    if (!table) return [];
    return [
      ...this.senses.sensed().map(({ piece, type }): Marked => {
        const half = (piece.size * table.gridSize) / 2;
        const name = type ? this.say('sensed.kind', { type: this.typed(type) }) : this.say('sensed.some');
        const at = [piece.location.x + half, piece.location.y + half, piece.posZ] as const;
        return { key: piece.identifier, icon: ICONS.creature, name, at };
      }),
      ...this.senses.found().flatMap(({ key, finding, what = '', x, y }): Marked[] => {
        if ('of' in finding || x === undefined || y === undefined) return [];
        const name = this.say(`sensed.${finding.sort}`, { what });
        return [{ key, icon: ICONS[finding.sort], name, at: [x, y, 0] }];
      }),
    ];
  });

  private typed(type: Parameters<typeof creatureTypeKey>[0]): string {
    return this.transloco.translate(creatureTypeKey(type), {}, this.language());
  }

  private say(key: string, params: Record<string, string> = {}): string {
    return this.transloco.translate(`feature.dungeonRun.${key}`, params, this.language());
  }
}
