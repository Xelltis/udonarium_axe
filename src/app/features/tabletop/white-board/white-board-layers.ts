import { computed, inject, WritableSignal } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { clamp } from '@axe/core/util/clamp';
import { createLayer, MapLayer, MapScene } from '@axe/domain/map-editor/scene';
import { addLayer, moveLayer, removeLayer } from '@axe/domain/map-editor/scene-ops';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { LayerDrawerAction } from '@axe/features/tabletop/white-board/white-board-layer-drawer.component';
import {
  clearSheet,
  fileUnder,
  groupLayers,
  groupNames,
  LayerGroup,
  MarkRef,
  renameGroup,
  sheetHolding,
  showGroup,
} from '@axe/features/tabletop/white-board/white-board-scene';

/** What the sheets of a board ask of the editor they are worked on in. */
export interface BoardLayersHost {
  /** The drawing as it stands, which undo swaps for another. */
  scene(): MapScene;
  /** Read so the counts and the bundles follow every change to the drawing. */
  revision(): number;
  /** The sheet being worked on, or null while new marks go wherever suits them. */
  readonly activeLayerId: WritableSignal<string | null>;
  /** Everything held. */
  held(): MarkRef[];
  /** Holds these marks instead of what was held. */
  hold(marks: MarkRef[]): void;
  /** Keeps a change to the drawing, for undo and for the board. */
  touched(): void;
  /** Shows a change that is not part of the drawing itself. */
  settingChanged(): void;
  /** Takes something standing on the board off it. */
  takeOff(object: TabletopObject): void;
}

/**
 * The sheets a board is drawn on, as the layer drawer lists them and works on them.
 *
 * The drawer only says what was asked; every answer is made here, on the drawing the editor holds.
 */
export class BoardLayers {
  private readonly t = inject(TRANSLATE_FN);

  constructor(private readonly host: BoardLayersHost) {}

  /** The sheets the board is made of, topmost first, gathered into their bundles. */
  readonly groups = computed<LayerGroup[]>(() => {
    this.host.revision();
    return groupLayers(this.host.scene());
  });

  /** How many sheets the board has, as the layer drawer counts them. */
  readonly layerCount = computed(() => {
    this.host.revision();
    return this.host.scene().layers.length;
  });

  /** The names of the bundles sheets are filed under, offered when filing a sheet in the layer drawer. */
  readonly groupNames = computed<string[]>(() => {
    this.host.revision();
    return groupNames(this.host.scene());
  });

  /** Does what the layer drawer asked for. */
  act(action: LayerDrawerAction): void {
    switch (action.kind) {
      case 'addSheet':
        this.addSheet();
        break;
      case 'makeGroup':
        this.makeGroup();
        break;
      case 'toggleGroup':
        this.toggleGroup(action.group);
        break;
      case 'renameGroup':
        this.renameGroup(action.group, action.name);
        break;
      case 'chooseLayer':
        this.chooseLayer(action.layer);
        break;
      case 'toggleLayer':
        this.toggleLayer(action.layer);
        break;
      case 'toggleLock':
        this.toggleLock(action.layer);
        break;
      case 'renameLayer':
        this.renameLayer(action.layer, action.name);
        break;
      case 'raiseLayer':
        this.raiseLayer(action.layer);
        break;
      case 'lowerLayer':
        this.lowerLayer(action.layer);
        break;
      case 'setLayerOpacity':
        this.setLayerOpacity(action.layer, action.opacity);
        break;
      case 'fileLayer':
        this.fileLayer(action.layer, action.group);
        break;
      case 'clearSheet':
        this.clearSheet(action.layer);
        break;
      case 'dropLayer':
        this.dropLayer(action.layer);
        break;
      case 'takeOff':
        this.host.takeOff(action.object);
        break;
    }
  }

  private toggleGroup(group: LayerGroup): void {
    if (group.name.length < 1) {
      this.toggleLayer(group.layers[0]);
      return;
    }
    showGroup(this.host.scene(), group.name, !group.layers.some((layer) => layer.visible));
    this.host.touched();
  }

  /** Files the sheet being worked on under a bundle of its own, for the rest to join. */
  private makeGroup(): void {
    const scene = this.host.scene();
    const layer = scene.layers.find((entry) => entry.id === this.host.activeLayerId()) ?? scene.layers.at(-1);
    if (!layer) return;
    const taken = new Set(groupNames(this.host.scene()));
    let name = this.t('feature.whiteBoard.editor.groupName');
    for (let n = 2; taken.has(name); n++) name = `${this.t('feature.whiteBoard.editor.groupName')} ${n}`;
    fileUnder(layer, name);
    this.host.touched();
  }

  private fileLayer(layer: MapLayer, group: string): void {
    fileUnder(layer, group);
    this.host.touched();
  }

  private renameGroup(group: LayerGroup, name: string): void {
    if (group.name.length < 1) return;
    renameGroup(this.host.scene(), group.name, name);
    this.host.touched();
  }

  /**
   * Names a sheet.
   *
   * A stack of sheets called shape, shape and shape is no better than no stack at all. Cleared
   * back to nothing, a sheet falls back to being named after what it holds.
   */
  private renameLayer(layer: MapLayer, name: string): void {
    layer.name = name;
    this.host.touched();
  }

  private chooseLayer(layer: MapLayer): void {
    this.host.activeLayerId.set(layer.id);
    this.host.settingChanged();
  }

  private addSheet(): void {
    const sheet = createLayer('freehand', '');
    addLayer(this.host.scene(), sheet);
    this.host.activeLayerId.set(sheet.id);
    this.host.touched();
  }

  private toggleLayer(layer: MapLayer): void {
    layer.visible = !layer.visible;
    this.host.touched();
  }

  /** A sheet held shut keeps what is on it out of reach, so the sheet above can be worked on. */
  private toggleLock(layer: MapLayer): void {
    layer.locked = !layer.locked;
    if (layer.locked)
      this.host.hold(this.host.held().filter((mark) => sheetHolding(this.host.scene(), mark) !== layer));
    this.host.touched();
  }

  private setLayerOpacity(layer: MapLayer, opacity: number): void {
    layer.opacity = clamp(opacity, 0, 1);
    this.host.touched();
  }

  private raiseLayer(layer: MapLayer): void {
    moveLayer(this.host.scene(), layer.id, 1);
    this.host.touched();
  }

  private lowerLayer(layer: MapLayer): void {
    moveLayer(this.host.scene(), layer.id, -1);
    this.host.touched();
  }

  private dropLayer(layer: MapLayer): void {
    removeLayer(this.host.scene(), layer.id);
    if (this.host.activeLayerId() === layer.id) this.host.activeLayerId.set(null);
    this.host.touched();
  }

  /** Sweeps one sheet, which is not the same as sweeping the board and starting again. */
  private clearSheet(layer: MapLayer): void {
    clearSheet(layer);
    this.host.hold([]);
    this.host.touched();
  }
}
