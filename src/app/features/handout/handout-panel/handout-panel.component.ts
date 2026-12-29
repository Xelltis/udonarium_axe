import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { HandheldDeskService } from '@axe/application/handheld/handheld-desk.service';
import { HandoutService } from '@axe/application/handout/handout.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { joinList } from '@axe/core/util/join-list';
import type { HandoutRole } from '@axe/domain/handout/handout-role';
import { HandoutEditorComponent } from '@axe/features/handout/handout-editor/handout-editor.component';
import { HandoutSheetComponent } from '@axe/features/handout/handout-sheet/handout-sheet.component';
import { HANDOUT_PLAIN, HANDOUT_SOLID } from '@axe/features/handout/handout-styles';
import { SealedHandoutsService } from '@axe/features/handout/sealed-handouts.service';
import { InHandCoverComponent } from '@axe/ui/components/in-hand-cover/in-hand-cover.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The roles of a scenario: to the game master, for writing them, giving each to somebody and handing them over; to
 * anybody else, their own to read again, and what everybody may know of the others.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'handout-panel',
  templateUrl: './handout-panel.component.html',
  imports: [InHandCoverComponent, HandoutEditorComponent, HandoutSheetComponent, TranslocoModule],
  host: { class: 'flex h-full flex-col overflow-hidden' },
})
export class HandoutPanelComponent {
  protected readonly handouts = inject(HandoutService);
  protected readonly desk = inject(HandheldDeskService);
  protected readonly sealed = inject(SealedHandoutsService);
  private readonly language = inject(LanguageService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly solid = HANDOUT_SOLID;
  protected readonly plain = HANDOUT_PLAIN;
  /** The role just made, which stands open to be written. */
  protected readonly fresh = signal('');

  protected readonly unaware = computed(() => joinList(this.handouts.unawareSeats(), this.language.currentLang()));
  protected readonly free = computed(() => this.handouts.roles().filter(({ seat }) => !seat).length);
  protected readonly isLeftOpen = computed(() => this.handouts.roles().some(({ isOpen }) => isOpen));
  protected readonly ready = computed(
    () => this.handouts.roles().filter((role) => !role.isDealt && this.handouts.mayDeal(role)).length
  );
  /** The roles of the others, as everybody may read them. */
  protected readonly others = computed(
    () => {
      const mine = this.handouts.mine();
      return this.handouts.roles().filter((role) => !mine.includes(role));
    },
    { equal: () => false }
  );

  protected add(): void {
    const name = this.t('feature.handout.newName', { number: this.handouts.roles().length + 1 });
    this.fresh.set(this.handouts.create(name)?.identifier ?? '');
  }

  protected draw(): void {
    const count = this.handouts.drawLots();
    this.snackbar.show(count > 0 ? this.t('feature.handout.drew', { count }) : this.t('feature.handout.drewNone'));
  }

  protected choose(role: HandoutRole): void {
    this.handouts.choose(role);
    this.snackbar.show(this.t('feature.handout.chose', { name: role.name }));
  }
}
