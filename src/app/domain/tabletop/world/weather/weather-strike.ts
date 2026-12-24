import { clamp01 } from '@axe/core/util/clamp';
import { seededRandom } from '@axe/core/util/seeded-random';

/** How long between strikes. There is one flash within each. */
const STRIKE_CYCLE_MS = 5200;
/** How long a flash takes to go. */
const STRIKE_SPAN_MS = 460;

/** Lightning at a moment: which strike it is since the beginning, and how hard it flashes, from 0 to 1. */
export interface WeatherStrike {
  readonly nth: number;
  readonly power: number;
}

/**
 * How hard the lightning of a storm laid this thick flashes at a moment, in milliseconds.
 *
 * It is worked out from the time alone, with nothing kept between frames; each screen counts its own
 * time, so the beat is its own. It flashes twice rather than once; once alone it is a camera rather
 * than lightning.
 */
export function weatherStrikeAt(timeMs: number, density: number): WeatherStrike {
  const time = Number.isFinite(timeMs) ? Math.max(timeMs, 0) : 0;
  const nth = Math.floor(time / STRIKE_CYCLE_MS);
  if (!(density > 0)) return { nth, power: 0 };
  const random = seededRandom(nth * 2654435761 + 17);
  const at = 400 + random() * (STRIKE_CYCLE_MS - STRIKE_SPAN_MS - 800);
  const strength = 0.45 + random() * 0.55;
  const local = time - nth * STRIKE_CYCLE_MS - at;
  if (local < 0 || local > STRIKE_SPAN_MS) return { nth, power: 0 };
  const first = Math.exp(-local / 70);
  const second = local > 150 ? Math.exp(-(local - 150) / 60) * 0.75 : 0;
  return { nth, power: clamp01((first + second) * strength * (0.35 + Math.min(density, 1) * 0.65)) };
}
