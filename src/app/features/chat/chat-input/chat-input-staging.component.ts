import { ChangeDetectionStrategy, Component, ElementRef, input, viewChild } from '@angular/core';
import type { ChatInputStaging } from '@axe/features/chat/chat-input/chat-input-staging';
import { StagingChoicesComponent } from '@axe/ui/components/staging-choices/staging-choices.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The popover a chat input's staging button opens: the four rows the next line's staging is picked
 * from, the speaker's rows first, and a way to put them all back to nothing.
 *
 * The input it belongs to opens and places it, as it does its other popovers, so that only one stands
 * open at a time; this draws what is in it. It stays open as rows are picked, several being picked
 * for one line.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-input-staging',
  templateUrl: './chat-input-staging.component.html',
  host: { class: 'contents' },
  imports: [StagingChoicesComponent, TranslocoModule],
})
export class ChatInputStagingComponent {
  /** The staging of the input this popover belongs to. */
  readonly staging = input.required<ChatInputStaging>();
  /** Whether the popover stands open, which is when its contents are drawn. */
  readonly open = input(false);

  /** The popover's own element, which the input shows and places over its button. */
  readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
}
