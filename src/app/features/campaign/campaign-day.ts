/** A moment as a date field holds it: the day it falls on where its reader is. */
export function toDayField(at: number): string {
  const day = new Date(at);
  const two = (value: number) => `${value}`.padStart(2, '0');
  return `${`${day.getFullYear()}`.padStart(4, '0')}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
}

/** Noon of the day a date field holds, where its reader is, which stays on that day in the zones beside it; null for none. */
export function fromDayField(value: string): number | null {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!parts) return null;
  const at = new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]), 12).getTime();
  return Number.isFinite(at) ? at : null;
}
