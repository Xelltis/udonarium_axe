import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { FunctionalPaintService } from '@axe/application/tabletop/functional-paint.service';
import { GroundService } from '@axe/application/tabletop/ground.service';
import { ModelFitService } from '@axe/application/tabletop/model-fit.service';
import { ModelPreviews } from '@axe/application/tabletop/model-previews';
import { TableGhostService } from '@axe/application/tabletop/table-ghost.service';
import { TableSetDownService } from '@axe/application/tabletop/table-set-down.service';
import { TransientPlacementService } from '@axe/application/tabletop/transient-placement.service';
import { newId } from '@axe/domain/map-editor/scene';
import { isAsLaid, type SceneThing } from '@axe/domain/map-editor/scene-things';
import { heldModelsOf } from '@axe/domain/map-editor/scene-world';
import { stoodOnTable } from '@axe/domain/map-editor/storey-things';
import { floorAtOf } from '@axe/domain/map-editor/storeys';
import { mapOfTable, standingOnMap } from '@axe/domain/map-editor/table-as-map';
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
        ...(held ? [this.asHeld(held)] : []),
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
    // Over the ground alone: on a storey over it the thing itself shows where it comes to stand.
    effect(() => transient.showDropPreview(this.state.storey() > 1 ? null : this.outlineOf(this.inHand())));
    inject(DestroyRef).onDestroy(() => {
      this.isGone = true;
      ghosts.show([]);
      transient.showDropPreview(null);
    });
  }

  /** Reads the table in view as the map the hand works on, on the storey it works on already; false where there is none. */
  readTable(): boolean {
    const snapshot = this.paint.snapshot();
    if (!snapshot || !this.mayLay()) return false;
    const storey = this.state.storey();
    this.state.loadScene(mapOfTable(snapshot, this.ground.surface(), newId));
    this.state.toStorey(storey);
    return true;
  }

  /** Has the hand work on a storey of the table, as the one it is seen over. */
  goToStorey(storey: number): void {
    this.state.toStorey(storey);
  }

  /** What the hand has set down since the table was read, as the table would hold it, and is not on it yet. */
  private laidSinceRead(): readonly SceneThing[] {
    this.state.sceneTick();
    const { things, laid } = standingOnMap(this.state.whole, this.ground.surface());
    return things.filter(({ id }) => !laid[id]);
  }

  /** The thing in hand as the table would hold it on the storey worked on. */
  private asHeld(thing: SceneThing): SceneThing {
    const storey = this.state.storey();
    return stoodOnTable(thing, storey, floorAtOf(this.state.whole, storey), this.ground.surface());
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
    const { things: standing, laid } = standingOnMap(this.state.whole, this.ground.surface());
    const locked = this.holdsDown();
    const things = standing.map((thing) =>
      laid[thing.id] || this.things.isOfWall(thing) ? thing : { ...thing, look: { ...thing.look, locked } }
    );
    const added = things.filter(({ id }) => !laid[id]);
    if (things.every((thing) => isAsLaid(thing, laid)) && things.length === Object.keys(laid).length) return;
    const way: OnItsWay = { things: added };
    this.onItsWay.update((ways) => [...ways, way]);
    // Closed meanwhile, the shelf calls nothing off: what was set down was asked for.
    const came = await this.table.lay(things, laid);
    this.onItsWay.update((ways) => ways.filter((one) => one !== way));
    this.failed.set(came === 'modelMissing');
    // What is being laid along the way of the hand by now is no part of the table yet: it is read once that is.
    if (!this.isGone && !this.things.isLaying()) this.readTable();
  }
}
