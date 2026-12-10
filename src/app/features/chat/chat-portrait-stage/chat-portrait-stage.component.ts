import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { PortraitStageService } from '@axe/application/chat/portrait-stage.service';
import { ChatPortraitImageComponent } from '@axe/features/chat/chat-portrait-img/chat-portrait-img.component';
import { Z_PORTRAIT_STAGE } from '@axe/ui/z-layers';

/**
 * The stage at the foot of the table that the portraits of the chats docked at an edge of the screen
 * stand on, in place of their windows: the twelve places across the table's part of the screen, the
 * feet of each on its foot. Each tab a docked chat shows stands once; the pointer passes through to
 * the table but where a portrait stands, which a press puts away as in a window.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-portrait-stage',
  templateUrl: './chat-portrait-stage.component.html',
  imports: [ChatPortraitImageComponent],
})
export class ChatPortraitStageComponent {
  protected readonly stage = inject(PortraitStageService);
  protected readonly layer = Z_PORTRAIT_STAGE;
}
