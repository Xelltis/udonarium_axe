/** A number of points with its thousands marked, as 1,000. */
export function formatPoints(points: number): string {
  return Math.trunc(points).toLocaleString('en-US');
}

/** A change in points with its sign, a true minus sign for a loss: +200, −50, 0. */
export function formatChange(change: number): string {
  if (change > 0) return `+${formatPoints(change)}`;
  if (change < 0) return `−${formatPoints(-change)}`;
  return '0';
}
