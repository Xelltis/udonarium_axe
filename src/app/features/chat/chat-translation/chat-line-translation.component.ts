import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
} from '@angular/core';
import { ChatTranslationService, type LineTranslation } from '@axe/application/chat/chat-translation.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TranslocoModule } from '@jsverse/transloco';

/** How near its foot a log counts as standing there, in px. */
const AT_FOOT_PX = 24;

const NOTHING: LineTranslation = { kind: 'none' };

/**
 * A line of the chat in the reader's own language, shown small under the line itself once it is in sight: the
 * translation, or that the browser has to be told to fetch the language, or how far that has come.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-line-translation',
  templateUrl: './chat-line-translation.component.html',
  imports: [TranslocoModule],
  host: { class: 'block' },
})
export class ChatLineTranslationComponent {
  private readonly translations = inject(ChatTranslationService);
  private readonly language = inject(LanguageService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** The words of the line, as plain text. */
  readonly text = input.required<string>();
  /** Who said it. */
  readonly speaker = input.required<string>();

  private readonly inSight = signal(false);
  private readonly followed = signal<ReturnType<ChatTranslationService['follow']> | null>(null);
  protected readonly translation = computed(() => this.followed()?.translation() ?? NOTHING);
  protected readonly readerTongue = this.language.currentLang;

  constructor() {
    const injector = inject(Injector);
    effect((onCleanup) => {
      const Observer = this.host.ownerDocument.defaultView?.IntersectionObserver;
      if (!Observer) return this.inSight.set(true);
      const watch = new Observer((seen) => this.inSight.set(seen.at(-1)!.isIntersecting));
      watch.observe(this.host);
      onCleanup(() => watch.disconnect());
    });
    effect((onCleanup) => {
      this.language.currentLang();
      const line = { text: this.text(), speaker: this.speaker() };
      if (!this.inSight()) return;
      const followed = this.translations.follow(line);
      this.followed.set(followed);
      onCleanup(() => followed.stop());
    });
    let height = 0;
    effect(() => {
      this.translation();
      afterNextRender(
        () => {
          const grown = this.host.offsetHeight - height;
          height += grown;
          if (grown !== 0) this.keepLogStill(grown);
        },
        { injector }
      );
    });
  }

  /** The language a line was turned from, by the name the reader's language gives it. */
  protected nameOf(tongue: string): string {
    return new Intl.DisplayNames([this.readerTongue()], { type: 'language' }).of(tongue) ?? tongue;
  }

  /**
   * Keeps the reader's place as this grows: a log at its foot stays there, and one read further up does not move
   * for a line that begins above what is in sight.
   */
  private keepLogStill(grown: number): void {
    let log = this.host.parentElement;
    while (log && !/auto|scroll/.test(getComputedStyle(log).overflowY)) log = log.parentElement;
    if (!log) return;
    const fromFoot = log.scrollHeight - grown - log.clientHeight - log.scrollTop;
    if (fromFoot <= AT_FOOT_PX) log.scrollTop = log.scrollHeight;
    else if (this.host.getBoundingClientRect().top < log.getBoundingClientRect().top) log.scrollTop += grown;
  }
}
