import { DOCUMENT } from '@angular/common';
import { afterEveryRender, ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { PortraitStageService } from '@axe/application/chat/portrait-stage.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { boxesBesideStage, stagedPortraitHeight, type StageSpan, stageSpanOf } from '@axe/domain/chat/portrait-stage';
import { roomClearOf } from '@axe/domain/ui/screen-box';
import { ChatPortraitImageComponent } from '@axe/features/chat/chat-portrait-img/chat-portrait-img.component';
import { screenEdgeBoxes } from '@axe/infrastructure/ui/screen-boxes';
import { Z_PORTRAIT_STAGE } from '@axe/ui/z-layers';

/**
 * The stage at the foot of the table that the portraits of the chats docked at an edge of the screen
 * stand on, in place of their windows: the twelve places across the table's part of the screen, the
 * feet of each on its foot. Each tab a docked chat shows stands once; the pointer passes through to
 * the table but where a portrait stands, which a press puts away as in a window.
 *
 * The stage stands clear of what stands at the edges of the table's part of the screen beside the
 * portraits, as the menu's column does (see `boxesBesideStage`), and in from there by a margin (see
 * `stageSpanOf`), measured again after every render and as the window is resized. Until it is
 * measured it spans the table's part of the screen.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-portrait-stage',
  templateUrl: './chat-portrait-stage.component.html',
  imports: [ChatPortraitImageComponent],
  host: { '(window:resize)': 'keepSpan()' },
})
export class ChatPortraitStageComponent {
  protected readonly stage = inject(PortraitStageService);
  protected readonly layer = Z_PORTRAIT_STAGE;
  private readonly dock = inject(PanelDockService);
  private readonly document = inject(DOCUMENT);

  /** Where the stage stands across the screen; null until it is measured. */
  protected readonly span = signal<StageSpan | null>(null, {
    equal: (a, b) => a?.left === b?.left && a?.right === b?.right,
  });

  constructor() {
    afterEveryRender({
      earlyRead: () => (this.stage.staged() ? this.spanNow() : null),
      write: (span) => {
        if (span) this.span.set(span);
      },
    });
  }

  /** Measures where the stage stands again, as the window is resized. */
  protected keepSpan(): void {
    if (this.stage.staged()) this.span.set(this.spanNow());
  }

  /** How far in the stage stands from the left and the right of the screen; null until it is measured. */
  protected readonly place = computed(() => {
    const span = this.span();
    return span ? { left: span.left, right: this.dock.screen().width - span.right } : null;
  });

  private spanNow(): StageSpan {
    const range = this.dock.tableRange();
    const standing = stagedPortraitHeight(ChatTabList.instance?.portraitHeight ?? 0, range.height);
    const beside = boxesBesideStage(screenEdgeBoxes(this.document, true), range, standing);
    return stageSpanOf(roomClearOf(range, beside, 0));
  }
}
