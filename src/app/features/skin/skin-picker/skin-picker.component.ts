import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SkinService } from '@axe/application/ui/skin.service';
import { CUSTOM_SKIN, SkinGroup, skinsFor, STANDARD_SKIN } from '@axe/domain/ui/skin';
import {
  LAYER_ANCHORS,
  LAYER_FITS,
  LayerAnchor,
  LayerFit,
  RECOMMENDED_LAYER_SIZE,
  RECOMMENDED_TILE_SIZE,
} from '@axe/domain/ui/skin-layer';
import { DEFAULT_MAT_COLOR } from '@axe/domain/ui/skin-mat';
import { MAX_LIFT, MAX_SPREAD, MIN_SPREAD, SkinMode, SkinRecipe } from '@axe/domain/ui/skin-palette';
import { STANDARD_TOKENS } from '@axe/domain/ui/skin-standard';
import { ColourNamePipe } from '@axe/ui/pipes/colour-name.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The felts a mat is offered in without having to open a picker: the grey every frame had, then
 * the cloths tables are commonly dressed in.
 */
export const MAT_COLORS: readonly string[] = [
  DEFAULT_MAT_COLOR,
  '#1f4d3a',
  '#1d3557',
  '#5c1f1f',
  '#4a3426',
  '#6b5a43',
  '#3b2a4f',
  '#222222',
];

/** The order the groups are offered in: the plain one first, then colour, then the odd ones. */
const GROUPS: readonly SkinGroup[] = ['standard', 'hue', 'legible', 'scene', 'board'];

interface Swatch {
  id: string;
  ground: string;
  panel: string;
  accent: string;
  ink: string;
}

function swatchFrom(id: string, tokens: Readonly<Record<string, string>>): Swatch {
  return {
    id,
    ground: tokens['--ui-bg'],
    panel: tokens['--ui-elevated'],
    accent: tokens['--ui-accent'],
    ink: tokens['--ui-text'],
  };
}

