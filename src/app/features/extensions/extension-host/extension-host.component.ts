import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ExtensionRulesService } from '@axe/application/extension/extension-rules.service';
import { ExtensionShelfService } from '@axe/application/extension/extension-shelf.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { EXTENSION_SANDBOX, extensionDocument } from '@axe/domain/extension/extension-frame';
import { ExtensionRunnerService } from '@axe/features/extensions/extension-runner.service';
import { extensionPage } from '@axe/infrastructure/extension/extension-page';
import { TranslocoModule } from '@jsverse/transloco';

/** How often at most an extension is told that the room changed, in milliseconds. */
const TOLD_EVERY_MS = 1000;
/** The most calls of one extension that are under way at once; more are turned away. */
const MOST_AT_ONCE = 20;

/**
 * One extension at work: its page in a frame of its own origin, that can neither read nor reach anything of Axe but by
 * asking for a tool, and is taken away whole when it is closed or stopped, whatever it is doing.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'extension-host',
  templateUrl: './extension-host.component.html',
  imports: [TranslocoModule],
  host: { class: 'flex h-full min-h-0 flex-col' },
})
export class ExtensionHostComponent {
  private readonly runner = inject(ExtensionRunnerService);
  private readonly rules = inject(ExtensionRulesService);
  private readonly shelf = inject(ExtensionShelfService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');

  /** The id of the extension it runs, set as its panel opens. */
  readonly extensionId = signal('');
  /** The extension as it is on the shelf now, so that what its reader takes back of it holds at once; null once it is off. */
  private readonly extension = computed(
    () => this.shelf.extensions().find(({ id }) => id === this.extensionId()) ?? null
  );
  /** Why it does not run, in the words there are for it; empty while it does. */
  protected readonly stopped = signal<'' | 'unreadable' | 'wild'>('');
  protected readonly isLet = computed(() => this.extension() !== null && this.rules.mayRun(this.extensionId()));

  private frame: HTMLIFrameElement | null = null;
  private atWork = 0;
  private stopping = new AbortController();
  private telling: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    const changed = () => this.tellChange();
    this.objectChange.objectChanged$.subscribe(changed, destroyRef);
    this.objectChange.objectAdded$.subscribe(changed, destroyRef);
    this.objectChange.objectRemoved$.subscribe(changed, destroyRef);
    // Taken away the moment it may not run, and begun again once it may, or as what it is let do changes.
    afterRenderEffect(() => {
      this.extension();
      const isLet = this.isLet();
      untracked(() => (isLet ? this.start() : this.stop()));
    });
    destroyRef.onDestroy(() => this.stop());
  }

  /** Has the extension begin again from the start, letting go of all it was doing. */
  protected start(): void {
    this.stop();
    this.stopped.set('');
    const extension = this.extension();
    if (!extension) return;
    const { manifest, files, hosts } = extension;
    const page = extensionPage(manifest.entry, new Map(Object.entries(files)));
    if (page === null) return this.stopped.set('unreadable');
    const stage = this.stage().nativeElement;
    const frame = stage.ownerDocument.createElement('iframe');
    frame.setAttribute('sandbox', EXTENSION_SANDBOX);
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.className = 'block size-full border-0 bg-white';
    frame.title = manifest.name;
    frame.srcdoc = extensionDocument(page, hosts);
    this.stopping = new AbortController();
    stage.replaceChildren(frame);
    this.frame = frame;
    stage.ownerDocument.defaultView?.addEventListener('message', this.hear, { signal: this.stopping.signal });
  }

  private stop(): void {
    this.stopping.abort();
    this.frame?.remove();
    this.frame = null;
    this.atWork = 0;
    if (this.telling !== null) clearTimeout(this.telling);
    this.telling = null;
  }

  private readonly hear = (event: MessageEvent): void => {
    if (!this.frame || event.source !== this.frame.contentWindow) return;
    const { type, id, tool, args, path } = (event.data ?? {}) as Record<string, unknown>;
    if (typeof id !== 'number') return;
    if (type === 'axe:file') this.answer(id, this.fileAt(path));
    if (type === 'axe:call') void this.call(id, `${tool}`, args);
  };

  private async call(id: number, tool: string, args: unknown): Promise<void> {
    const extension = this.extension();
    if (!extension || !this.isLet() || this.atWork >= MOST_AT_ONCE) {
      return this.answer(id, { ok: false, error: { code: 'not_allowed', message: 'Not now.' } });
    }
    const { signal } = this.stopping;
    this.atWork++;
    const { outcome, isWild } = await this.runner.call(extension, tool, args, signal);
    if (signal.aborted) return;
    this.atWork--;
    this.answer(id, outcome);
    if (isWild) {
      this.stop();
      this.stopped.set('wild');
    }
  }

  private fileAt(path: unknown): object {
    const file = this.extension()?.files[`${path}`];
    return file ? { ok: true, value: file } : { ok: false, error: { code: 'not_found', message: `No file ${path}.` } };
  }

  private answer(id: number, outcome: object): void {
    this.frame?.contentWindow?.postMessage({ type: 'axe:answer', id, ...outcome }, '*');
  }

  private tellChange(): void {
    if (!this.frame || this.telling !== null) return;
    this.telling = setTimeout(() => {
      this.telling = null;
      this.frame?.contentWindow?.postMessage({ type: 'axe:changed' }, '*');
    }, TOLD_EVERY_MS);
  }
}
