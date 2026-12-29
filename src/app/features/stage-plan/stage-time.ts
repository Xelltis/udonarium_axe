/** Seconds as a clock shows them, minutes first; what is past its time is told as how long it is past, with a sign. */
export function stageTime(seconds: number): string {
  const whole = Math.abs(Math.trunc(seconds));
  const two = (value: number) => `${value}`.padStart(2, '0');
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  const told = hours > 0 ? `${hours}:${two(minutes)}:${two(whole % 60)}` : `${minutes}:${two(whole % 60)}`;
  return seconds < 0 && whole > 0 ? `+${told}` : told;
}
