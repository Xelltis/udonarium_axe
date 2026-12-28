import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CHARACTER_SCALE, PortraitScaleService } from '@axe/application/chat/portrait-scale.service';
import { VN_STAGE_TRANSITIONS } from '@axe/domain/visual-novel/vn-stage';
import { VisualNovelSceneService } from '@axe/features/visual-novel/visual-novel-scene.service';
import {
  VisualNovelSettingsService,
  VN_BALLOON_PLACES,
  VN_LAYOUTS,
  VN_PORTRAIT_ANIMATIONS,
  VN_PORTRAIT_SCALE,
  VN_READABILITY_LEVELS,
  VN_TEXT_SIZES,
  VN_TYPEWRITER_SPEEDS,
} from '@axe/features/visual-novel/visual-novel-settings.service';
import { VnStageCastService } from '@axe/features/visual-novel/vn-stage-cast.service';
import {
  PortraitSizeListComponent,
  type PortraitSizeRow,
} from '@axe/ui/components/portrait-size-list/portrait-size-list.component';
import { TranslocoModule } from '@jsverse/transloco';

/** How novel mode looks, settled once rather than chosen line by line. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'visual-novel-display-panel',
  templateUrl: './visual-novel-display-panel.component.html',
  host: { class: 'block' },
  imports: [PortraitSizeListComponent, TranslocoModule],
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

  private readonly scales = inject(PortraitScaleService);
  private readonly cast = inject(VnStageCastService).cast;

  /** The sizes that may be set: of every portrait, and of each character standing on the stage beside the others. */
  protected readonly sizes = computed<PortraitSizeRow[]>(() => [
    { name: '', url: '', scale: this.settings.portraitScale(), ...VN_PORTRAIT_SCALE },
    ...this.cast().map(({ name, url }) => ({
      name,
      url,
      scale: this.scales.scaleOf(name),
      ...CHARACTER_SCALE,
    })),
  ]);

  /** Sets the size of a row: of every portrait for the one of no name. */
  protected setSize(name: string, scale: number): void {
    if (name === '') this.settings.setPortraitScale(scale);
    else this.scales.setScaleOf(name, scale);
  }
}
