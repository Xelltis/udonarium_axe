/** How grave a fault kept is, as the console would show it. */
export type FaultLevel = 'warn' | 'error';

/** One warning or error this page came across. */
export interface Fault {
  /** When it came, in milliseconds since the epoch. */
  readonly at: number;
  readonly level: FaultLevel;
  /** What was said of it, on one line but for the places of a stack below it. */
  readonly text: string;
}

/** How many faults are kept, the oldest giving way to the newest. */
export const MAX_FAULTS = 50;
/** How long the words of one fault may be; what is said beyond them is left out. */
export const MAX_FAULT_LENGTH = 600;
/** How many places of a stack are kept with an error, from where it was thrown. */
const STACK_PLACES = 3;

let faults: Fault[] = [];

/**
 * Keeps a fault in the memory of this page alone, for the reader to look through and send on by hand if
 * they report what went wrong. Nothing of it is stored, synced or sent.
 */
export function noteFault(level: FaultLevel, message: string, details: readonly unknown[] = [], at = Date.now()): void {
  const words = [message, ...details.map(wordsOf)].filter((part) => part !== '').join(' ');
  faults = [...faults, { at, level, text: words.slice(0, MAX_FAULT_LENGTH) }].slice(-MAX_FAULTS);
}

/** The faults kept since the page was opened, oldest first. */
export function keptFaults(): readonly Fault[] {
  return faults;
}

/** Lets go of every fault kept. */
export function forgetFaults(): void {
  faults = [];
}

/**
 * Keeps what nothing caught, an error thrown out of a listener or a promise refused with nobody waiting on it, for
 * as long as the page is open. What the app catches and tells of goes through the logger, which keeps it itself.
 * Answers a function that stops it.
 */
export function watchUncaughtFaults(
  target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window
): () => void {
  // The browser's own words repeat the error's, and are all there is where a script of another site threw it.
  const onError = (event: ErrorEvent): void =>
    event.error instanceof Error ? noteFault('error', 'Uncaught', [event.error]) : noteFault('error', event.message);
  const onRejection = (event: PromiseRejectionEvent): void =>
    noteFault('error', 'Unhandled rejection:', [event.reason]);
  target.addEventListener('error', onError);
  target.addEventListener('unhandledrejection', onRejection);
  return () => {
    target.removeEventListener('error', onError);
    target.removeEventListener('unhandledrejection', onRejection);
  };
}

/**
 * What is said of something handed along with a message: an error by its name, its words and the first places of its
 * stack, words as they are, and of anything else only what kind of thing it is, as a piece or a line of chat logged
 * with a fault would otherwise be carried off in it whole.
 */
function wordsOf(detail: unknown): string {
  if (detail instanceof Error) {
    const places = (detail.stack ?? '')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => /^at |@/.test(line))
      .slice(0, STACK_PLACES);
    return [`${detail.name}: ${detail.message}`, ...places].join('\n  ');
  }
  if (typeof detail === 'string' || typeof detail === 'number' || typeof detail === 'boolean') return String(detail);
  if (detail === null || detail === undefined) return '';
  return `[${(detail as object).constructor?.name ?? typeof detail}]`;
}
