import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { FunctionalPaintService } from '@axe/application/tabletop/functional-paint.service';
import { GroundService } from '@axe/application/tabletop/ground.service';
import { ModelFitService } from '@axe/application/tabletop/model-fit.service';
import { ModelPreviews } from '@axe/application/tabletop/model-previews';
import { TableGhostService } from '@axe/application/tabletop/table-ghost.service';
import { TableSetDownService } from '@axe/application/tabletop/table-set-down.service';
import { TransientPlacementService } from '@axe/application/tabletop/transient-placement.service';
import { createScene, newId } from '@axe/domain/map-editor/scene';
import { type SceneThing, thingsOfBlocks } from '@axe/domain/map-editor/scene-things';
import { heldModelsOf } from '@axe/domain/map-editor/scene-world';
import { type CellGrid, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';

/** What was just set down and is on its way to the table, its models being read. */
interface OnItsWay {
  readonly things: readonly SceneThing[];
}

/**
 * Setting things down on the table in view straight off the shelf of the map editor. The table is read as the map
 * the hand works on, so that a bookshelf stands with its back to a wall of the table as it does in the editor, and
 * what is set down, or cleared, is put on the table at once, as one action to be taken back.
 */
@Injectable()
export class TableShelfLaying {
  private readonly state = inject(MapEditorState);
  private readonly things = inject(MapEditorThings);
  private readonly paint = inject(FunctionalPaintService);
  private readonly table = inject(TableSetDownService);
  private readonly models = inject(ModelPreviews);
  private readonly fits = inject(ModelFitService);
  private readonly ground = inject(GroundService);
  private readonly ghosts = inject(TableGhostService);
  private readonly transient = inject(TransientPlacementService);

  /** Whether what is set down is held where it stands, for no hand to move it by mistake. */
  readonly holdsDown = signal(false);
  /** Whether the last thing could not be set down, its model not to be read. */
  readonly failed = signal(false);
  private readonly onItsWay = signal<readonly OnItsWay[]>([]);
  private isGone = false;

  /** Whether this seat may set anything down on the table. */
  readonly mayLay = this.table.mayLay;

  private readonly grid = computed<CellGrid>(() => {
    this.state.sceneTick();
    const { cols, rows, cellPx, gridType } = this.state.current;
    return cellGridOf(cols, rows, cellPx, gridType);
  });

  /** The thing in hand where it would be set down now; null while the hand is empty or off the table. */
  private readonly inHand = computed<SceneThing | null>(() => {
    const [thing, stand] = [this.things.inHand(), this.things.inHandAt()];
    return thing && stand && !this.things.reach() ? { ...thing, ...stand, id: 'in hand' } : null;
  });

  constructor() {
    const { transient, ghosts } = this;
    effect(() => {
      const held = this.inHand();
      const shown = [
        ...(held ? [held] : []),
        ...this.laidSinceRead(),
        ...this.onItsWay().flatMap(({ things }) => things),
      ];
      ghosts.show(
        heldModelsOf(shown, this.grid(), this.ground.surface(), {
          modelUrlOf: (model) => this.models.urlOf(model),
          isJoined: (url) => this.fits.isJoined(url),
        })
      );
    });
    effect(() => transient.showDropPreview(this.outlineOf(this.inHand())));
    inject(DestroyRef).onDestroy(() => {
      this.isGone = true;
      ghosts.show([]);
      transient.showDropPreview(null);
    });
  }

  /** Reads the table in view as the map the hand works on; false where there is none. */
  readTable(): boolean {
    const snapshot = this.paint.snapshot();
    if (!snapshot || !this.mayLay()) return false;
    const { cols, rows, cellPx, gridType, terrainBlocks } = snapshot;
    const standing = thingsOfBlocks(terrainBlocks, cellGridOf(cols, rows, cellPx, gridType), newId);
    this.state.loadScene({ ...createScene(cols, rows, cellPx, gridType), ...standing });
    return true;
  }

  /** What the hand has set down since the table was read, and is not on it yet. */
  private laidSinceRead(): readonly SceneThing[] {
    const { laid = {} } = this.state.current;
    return this.things.all().filter(({ id }) => !laid[id]);
  }

  /** The square on the floor a thing would stand on, as it is turned, in table pixels. */
  private outlineOf(thing: SceneThing | null) {
    if (!thing) return null;
    const { sizePx } = this.grid();
    const turn = (thing.turn * Math.PI) / 180;
    const [cos, sin] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
    const width = (thing.width * cos + thing.depth * sin) * sizePx;
    const height = (thing.width * sin + thing.depth * cos) * sizePx;
    return { surface: 'floor', x: thing.x * sizePx - width / 2, y: thing.y * sizePx - height / 2, width, height };
  }

  /**
   * Puts what the hand has done since the table was read on the table: what it set down, once the models it is drawn
   * as are held in the room, and what it cleared off. It is drawn faint where it stands until then.
   */
  async lay(): Promise<void> {
    const { laid = {} } = this.state.current;
    const locked = this.holdsDown();
    const added = this.laidSinceRead().map((thing) =>
      this.things.isOfWall(thing) ? thing : { ...thing, look: { ...thing.look, locked } }
    );
    const standing = new Set(this.things.all().map(({ id }) => id));
    const remove = Object.entries(laid).flatMap(([id, { identifier }]) => (standing.has(id) ? [] : [identifier]));
    if (added.length < 1 && remove.length < 1) return;
    const way: OnItsWay = { things: added };
    this.onItsWay.update((ways) => [...ways, way]);
    // Closed meanwhile, the shelf calls nothing off: what was set down was asked for.
    const came = await this.table.setDown(added, remove);
    this.onItsWay.update((ways) => ways.filter((one) => one !== way));
    this.failed.set(came === 'modelMissing');
    if (!this.isGone) this.readTable();
  }
}
