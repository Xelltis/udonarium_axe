import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { HandoutService } from '@axe/application/handout/handout.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { HandoutRole } from '@axe/domain/handout/handout-role';
import { TranslocoModule } from '@jsverse/transloco';

/** A role as its reader is shown it: the front, and the back where they may read it or it was told to everybody. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'handout-sheet',
  templateUrl: './handout-sheet.component.html',
  imports: [TranslocoModule],
  host: { class: 'flex flex-col gap-3' },
})
export class HandoutSheetComponent {
  readonly role = input.required<HandoutRole>();

  private readonly handouts = inject(HandoutService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly images = inject(ImageStorage);

  protected readonly front = computed(() => {
    const { front, imageIdentifier } = this.followed();
    return { words: `${front ?? ''}`.trim(), url: this.urlOf(imageIdentifier) };
  });
  protected readonly back = computed(() => {
    const role = this.followed();
    const kept = this.handouts.keptOf(role);
    if (kept) return { words: kept.back.trim(), url: this.urlOf(kept.image), isSecret: !role.isTold };
    return role.isTold ? { words: role.told.trim(), url: this.urlOf(role.toldImageIdentifier), isSecret: false } : null;
  });
  /** Whether the back is the reader's to read but has not come yet, its sender not being here. */
  protected readonly isAwaited = computed(() => {
    const role = this.followed();
    return role.hasBack && this.back() === null && this.handouts.mine().includes(role);
  });

  private followed(): HandoutRole {
    const role = this.role();
    this.objectChange.versionOf(role.identifier)();
    return role;
  }

  private urlOf(identifier: string): string {
    this.objectChange.fileVersion();
    return identifier ? (this.images.get(identifier)?.url ?? '') : '';
  }
}
