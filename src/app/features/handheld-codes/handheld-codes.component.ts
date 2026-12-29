import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HandheldDeskService } from '@axe/application/handheld/handheld-desk.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ClipboardService } from '@axe/application/ui/clipboard.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { QrPictureComponent } from '@axe/features/handheld-codes/qr-picture.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The code a phone is let in by, as a picture to be read by its camera: the reader's own phone, to be a second screen of
 * theirs, or, for a game master, the phone of somebody at the table who has no other, under a name and with their pieces.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'handheld-codes',
  templateUrl: './handheld-codes.component.html',
  imports: [FormsModule, QrPictureComponent, TranslocoModule],
  host: { class: 'block' },
})
export class HandheldCodesComponent {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly clipboard = inject(ClipboardService);
  private readonly snackbar = inject(SnackbarService);
  private readonly features = inject(ServerFeaturesService);
  private readonly t = inject(TRANSLATE_FN);
  protected readonly desk = inject(HandheldDeskService);

  protected readonly isInRoom = computed(() => {
    this.objectChange.networkVersion();
    return Network.peerContext?.isRoom === true;
  });
  /** Whether the room is one this kind of phone can come into yet. */
  protected readonly isAble = computed(() => this.features.supports('handheld'));
  protected readonly mayDeal = computed(() => {
    this.objectChange.trackMyCursor();
    return this.permission.isGameMaster();
  });
  protected readonly isDealing = signal(false);
  protected readonly link = signal('');

  protected readonly name = signal('');
  protected readonly picked = signal<ReadonlySet<string>>(new Set());
  protected readonly pieces = computed(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    return this.objectStore
      .getObjects(GameCharacter)
      .filter((piece) => piece.isVisibleOnTable)
      .map((piece) => {
        this.objectChange.fieldsVersionOf(piece.identifier)();
        return { id: piece.identifier, name: piece.name };
      });
  });
  /** Whose code is on the screen, for a seat dealt out; empty for the reader's own phone. */
  protected readonly dealtName = signal('');

  protected show(): void {
    this.dealtName.set('');
    this.link.set(this.desk.linkForScreen());
  }

  protected deal(): void {
    const name = this.name().trim();
    if (!name) return;
    this.dealtName.set(name);
    this.link.set(this.desk.linkForSeat(name, [...this.picked()]));
    this.name.set('');
    this.picked.set(new Set());
  }

  protected pick(id: string, isPicked: boolean): void {
    this.picked.update((picked) => new Set(isPicked ? [...picked, id] : [...picked].filter((one) => one !== id)));
  }

  protected turn(isDealing: boolean): void {
    this.isDealing.set(isDealing);
    this.link.set('');
  }

  /** Whether the phone the code on the screen is for has come in by it. */
  protected readonly isRead = computed(() => {
    if (!this.link()) return false;
    const name = this.dealtName();
    if (!name) return this.desk.isInHand();
    return this.desk.dealt().some((seat) => seat.name === name && seat.isHere);
  });

  protected async copy(): Promise<void> {
    const isCopied = await this.clipboard.copy(this.link());
    this.snackbar.show(this.t(isCopied ? 'feature.handheld.copied' : 'feature.handheld.notCopied'));
  }
}
