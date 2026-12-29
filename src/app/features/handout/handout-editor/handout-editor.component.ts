import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HandheldDeskService } from '@axe/application/handheld/handheld-desk.service';
import { HandoutService } from '@axe/application/handout/handout.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { GameCharacter } from '@axe/domain/character/game-character';
import { type HandoutThing, NOTHING_KEPT } from '@axe/domain/handout/handout-kept';
import { HANDOUT_LENGTHS, HandoutRole } from '@axe/domain/handout/handout-role';
import { HANDOUT_FIELD, HANDOUT_PLAIN, HANDOUT_SOLID } from '@axe/features/handout/handout-styles';
import { FileSelecterComponent } from '@axe/ui/components/file-selecter/file-selecter.component';
import { InHandCoverComponent } from '@axe/ui/components/in-hand-cover/in-hand-cover.component';
import { TranslocoModule } from '@jsverse/transloco';

/** A role as its game master writes it: its two sides, what goes with it, whose it is, and handing it over. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'handout-editor',
  templateUrl: './handout-editor.component.html',
  imports: [InHandCoverComponent, FormsModule, TranslocoModule],
})
export class HandoutEditorComponent {
  readonly role = input.required<HandoutRole>();
  /** Whether it is written in, rather than told in a row of the list. */
  readonly startsOpen = input(false);

  protected readonly handouts = inject(HandoutService);
  protected readonly desk = inject(HandheldDeskService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly selection = inject(SelectionSignalService);
  private readonly images = inject(ImageStorage);
  private readonly modals = inject(ModalService);
  private readonly confirm = inject(ConfirmService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly solid = HANDOUT_SOLID;
  protected readonly plain = HANDOUT_PLAIN;
  protected readonly field = HANDOUT_FIELD;
  protected readonly longest = HANDOUT_LENGTHS;
  private readonly turned = signal<boolean | null>(null);
  protected readonly isOpen = computed(() => this.turned() ?? this.startsOpen());

  protected readonly held = computed(() => {
    const role = this.role();
    this.objectChange.versionOf(role.identifier)();
    return {
      name: role.name,
      front: role.front,
      image: role.imageIdentifier,
      seat: role.seat,
      seatName: role.seatName,
      isDealt: role.isDealt,
      isTold: role.isTold,
    };
  });
  protected readonly kept = computed(() => this.handouts.keptOf(this.role()) ?? NOTHING_KEPT);
  /** Who may be given it, whoever goes by the name it was planned for first; that name is no proof of who they are. */
  protected readonly seats = computed(() => {
    const planned = this.kept().planned.trim();
    const seats = this.handouts
      .seats()
      .map((seat) => ({ ...seat, isPlanned: planned !== '' && seat.name === planned }));
    return seats.sort((a, b) => Number(b.isPlanned) - Number(a.isPlanned));
  });
  /** Whether whoever has the role is not in the room now. */
  protected readonly isGone = computed(
    () => this.held().seat !== '' && !this.handouts.seats().some(({ userId }) => userId === this.held().seat)
  );
  /** The pieces and cards chosen on the table, which may be given with the role. */
  protected readonly chosen = computed(() =>
    [...this.selection.selectedObjects()].flatMap((identifier) => {
      const object = this.objectStore.get(identifier);
      return object instanceof GameCharacter || object instanceof Card ? [{ identifier, name: object.name }] : [];
    })
  );

  protected toggle(): void {
    this.turned.set(!this.isOpen());
  }

  protected urlOf(identifier: string): string {
    this.objectChange.fileVersion();
    return identifier ? (this.images.get(identifier)?.url ?? '') : '';
  }

  protected async choosePicture(side: 'front' | 'back'): Promise<void> {
    const image = await this.modals.open<string>(FileSelecterComponent, { isAllowedEmpty: true }).catch(() => null);
    if (typeof image !== 'string') return;
    if (side === 'front') this.handouts.write(this.role(), { imageIdentifier: image });
    else this.handouts.keep(this.role(), { image });
  }

  protected addChosen(): void {
    const { things } = this.kept();
    const added = this.chosen().filter(({ identifier }) => !things.some((thing) => thing.identifier === identifier));
    this.handouts.keep(this.role(), { things: [...things, ...added] });
  }

  protected takeOut(thing: HandoutThing): void {
    this.handouts.keep(this.role(), { things: this.kept().things.filter((one) => one !== thing) });
  }

  protected async remove(): Promise<void> {
    const message = this.t('feature.handout.removeConfirm', { name: this.role().name });
    if (await this.confirm.ask({ message, okLabel: this.t('common.button.delete'), danger: true })) {
      this.handouts.remove(this.role());
    }
  }

  protected async tell(isTold: boolean): Promise<void> {
    const message = this.t('feature.handout.tellConfirm', { name: this.role().name });
    if (!isTold || (await this.confirm.ask({ message, okLabel: this.t('feature.handout.tell') }))) {
      this.handouts.tell(this.role(), isTold);
    }
  }
}