@Component({
  selector: 'skin-picker',
  templateUrl: './skin-picker.component.html',
  imports: [ColourNamePipe, FormsModule, TranslocoModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkinPickerComponent {
  private readonly skins = inject(SkinService);

  protected readonly standard = STANDARD_SKIN;
  protected readonly custom = CUSTOM_SKIN;
  protected readonly maxLift = MAX_LIFT;
  protected readonly maxSpread = MAX_SPREAD;
  protected readonly minSpread = MIN_SPREAD;
  protected readonly fits = LAYER_FITS;
  protected readonly anchors = LAYER_ANCHORS;
  protected readonly wide = RECOMMENDED_LAYER_SIZE.width;
  protected readonly tall = RECOMMENDED_LAYER_SIZE.height;
  protected readonly tile = RECOMMENDED_TILE_SIZE;

  protected readonly stack = this.skins.stack;

  /** The mat of the ladder being dressed, and the felts offered for it. */
  protected readonly mat = this.skins.mat;
  protected readonly matColors = MAT_COLORS;

  /** The stack as it is looked at: the topmost picture first, the way it is drawn. */
  protected readonly stackTopFirst = computed(() => [...this.skins.stack()].reverse());
  protected readonly stackIsFull = this.skins.stackIsFull;

  /** What the skin is called when it is written out. Blank is fine; the file falls back. */
  protected readonly skinName = signal('');

  /** What went wrong with the last file that was handed over, for the line under the button. */
  protected readonly trouble = signal<'' | 'picture' | 'skin' | 'export' | 'reload'>('');

  /** Which ladder is being dressed. The service holds it, so the preview follows along. */
  protected readonly editing = this.skins.editing;

  protected readonly chosen = computed(() => this.skins.skinOf(this.editing()));

  /** What each ladder is wearing, so both are readable without switching to look. */
  protected readonly ladders = computed(() =>
    (['light', 'dark'] as const).map((mode) => ({ mode, worn: this.skins.skinOf(mode) }))
  );

  protected readonly recipe = this.skins.recipe;

  protected readonly groups = computed(() => {
    const mode = this.editing();
    const all = skinsFor(mode);
    return GROUPS.map((group) => ({ group, skins: all.filter((skin) => skin.group === group) })).filter(
      (row) => row.skins.length > 0
    );
  });

  /**
   * The four colours each swatch shows, worked out once per ladder.
   *
   * Every one of them is a whole palette, and a palette is forty colours through a search
   * for what the screen can show. Doing that per binding, per change detection, while a
   * slider is being dragged, is what this map is here to avoid.
   */
  protected readonly swatches = computed(() => {
    const mode = this.editing();
    const found = new Map<string, Swatch>();
    for (const skin of skinsFor(mode)) {
      found.set(skin.id, swatchFrom(skin.id, this.skins.preview(skin.id, mode) ?? STANDARD_TOKENS[mode]));
    }
    return found;
  });

  protected readonly customSwatch = computed<Swatch>(() =>
    swatchFrom(CUSTOM_SKIN, this.skins.preview(CUSTOM_SKIN, this.editing())!)
  );

  protected editLadder(mode: SkinMode): void {
    this.skins.editLadder(mode);
  }

  protected tryOn(id: string | null): void {
    this.skins.tryOn(id);
  }

  protected pick(id: string): void {
    this.skins.choose(id, this.editing());
  }

  protected tune(field: keyof SkinRecipe, value: string): void {
    const amount = Number(value);
    if (!Number.isFinite(amount)) return;
    this.skins.build({ ...this.recipe(), [field]: amount }, this.editing());
  }

  protected async addLayer(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const name = file?.name ?? '';
    input.value = '';
    if (!file) return;
    this.trouble.set((await this.skins.addLayer(file, name)) ? '' : 'picture');
  }

  protected async dropLayer(id: string): Promise<void> {
    await this.skins.removeLayer(id);
  }

  protected moveLayer(id: string, by: number): void {
    this.skins.moveLayer(id, by);
  }

  protected setOpacity(id: string, value: string): void {
    const amount = Number(value);
    if (Number.isFinite(amount)) this.skins.tuneLayer(id, { opacity: amount });
  }

  protected setFit(id: string, fit: string): void {
    this.skins.tuneLayer(id, { fit: fit as LayerFit });
  }

  protected setAnchor(id: string, anchor: string): void {
    this.skins.tuneLayer(id, { anchor: anchor as LayerAnchor });
  }

  protected setMatColor(color: string): void {
    this.skins.setMatColor(color);
  }

  protected async setMatPicture(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const name = file?.name ?? '';
    input.value = '';
    if (!file) return;
    this.trouble.set((await this.skins.setMatPicture(file, name)) ? '' : 'picture');
  }

  protected dropMatPicture(): void {
    this.skins.removeMatPicture();
  }

  protected setMatOpacity(value: string): void {
    const amount = Number(value);
    if (Number.isFinite(amount)) this.skins.tuneMat({ opacity: amount });
  }

  protected setMatFit(fit: string): void {
    this.skins.tuneMat({ fit: fit as LayerFit });
  }

  protected setMatAnchor(anchor: string): void {
    this.skins.tuneMat({ anchor: anchor as LayerAnchor });
  }

  protected async exportSkin(): Promise<void> {
    const outcome = await this.skins.exportSkin(this.skinName());
    this.trouble.set(outcome === 'done' ? '' : outcome === 'reload' ? 'reload' : 'export');
  }

  protected async importSkin(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const outcome = await this.skins.importSkin(file);
    this.trouble.set(outcome === 'done' ? '' : outcome === 'reload' ? 'reload' : 'skin');
  }

  protected rename(value: string): void {
    this.skinName.set(value.slice(0, 40));
  }

  protected toggleContrast(strong: boolean): void {
    this.skins.build({ ...this.recipe(), contrast: strong ? 'high' : 'normal' }, this.editing());
  }
}
