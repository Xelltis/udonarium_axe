import {
  ComponentRef,
  inject,
  Injectable,
  Injector,
  runInInjectionContext,
  signal,
  ViewContainerRef,
} from '@angular/core';
import { LOAD_FAILURE_NOTICE, MODAL_FRAME_COMPONENT } from '@axe/application/ui/overlay-components';
import { OverlayLayers } from '@axe/application/ui/overlay-layers';
import type { PanelRotationDegrees } from '@axe/application/ui/panel.service';
import { Logger } from '@axe/core/logging/logger';

/**
 * What a dialog's content tells the frame it stands in, read once the content is built.
 *
 * A content that names its title has it shown in the frame's bar, over whatever title the dialog
 * was opened with: the content is the one that knows what it is, and what it was opened with. A content
 * drawn at a width of its own says so, and the frame is as wide as it is rather than half the screen
 * with the content at the left of it.
 */
export interface ModalContent {
  readonly modalTitle?: string;
  readonly modalFitsContent?: boolean;
}

class ModalContext {
  constructor(
    private _resolve: ((value: unknown) => void) | null,
    private _reject: ((reason?: unknown) => void) | null,
    public option?: unknown
  ) {}
  resolve(value: unknown) {
    this._resolve?.(value);
    this._resolve = null;
  }
  reject(reason?: unknown) {
    this._reject?.(reason);
    this._reject = null;
  }
}

@Injectable({ providedIn: 'root' })
export class ModalService {
  private modalContext: ModalContext | null = null;
  private count = 0;
  private actionRotationDegrees: PanelRotationDegrees = 0;

  readonly rotationDegrees = signal<PanelRotationDegrees>(0);

  private readonly _title = signal('');
  /** The title the modal frame shows, taken from the option's `title` when the dialog opens. */
  get title(): string {
    return this._title();
  }
  set title(value: string) {
    this._title.set(value);
  }

  private readonly _titleTooltip = signal('');
  /** Tooltip text shown over the modal title. Empty for none. */
  get titleTooltip(): string {
    return this._titleTooltip();
  }
  set titleTooltip(value: string) {
    this._titleTooltip.set(value);
  }

  /** Whether the content shown has a width of its own, which the frame is to be as wide as. */
  readonly fitsContent = signal(false);

  private readonly overlays = inject(OverlayLayers);
  private readonly loadFailureNotice = inject(LOAD_FAILURE_NOTICE);
  private readonly injector = inject(Injector);
  /**
   * What the opener passed to `open`, for the dialog content to read its inputs from. Undefined
   * once the dialog has answered.
   */
  get option(): unknown {
    return this.modalContext?.option;
  }

  /** Whether any modal opened through this service is still up. */
  get isShow(): boolean {
    return this.count > 0;
  }

  /**
   * Fetches a dialog the first time it is asked for, and opens it as `open` does, for a dialog most
   * readers never see. A failed fetch is logged, opens nothing, goes to the load-failure notice and
   * resolves with null.
   */
  async openLazy<T>(
    load: () => Promise<{ new (...args: unknown[]): unknown }>,
    option?: unknown,
    parentViewContainerRef?: ViewContainerRef,
    signal?: AbortSignal
  ): Promise<T | null> {
    // Where and which way round it opens is taken as it is asked for, not once it has arrived.
    const rotationDegrees = this.actionRotationDegrees;
    const parent = parentViewContainerRef ?? this.overlays.current() ?? undefined;
    let childComponent: { new (...args: unknown[]): unknown };
    try {
      childComponent = await load();
    } catch (reason) {
      Logger.error('[ModalService] ダイアログを読み込めませんでした', reason);
      this.loadFailureNotice();
      return null;
    }
    return this.runWithInitialRotation(rotationDegrees, () => this.open<T>(childComponent, option, parent, signal));
  }

  /**
   * Opens a component inside the modal frame and resolves with whatever the dialog answers.
   *
   * The component is given a ModalService of its own, through which it reads `option` and calls
   * `resolve` or `reject`. A modal taken away unanswered, such as by closing the window it stood
   * in or by the signal it was opened with aborting, resolves with null; one asked for with a
   * signal already aborted never opens, and resolves with null as well. Without a parent container
   * it opens in the focused detached window's layer, or the app's default layer.
   */
  open<T>(
    childComponent: { new (...args: unknown[]): unknown },
    option?: unknown,
    parentViewContainerRef?: ViewContainerRef,
    signal?: AbortSignal
  ): Promise<T> {
    if (signal?.aborted) return Promise.resolve(null as T);
    const parent = parentViewContainerRef ?? this.overlays.current() ?? this.overlays.main;
    const frameComponent = parent?.injector.get(MODAL_FRAME_COMPONENT);
    if (!parent || !frameComponent) {
      return Promise.reject(
        new Error('[ModalService] nowhere to open a modal before the app has handed in its layer and frame')
      );
    }
    let panelComponentRef: ComponentRef<unknown>;
    return new Promise<T>((resolve, reject) => {
      let answered = false;
      // build an injector
      const _resolve = (val: T) => {
        if (panelComponentRef) {
          answered = true;
          panelComponentRef.destroy();
          resolve(val);
        }
      };

      const _reject = (reason?: unknown) => {
        if (panelComponentRef) {
          answered = true;
          panelComponentRef.destroy();
          reject(reason);
        }
      };

      const childModalService = runInInjectionContext(parent.injector, () => new ModalService());
      childModalService.modalContext = new ModalContext(_resolve as (val: unknown) => void, _reject, option);
      const rotationDegrees = this.optionRotationDegrees(option) ?? this.actionRotationDegrees;
      childModalService.rotationDegrees.set(rotationDegrees);
      childModalService.actionRotationDegrees = rotationDegrees;
      if (option != null && typeof option === 'object' && 'title' in option) {
        childModalService.title = ((option as Record<string, unknown>).title as string) ?? '';
      }

      const injector = Injector.create([{ provide: ModalService, useValue: childModalService }], parent.injector);

      const frameRef = parent.createComponent(frameComponent, { index: parent.length, injector });
      panelComponentRef = frameRef;
      const content = frameRef.instance.content().createComponent(childComponent).instance as ModalContent;
      if (typeof content.modalTitle === 'string') childModalService.title = content.modalTitle;
      if (content.modalFitsContent) childModalService.fitsContent.set(true);

      const takeAway = () => panelComponentRef.destroy();
      panelComponentRef.onDestroy(() => {
        signal?.removeEventListener('abort', takeAway);
        this.count--;
        // A dialogue can be taken away without being answered: the window it was opened in is
        // shut, and the layer it stood in goes with it. Whoever is waiting is owed the answer
        // a dismissal gives — nothing chosen — or they wait for one that can never come.
        // Nothing rejects one of these in practice, and the callers read the value rather
        // than catching, so rejecting here would break them where going unanswered only
        // leaves them waiting.
        if (!answered) {
          answered = true;
          resolve(null as T);
        }
      });

      this.count++;
      signal?.addEventListener('abort', takeAway, { once: true });
    });
  }

