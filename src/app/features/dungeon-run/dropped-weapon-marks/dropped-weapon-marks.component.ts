import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readRunFight } from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import { drawnScaleAt, pageOfTablePoint } from '@axe/domain/tabletop/camera/table-camera';
import { cellCenterOf, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { weaponPicture } from '@axe/features/dungeon-run/deed-tile/deed-picture';
import { levelsOn } from '@axe/features/dungeon-run/way-marks';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoService } from '@jsverse/transloco';

/** How wide the picture of a weapon lying on the table is, in pixels. */
const MARK_PX = 30;

/** A weapon lying on the table, where it is drawn on the page: the middle of its picture, and what it is called. */
interface WeaponMark {
  readonly key: string;
  readonly picture: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
}

/**
 * A mark on each weapon a fight has pulled out of somebody's hands (`RunFight.dropped`), for every seat: a picture of
 * the weapon over the middle of the cell it lies in, with whose it is and what it is under it, and that it lies there
 * once the mouse is over it. The marks go with the cell as the camera moves, are left out on cells this seat is not
 * shown and out of the part of the screen the table is drawn in, and let every press through to the table under them.
 * Whose a weapon is goes untold where its holder may not be listed to this seat.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'dropped-weapon-marks',
  templateUrl: './dropped-weapon-marks.component.html',
  host: { class: 'contents' },
})
export class DroppedWeaponMarksComponent {
  private readonly adventure = inject(AdventureRunService);
  private readonly boards = inject(AdventureBoardService);
  private readonly camera = inject(TableCameraService);
  private readonly dock = inject(PanelDockService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly store = inject(ObjectStore);
  private readonly vision = inject(VisionService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });

  protected readonly zIndex = Z_TABLE_BANDS;
  protected readonly size = MARK_PX;
  /** The edition whose rules have been read, for the names of the weapons to be told in. */
  private readonly read = signal<string | null>(null);
  /** The mark the pointer is over, by its key, or null while it is over none. */
  protected readonly hovered = signal<string | null>(null);

  protected readonly marks = computed<readonly WeaponMark[]>(() => {
    const run = this.adventure.run();
    const dropped = readRunFight(run?.fight)?.dropped ?? [];
    const table = run?.table;
    const scene = this.camera.sceneMatrix();
    if (!run || !table || !scene || dropped.length < 1) return [];
    this.camera.version();
    this.read();
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const words = this.boards.wordsOf(run);
    const grid = cellGridOf(table.width, table.height, table.gridSize, table.gridType);
    const range = this.dock.tableRange();
    const pieces = this.store.getObjects<GameCharacter>(GameCharacter);
    return dropped.flatMap(({ who, name, at }, nth) => {
      if (!this.vision.isCellShown(grid, at)) return [];
      const holder = pieces.find(({ sceneKey }) => sceneKey === who);
      if (holder) this.objectChange.versionOf(holder.identifier)();
      const { x, y } = cellCenterOf(grid, at);
      const z = levelsOn(table.terrains, grid, holder?.posZ ?? 0)(at);
      if (drawnScaleAt(scene, x, y, z) <= 0) return [];
      const page = pageOfTablePoint(scene, x, y, z);
      if (page.x < range.left || page.x > range.right || page.y < range.top || page.y > range.bottom) return [];
      const what = words ? words.action(name) : name;
      const whose = holder && this.vision.mayBeListed(holder) ? holder.name : '';
      const named = this.say(whose ? 'dropped.whose' : 'dropped.what', { who: whose, what });
      return [{ key: `${nth}/${who}/${name}`, picture: weaponPicture(name), name: named, x: page.x, y: page.y }];
    });
  });

  private frame: number | null = null;
  private passed: PointerEvent | null = null;

  constructor() {
    effect(() => {
      const run = this.adventure.run();
      if (run && readRunFight(run.fight)?.dropped && !this.boards.wordsOf(run)) {
        const edition = run.edition;
        void this.boards.ready(run).then((isReady) => isReady && this.read.set(edition));
      }
    });
    document.addEventListener('pointermove', this.onPointerMove, true);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('pointermove', this.onPointerMove, true);
      if (this.frame !== null) cancelAnimationFrame(this.frame);
    });
  }

  /** What a mark says once the pointer is over it: that the weapon lies there. */
  protected lyingOf({ name }: WeaponMark): string {
    return this.say('dropped.lying', { name });
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch' || this.marks().length < 1) {
      if (this.hovered() !== null) this.hovered.set(null);
      return;
    }
    this.passed = event;
    this.frame ??= requestAnimationFrame(() => {
      this.frame = null;
      const passed = this.passed;
      if (!passed) return;
      const half = MARK_PX / 2;
      const over = this.marks().find(
        ({ x, y }) => Math.abs(passed.clientX - x) <= half && Math.abs(passed.clientY - y) <= half
      );
      this.hovered.set(over?.key ?? null);
    });
  };

  private say(key: string, params: Record<string, string>): string {
    return this.transloco.translate(`feature.dungeonRun.${key}`, params, this.language());
  }
}
