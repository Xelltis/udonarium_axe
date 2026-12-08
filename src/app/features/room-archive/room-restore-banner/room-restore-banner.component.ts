import { NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RoomSnapshotService } from '@axe/application/file/room-snapshot.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { WIDGET_ROOM_RESTORE } from '@axe/application/ui/widget-place';
import { formatSnapshotSavedAt } from '@axe/core/util/snapshot-format';
import { RoomRestoreOfferService } from '@axe/features/room-archive/room-restore-banner/room-restore-offer.service';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';
import { topMiddleFallback, WidgetPlaceDirective } from '@axe/ui/directives/widget-place.directive';
import { TranslocoModule } from '@jsverse/transloco';

const TOP_MARGIN = 12;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'room-restore-banner',
  templateUrl: './room-restore-banner.component.html',
  imports: [DraggableDirective, WidgetPlaceDirective, ToolDockDirective, NgClass, TranslocoModule],
})
export class RoomRestoreBannerComponent {
  private readonly roomSnapshot = inject(RoomSnapshotService);
  private readonly offer = inject(RoomRestoreOfferService);
  protected readonly widgetName = WIDGET_ROOM_RESTORE;
  protected readonly fallback = topMiddleFallback(TOP_MARGIN);
  protected readonly isCompact = inject(ViewportService).isCompact;

  protected readonly latest = this.offer.latest;

  protected readonly savedAtLabel = computed(() => {
    const latest = this.latest();
    return latest ? formatSnapshotSavedAt(latest.savedAt) : '';
  });

  protected readonly visible = this.offer.visible;

  protected readonly isRestoring = this.roomSnapshot.isRestoring;

  constructor() {
    void this.roomSnapshot.refresh();
  }

  protected async restore(): Promise<void> {
    const latest = this.latest();
    if (!latest) return;
    const isRestored = await this.roomSnapshot.restore(latest.id);
    if (isRestored) this.offer.dismiss();
  }

  protected dismiss(): void {
    this.offer.dismiss();
  }
}