  /**
   * What the content of a window is given in place of this service, so that the dialogs it opens go
   * with the window: a dialog opened through it is taken away unanswered once `ended` aborts, as the
   * window goes, and one asked for after that never opens (see `open`). The caller is answered as a
   * dismissal answers it, and writes nothing into what the window showed, which may by then be put
   * out of this seat's sight or gone from the room.
   *
   * Whether a dialog is up, and which way round the next one faces, stay this service's own.
   */
  heldUntil(ended: AbortSignal): ModalService {
    return runInInjectionContext(this.injector, () => new WindowModalService(this, ended));
  }

  /**
   * Runs an action so that modals it opens face the given side of the table.
   *
   * Menus on a table seen from above wrap their actions in this, so a dialog faces whoever opened
   * it. A `rotationDegrees` in the modal's own option still wins, and the previous rotation is put
   * back afterwards.
   */
  runWithInitialRotation<T>(rotationDegrees: PanelRotationDegrees, action: () => T): T {
    const previous = this.actionRotationDegrees;
    this.actionRotationDegrees = rotationDegrees;
    try {
      return action();
    } finally {
      this.actionRotationDegrees = previous;
    }
  }

  private optionRotationDegrees(option: unknown): PanelRotationDegrees | undefined {
    if (option == null || typeof option !== 'object' || !('rotationDegrees' in option)) return undefined;
    const degrees = (option as { rotationDegrees?: unknown }).rotationDegrees;
    return degrees === 0 || degrees === 90 || degrees === 180 || degrees === 270 ? degrees : undefined;
  }

  /** Answers the dialog with a value, which closes it. Only the first answer counts. */
  resolve(value?: unknown) {
    if (this.modalContext) {
      this.modalContext.resolve(value);
      this.modalContext = null;
    }
  }

  /** Rejects the dialog's promise, which closes it. Only the first answer counts. */
  reject(reason?: unknown) {
    if (this.modalContext) {
      this.modalContext.reject(reason);
      this.modalContext = null;
    }
  }
}

/**
 * The dialogs of one window, opened through the service it was made from and taken away as the
 * window goes (see `ModalService.heldUntil`).
 */
class WindowModalService extends ModalService {
  constructor(
    private readonly holder: ModalService,
    private readonly ended: AbortSignal
  ) {
    super();
  }

  override get isShow(): boolean {
    return this.holder.isShow;
  }

  override openLazy<T>(
    load: () => Promise<{ new (...args: unknown[]): unknown }>,
    option?: unknown,
    parentViewContainerRef?: ViewContainerRef,
    signal?: AbortSignal
  ): Promise<T | null> {
    return this.untilEnded(signal, (until) => this.holder.openLazy<T>(load, option, parentViewContainerRef, until));
  }

  override open<T>(
    childComponent: { new (...args: unknown[]): unknown },
    option?: unknown,
    parentViewContainerRef?: ViewContainerRef,
    signal?: AbortSignal
  ): Promise<T> {
    return this.untilEnded(signal, (until) =>
      this.holder.open<T>(childComponent, option, parentViewContainerRef, until)
    );
  }

  override runWithInitialRotation<T>(rotationDegrees: PanelRotationDegrees, action: () => T): T {
    return this.holder.runWithInitialRotation(rotationDegrees, action);
  }

  /** Runs an opening with a signal that aborts as the window goes, or as the one it was asked with does. */
  private untilEnded<R>(asked: AbortSignal | undefined, opening: (until: AbortSignal) => Promise<R>): Promise<R> {
    if (!asked) return opening(this.ended);
    const either = new AbortController();
    const abort = () => either.abort();
    if (this.ended.aborted || asked.aborted) abort();
    this.ended.addEventListener('abort', abort, { once: true });
    asked.addEventListener('abort', abort, { once: true });
    return opening(either.signal).finally(() => {
      this.ended.removeEventListener('abort', abort);
      asked.removeEventListener('abort', abort);
    });
  }
}
