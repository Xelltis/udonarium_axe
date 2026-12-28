import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { VN_STAGE_TRANSITIONS } from '@axe/domain/visual-novel/vn-stage';
import { VisualNovelSceneService } from '@axe/features/visual-novel/visual-novel-scene.service';
import {
  DEFAULT_VN_SCALE,
  VisualNovelSettingsService,
  VN_BALLOON_PLACES,
  VN_CHARACTER_SCALE,
  VN_LAYOUTS,
  VN_PORTRAIT_ANIMATIONS,
  VN_PORTRAIT_SCALE,
  VN_READABILITY_LEVELS,
  VN_TEXT_SIZES,
  VN_TYPEWRITER_SPEEDS,
} from '@axe/features/visual-novel/visual-novel-settings.service';
import { VnStageCastService } from '@axe/features/visual-novel/vn-stage-cast.service';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/** A size that may be set: whose it is, the picture that tells them, and the size in percent with how far it goes. */
interface PortraitSizeRow {
  readonly name: string;
  readonly url: string;
  readonly scale: number;
  readonly least: number;
  readonly most: number;
  readonly step: number;
}

/** How novel mode looks, settled once rather than chosen line by line. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'visual-novel-display-panel',
  templateUrl: './visual-novel-display-panel.component.html',
  host: { class: 'block' },
  imports: [SafePipe, TranslocoModule],
})
export class VisualNovelDisplayPanelComponent {
  readonly settings = inject(VisualNovelSettingsService);
  readonly scene = inject(VisualNovelSceneService);

  readonly layoutOptions = VN_LAYOUTS;
  readonly balloonPlaceOptions = VN_BALLOON_PLACES;
  readonly readabilityOptions = VN_READABILITY_LEVELS;
  readonly transitionOptions = VN_STAGE_TRANSITIONS;
  readonly typewriterSpeedOptions = VN_TYPEWRITER_SPEEDS;
  readonly portraitAnimationOptions = VN_PORTRAIT_ANIMATIONS;
  readonly textSizeOptions = VN_TEXT_SIZES;

  protected readonly usual = DEFAULT_VN_SCALE;
  private readonly cast = inject(VnStageCastService).cast;

  /** The sizes that may be set: of every portrait, and of each character standing on the stage beside the others. */
  protected readonly sizes = computed<PortraitSizeRow[]>(() => [
    { name: '', url: '', scale: this.settings.portraitScale(), ...VN_PORTRAIT_SCALE },
    ...this.cast().map(({ name, url }) => ({
      name,
      url,
      scale: this.settings.portraitScaleOf(name),
      ...VN_CHARACTER_SCALE,
    })),
  ]);

  /** Sets the size of a row: of every portrait for the one of no name. */
  protected setSize(name: string, scale: number): void {
    if (name === '') this.settings.setPortraitScale(scale);
    else this.settings.setPortraitScaleOf(name, scale);
  }

  protected slid(name: string, event: Event): void {
    this.setSize(name, Number((event.target as HTMLInputElement).value));
  }

  /** How far along its slider a size is, as the share of the bar drawn in the accent colour. */
  protected alongOf({ scale, least, most }: PortraitSizeRow): string {
    return `${((scale - least) / (most - least)) * 100}%`;
  }
}
