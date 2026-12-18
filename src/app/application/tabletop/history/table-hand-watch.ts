import { takesTypedText } from '@axe/core/input/typing-target';
import { isHtmlElement, isHtmlTag } from '@axe/core/util/dom-node';
import { AttachedDocuments } from '@axe/domain/ui/attached-documents';

type HistoryCommand = 'undo' | 'redo';

/** What is told of a hand's doings, to keep what they change; see `TableHistoryEngine`. */
export interface HandKeeper {
  press(field?: object | null): void;
  letGo(): void;
  touch(field?: object | null): void;
  leave(field: object): void;
  /** Takes back the last of it, or makes it again, as its keys ask. */
  revert(command: HistoryCommand): void;
  /** Whether those keys are the table's to take now, rather than a dialog's or nobody's. */
  mayRevert(): boolean;
}

/**
 * The things a hand does all at once. A click comes after the press it ends, and goes with it; one turn
 * of the wheel goes with the last as long as they come close together.
 */
const MOMENTS = ['click', 'dblclick', 'contextmenu', 'wheel', 'drop', 'paste'] as const;

/**
 * Follows what the hand does on the page and in the windows panels are drawn in, so that everything it
 * changes can be taken back: a press until it is let go of, a key, and an edit of a field.
 *
 * It listens ahead of everything else on the page, on the window the page is drawn in as things are
 * caught on their way down, for what is being done to be kept from the start: a tool that takes a press
 * for its own there, as the ground brush does, still has it kept. The keys that take it back, Ctrl+Z
 * and Ctrl+Shift+Z or Ctrl+Y, with Command on a Mac, it reads last: after an editor with an undo of its
 * own, and never from a field with text of its own to undo.
 */
export class TableHandWatch {
  /** The pages followed, each listened on for the keys that take back. */
  private readonly followed = new Map<Document, () => void>();
  /** The windows those pages are drawn in, each listened on once, ahead of the pages in it. */
  private readonly windows = new Map<EventTarget, () => void>();
  private readonly stopFollowing: () => void;
  /** The pointer held down, by its id; null for none. Further fingers belong to the press of the first. */
  private held: number | null = null;
  /** Whether a field last written in by hand was left empty, by field, as one cleared by the app was not. */
  private readonly leftEmpty = new WeakMap<HTMLElement, boolean>();
  /** What the field the keys that take back were last pressed in said before anything answered them. */
  private textAtKey = '';

  constructor(private readonly keeper: HandKeeper) {
    this.stopFollowing = AttachedDocuments.onChange((documents) => this.follow(documents));
  }

  destroy(): void {
    this.stopFollowing();
    this.follow([]);
  }

  private follow(documents: readonly Document[]): void {
    keepListening(this.followed, documents, (document) => this.listenForKeys(document));
    const windows = [...new Set(documents.map((document) => document.defaultView ?? document))];
    keepListening(this.windows, windows, (view) => this.listen(view));
  }

  private listen(view: EventTarget): () => void {
    const stops: (() => void)[] = [];
    const on = <K extends keyof DocumentEventMap>(type: K, listener: (event: DocumentEventMap[K]) => void) => {
      const heard = listener as EventListener;
      const options: AddEventListenerOptions = { capture: true, passive: true };
      view.addEventListener(type, heard, options);
      stops.push(() => view.removeEventListener(type, heard, options));
    };
    on('pointerdown', (event) => this.onPress(event));
    on('pointerup', (event) => this.onRelease(event));
    on('pointercancel', (event) => this.onRelease(event));
    for (const type of MOMENTS) on(type, () => this.keeper.touch());
    on('keydown', (event) => this.onKey(event));
    on('input', (event) => this.onInput(event.target));
    on('change', (event) => this.keeper.touch(fieldOf(event.target)));
    on('blur', (event) => this.onLeaving(event.target));
    on('focusout', (event) => this.onLeft(event.target));
    return () => {
      for (const stop of stops) stop();
    };
  }

  private listenForKeys(document: Document): () => void {
    const heard = (event: KeyboardEvent) => this.onHistoryKey(event);
    document.addEventListener('keydown', heard);
    return () => document.removeEventListener('keydown', heard);
  }

  private onPress(event: PointerEvent): void {
    if (this.held !== null && !event.isPrimary) return;
    this.held = event.pointerId;
    this.keeper.press();
  }

  private onRelease(event: PointerEvent): void {
    if (event.pointerId !== this.held) return;
    this.held = null;
    this.keeper.letGo();
  }

