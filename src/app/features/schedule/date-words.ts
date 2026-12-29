/** A moment as its reader says it: the day with its weekday, and the time, in the reader's own zone. */
export function dateWords(at: number, lang: string): string {
  return new Intl.DateTimeFormat(lang, {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);
}

/** The day of a moment with its weekday, without the time. */
export function dayWords(at: number, lang: string): string {
  return new Intl.DateTimeFormat(lang, { month: 'long', day: 'numeric', weekday: 'short' }).format(at);
}

/** The zone the moments are told in, by the name the reader's system gives it. */
export function zoneWords(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}
