import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { GARDEN_KINDS } from '@axe/domain/map-editor/garden-making';
import { cellCenterOf } from '@axe/domain/tabletop/fog/cell-grid';
import { placeableModelIconUrl } from '@axe/domain/tabletop/placeable-models';
import {
  type BarChoice,
  type BarDeed,
  MapEditorFloatBarComponent,
} from '@axe/features/map-editor/editor/map-editor-float-bar.component';
import { GARDEN_PICTURES } from '@axe/features/map-editor/editor/map-editor-garden-tool.component';
import { MapEditorGardens } from '@axe/features/map-editor/editor/map-editor-gardens';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';

/** How far over the garden picked the bar floats, and the room it takes over it with the kinds under it, in pixels. */
const OVER_PX = 14;
const BAR_PX = 40;
const CHOICES_PX = 42;
/** How tall what stands along the far edge of a garden is taken to be, in cells, for the bar to stand clear of it. */
const STANDS_CELLS = 1.4;

/**
 * What can be done to the garden picked, right over it on the map: laid out anew, turned round, made another kind, or
 * taken away.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-garden-bar',
  templateUrl: './map-editor-garden-bar.component.html',
  host: { class: 'contents' },
  imports: [MapEditorFloatBarComponent],
})
export class MapEditorGardenBarComponent {
  private readonly gardens = inject(MapEditorGardens);
  private readonly state = inject(MapEditorState);
  private readonly t = inject(TRANSLATE_FN);

  /** Where a point over the map shows, for a map not drawn from straight above: given in cells, its height last. */
  readonly placeOf = input<((x: number, y: number, z: number) => { x: number; y: number }) | null>(null);
  /** How high the ground of the map stands at a point, all in cells. */
  readonly heightAt = input<(x: number, y: number) => number>(() => 0);
  /** How wide what the bar stands over is, in pixels, for it to be kept within; as wide as may be where not told. */
  readonly width = input<number | null>(null);

  protected readonly name = computed(() => {
    const garden = this.gardens.garden();
    if (!garden) return '';
    const { width, height } = garden.box;
    return this.t('feature.mapEditor.garden.named', {
      kind: this.t(`feature.mapEditor.garden.kind_${garden.kind}`),
      cols: width,
      rows: height,
    });
  });

  protected readonly deeds = computed<readonly BarDeed[]>(() => {
    const { gardens } = this;
    const key = (id: string) => `feature.mapEditor.garden.${id}`;
    // One held in place is only let go, which its things are as well.
    if (gardens.isHeld()) {
      const labelKey = 'feature.mapEditor.things.unpin';
      return [{ id: 'unpin', icon: 'lock', labelKey, named: true, run: () => gardens.letGo() }];
    }
    return [
      { id: 'relay', icon: 'casino', labelKey: key('relay'), named: true, run: () => gardens.relay() },
      { id: 'round', icon: 'rotate_right', labelKey: key('turnRound'), run: () => gardens.turnRound() },
      {
        id: 'remove',
        icon: 'delete',
        labelKey: key('remove'),
        apart: true,
        takesAway: true,
        run: () => gardens.remove(),
      },
    ];
  });

  /** The kinds the garden may be made one of, those there is room for. */
  protected readonly kinds = computed<readonly BarChoice[]>(() => {
    const { gardens } = this;
    const garden = gardens.garden();
    if (gardens.isHeld()) return [];
    return GARDEN_KINDS.filter((kind) => kind === garden?.kind || gardens.mayBe(kind)).map((kind) => ({
      id: kind,
      picture: placeableModelIconUrl(GARDEN_PICTURES[kind]) ?? null,
      icon: 'yard',
      labelKey: `feature.mapEditor.garden.kind_${kind}`,
      on: garden?.kind === kind,
      run: () => gardens.make(kind),
    }));
  });

  /** Where the bar would stand over the map: over the top of the garden, or under it where there is no room over it. */
  protected readonly over = computed(() => {
    const cells = this.gardens.cells();
    if (!cells || cells.size < 1) return null;
    const tall = BAR_PX + CHOICES_PX;
    const grid = this.gardens.grid();
    const middles = [...cells].map((cell) => {
      const { x, y } = cellCenterOf(grid, cell);
      return { x: x / grid.sizePx, y: y / grid.sizePx };
    });
    const between = (all: readonly number[]) => (Math.min(...all) + Math.max(...all)) / 2;
    const seenAt = this.placeOf();
    if (seenAt) {
      const heightAt = this.heightAt();
      const tops = middles.map(({ x, y }) => seenAt(x, y, heightAt(x, y) + STANDS_CELLS));
      const y = Math.min(...tops.map((top) => top.y)) - OVER_PX - tall;
      return { x: between(tops.map(({ x }) => x)), y: Math.max(4, y), isUnder: false };
    }
    const [across, down] = [between(middles.map(({ x }) => x)), middles.map(({ y }) => y)];
    const top = this.state.shownAt(across, Math.min(...down) - 0.5);
    const bottom = this.state.shownAt(across, Math.max(...down) + 0.5);
    const y = top.y - OVER_PX - tall;
    const isUnder = y < -BAR_PX / 2;
    return { x: top.x, y: isUnder ? bottom.y + OVER_PX : y, isUnder };
  });
}