  /**
   * A key pressed anywhere but in text, and Enter in a line of text, which settles what was typed.
   * The other keys of a field are told of as it is written in. A key held down counts as one action,
   * and one pressed with the pointer held, as while something is dragged, is part of that press.
   */
  private onKey(event: KeyboardEvent): void {
    if (event.isComposing || MODIFIERS.has(event.key)) return;
    const field = fieldOf(event.target);
    if (historyCommandOf(event)) {
      this.textAtKey = field ? textOf(field) : '';
      return;
    }
    if (field) {
      if (event.key === 'Enter') this.keeper.touch(field);
    } else if (this.held !== null) {
      return;
    } else if (event.repeat) {
      this.keeper.touch();
    } else {
      this.keeper.press();
      this.keeper.letGo();
    }
  }

  private onInput(target: EventTarget | null): void {
    const field = fieldOf(target);
    if (field) this.leftEmpty.set(field, writtenIn(field) === '');
    this.keeper.touch(field);
  }

  private onHistoryKey(event: KeyboardEvent): void {
    const command = historyCommandOf(event);
    if (!command || event.isComposing || this.held !== null) return;
    if (this.isForText(event) || !this.keeper.mayRevert()) return;
    event.preventDefault();
    this.keeper.revert(command);
  }

  /**
   * Whether the keys were for the text of the field they were pressed in, or answered by whatever else
   * they were pressed in. A field the app has emptied, as the chat box is as its line goes out, has no
   * text of its own to undo, so that the line sent is what is taken back; its editor holds the keys
   * back from the browser even so.
   */
  private isForText(event: KeyboardEvent): boolean {
    const field = textFieldOf(event.target);
    if (!field) return event.defaultPrevented;
    const text = textOf(field);
    if (text === '' && this.textAtKey !== '') this.leftEmpty.set(field, true);
    if (text !== '' || this.textAtKey !== '' || this.leftEmpty.get(field)) return true;
    return event.defaultPrevented && !('chatText' in field);
  }

  /** A field about to settle what was typed in it, as many do once they are left. */
  private onLeaving(target: EventTarget | null): void {
    const field = fieldOf(target);
    if (field) this.keeper.touch(field);
  }

  /** A field left, as by the press that is under way, which goes on as an action of its own. */
  private onLeft(target: EventTarget | null): void {
    const field = fieldOf(target);
    if (!field) return;
    this.keeper.leave(field);
    if (this.held !== null) this.keeper.press();
  }
}

const MODIFIERS: ReadonlySet<string> = new Set(['Alt', 'Control', 'Meta', 'Shift']);

/** Stops listening on what is no longer wanted, and starts on what is newly, keeping on with the rest. */
function keepListening<T>(listened: Map<T, () => void>, wanted: readonly T[], listen: (one: T) => () => void): void {
  for (const [one, stop] of listened) {
    if (wanted.includes(one)) continue;
    stop();
    listened.delete(one);
  }
  for (const one of wanted) {
    if (!listened.has(one)) listened.set(one, listen(one));
  }
}

/** What a key asks of what was done, or null for any other key. */
function historyCommandOf(event: KeyboardEvent): HistoryCommand | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const letter = event.key.toLowerCase();
  if (letter === 'z') return event.shiftKey ? 'redo' : 'undo';
  return letter === 'y' && !event.shiftKey ? 'redo' : null;
}

/** What the page shows written in a field, which it has before the chat's editor hears of it. */
function writtenIn(field: HTMLElement): string {
  return (field as { value?: string }).value ?? field.textContent ?? '';
}

/** What a field says; the chat's editor is asked what it holds, pictures in it included. */
function textOf(field: HTMLElement): string {
  const { chatText } = field as { chatText?: () => string };
  return chatText?.() ?? writtenIn(field);
}

/** The field an event is of, where it has an undo of its own for the text typed in it; null for anything else. */
function textFieldOf(target: EventTarget | null): HTMLElement | null {
  return isHtmlElement(target) && takesTypedText(target) && !isHtmlTag(target, 'select') ? target : null;
}

/**
 * The field an event is of, where what is typed in it bit by bit goes together as one action: one
 * written in, or a slider or a colour, which tell of every step they pass; null for anything else.
 */
function fieldOf(target: EventTarget | null): HTMLElement | null {
  if (!isHtmlElement(target)) return null;
  if (isHtmlTag(target, 'select')) return null;
  if (isHtmlTag(target, 'input') && (target.type === 'range' || target.type === 'color')) return target;
  return takesTypedText(target) ? target : null;
}
